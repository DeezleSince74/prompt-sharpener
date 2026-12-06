# Troubleshooting and FAQ

## Troubleshooting

Start with `/prompt-sharpener:help` (or ask for "Prompt Sharpener help" in Cowork or
Claude chat). Its setup check covers the most common causes below.

### I installed it, but replies don't start with a rewrite

- In Claude Code, run `/prompt-sharpener:help` and look at the hook check. If the hook
  didn't run, start a new session. If your organization allows only its own hooks, the
  hook can't run; add the one line in [Using it](using-it.md#every-message) instead.
- In Cowork or Claude chat, on a message that already looks complete, Claude may skip
  it. Start with "Sharpen this first:" to be sure, or add the one line in
  [Using it](using-it.md#every-message) to have it run on every message.
- Start a new session. Running sessions keep the plugins they started with.
- Run `/plugin` and check that Prompt Sharpener is enabled.
- Check that you didn't ask Claude to stop the rewrite earlier in this conversation.

### In a Claude Code Project, there's no side pane or `/sharpener` command

That's expected: Projects doesn't show plugin panes or commands. The rewrite still
works. For an on/off switch and counts, see
[Using it](using-it.md#where-it-runs).

### A tool call says "Prompt Sharpener: not yet"

That's the gate doing its job (Claude Code only). Claude started working on your message before showing
the rewrite, so the gate held that step and asked Claude to write the rewrite first.
Claude then carries on by itself. It holds at most three rounds per message. If you'd
rather not see rewrites in this conversation, ask Claude to stop showing them, or run
`/sharpener-off`; the gate stands down too.

### I asked for a better prompt, and Claude ran it instead

Say it plainly, like "Improve this prompt, don't run it: …". The words "improve this
prompt" or "just rewrite it" tell Claude to hand the prompt back and stop.

### Facts are marked unverified a lot

Your session probably has no web search or fetch tool. Turn one on, and Claude can check
facts instead of flagging them.

### The rewrite feels like too much for quick questions

For a short request, the rewrite is a single quoted line, such as **Prompt Sharpener: Already sharp.** If you'd rather
not see it at all for a while, ask Claude to stop showing it for this conversation.

### Another plugin also asks for a rewrite

Use one prompt-rewriting plugin at a time. Two will both ask for a rewrite block, and
you'll see two.

## FAQ

**Does it slow Claude down?**
Barely. Loading the skill takes a moment the first time in a conversation. The
rewrite adds a few lines to the start of each reply. Fact-checks take time only when a
reply depends on an outside fact.

**Does it change what Claude does, or only how the reply starts?**
Both, a little. Claude works from the rewritten prompt instead of your original words,
so the result matches the rewrite you can see.

**Can I use it with my own `CLAUDE.md` rules?**
Yes. The plugin never overrides what you or your organization tell Claude.

**Does it work in the desktop app, Cowork and editor extensions?**
Yes. Its skill works anywhere Claude runs plugin skills: Claude Code (the terminal, the
desktop app's Code tab and the editor extensions), Cowork, and Claude chat. The hook,
which makes it run on every message, runs in Claude Code.

**Where do I report a bug?**
Open an issue at
[github.com/DeezleSince74/prompt-sharpener/issues](https://github.com/DeezleSince74/prompt-sharpener/issues).
For a security problem, use the **Security** tab instead.
