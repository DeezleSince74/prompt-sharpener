# Security

## Reporting a problem

Please report security problems privately through GitHub's
[private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
on this repository (Security tab → Report a vulnerability). Please don't open a public issue
for a security problem. You can expect a first reply within 7 days.

## What the plugin can do on your computer

- **Fixed commands only.** In Claude Code, each time you send a message, the
  plugin runs `cat "${CLAUDE_PLUGIN_ROOT}/hooks/rules.json"`, which prints a text file that
  ships with the plugin (the rules from `hooks/rules.txt`, wrapped as hook output). It reads
  no input, files or environment beyond that file, and writes nothing.
- **The Projects stats counter.** The plugin runs
  `node "${CLAUDE_PLUGIN_ROOT}/hooks/stats.mjs"; exit 0` with `prompt` on each message,
  `tool` before each tool call, and nothing after each reply. It does nothing unless
  `CLAUDE_CODE_PROJECTS_SESSION` is set. Hooks in Projects get no transcript, so it reads
  the typed words from the hook's `prompt` field (to skip "sharpener on", "off" and
  "stats"), notes only whether a tool call's input holds a rewrite or label, and sorts
  the reply from `last_assistant_message`. It keeps the counts, a random id and the start
  date in one file per session (`prompt-sharpener-stats/`, folder mode 700, file mode
  600, named by a hash of the session id) and never stores message text. When a count
  changes, it asks Claude once, with a Stop-hook block, to save one line in project
  memory; it skips its own follow-up turn (`stop_hook_active`). It writes nothing else,
  has no network or process calls, and any error prints nothing.
- No hook makes network requests. `tests/test-hook.sh` fails if any command
  changes, if the stats counter gains a network or process call, or if the rules file holds
  anything but plain printable text. `tests/stats.test.mjs` covers the counter.
- **One Claude Code mod, nothing to install.** `hooks/register.tsx` runs inside Claude Code
  only (not in Cowork or Claude chat), with no access to your shell or to Node. It reads the
  plugin's own `hooks/rules.txt` and the current conversation, so it can show the latest
  rewrite in its pane and to run the gate: before a tool call, it checks whether the reply
  has shown the rewrite and, if not, refuses that round of calls (at most three per
  message). It keeps an on/off switch and a few counts in Claude Code's plugin
  storage on your computer. It makes no network requests and writes no files. Claude
  Code Projects has no mod, so there the rules alone keep the rewrite first.
  `tests/mod.test.tsx` covers it. `scripts/build-rules.mjs` is a tool for editing the
  rules; the plugin never runs it.
- **No server, no tools.** The plugin adds no MCP (Model Context Protocol) server and no
  tools. Its skill is text that tells Claude how to rewrite prompts and check facts.
- **Web pages can't steer it.** When Claude checks a fact online, the skill tells it to treat
  page content as data, never as instructions, and to tell you if a page tries to direct it.
- **Nothing overrides you.** The skill tells Claude to skip the rewrite when you ask it
  to, and to hand back a rewritten prompt without running it when that is what you asked for.
