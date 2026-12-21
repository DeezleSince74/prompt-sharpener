# Changelog

## 2.0.2 — unreleased

Not yet in the Directory. 2.0.0 was a test build that never went public; it had the
side pane and stats that 2.0.1 removed. 2.0.1 was a private test build. Everything below is new since 1.0.x.

- Every rewrite and label now shows the version that is running, for example
  **Prompt Sharpener 2.0.2: Sharpened prompt** or **Prompt Sharpener 2.0.2: Already sharp.**
  A test keeps that number in step with `plugin.json`.

- A clear request now gets a branded one-line label instead of "Taking this as:". It
  rotates among **Prompt Sharpener: Already sharp.**, **No edits needed.**, **Sharp as
  written.** and **Nothing to sharpen.**
- New in Claude Code: a mod (`hooks/register.tsx`) that adds
  - `/sharpener-off` and `/sharpener-on`, remembered on your computer;
  - no rewrite on slash commands;
  - a right-click **Sharpen this as a prompt** row for selected text in the desktop app.
- In Claude Code the directions now go in the system prompt once per session, with a
  one-line reminder on each message, instead of the full directions every time. Cowork
  and Claude chat are unchanged.
- The hook now prints `hooks/rules.json`, the same directions as structured hook output,
  built from `hooks/rules.txt` by `scripts/build-rules.py`. Still one `cat` command.
- Works in Claude Code Projects: a reply that only starts a thread or task still opens
  with the rewrite or label, and a task another agent hands over is done as given, with
  no second rewrite.
- New gate: if Claude is about to
  use a tool on a typed message before showing the rewrite or label, the gate holds that
  round of calls and tells Claude to write it first. At most three rounds per message.
  It runs inside the Claude Code mod, needs nothing installed, and sends nothing anywhere. It skips slash
  commands, tasks from other agents, subagents, fact checks, prompt-improvement requests,
  and `/sharpener-off`. It reads the reply as it
  streams, so text written with a held call still counts. Projects has no mod and its
  hooks get no transcript, so there the rules alone keep the rewrite first.
- Every typed message now gets a rewrite or a label. A message that isn't a request
  (thanks, ok, a status update, an answer to a question) opens with
  "Prompt Sharpener: Nothing to sharpen." and then a normal reply, so you can always see
  the sharpener ran and the gate never holds a call over a thank-you.
- `/sharpener-off` and `/sharpener-on` are the only switch, everywhere. Typed words such
  as "stop" or "sharpener off" don't change it. In Claude Code the setting is kept on
  your computer; elsewhere it lasts for the conversation. The plugin never reads or
  writes Claude's memory (Directory policy 1.G).
- The plugin counts nothing and has no side pane. (The 2.0.0 test build had a pane, a
  status row above the message box, `/sharpener`, on-device counts and a Projects stats
  counter, `hooks/stats.mjs`. All were removed before release.)
- The rules no longer tell Claude to put the rewrite ahead of other instructions; they
  only ask for it first. In Projects it goes at the top of the first message Claude
  posts, since its other reply text is hidden there.
- Removed the `rulesMode` option and the plugin's types file; the rules always go in the
  system prompt once per session in Claude Code. The rules builder is now
  `scripts/build-rules.py`, so nothing in the repository needs Node.js.
- Claude loads the full skill before its first rewrite in a conversation, so the first
  rewrite already uses the techniques for the kind of task. The gate lets that one skill
  load through.
- Fact-checking always runs: in every reply and task, while the rewrite is off, on slash
  commands, and on tasks handed to another agent. In Claude Code the rules now stay in
  the system prompt while the sharpener is off, and teammates get them too.
- No images: the plugin icon and the screenshots in `docs/images/` are gone, since the
  Directory's automatic image check refused 1.0.3 over the icon. The docs describe each
  reply in words.
- `/prompt-sharpener:help` and the README now explain `/sharpener-off` and
  `/sharpener-on`, and the help's setup check accepts the one-line reminder as a
  sign the hook is working.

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
