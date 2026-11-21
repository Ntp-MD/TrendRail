"""Command line entry point for the TrendRail customer device agent.

Configuration comes from ``load_agent_config`` so inherited server credentials are rejected
before anything else happens. Commands: ``pair``, ``run`` (default), and ``status``.
"""

from __future__ import annotations

import argparse
import os
import socket
import sys
import time
from typing import Sequence

from backend.device_agent import collect_worker
from backend.device_agent.config import (
    AgentConfig,
    CredentialInheritanceError,
    load_agent_config,
)
from backend.device_agent.logging import AgentLogger
from backend.device_agent.pairing import PairingError, PairingPrompt, pair_device
from backend.device_agent.runner import AgentRunner, PendingCompletionStore
from backend.device_agent.state import (
    CredentialStateError,
    DpapiCredentialStore,
    UnsupportedPlatform,
)
from backend.device_agent.ui import UiUnavailable, run_control_window, ui_available


def default_label() -> str:
    try:
        hostname = socket.gethostname().strip()
    except OSError:
        hostname = ""
    return f"TrendRail Agent ({hostname})" if hostname else "TrendRail Agent"


def _add_global_options(parser: argparse.ArgumentParser, *, suppress: bool = False) -> None:
    default = argparse.SUPPRESS if suppress else None
    parser.add_argument("--data-dir", default=default, help="local agent data directory")
    parser.add_argument("--origin", default=default, help="TrendRail server origin")
    parser.add_argument(
        "--no-ui",
        action="store_true",
        default=argparse.SUPPRESS if suppress else False,
        help="run without the control window",
    )


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="trendrail-agent",
        description="Run TrendRail browser searches from this computer.",
    )
    _add_global_options(parser)
    subcommands = parser.add_subparsers(dest="command")
    shared = argparse.ArgumentParser(add_help=False)
    _add_global_options(shared, suppress=True)
    pair = subcommands.add_parser(
        "pair", parents=[shared], help="pair this computer with TrendRail"
    )
    pair.add_argument("--label", default=default_label(), help="device label shown to the owner")
    subcommands.add_parser("run", parents=[shared], help="run the agent (default)")
    subcommands.add_parser("status", parents=[shared], help="show the local pairing status")
    return parser


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    return build_parser().parse_args(list(argv) if argv is not None else None)


def _config_from(args: argparse.Namespace) -> AgentConfig:
    env = dict(os.environ)
    if args.origin:
        env["TRENDRAIL_AGENT_ORIGIN"] = str(args.origin)
    if args.data_dir:
        env["TRENDRAIL_AGENT_DATA_DIR"] = str(args.data_dir)
    return load_agent_config(env)


def _pair(config: AgentConfig, store: DpapiCredentialStore, label: str) -> int:
    from backend.device_agent.client import AgentClient

    client = AgentClient(config.origin)

    def on_code(prompt: PairingPrompt) -> None:
        print(f"Open {prompt.verification_url} and enter code: {prompt.code}", flush=True)

    try:
        result = pair_device(client, label, store, on_code=on_code, sleep=time.sleep)
    except (PairingError, UnsupportedPlatform, CredentialStateError) as exc:
        print(f"pairing failed: {exc}", file=sys.stderr)
        return 1
    print(f"Paired device {result.device_id}.")
    return 0


def _status(config: AgentConfig, store: DpapiCredentialStore) -> int:
    try:
        credential = store.load()
    except CredentialStateError:
        print("re-pair required: stored device credential is unreadable")
        return 0
    if credential is None:
        print("unpaired")
        return 0
    print(f"device: {credential.device_id}")
    print(f"label: {credential.label or 'unnamed'}")
    print(f"origin: {credential.origin}")
    print(f"credential expires at: {credential.credential_expires_at or 'unknown'}")
    pending = PendingCompletionStore(config.data_dir).load(config.origin, credential.device_id)
    print(f"completion retry pending: {'yes' if pending else 'no'}")
    return 0


def _run(config: AgentConfig, store: DpapiCredentialStore, no_ui: bool) -> int:
    runner = AgentRunner(
        config,
        store,
        logger=AgentLogger(config.data_dir),
        prompt_callback=_print_pairing_prompt,
    )
    if no_ui or not ui_available():
        if not runner.start():
            print(
                "device is not paired; run the pair command first",
                file=sys.stderr,
            )
            return 1
        try:
            runner.run_forever()
        except KeyboardInterrupt:
            runner.request_stop()
        return 0
    try:
        run_control_window(runner)
    except UiUnavailable as exc:
        print(f"control window unavailable ({exc}); falling back to headless", file=sys.stderr)
        return _run(config, store, no_ui=True)
    except KeyboardInterrupt:
        runner.request_stop()
    return 0


def _print_pairing_prompt(prompt: PairingPrompt) -> None:
    print(f"Open {prompt.verification_url} and enter code: {prompt.code}", flush=True)


def main(argv: Sequence[str] | None = None) -> int:
    # A frozen windowed build re-executes itself for the supervised collection worker. This
    # must run before config/credential checks: the worker only needs its job and result files.
    raw_args = list(argv if argv is not None else sys.argv[1:])
    if raw_args and raw_args[0] == "--collect-worker":
        return collect_worker.main(raw_args[1:])
    return _main(raw_args)


def _main(raw_args: Sequence[str]) -> int:
    args = parse_args(raw_args)
    try:
        config = _config_from(args)
    except CredentialInheritanceError as exc:
        print(f"refusing to start: {exc}", file=sys.stderr)
        return 2
    except (ValueError, OSError) as exc:
        print(f"configuration error: {exc}", file=sys.stderr)
        return 2
    store = DpapiCredentialStore(config.data_dir)
    command = args.command or "run"
    if command == "pair":
        return _pair(config, store, args.label or default_label())
    if command == "status":
        return _status(config, store)
    return _run(config, store, bool(args.no_ui))


if __name__ == "__main__":
    raise SystemExit(main())
