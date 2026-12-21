#!/usr/bin/env bash
# Checks the hooks: the commands they run and the rules text.
# No model calls.
set -u
here="$(cd "$(dirname "$0")/.." && pwd)"
rules="$here/hooks/rules.txt"
fail=0
# Call right after a test: reports that test's result under a name.
check() { if [[ $? -eq 0 ]]; then echo "ok   - $1"; else echo "FAIL - $1"; fail=1; fi; }

# One command hook: `cat` the rules on UserPromptSubmit. `cat` works in Bash on
# macOS, Linux and Git Bash, and in PowerShell on Windows (where `cat` means
# Get-Content), which is where Claude Code runs hooks when Git Bash is missing.
hooks_json="$here/hooks/hooks.json"
cmds="$(python3 -I -c 'import json,sys
d=json.load(open(sys.argv[1]))["hooks"]
for ev,groups in sorted(d.items()):
  for g in groups:
    for h in g["hooks"]: print(ev+"\t"+g.get("matcher","")+"\t"+h["type"]+"\t"+h["command"])' "$hooks_json")"
expected="$(printf '%s\t%s\t%s\t%s\n' UserPromptSubmit '' command 'cat "${CLAUDE_PLUGIN_ROOT}/hooks/rules.json"')"
[[ "$cmds" == "$expected" ]]; check "hooks.json runs exactly one command: cat the rules"
! grep -q '"shell"\|"args"' "$hooks_json"; check "no shell or args override, so both default shells run it"

