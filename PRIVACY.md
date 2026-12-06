# Privacy

Prompt Sharpener does not collect or send any personal data.

- The plugin is a skill that tells Claude how to rewrite prompts and check facts, plus
  small hooks. The first prints a text file that ships with the plugin
  each time you send a message. It sends nothing anywhere, and the plugin makes no
  network requests.
- In Claude Code Projects only, a small Node.js script sorts each reply as a full
  rewrite, a one-line label or a reply without a rewrite, and asks Claude to save one
  line (those counts and a conversation id) in `prompt-sharpener.md` in project memory,
  which Anthropic keeps with the project. While the conversation runs it keeps the
  counts in one owner-only file in the temp folder of the project's sandbox. It never
  stores what you typed or what Claude wrote.
  "sharpener stats" shows the totals. Outside Projects it does nothing.
- In Claude Code, the plugin's mod shows your latest rewrites in a side pane. It keeps
  those for the current session only. On your computer, in Claude Code's plugin storage,
  it keeps whether the sharpener is on and a few counts (rewrites, one-line rewrites,
  replies while off, corrections). The pane shows the counts, and **Clear counts** erases
  them. None of it leaves your computer.
- The plugin has no server, no analytics and no telemetry.
- When Claude checks a fact, it uses the search or fetch tools already in your session,
  under your session's own permissions. The plugin adds no tools of its own.

Questions: open an issue on this plugin's GitHub repository.
