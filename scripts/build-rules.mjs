// Builds hooks/rules.json from hooks/rules.txt. Edit rules.txt, then run:
//   node scripts/build-rules.mjs
// The hook prints rules.json (structured hook output), so the Claude Code mod
// can swap the rules for a one-line reminder; every other app reads it as is.
import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const rules = readFileSync(new URL('hooks/rules.txt', root), 'utf8').trimEnd()
const output = {
  hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: rules },
}
writeFileSync(new URL('hooks/rules.json', root), JSON.stringify(output) + '\n')
console.log('wrote hooks/rules.json')
