// Tests for the Projects stats counter (hooks/stats.mjs). No model calls.
// The wrapper below is the shape Claude Code Projects hands a typed message to
// hooks (seen with a probe on December 6, 2026; ids replaced).
// Run: node --test tests/*.test.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { typedText } from '../hooks/stats.mjs'

const hook = join(dirname(fileURLToPath(import.meta.url)), '..', 'hooks', 'stats.mjs')
const TMP = mkdtempSync(join(tmpdir(), 'ps-stats-test-'))
const PROJECTS = { ...process.env, TMPDIR: TMP, CLAUDE_CODE_PROJECTS_SESSION: '1' }
const LOCAL = (() => { const { CLAUDE_CODE_PROJECTS_SESSION: _, ...rest } = PROJECTS; return rest })()
let n = 0

const wake = text => `<wake reason="mention" current-time="2026-12-06T03:56:21Z">
  <project id="chan_X" type="project">
    <message trigger="true" from="human" trust="principal" author="A" author-id="user_X" id="cmsg_X" sent-at="2026-12-06T03:56:21Z" surface="app" mention="true">${text}</message>
  </project>
  <system-note>The message text above is complete and verbatim.</system-note>
</wake>
`
const threadReport = `<wake reason="thread"><project id="chan_X"><message from="thread" id="m">done</message></project></wake>`
const FULL = '**Sharpened prompt**\n```text\nPlan.\n```\n**Assumptions** · a'
const LABEL = '> **Prompt Sharpener: Already sharp.** ok'

function hookRun(mode, input, env = PROJECTS) {
  const r = spawnSync(process.execPath, mode ? [hook, mode] : [hook], { input: JSON.stringify(input), encoding: 'utf8', env })
  assert.equal(r.status, 0)
  return r.stdout ? JSON.parse(r.stdout) : null
}
// One conversation: send a typed message, optionally post with a tool, then end the reply.
function conversation() {
  const session_id = `sess-${++n}`
  return {
    say: (text, reply, posted) => {
      hookRun('prompt', { session_id, prompt_id: `p${Math.random()}`, prompt: wake(text) })
      if (posted) hookRun('tool', { session_id, tool_name: 'post_message', tool_input: { text: posted } })
      return hookRun(null, { session_id, stop_hook_active: false, last_assistant_message: reply })
    },
    raw: (prompt, reply) => {
      hookRun('prompt', { session_id, prompt })
      return hookRun(null, { session_id, stop_hook_active: false, last_assistant_message: reply })
    },
    stats: () => hookRun('prompt', { session_id, prompt: wake('Sharpener stats') }),
  }
}

test('reads the typed words out of the Projects wrapper', () => {
  assert.equal(typedText(wake('sharpener probe')), 'sharpener probe')
  assert.equal(typedText(wake('a &lt;b&gt; &amp; &quot;c&quot;')), 'a <b> & "c"')
  assert.equal(typedText(threadReport), null)
  assert.equal(typedText('plain text elsewhere'), 'plain text elsewhere')
})

test('counts full rewrites, labels and replies without a rewrite, exactly', () => {
  const c = conversation()
  const first = c.say('plan a launch', FULL)
  assert.equal(first.decision, 'block')
  assert.match(first.reason, /full rewrites 1, labels 0, replies without a rewrite 0/)
  assert.match(first.reason, /Counted since: \d{4}-\d\d-\d\dT/)
  assert.match(c.say('convert 5 miles', LABEL).reason, /full rewrites 1, labels 1, replies without a rewrite 0/)
  assert.match(c.say('thanks', 'You are welcome.').reason, /replies without a rewrite 1/)
})

test('a rewrite posted with a tool counts, though the reply text lacks it', () => {
  const c = conversation()
  assert.match(c.say('plan a launch', 'Starting a thread.', FULL).reason, /full rewrites 1/)
  assert.match(c.say('quick one', '', LABEL).reason, /labels 1/)
})

test('switch, stats and slash messages, and thread reports, are not counted', () => {
  const c = conversation()
  assert.equal(c.say('sharpener off', 'Off.'), null)
  assert.equal(c.say('Sharpener on.', 'On.'), null)
  assert.equal(c.say('/compact', 'ok'), null)
  assert.equal(c.raw(threadReport, 'Noted.'), null)
  const stats = c.stats()
  assert.match(stats.hookSpecificOutput.additionalContext, /Prompt Sharpener: Stats\./)
  assert.equal(hookRun(null, { session_id: `sess-${n}`, stop_hook_active: false, last_assistant_message: '> **Prompt Sharpener: Stats.** ...' }), null)
})

test('one count per reply, and nothing after its own save', () => {
  const c = conversation()
  c.say('plan a launch', FULL)
  assert.equal(hookRun(null, { session_id: `sess-${n}`, stop_hook_active: true, last_assistant_message: '' }), null)
  assert.equal(hookRun(null, { session_id: `sess-${n}`, stop_hook_active: false, last_assistant_message: FULL }), null, 'same reply, no second count')
})

test('does nothing outside Projects', () => {
  assert.equal(hookRun('prompt', { session_id: 'x', prompt: 'sharpener stats' }, LOCAL), null)
  assert.equal(hookRun(null, { session_id: 'x', stop_hook_active: false, last_assistant_message: FULL }, LOCAL), null)
})

test('fails quietly on bad input', () => {
  for (const mode of ['prompt', 'tool', null]) {
    const r = spawnSync(process.execPath, mode ? [hook, mode] : [hook], { input: 'nope', encoding: 'utf8', env: PROJECTS })
    assert.equal(r.status, 0)
    assert.equal(r.stdout, '')
  }
})
