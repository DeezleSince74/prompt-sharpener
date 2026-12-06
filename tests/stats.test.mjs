// Tests for the Projects stats counter (hooks/stats.mjs). No model calls.
// Run: node --test tests/
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { countConversation, lineFor } from '../hooks/stats.mjs'

const hook = join(dirname(fileURLToPath(import.meta.url)), '..', 'hooks', 'stats.mjs')
const dir = mkdtempSync(join(tmpdir(), 'ps-stats-test-'))
let n = 0
const PROJECTS = { ...process.env, CLAUDE_CODE_PROJECTS_SESSION: '1' }

const typed = (text, extra = {}) => ({ type: 'user', turnOrigin: 'human', message: { role: 'user', content: text }, ...extra })
const said = (text, at = '2026-12-06T02:00:00Z') => ({ type: 'assistant', timestamp: at, message: { content: [{ type: 'text', text }] } })
const posted = text => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't', name: 'SendMessage', input: { message: text } }] } })
const memory = content => ({ type: 'attachment', attachment: { type: 'instructions', files: [{ path: '/channel_private/MEMORY.md', content }] } })
const FULL = '**Sharpened prompt**\n```text\nPlan.\n```\n**Assumptions** · a'
const LABEL = '> **Prompt Sharpener: Already sharp.** ok'

function transcript(entries) {
  const path = join(dir, `t${++n}.jsonl`)
  writeFileSync(path, entries.map(e => JSON.stringify(e)).join('\n') + '\n')
  return path
}
function stop(path, env = PROJECTS, extra = {}) {
  const input = { session_id: `s${n}`, transcript_path: path, hook_event_name: 'Stop', stop_hook_active: false, ...extra }
  const r = spawnSync(process.execPath, [hook], { input: JSON.stringify(input), encoding: 'utf8', env })
  assert.equal(r.status, 0)
  return r.stdout ? JSON.parse(r.stdout) : null
}

test('counts full rewrites, labels and replies while off, exactly', () => {
  const path = transcript([
    typed('plan a launch'), said(FULL, '2026-12-06T01:00:00Z'),
    typed('convert 5 miles'), said(LABEL),
    typed('post it'), posted(FULL), // a rewrite posted with a tool counts
    typed('sharpener off'), said('Prompt Sharpener is off.'),
    typed('what is next'), said('Here is what is next.'),
    typed('sharpener stats'), said('> **Prompt Sharpener: Stats.** ...'),
    typed('sharpener on'), said('On.'),
    typed('thanks'), said('You are welcome.'), // on, no rewrite: not counted
  ])
  assert.deepEqual(countConversation(path), { full: 2, labels: 1, off: 1, since: '2026-12-06T01:00:00Z' })
})

test('memory that says off counts replies as off until "sharpener on"', () => {
  const path = transcript([memory('- Prompt Sharpener: off'), typed('status?'), said('It is off.'), typed('sharpener on'), said('On.'), typed('plan'), said(FULL)])
  const c = countConversation(path)
  assert.equal(c.off, 1)
  assert.equal(c.full, 1)
})

test('tasks from other agents and slash commands are not counted', () => {
  const path = transcript([typed('do the task', { turnOrigin: 'peer' }), said(FULL), typed('/compact'), said(LABEL)])
  assert.deepEqual(countConversation(path), { full: 0, labels: 0, off: 0, since: null })
})

test('Stop asks Claude to set this conversation\'s line, once per change', () => {
  const path = transcript([typed('plan a launch'), said(FULL)])
  const first = stop(path)
  assert.equal(first.decision, 'block')
  assert.ok(first.reason.includes(lineFor(`s${n}`, { full: 1, labels: 0, off: 0 })))
  assert.match(first.reason, /Counted since: 2026-12-06T02:00:00Z/)
  assert.equal(stop(path), null, 'no change, no second ask')
})

test('Stop does nothing outside Projects, after its own save, or in a subagent', () => {
  const path = transcript([typed('plan a launch'), said(FULL)])
  const { CLAUDE_CODE_PROJECTS_SESSION: _, ...local } = PROJECTS
  assert.equal(stop(path, local), null)
  assert.equal(stop(path, PROJECTS, { stop_hook_active: true }), null)
  assert.equal(stop(path, PROJECTS, { agent_id: 'a1' }), null)
})

test('"sharpener stats" gets the answer directions, in Projects only', () => {
  const ask = (prompt, env) => spawnSync(process.execPath, [hook, 'prompt'], { input: JSON.stringify({ prompt }), encoding: 'utf8', env }).stdout
  assert.match(JSON.parse(ask('Sharpener stats', PROJECTS)).hookSpecificOutput.additionalContext, /Prompt Sharpener: Stats\./)
  assert.equal(ask('show me sharpener stats for last week please', PROJECTS), '')
  const { CLAUDE_CODE_PROJECTS_SESSION: _, ...local } = PROJECTS
  assert.equal(ask('sharpener stats', local), '')
})

test('fails quietly on bad input', () => {
  const r = spawnSync(process.execPath, [hook], { input: 'nope', encoding: 'utf8', env: PROJECTS })
  assert.equal(r.status, 0)
  assert.equal(r.stdout, '')
})
