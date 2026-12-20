# Privacy

Prompt Sharpener does not collect or send any personal data.

- The plugin is a skill that tells Claude how to rewrite prompts and check facts, plus
  one small hook that prints a text file that ships with the plugin each time you send
  a message. It sends nothing anywhere, and the plugin makes no network requests.
- The plugin counts nothing and keeps no record of your rewrites.
- In Claude Code, the plugin's mod keeps one setting on your computer, in Claude Code's
  plugin storage: whether the sharpener is on. It never leaves your computer. In Claude
  Code Projects, `/sharpener-off` has Claude save the line "Prompt Sharpener: off" in
  project memory, which Anthropic keeps with the project, and `/sharpener-on` deletes it.
- The plugin has no server, no analytics and no telemetry.
- When Claude checks a fact, it uses the search or fetch tools already in your session,
  under your session's own permissions. The plugin adds no tools of its own.

Questions: open an issue on this plugin's GitHub repository.
