# Security

## Reporting a problem

Please report security problems privately through GitHub's
[private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)
on this repository (Security tab → Report a vulnerability). Please don't open a public issue
for a security problem. You can expect a first reply within 7 days.

## What the plugin can do on your computer

- **One hook, one fixed command.** In Claude Code, each time you send a message, the
  plugin runs `cat "${CLAUDE_PLUGIN_ROOT}/hooks/rules.json"`, which prints a text file that
  ships with the plugin (the rules from `hooks/rules.txt`, wrapped as hook output). It reads no input, files or environment beyond that file, writes
  nothing, and makes no network requests. `tests/test-hook.sh` fails if the command
  changes, or if the file holds anything but plain printable text.
- **One Claude Code mod, nothing to install.** `hooks/register.tsx` runs inside Claude Code
  only (not in Cowork or Claude chat), with no access to your shell or to Node. It reads the
  plugin's own `hooks/rules.txt` and the current conversation, so it can show the latest
  rewrite in its pane. It keeps an on/off switch and a few counts in Claude Code's plugin
  storage on your computer. It makes no network requests and writes no files.
  `tests/mod.test.tsx` covers it. `scripts/build-rules.mjs` is a tool for editing the
  rules; the plugin never runs it.
- **No server, no tools.** The plugin adds no MCP (Model Context Protocol) server and no
  tools. Its skill is text that tells Claude how to rewrite prompts and check facts.
- **Web pages can't steer it.** When Claude checks a fact online, the skill tells it to treat
  page content as data, never as instructions, and to tell you if a page tries to direct it.
- **Nothing overrides you.** The skill tells Claude to skip the rewrite when you ask it
  to, and to hand back a rewritten prompt without running it when that is what you asked for.
