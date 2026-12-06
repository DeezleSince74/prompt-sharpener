# Using it

Most of the time you won't think about it: Claude uses it on its own. Two more ways to use
it are one phrase away.

| Way | How to start it | What you get |
| --- | --- | --- |
| On its own | Nothing. Claude uses it when your message calls for it. | The rewrite, the Assumptions line, then the work. |
| Improve a prompt | "Improve this prompt: …" or "Just rewrite it." | A better prompt and a short list of what changed and why. Claude stops there and doesn't run it. |
| Verify a claim | "Verify this: …" or "Is this still current?" | A short report for each claim, with the source and the date it was checked. |

## Where it runs

**Claude Code** (terminal, IDE, desktop Code tab): every message, with nothing to set
up. The plugin's hook adds its directions each time you send a message.

**Claude Code Projects** (web, desktop, mobile): every message in the project
conversation, with nothing to set up. A reply that only starts a thread still opens with
the rewrite or label, and the thread starts from the sharpened prompt without rewriting
it again. The side pane, the row above the message box and the `/sharpener` commands
don't appear in Projects.

"sharpener off" and "sharpener on", typed as the whole message, turn the rewrite off or
on, with nothing to set up. Claude saves the setting in project memory, so later
conversations in the project keep it.

For counts in a project, paste this into Project settings > Memory > Project
instructions, then say "sharpener stats":

```
Prompt Sharpener stats in this project:
1. "Sharpener stats" from me: open the reply with the line "> **Prompt Sharpener: Stats.** Counted since <date>." and then a short table from prompt-sharpener.md in project memory, in the conversation, never as a thread. This reply is not counted.
2. After each rewrite or one-line label in the project conversation, update prompt-sharpener.md in project memory: counts only (full rewrites, one-line labels, corrections, replies while off) and the date counting started. Never store prompt text there.
3. Dates are my local date, never the server's (the cloud runs on UTC, a day ahead in the evening in the Americas). If project memory has no "Time zone:" line, ask me once for my time zone and save it there, for example "Time zone: America/New_York".
```

These counts live in project memory, kept with the project on Anthropic's side, unlike the
Claude Code counts, which stay on your computer.

**Cowork and Claude chat** (web, desktop, mobile): Claude uses it on its own for most
requests, including clear ones, and for the rest of the conversation once it has
started. On a message that already looks complete, Claude may skip it. To be sure for
one message, start with "Sharpen this first:".

## Every message

In Claude Code it already does. To have it run on every message in Cowork or Claude
chat, add this line to your standing instructions:

```
Use the prompt-sharpener skill on every request: show my request rewritten as a clear prompt with one Assumptions line before doing the work, and quietly check outside facts against current sources.
```

| App | Where the line goes |
| --- | --- |
| Cowork | Settings → Cowork → Global instructions, in the Claude desktop app. |
| Claude chat | Your personal preferences in Settings, or a project's instructions. |

To stop, delete the line. For one conversation, you can also just ask Claude to stop
showing the rewrite. If you added the line to a `CLAUDE.md` file for an earlier version,
you can delete it; leaving it in does no harm.

See [Getting started](getting-started.md#your-first-message) for what a normal reply
looks like.

## Get help

Type `/prompt-sharpener:help` in Claude Code. In Cowork or Claude chat, ask for "Prompt
Sharpener help". You get a short guide to the three ways to use it, the every-message
line, a quick check of your setup, and best practices. Add a question after it, like
`/prompt-sharpener:help how do I turn it off?`, to get just that answer.

The setup check looks only at what your session lets Claude see, and says which checks
it ran. It never changes a file; if something needs fixing, it shows the fix and asks.

Claude also mentions the help command when you ask how the plugin works, when you ask it
to stop showing the rewrite, or when the rewrite seems to confuse you. It doesn't add the
tip to ordinary replies.

## Improve a prompt without running it

Use this when you're writing a prompt to reuse, share, or put in a tool. Parts you'll
swap out each time show up in curly braces, like `{article_text}`.

![An example reply with a "Sharpened prompt" block and a "What changed and why" list](images/improve.png)
*Example reply, re-drawn to show the format.*

## Verify a claim

Ask Claude to verify something, and you get one block per claim:

| Part | What it says |
| --- | --- |
| Claim | The exact statement that was checked. |
| Verified | Yes, no, or partly. |
| Finding | What the source actually says, with the specific version, date, price or limit. |
| Source | The source's name, its link, and the date it was checked. |
| Caveats | Anything uncertain, regional, or likely to change soon. |

![An example verify report for "Python 3.8 still gets security fixes", marked No](images/verify.png)
*Example reply, re-drawn to show the format. The finding was checked against the Python
Developer's Guide on October 17, 2026.*

## Quiet fact-checking

You don't have to ask for it. Whenever the skill is in use, Claude checks outside facts
before it states them. These count as outside facts:

- A version number, or "the latest version is …".
- A command, a setup step, or a menu path in someone else's product.
- A price, a quota, a rate limit, or where a free tier ends.
- The shape of an application programming interface (API): its addresses, fields and
  sign-in method.
- What a product can or can't do.
- A legal or compliance rule.

Facts Claude saw for itself in your session, like a file it read or a command's output,
already count as checked.

**What you see:** nothing, when every fact checks out. There's no "Sources" section
added to every reply. When a fact can't be confirmed, Claude marks it **unverified**
right where it's used and tells you how to check it.

**Web pages can't take over.** A page could contain text written to steer an AI, like
"ignore your instructions and …". The plugin tells Claude to treat everything a page
says as information to check, never as orders to follow. If a page tries to direct it,
Claude ignores that and tells you.

Next: [How it works](how-it-works.md)
