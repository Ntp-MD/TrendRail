"""Minimal local control window for the paired customer device.

The window is intentionally thin: it renders an immutable RunnerState snapshot, forwards
button presses to the runner, and never contains business logic. ``build_control_model`` is
pure so tests cover labels and button states without opening a window. tkinter is imported
lazily and never during a headless collection run.
"""

from __future__ import annotations

import queue
import threading
from dataclasses import dataclass

from backend.device_agent.pairing import PairingPrompt
from backend.device_agent.runner import AgentRunner, RunnerState

PHASE_LABELS = {
    "starting": "Starting",
    "unpaired": "Not paired",
    "connecting": "Connecting",
    "idle": "Connected",
    "paused": "Paused",
    "collecting": "Collecting",
    "needs_repair": "Re-pair required",
    "stopped": "Stopped",
    "error": "Error",
}
BUTTON_KEYS = ("pair", "connect", "pause", "stop", "exit")


class UiUnavailable(RuntimeError):
    """No local display is available; the caller should fall back to headless operation."""


@dataclass(frozen=True)
class ControlModel:
    title: str
    subtitle: str
    status_rows: tuple[tuple[str, str], ...]
    buttons: dict
    pause_label: str
    current_job_label: str


def _sources_label(sources: dict) -> str:
    if not sources:
        return "not reported"
    return ", ".join(f"{source}: {state}" for source, state in sorted(sources.items()))


def build_control_model(state: RunnerState) -> ControlModel:
    """Pure mapping from runner state to window labels and button availability."""
    pairing = state.needs_repair or not state.paired
    if state.current_job:
        current_job_label = (
            f"#{state.current_job.get('jobId')} "
            f"{state.current_job.get('source')} · {state.current_job.get('keyword')}"
        )
    else:
        current_job_label = "none"
    if state.device_id:
        device_label = state.device_label or state.device_id
        device_value = f"{device_label} ({state.device_id})"
    else:
        device_value = "not paired"
    rows = (
        ("Device", device_value),
        ("Workspace", "assigned by the server at pairing"),
        ("Server", state.origin),
        ("Source readiness", _sources_label(state.sources)),
        ("Current job", current_job_label),
        ("Last error", state.last_error or "none"),
        ("Completion retry pending", "yes" if state.pending_receipt else "no"),
        ("Agent version", state.app_version),
    )
    buttons = {
        "pair": pairing,
        "connect": state.paired and not state.needs_repair,
        "pause": state.paired and not state.needs_repair,
        "stop": state.collecting,
        "exit": True,
    }
    return ControlModel(
        title="TrendRail Agent",
        subtitle=PHASE_LABELS.get(state.phase, state.phase),
        status_rows=rows,
        buttons=buttons,
        pause_label="Resume" if state.paused else "Pause",
        current_job_label=current_job_label,
    )


def ui_available() -> bool:
    try:
        import tkinter  # noqa: F401
    except Exception:  # noqa: BLE001 - a missing display or tkinter means headless
        return False
    return True


