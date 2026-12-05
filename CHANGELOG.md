# Changelog

## 1.1.0 — unreleased

- The hook is back. In Claude Code, each time you send a message, it prints
  `hooks/rules.txt`, so the rewrite and quiet fact-checks happen on every message without
  depending on Claude choosing the skill. It's the same one command as before, `cat`,
  which works in Bash and in Windows PowerShell.
- The hook's directions now follow the skill's ordered list: stop when asked, hand back a
  better prompt, verify, full rewrite, one-line rewrite, or a normal reply to "thanks".
- `tests/test-hook.sh` is back. It checks the exact command, that the file is plain text
  under Claude Code's 10,000-character limit for hook output, and that the directions
  cover every case.
- The every-message line is now for Cowork and Claude chat only. In Claude Code you can
  delete it; leaving it in does no harm.
- `/prompt-sharpener:help` checks whether the hook ran.
- A cleaner look. The rewrite now sits under a bold **Sharpened prompt** label in a code
  block with a copy button, and the guesses follow on one bold **Assumptions** line,
  separated by dots. A clear request gets one quoted **Taking this as:** line.
- The rewrite takes its shape from the kind of request, using the skill's technique for
  it: plain sentences for writing, and short labeled lines only when the technique has
  parts, like Expected, Actual and Done when for a bug, or a plan and a stop point for
  multi-step work. There's no fixed set of labels.
- No length limit on the rewritten prompt. Short requests are usually short on purpose, so
  the rewrite fills every gap at whatever length the best prompt needs, and cuts only
  lines that wouldn't change the result.
- The full rewrite is now the default. The one-line **Taking this as:** form is only for
  requests that already say everything a great prompt would, so short requests and
  follow-up questions get their gaps filled.
- Needs a verified organization to be listed in the plugin Directory, which accepts
  hooks only from verified organizations.

## 1.0.3 — 2026-11-06

- No more hook. The plugin Directory now accepts hooks and scripts only from verified
  organizations, so the plugin is now one skill and its guides, with nothing that runs
  commands. The hook, `hooks/rules.txt` and `tests/test-hook.sh` are gone.
- The skill's description now asks Claude to use it on every request and lists what to
  do in priority order: stop when asked, hand back a better prompt, verify, full rewrite,
  one-line rewrite, or a normal reply. Once loaded, it keeps going for the rest of the
  conversation.
- To have it run on every message, add one line to your standing instructions
  (`CLAUDE.md`, Cowork's global instructions, or your chat preferences). The README and
  guides show the line and where it goes.
- New help command: `/prompt-sharpener:help` (or "Prompt Sharpener help" in Cowork and
  Claude chat) gives tips, the every-message setup, a quick setup check and best
  practices. It runs only when you ask. The main skill mentions it only when you ask how
  the plugin works, ask to stop the rewrite, or seem confused by it.

## 1.0.2 — 2026-10-24

- Works better in Claude chat, which doesn't run plugin hooks. The skill now loads for any
  short or vague request, not just when you ask for a better prompt. When it loads that
  way, it shows the rewrite and then does the work, as the hook does.
- The README and guides now say where it runs on every message (Claude Code and Cowork)
  and where it runs when needed (Claude chat).

## 1.0.1 — 2026-10-21

- The hook now works on Windows without Git for Windows. Its directions moved into a plain
  text file, `hooks/rules.txt`, and the hook prints it with `cat`, which runs in Bash and in
  Windows PowerShell alike. The words are unchanged.

## 1.0.0 — 2026-10-17

- First release. Merges two skills that were used together: a prompt sharpener (rewrite
  each request and show it first) and a fact-grounding skill (check outside facts before
  stating them), now one skill with quiet grounding built in and a "verify this" mode.
