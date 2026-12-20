# Prompt Sharpener documentation

Prompt Sharpener is a plugin for Claude Code, Cowork and Claude chat. In Claude Code it
runs on every message. In Cowork and Claude chat, Claude uses it on its own for most
requests, and one line in your instructions makes it run on every message (see
[Using it](using-it.md#where-it-runs)). It does two things:

1. It shows you your request rewritten as a clear, full prompt, plus one line of
   assumptions, before Claude starts work.
2. It has Claude check outside facts (versions, prices, commands, limits) against
   official sources, and tells you only about the ones it couldn't confirm.

For quick help inside Claude, type `/prompt-sharpener:help`, or ask for "Prompt
Sharpener help" in Cowork or Claude chat.

## Guides

| Guide | Read it to |
| --- | --- |
| [Getting started](getting-started.md) | Install the plugin and send your first message. |
| [Using it](using-it.md) | Learn the three ways to use it, and the one line that makes it run on every message. |
| [How it works](how-it-works.md) | See the skill, how Claude decides to use it, and what the hook does. |
| [Control and privacy](control-and-privacy.md) | Turn the rewrite off, disable the plugin, and see what it reads and sends. |
| [Troubleshooting and FAQ](troubleshooting.md) | Fix common problems and get quick answers. |

A printable [user manual](https://madewithdeezle.com/downloads/prompt-sharpener-manual.pdf)
(a 16-page PDF with the same content and pictures) is on madewithdeezle.com.
