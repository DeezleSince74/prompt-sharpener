# Control and privacy

The plugin asks Claude to do two things. It never overrides what you or your
organization tell Claude.

## Turning things on and off

| You want to | Do this |
| --- | --- |
| Pause the rewrite | Send `/sharpener-off`. Send `/sharpener-on` to bring it back. These two slash commands are the only switch. Fact-checking keeps going. |
| Run it on every message | In Claude Code it already does. In Cowork or Claude chat, add the one line in [Using it](using-it.md#every-message) to your standing instructions. Delete it to stop. |
| Turn it all off | Run `/plugin`, find Prompt Sharpener, and disable it. Start a new session. |
| Turn it back on | Enable it the same way, then start a new session. |
| Remove it | Uninstall it from `/plugin`. |

## What it reads and writes

The plugin is a skill, its reference guides, a rules hook and, in Claude Code, one mod. The
rules hook runs one command each time you send a message: `cat`, which prints the
plugin's own `hooks/rules.json`. It reads nothing else and writes nothing.

In Claude Code, the mod's gate checks, right before Claude uses a tool, that the reply
showed the rewrite first, and holds at most three rounds per message. In Claude Code
Projects there's no mod and hooks can't see the conversation, so the rules alone keep
the rewrite first.

The mod (Claude Code only) keeps one thing on your computer, in Claude Code's plugin
storage: whether the sharpener is on. In Projects, `/sharpener-off` has Claude save that
setting in project memory instead. The plugin counts nothing and keeps no record of your
rewrites. Nothing is sent anywhere.

Fact-checks use your session's own search and fetch tools, under the same permissions
as everything else Claude does for you. The plugin adds no tools of its own.

## Privacy

The plugin collects nothing and sends nothing anywhere. There's no server, no telemetry
(automatic usage reporting) and no account. The full policy is
[PRIVACY.md](../PRIVACY.md).

## Security

The plugin runs one fixed command: the rules hook's `cat`, which prints a text file
that ships with it. It doesn't go online, and there's no server (see
[How it works](how-it-works.md)). To report a
security problem privately, use this repository's **Security** tab on GitHub.
[SECURITY.md](../SECURITY.md) has the details.

## License

MIT. You can use, change and share it, including at work. See [LICENSE](../LICENSE).

Next: [Troubleshooting and FAQ](troubleshooting.md)