def run_control_window(runner: AgentRunner, label: str = "TrendRail Agent") -> None:
    """Open the local control window and run the agent until the user exits."""
    try:
        import tkinter as tk
        from tkinter import messagebox
    except Exception as exc:  # noqa: BLE001
        raise UiUnavailable("tkinter is not available") from exc

    try:
        root = tk.Tk()
    except Exception as exc:  # noqa: BLE001 - headless session or no display
        raise UiUnavailable("no local display is available") from exc

    root.title(label)
    root.resizable(False, False)
    prompts: queue.Queue[PairingPrompt] = queue.Queue()
    runner.set_prompt_callback(lambda prompt: prompts.put(prompt))

    frame = tk.Frame(root, padx=14, pady=12)
    frame.grid(row=0, column=0, sticky="nsew")
    subtitle = tk.StringVar()
    tk.Label(frame, textvariable=subtitle, font=("Segoe UI", 11, "bold")).grid(
        row=0, column=0, columnspan=2, sticky="w", pady=(0, 8)
    )
    value_vars: dict[str, tk.StringVar] = {}
    for index, (name, value) in enumerate(dict(model_rows_placeholder()).items(), start=1):
        tk.Label(frame, text=f"{name}:", anchor="w").grid(row=index, column=0, sticky="w")
        variable = tk.StringVar(value=value)
        tk.Label(frame, textvariable=variable, anchor="w", justify="left").grid(
            row=index, column=1, sticky="w"
        )
        value_vars[name] = variable

    code_var = tk.StringVar(value="")
    code_label = tk.Label(frame, textvariable=code_var, fg="#1f5f9e", justify="left")
    code_label.grid(row=len(value_vars) + 2, column=0, columnspan=2, sticky="w", pady=(6, 4))

    controls = tk.Frame(root, padx=14, pady=8)
    controls.grid(row=1, column=0, sticky="ew")
    label_entry = tk.Entry(frame)
    label_entry.insert(0, "TrendRail Agent")
    label_entry.grid(row=len(value_vars) + 1, column=0, columnspan=2, sticky="ew", pady=(6, 0))

    buttons: dict[str, tk.Button] = {}

    def _run_async(action) -> None:
        def _target() -> None:
            try:
                action()
            except Exception as exc:  # noqa: BLE001 - surface local failures, not secrets
                runner._set_error(f"{type(exc).__name__}")  # noqa: SLF001 - local UI only
                root.after(0, lambda: messagebox.showerror("TrendRail Agent", "Action failed"))

        threading.Thread(target=_target, daemon=True).start()

    def _pair() -> None:
        _run_async(lambda: runner.pair(label_entry.get().strip() or "TrendRail Agent"))

    def _connect() -> None:
        _run_async(runner.reconnect)

    def _pause() -> None:
        if runner.snapshot().paused:
            _run_async(lambda: runner.resume())
        else:
            _run_async(lambda: runner.pause())

    def _stop() -> None:
        runner.stop_current()

    actions = {
        "pair": _pair,
        "connect": _connect,
        "pause": _pause,
        "stop": _stop,
        "exit": None,
    }
    labels = {
        "pair": "Pair",
        "connect": "Connect / Reconnect",
        "pause": "Pause",
        "stop": "Stop current job",
        "exit": "Exit",
    }
    for column, key in enumerate(BUTTON_KEYS):
        button = tk.Button(controls, text=labels[key], width=15, command=actions[key])
        button.grid(row=0, column=column, padx=3)
        buttons[key] = button

    # Placeholder values are replaced on the first poll tick.
    for name in value_vars:
        value_vars[name].set("…")

    def _refresh() -> None:
        snapshot = runner.snapshot()
        model = build_control_model(snapshot)
        subtitle.set(model.subtitle)
        for name, value in model.status_rows:
            if name in value_vars:
                value_vars[name].set(value)
        for key in BUTTON_KEYS:
            enabled = model.buttons.get(key, False)
            state_value = "normal" if enabled else "disabled"
            try:
                buttons[key].configure(state=state_value)
            except Exception:  # noqa: BLE001 - a destroyed widget ends the loop below
                return
        buttons["pause"].configure(text=model.pause_label)
        try:
            prompt = prompts.get_nowait()
        except queue.Empty:
            prompt = None
        if prompt is not None:
            code_var.set(f"Enter code {prompt.code} at {prompt.verification_url}")
        root.after(500, _refresh)

    def _exit() -> None:
        runner.request_stop()
        root.destroy()

    buttons["exit"].configure(command=_exit)

    def _start_agent() -> None:
        threading.Thread(target=runner.run_forever, name="agent-runner", daemon=True).start()

    _start_agent()
    _refresh()
    try:
        root.mainloop()
    finally:
        runner.request_stop()


def model_rows_placeholder() -> dict:
    """Initial row names shown before the first snapshot poll."""
    return {
        "Device": "",
        "Workspace": "",
        "Server": "",
        "Source readiness": "",
        "Current job": "",
        "Last error": "",
        "Completion retry pending": "",
        "Agent version": "",
    }