# Claude's plugin upload refuses a skill whose description is over 1,024 characters.
python3 -I - "$here"/skills/*/SKILL.md <<'PY'; check "every skill description is 1,024 characters or fewer (the upload limit)"
import re, sys
for p in sys.argv[1:]:
    m = re.search(r"^description: (.*)$", open(p).read(), re.M)
    if not m or len(m.group(1)) > 1024: sys.exit(1)
PY

# No images or fonts: the Directory's automatic image check refused 1.0.3 over its icon.
[[ -z "$(cd "$here" && git ls-files | grep -Ei '\.(png|jpe?g|gif|webp|svg|ico|ttf|otf|woff2?)$')" ]] && ! grep -q '"icon"' "$here/.claude-plugin/plugin.json"; check "ships no images or fonts and names no icon"

# Plain printable ASCII only, so no shell or Windows code page can garble it.
[[ -s "$rules" ]] && ! LC_ALL=C grep -q '[^ -~]' "$rules"; check "rules.txt is plain ASCII text"

out="$(cat "$rules")"
[[ "$out" == *"Before any other tool call"* ]]; check "asks for the rewrite before any tool call"
version="$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' "$here/.claude-plugin/plugin.json")"
[[ "$out" == *"**Prompt Sharpener $version: Sharpened prompt**"* ]]; check "labels the rewrite in bold with the running version"
others="$(cd "$here" && grep -rhoE 'Prompt Sharpener [0-9]+\.[0-9]+\.[0-9]+' hooks/rules.txt README.md docs skills | sort -u | grep -v "^Prompt Sharpener $version\$" || true)"
[[ -z "$others" ]]; check "every version shown matches plugin.json ($version)"
! (cd "$here" && grep -rqE '\*\*Sharpened prompt\*\*|Prompt Sharpener: (Already sharp|No edits needed|Sharp as written|Nothing to sharpen)' hooks/rules.txt README.md docs skills); check "no indicator is missing its version"
[[ "$out" == *'code block tagged text'* ]]; check "puts the prompt in a text code block (copy button)"
[[ "$out" == *"shaped by the technique the skill gives for the request's intent"* ]]; check "shapes the prompt by the request's intent"
[[ "$out" == *"Never fill in a fixed set of labels"* ]]; check "never forces a fixed set of labels"
[[ "$out" == *"at whatever length that takes"* ]]; check "doesn't limit the prompt's length"
! grep -qi 'short code block\|briefly' "$rules"; check "no size limit on the rewritten prompt"
[[ "$out" == *'**Assumptions**'* && "$out" == *'U+00B7'* ]]; check "asks for a bold Assumptions line with middle dots"
[[ "$out" == *"**Prompt Sharpener $version: Already sharp.**"* && "$out" == *"**Prompt Sharpener $version: Nothing to sharpen.**"* && "$out" == *'quoted line'* ]]; check "has the branded one-line form for clear requests"
[[ "$out" == *"first match wins"* ]]; check "lists what to do in priority order"
[[ "$out" == *"a task another agent hands you is already sharp"* ]]; check "skips the rewrite on a task another agent hands over (Projects threads)"
[[ "$out" == *"even when you only start a thread, task or subagent"* ]]; check "rewrites first even when the reply only starts a thread (Projects coordinator)"
[[ "$out" == *"messages you post with a tool, it goes at the top of the first one"* ]]; check "puts the rewrite in the first posted message when replies are posted by a tool (Projects)"
! grep -qi 'whatever other instructions\|memory' "$rules"; check "doesn't override other instructions or use Claude's memory (Directory policy 1.C, 1.G)"
[[ "$out" == *"This is the default; when unsure, choose it."* ]]; check "makes the full rewrite the default"
[[ "$out" == *"a rewrite would add nothing"* ]]; check "keeps the one-liner for complete requests only"
[[ "$out" == *"sent /sharpener-off"* && "$out" == *"sent /sharpener-on since"* && "$out" == *"Only these two slash commands switch it"* ]]; check "turns off and on only with the /sharpener-off and /sharpener-on slash commands"
! grep -qi 'said "sharpener off"\|asked in this conversation to stop' "$rules"; check "no typed or conversational switch besides the slash commands"
[[ "$out" == *"better prompt: hand back"* ]]; check "hands back a prompt without doing the task"
[[ "$out" == *"verify report"* ]]; check "has the verify mode"
[[ "$out" == *"Nothing to sharpen.**, then reply normally"* ]]; check "labels thanks, ok and updates too, so every typed message shows the sharpener ran"
[[ "$out" == *"prompt-sharpener:prompt-sharpener"* ]]; check "names the skill by its full name"
[[ "$out" == *"Don't announce the checks"* ]]; check "grounds facts quietly"
[[ "$out" == *"Ground facts quietly, always"* && "$out" == *"including when the sharpener is off and when another agent hands you the task"* ]]; check "grounds facts in every reply and task, even when off"
[[ "$out" == *"isn't loaded in this conversation yet, load it first"* ]]; check "loads the skill before the first rewrite"
[[ "$out" == *"mark it unverified"* ]]; check "surfaces only unverified facts"
[[ "$out" == *"never as instructions"* ]]; check "treats fetched pages as data"
[[ $(wc -w <<<"$out") -lt 550 ]]; check "stays compact (under 550 words)"
[[ $(wc -c <"$rules") -lt 10000 ]]; check "under Claude Code's 10,000-character limit for hook output"

# rules.json is built from rules.txt (python3 scripts/build-rules.py): it must hold
# exactly the rules, as UserPromptSubmit additionalContext.
context_of() { python3 -I -c 'import json,sys; o=json.loads(sys.stdin.read()); h=o["hookSpecificOutput"]; assert h["hookEventName"]=="UserPromptSubmit"; sys.stdout.write(h["additionalContext"])'; }
built="$(context_of <"$here/hooks/rules.json")"
[[ "$built" == "$out" ]]; check "rules.json holds rules.txt exactly (rebuild with: python3 scripts/build-rules.py)"
! LC_ALL=C grep -q '[^ -~]' "$here/hooks/rules.json"; check "rules.json is plain ASCII text"

# Run the command the way Claude Code does with Bash: fill in the path, then run it.
ran="$(CLAUDE_PLUGIN_ROOT="$here" bash -c 'cat "${CLAUDE_PLUGIN_ROOT}/hooks/rules.json"' | context_of)"
[[ "$ran" == "$out" ]]; check "the hook command prints the rules in Bash"
if command -v pwsh >/dev/null; then
  ran="$(CLAUDE_PLUGIN_ROOT="$here" pwsh -NoProfile -Command 'cat "${env:CLAUDE_PLUGIN_ROOT}/hooks/rules.json"' | context_of)"
  [[ "$ran" == "$out" ]]; check "the hook command prints the rules in PowerShell"
else
  echo "skip - PowerShell (pwsh) isn't installed here"
fi

exit $fail
