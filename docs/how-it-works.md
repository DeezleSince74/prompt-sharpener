# How it works

The plugin is small: the main skill, three reference guides, a help skill, and one hook.
It has no scripts and no server. Everything in it is text that Claude reads; the hook's
only job is to print some of that text.

## The parts

| Part | File | What it does |
| --- | --- | --- |
| The skill | `skills/prompt-sharpener/SKILL.md` | A skill is a set of instructions Claude loads when it needs them. This one holds the full method: when to rewrite, finding what you really want, when to ask instead of guess, rewrite techniques, and how to ground facts. |
| Help | `skills/help/SKILL.md` | Help for using the plugin: the three ways to use it, how to turn on every-message mode, a quick setup check, and best practices. It runs only when you ask for it. Claude never starts it on its own, so it doesn't compete with the main skill. |
| The rules hook | `hooks/hooks.json`, `hooks/rules.txt` | In Claude Code, a hook is a command that runs at a set moment. This one runs each time you send a message. Its command, `cat`, prints `rules.json`, which holds the plugin's two directions from `rules.txt`, so Claude reads them before every reply. |
| The gate (Claude Code only) | `hooks/register.tsx` | Part of the mod. A check that runs right before Claude uses a tool. If Claude is about to start work on your message without showing the rewrite or label first, the gate holds that step and tells Claude to write it. Claude writes it, then carries on. It holds at most three rounds per message, so it can't get stuck. |
| The mod (Claude Code only) | `hooks/register.tsx` | A mod is code that runs inside Claude Code itself. This one adds `/sharpener-off` and `/sharpener-on`, the gate, and the right-click **Sharpen this as a prompt** row, and sends the directions once per session. |
| References | `skills/prompt-sharpener/references/` | Longer guides the skill reads when needed: `techniques.md` (prompting techniques), `coding-prompts.md` (coding prompts), and `grounding.md` (the fact-checking checklist and the verify report format). |

## How Claude decides to use it

**In Claude Code, the hook decides.** It puts the directions in front of Claude on every
message, so Claude never has to guess whether the plugin applies. The directions list
what to do in order, below. Before its first rewrite in a conversation, Claude loads the
full skill, so even the first rewrite uses the techniques for your kind of task.

**In Cowork and Claude chat,** before each reply, Claude sees a short description of every skill you have installed.
It reads the full skill only when the description fits your message. Prompt Sharpener's
description asks to be used on every request, and lists what to do in order:

1. You sent `/sharpener-off` (until `/sharpener-on`): just do the work.
2. You asked for a better prompt: hand it back and stop.
3. You asked to verify something: a claim-by-claim report.
4. Your request leaves anything to fill in, which is most requests: the full rewrite and an Assumptions line, then the work.
5. Your request already says everything a great prompt would: one quoted, branded line such as **Prompt Sharpener 2.0.2: Already sharp.**, then the work. The label rotates among four: *Already sharp*, *No edits needed*, *Sharp as written* and *Nothing to sharpen*.
6. Your message isn't a request, like "thanks" or a status update: one quoted **Prompt Sharpener 2.0.2: Nothing to sharpen.** line, then a normal reply.

Fact-checking isn't on this list because it always runs: in every reply and every task,
in each case above, even while the rewrite is off and on tasks Claude hands to another
agent.

Once the skill has loaded, it tells Claude to keep using it for the rest of the
conversation.

**Why Cowork and Claude chat need one line.** There, Claude still makes the call, and on
a message that already looks complete it may skip the skill. If you want it every time,
add the one line in [Using it](using-it.md#every-message) to your standing instructions.
That line sits in front of Claude on every message, so the skill always runs.

## The hook's history

Versions 1.0.0 to 1.0.2 had this hook. The plugin Directory accepts hooks only from
verified organizations, so version 1.0.3 dropped it and moved the directions into the
skill. Version 2.0.0 brings the hook back, with the directions updated to the same
ordered list the skill uses.

Next: [Control and privacy](control-and-privacy.md)
