#!/usr/bin/env python3
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

BASE = Path("/home/knight/llm")
TASKS_FILE = BASE / "microtasks.json"
LOG_FILE = BASE / "microtasks.log"
API_URL = "http://127.0.0.1:8081/v1/chat/completions"
MODEL_ID = "/home/knight/llm/models/Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-Q4_K_M.gguf"

TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "run_command",
            "description": "Run a shell command in task working directory.",
            "parameters": {
                "type": "object",
                "properties": {"command": {"type": "string"}},
                "required": ["command"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "read_file",
            "description": "Read a file (first 150 lines).",
            "parameters": {
                "type": "object",
                "properties": {"path": {"type": "string"}},
                "required": ["path"],
            },
        },
    },
]


def is_server_ready() -> bool:
    try:
        with urllib.request.urlopen("http://127.0.0.1:8081/v1/models", timeout=1.5) as r:
            return r.status == 200
    except Exception:
        return False


def chat(messages):
    body = json.dumps({
        "model": MODEL_ID,
        "messages": messages,
        "tools": TOOLS,
        "cache_prompt": True,
        "chat_template_kwargs": {"enable_thinking": False},
        "temperature": 0.4,
        "top_k": 20,
        "presence_penalty": 1.5,
        "max_tokens": 512,
    }).encode("utf8")
    req = urllib.request.Request(API_URL, data=body, headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf8"))


def exec_tool(name: str, args: dict, cwd: str) -> str:
    if name == "run_command":
        res = subprocess.run(
            args.get("command", ""),
            shell=True, cwd=cwd, text=True, capture_output=True, timeout=30
        )
        out = (res.stdout + ("\n" + res.stderr if res.stderr else "")).strip()
        return f"Exit {res.returncode}:\n{out[:3000]}"
    if name == "read_file":
        p = Path(args.get("path", ""))
        if not p.is_absolute():
            p = Path(cwd) / p
        if not p.exists():
            return f"File not found: {p}"
        lines = p.read_text(encoding="utf8", errors="replace").splitlines()[:150]
        return "\n".join(lines)[:4000]
    return f"Unknown tool: {name}"


def notify(title: str, body: str) -> None:
    try:
        subprocess.run(["notify-send", "-a", "Local AI Microtask", "-t", "4000", title, body[:240]], check=False)
    except Exception:
        pass


def default_workspace_cwd() -> str:
    ctx = BASE / "ide-context.json"
    if ctx.is_file():
        try:
            data = json.loads(ctx.read_text(encoding="utf8"))
            root = data.get("primaryRoot") or ""
            if root and Path(root).is_dir():
                return root
        except Exception:
            pass
    return str(Path.home())


def run_task(task: dict) -> str:
    cwd = task.get("cwd") or default_workspace_cwd()
    messages = [
        {"role": "system", "content": f"You are a concise background microtask agent. Working dir: {cwd}. Use tools if needed, then give a 1-2 line summary."},
        {"role": "user", "content": task["prompt"]},
    ]
    final = ""
    for _ in range(5):
        resp = chat(messages)
        msg = resp["choices"][0]["message"]
        messages.append(msg)
        tcs = msg.get("tool_calls") or []
        if not tcs:
            final = (msg.get("content") or "").strip()
            break
        for tc in tcs:
            fn = tc["function"]["name"]
            args = json.loads(tc["function"].get("arguments") or "{}")
            out = exec_tool(fn, args, cwd)
            messages.append({"role": "tool", "tool_call_id": tc["id"], "content": out})
    return final or "(no output)"


def main() -> int:
    if not is_server_ready():
        print("qwen-llm.service is OFF; skipping microtasks.")
        return 0
    if not TASKS_FILE.exists():
        return 0
    data = json.loads(TASKS_FILE.read_text(encoding="utf8"))
    enabled = [t for t in data.get("tasks", []) if t.get("enabled")]
    if not enabled:
        print("No enabled microtasks.")
        return 0

    lines = []
    for t in enabled:
        ts = time.strftime("%Y-%m-%d %H:%M:%S")
        try:
            out = run_task(t)
            line = f"[{ts}] {t['name']}: {out}"
            notify(f"Local AI: {t['name']}", out)
        except Exception as e:
            line = f"[{ts}] {t['name']} ERROR: {e}"
        print(line)
        lines.append(line)

    with open(LOG_FILE, "a", encoding="utf8") as f:
        f.write("\n".join(lines) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
