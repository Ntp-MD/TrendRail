"""Import boundaries: the device agent runs on a customer PC without server storage or env."""

import ast
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

AGENT_DIR = ROOT / "backend" / "device_agent"
FORBIDDEN_MODULE_PREFIXES = (
    "backend.db",
    "backend.runtime",
    "backend.server",
    "backend.services",
    "backend.collectors",
    "db",
    "runtime",
    "supabase",
    "dotenv",
    "services",
)
AGENT_MODULES = (
    "backend.device_agent",
    "backend.device_agent.app",
    "backend.device_agent.browser",
    "backend.device_agent.client",
    "backend.device_agent.collect_worker",
    "backend.device_agent.collectors",
    "backend.device_agent.config",
    "backend.device_agent.logging",
    "backend.device_agent.pairing",
    "backend.device_agent.profiles",
    "backend.device_agent.protocol",
    "backend.device_agent.runner",
    "backend.device_agent.state",
    "backend.device_agent.supervisor",
    "backend.device_agent.ui",
)


class StaticImportBoundaryTests(unittest.TestCase):
    def test_no_agent_module_imports_server_storage_or_env_loaders(self):
        offenders = []
        for path in sorted(AGENT_DIR.glob("*.py")):
            tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
            for node in ast.walk(tree):
                names = []
                if isinstance(node, ast.Import):
                    names = [alias.name for alias in node.names]
                elif isinstance(node, ast.ImportFrom):
                    names = [node.module or ""]
                for name in names:
                    root = name.split(".")[0]
                    if (
                        name.startswith(FORBIDDEN_MODULE_PREFIXES)
                        or name in FORBIDDEN_MODULE_PREFIXES
                    ):
                        offenders.append((path.name, name))
                    elif root in ("db", "runtime", "supabase", "dotenv", "services"):
                        offenders.append((path.name, name))
        self.assertEqual(offenders, [])

    def test_no_agent_module_loads_dotenv_files(self):
        for path in sorted(AGENT_DIR.glob("*.py")):
            source = path.read_text(encoding="utf-8")
            self.assertNotIn("load_dotenv", source, path.name)
            self.assertNotIn(".env.local", source, path.name)


class CleanInterpreterTests(unittest.TestCase):
    def test_all_agent_modules_import_without_server_storage_or_env(self):
        env = {
            "SUPABASE_SERVICE_ROLE_KEY": "must-never-reach-a-customer-pc",
            "BROWSERLESS_TOKEN": "must-never-reach-a-customer-pc",
            "GEMINI_API_KEY": "must-never-reach-a-customer-pc",
        }
        imports = "; ".join(f"import {module}" for module in AGENT_MODULES)
        probe = (
            "import sys; "
            f"sys.path.insert(0, r'{ROOT}'); " + imports + "; "
            "forbidden = {'db', 'runtime', 'supabase', 'dotenv', 'services'}; "
            "assert forbidden.isdisjoint(sys.modules), forbidden & set(sys.modules); "
            "assert 'backend.db' not in sys.modules; "
            "assert 'backend.runtime' not in sys.modules; "
            "assert 'backend.server' not in sys.modules; "
            "print('clean-imports')"
        )
        completed = subprocess.run(
            [sys.executable, "-c", probe],
            input="",
            capture_output=True,
            text=True,
            env={**sys_env(), **env},
            timeout=120,
        )
        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertIn("clean-imports", completed.stdout)

    def test_agent_package_does_not_read_forbidden_environment_values(self):
        probe = (
            "import sys; "
            f"sys.path.insert(0, r'{ROOT}'); "
            "import backend.device_agent.config as config; "
            "from backend.device_agent.config import FORBIDDEN_ENV; "
            "print(','.join(FORBIDDEN_ENV))"
        )
        completed = subprocess.run(
            [sys.executable, "-c", probe],
            capture_output=True,
            text=True,
            env={**sys_env(), "SUPABASE_SERVICE_ROLE_KEY": "x"},
            timeout=120,
        )
        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertIn("SUPABASE_SERVICE_ROLE_KEY", completed.stdout)


def sys_env() -> dict:
    import os

    return dict(os.environ)


if __name__ == "__main__":
    unittest.main()
