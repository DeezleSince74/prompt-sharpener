# Prompt Sharpener

A free plugin for Claude Code, Cowork and Claude chat that does two things to your requests.
It's a skill, its guides, and one small hook that prints a text file. No scripts, no
server, and it collects nothing. You can read the whole thing in a few minutes.

In Claude Code the hook makes it run on every message. In Cowork and Claude chat, Claude
uses it on its own for most requests, and one line in your instructions makes it run on
every message (see [Where it runs](#where-it-runs)).

1. **It rewrites your request into a clear prompt, and shows you that first.** Before
   Claude starts any work, the reply opens with your request rewritten as a complete
   prompt under a bold **Sharpened prompt** label, followed by one **Assumptions** line. That line lists what Claude
   guessed, such as the audience, format or scope. If a guess is wrong, you can see it right
   away and correct it, instead of finding out at the end. Then Claude does the
   rewritten task in the same reply.
2. **It checks outside facts quietly.** Before Claude states a fact that lives outside
   your conversation, such as a version number, a price, a command, a limit, an
   application programming interface (API) shape or a rule, it checks it against a current,
   official source. You don't see the checks. You only hear about a fact when it
   couldn't be confirmed: Claude marks it "unverified" where it's used and tells you
   how to check it yourself.

Full guides with pictures are in [docs/](docs/README.md): getting started, the three ways
to use it, how it works, control and privacy, and troubleshooting.

## Example

You type:

```
write a blog post about dogs
```

The reply starts with:

**Sharpened prompt**
```text
Write an engaging, beginner-friendly blog post (700–900 words) for first-time
dog owners: choosing a breed that fits your life, what the first month involves,
and the ongoing time and cost. Warm, practical tone; 3–4 sections with subheadings.
```
**Assumptions** · first-time owners as the audience · a practical how-to angle · about 800 words

Then the finished post follows. A clear request gets one line instead:

> **Prompt Sharpener: Already sharp.** Renaming `utils.js` to `helpers.js` and updating every import.

The label rotates among *Already sharp*, *No edits needed*, *Sharp as written* and
*Nothing to sharpen*, so you always know it's Prompt Sharpener talking.

## Example prompts

- `plan a 3-day trip to Lisbon` — the reply opens with a fuller prompt (budget, pace,
  interests guessed and listed under Assumptions), then the plan.
- `Improve this prompt: summarize this article` — you get a better prompt and what
  changed, and Claude stops there.
- `Verify this: Python 3.8 still gets security fixes` — you get a claim-by-claim report
  with the source and the date checked.

## Other ways to use it

- **Improve a prompt without running it:** "Improve this prompt: …" or "Just rewrite
  it." You get the better prompt and a short list of what changed and why, and Claude
  stops there.
- **Fact-check something on purpose:** "Verify this: …" or "Is this still current?"
  You get a short report for each claim: verified or not, what the source says, the
  link, and the date checked.
- **Turn the rewrite off for one conversation:** ask Claude to stop showing the
  rewrite. Fact-checking keeps running.
- **Use the side pane (Claude Code):** the **Prompt Sharpener** pane opens by itself
  when a session starts. It shows the latest rewrite with a Copy button, and each guess
  as a button you press to correct it. Closed it? Click the "Sharpener: …" row just
  above the message box, or type `/sharpener`.
- **Pause the rewrites (Claude Code):** `/sharpener-off` stops them on this computer,
  even in new sessions, and `/sharpener-on` turns them back on. Fact-checking keeps
  running either way.
- **Sharpen any text (Claude desktop app):** select text, right-click, and pick
  **Sharpen this as a prompt**.
- **Get help:** type `/prompt-sharpener:help` in Claude Code, or ask for "Prompt
  Sharpener help" in Cowork or Claude chat. You get tips, the every-message setup, a
  quick check of your setup, and best practices.
- **Turn it off everywhere:** disable Prompt Sharpener with `/plugin`. Turn it back on
  the same way.

## Where it runs

**Claude Code** (terminal, IDE, desktop Code tab): every message. The plugin's hook puts
its two directions in front of Claude each time you send a message, so there's nothing to
set up.

**Claude Code Projects** (web, desktop, mobile): every message in the project
conversation, and threads start from the sharpened prompt without rewriting it again.
Type "sharpener off" or "sharpener on" to switch it, with nothing to set up. The side
pane and `/sharpener` commands don't appear there; for counts, paste the short block from
`/prompt-sharpener:help` into your project instructions.

**Cowork and Claude chat** (web, desktop, mobile): Claude uses it on its own for most
requests, and keeps using it for the rest of a conversation once it starts. On a message
that already looks complete, Claude may skip it. To be sure for one message, start with
"Sharpen this first:".

**To run it on every message in Cowork or Claude chat**, add this line to your standing
instructions:

```
Use the prompt-sharpener skill on every request: show my request rewritten as a clear prompt with one Assumptions line before doing the work, and quietly check outside facts against current sources.
```

| App | Where the line goes |
| --- | --- |
| Cowork | Settings → Cowork → Global instructions, in the Claude desktop app |
| Claude chat | Your personal preferences in Settings, or a project's instructions |

In Claude Code you don't need it: the hook already does this. If you added the line to a `CLAUDE.md` file
for an earlier version, you can delete it; leaving it in does no harm.

## Installing

**In Claude chat, Cowork or the desktop app:** open **Customize > Plugins**, search
**Discover** for "Prompt Sharpener," and select **Add**. Directory plugins show up on Pro,
Max, Ultra, Team and Enterprise plans.

**In Claude Code:** add this repository as a marketplace, then install:

```
/plugin marketplace add DeezleSince74/prompt-sharpener
/plugin install prompt-sharpener@prompt-sharpener
```

The install summary tells you if it's active now or if you need to run `/reload-plugins`.

## How it works

| Part | What it does |
| --- | --- |
| `skills/prompt-sharpener/SKILL.md` | The full method: when to rewrite (an ordered list of cases), how to find what you really want, when to ask instead of guess, rewrite techniques, and how to ground facts quietly. |
| `skills/prompt-sharpener/references/` | Longer guides: general prompting techniques, coding prompts, and the grounding checklist with the verify-mode report. |
| `hooks/hooks.json`, `hooks/rules.txt` | The rules hook. On every message you send, it runs one command, `cat`, to print `rules.json` (the directions in `rules.txt`, built by `scripts/build-rules.mjs`): the plugin's two directions in a few short paragraphs. Claude reads them before it replies. |
| `hooks/gate.mjs`, `hooks/register.tsx` | The gate. In Claude Code the mod runs it, with nothing to install; elsewhere, such as Claude Code Projects, `gate.mjs` runs it with Node.js. Before Claude's first tool calls on each message, it checks the conversation for the rewrite or label. If it's missing, it holds that round of calls and tells Claude to write it first (at most three rounds per message). This keeps the rewrite first even when other instructions, such as long project instructions, pull Claude straight into tool calls. |
| `hooks/register.tsx` | The Claude Code mod: a **Prompt Sharpener** side pane (latest rewrite, Copy, assumptions you press to correct, this session's rewrites, counts kept on your computer), a status row above the message box that opens the pane, `/sharpener`, `/sharpener-off` and `/sharpener-on`, no rewrite on slash commands, and a right-click **Sharpen this as a prompt** row in the desktop app. It sends the directions once per session instead of with every message; set the `rulesMode` option to `every` for the old way. |
| `skills/help/SKILL.md` | Help for using the plugin: the three ways to use it, how to turn on every-message mode, a quick setup check, and best practices. It runs only when you ask for it. |

The rules hook's one command, `cat`, works in Bash on macOS and Linux and in PowerShell
on Windows, so it runs everywhere with nothing to install. It prints the same file every
time and never goes online.

In Claude Code the gate runs inside the mod, so it needs nothing installed. Where the mod
doesn't run (Claude Code Projects), `gate.mjs` does the same check with Node.js: it reads
only the current conversation's transcript file and keeps a tiny per-message counter in
the temp folder. If Node.js is missing there, that copy of the gate just doesn't run.
Neither copy goes online.
`tests/test-hook.sh` and `tests/gate.test.mjs` check all of this.

Fact-checking uses whatever search or fetch tools your session has. With none, Claude
still answers but marks the facts it couldn't check as unverified.

## Privacy

The plugin collects nothing and sends nothing anywhere. See [PRIVACY.md](PRIVACY.md).

## License

MIT. See [LICENSE](LICENSE).
