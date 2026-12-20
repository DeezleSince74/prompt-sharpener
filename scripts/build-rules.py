#!/usr/bin/env python3
"""Builds hooks/rules.json from hooks/rules.txt. Edit rules.txt, then run:
    python3 scripts/build-rules.py
The hook prints rules.json (structured hook output), so the Claude Code mod
can swap the rules for a one-line reminder; every other app reads it as is.
The plugin never runs this script; it is a tool for editing the rules."""
import json
from pathlib import Path

root = Path(__file__).resolve().parent.parent
rules = (root / "hooks" / "rules.txt").read_text(encoding="utf-8").rstrip()
output = {"hookSpecificOutput": {"hookEventName": "UserPromptSubmit", "additionalContext": rules}}
(root / "hooks" / "rules.json").write_text(json.dumps(output, separators=(",", ":")) + "\n", encoding="utf-8")
print("wrote hooks/rules.json")
