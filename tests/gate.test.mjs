// Tests for the PreToolUse gate (hooks/gate.mjs). No model calls.
// Run: node --test tests/*.test.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const gate = join(dirname(fileURLToPath(import.meta.url)), '..', 'hooks', 'gate.mjs')
const dir = mkdtempSync(join(tmpdir(), 'ps-gate-test-'))
let n = 0

const typed = (text, extra = {}) => ({ type: 'user', uuid: `u${++n}`, turnOrigin: 'human', message: { role: 'user', content: text }, ...extra })
const said = text => ({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }] } })
const thought = () => ({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'thinking', thinking: '...' }] } })
const used = () => ({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'Bash', input: {} }] } })
const result = text => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: text }] } })
const note = text => ({ type: 'attachment', attachment: { type: 'hook_additional_context', content: [text] } })

// Runs the gate as Claude Code does: JSON on stdin. Returns the exit code.
function call(entries, extra = {}) {
  const path = join(dir, `t${++n}.jsonl`)
  writeFileSync(path, entries.map(e => JSON.stringify(e)).join('\n') + '\n')
  const input = { session_id: `s${n}`, prompt_id: `p${n}`, transcript_path: path, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'ls' }, ...extra }
  const once = () => {
    const r = spawnSync(process.execPath, [gate], { input: JSON.stringify(input), encoding: 'utf8' })
    assert.equal(r.status, 0, 'the gate always exits 0')
    const out = r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null
    return { code: out?.permissionDecision === 'deny' ? 2 : 0, reason: out?.permissionDecisionReason ?? '' }
  }
  const first = once()
  return { ...first, again: () => once().code }
}

test('holds the first tool call when the reply has no rewrite yet', () => {
  const r = call([typed('plan a launch'), thought()])
  assert.equal(r.code, 2)
  assert.match(r.reason, /Before any tool call, write the rewrite/)
  assert.match(r.reason, /do not switch this off; only the user can/)
})

// A model response holding tool calls, as Claude Code saves it.
const batch = (msg, ...ids) => ({ type: 'assistant', message: { id: msg, content: ids.map(id => ({ type: 'tool_use', id, name: 'Bash', input: {} })) } })

// Runs the gate once per call id against one growing transcript; returns the codes.
function rounds(batches) {
  const path = join(dir, `r${++n}.jsonl`)
  const lines = [typed('plan a launch')]
  const codes = []
  for (const [msg, ids] of batches) {
    lines.push(batch(msg, ...ids))
    writeFileSync(path, lines.map(e => JSON.stringify(e)).join('\n') + '\n')
    for (const id of ids) {
      const input = { session_id: `r${n}`, prompt_id: `rp${n}`, transcript_path: path, tool_name: 'Bash', tool_use_id: id, tool_input: {} }
      const r = spawnSync(process.execPath, [gate], { input: JSON.stringify(input), encoding: 'utf8' })
      codes.push(r.stdout.includes('"deny"') ? 2 : 0)
    }
  }
  return codes
}

test('holds every call in a batch, and at most three batches per message, so it can never loop', () => {
  const codes = rounds([['m1', ['a', 'b', 'c']], ['m2', ['d']], ['m3', ['e', 'f']], ['m4', ['g']]])
  assert.deepEqual(codes, [2, 2, 2, 2, 2, 2, 0])
})

test('lets the call through after a Sharpened prompt block', () => {
  assert.equal(call([typed('plan a launch'), said('**Sharpened prompt**\n```text\nPlan...\n```')]).code, 0)
})

test('lets the call through after a branded label', () => {
  assert.equal(call([typed('convert 5 miles to km'), said('> **Prompt Sharpener: Already sharp.** Converting.')]).code, 0)
})

test('lets a posted message through when the rewrite is in it (Projects)', () => {
  assert.equal(call([typed('plan a launch')], { tool_input: { message: '**Sharpened prompt**\n```text\nPlan\n```' } }).code, 0)
})

test('only looks at the reply to the latest message', () => {
  const r = call([typed('first'), said('**Sharpened prompt** ...'), used(), result('ok'), typed('second ask')])
  assert.equal(r.code, 2)
})

test('a message sent mid-turn is not a new typed message', () => {
  const entries = [typed('plan a launch'), said('**Sharpened prompt** ...'), used(), result('ok. The user sent a new message: also add dates')]
  assert.equal(call(entries).code, 0)
})

test('skips tasks from other agents, notices and scheduled runs', () => {
  for (const origin of ['peer', 'task_notification', 'scheduled', 'system']) {
    assert.equal(call([typed('do the thing', { turnOrigin: origin })]).code, 0, origin)
  }
})

test('skips subagent calls', () => {
  assert.equal(call([typed('plan a launch')], { agent_id: 'a1' }).code, 0)
})

test('skips slash commands', () => {
  assert.equal(call([typed('/sharpener-off')]).code, 0)
  assert.equal(call([typed('<command-name>/compact</command-name>')]).code, 0)
})

test('skips fact checks and requests for a better prompt', () => {
  assert.equal(call([typed('verify this: Node 22 is LTS')]).code, 0)
  assert.equal(call([typed('improve this prompt: write a poem')]).code, 0)
})

test('stands down after the user asks to stop the rewrite, and back on when asked', () => {
  assert.equal(call([typed('stop showing the rewrite please'), said('Done.'), typed('plan a launch')]).code, 0)
  assert.equal(call([typed("don't sharpen my prompts"), typed('turn the sharpener back on'), typed('plan a launch')]).code, 2)
  assert.equal(call([typed('sharpener off'), typed('plan a launch')]).code, 0)
  assert.equal(call([typed('sharpener off'), typed('sharpener on'), typed('plan a launch')]).code, 2)
})

test('stands down when /sharpener-off is on (the mod adds a note)', () => {
  assert.equal(call([typed('plan a launch'), note('Prompt Sharpener is turned off: no rewrite.')]).code, 0)
})

test('skips compact summaries and meta entries when finding the message', () => {
  const entries = [typed('plan a launch'), said('**Sharpened prompt** ...'), typed('summary of earlier', { isCompactSummary: true }), typed('caveat', { isMeta: true })]
  assert.equal(call(entries).code, 0)
})

test('fails open on bad input', () => {
  const r = spawnSync(process.execPath, [gate], { input: 'not json', encoding: 'utf8' })
  assert.equal(r.status, 0)
  const missing = spawnSync(process.execPath, [gate], { input: JSON.stringify({ transcript_path: join(dir, 'nope.jsonl') }), encoding: 'utf8' })
  assert.equal(missing.status, 0)
})

test('reads a long transcript from the end', () => {
  const filler = Array.from({ length: 3000 }, (_, i) => result('x'.repeat(400) + i))
  assert.equal(call([typed('plan a launch'), ...filler]).code, 2)
  assert.equal(call([typed('plan a launch'), said('> **Prompt Sharpener: Sharp as written.** ok'), ...filler]).code, 0)
})

test('waits for the reply to be saved before deciding', async () => {
  const { spawn } = await import('node:child_process')
  const { appendFileSync } = await import('node:fs')
  const path = join(dir, `late${++n}.jsonl`)
  writeFileSync(path, JSON.stringify(typed('plan a launch')) + '\n')
  const input = { session_id: `late${n}`, prompt_id: `p${n}`, transcript_path: path, tool_name: 'Bash', tool_use_id: 'call-1', tool_input: {} }
  const child = spawn(process.execPath, [gate])
  child.stdin.end(JSON.stringify(input))
  setTimeout(() => {
    appendFileSync(path, JSON.stringify(said('> **Prompt Sharpener: Already sharp.** ok')) + '\n')
    appendFileSync(path, JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'call-1', name: 'Bash', input: {} }] } }) + '\n')
  }, 300)
  const code = await new Promise(res => child.on('exit', res))
  assert.equal(code, 0)
})

// Project memory, as Claude Code saves it into the transcript when a conversation starts.
const memory = content => ({ type: 'attachment', attachment: { type: 'instructions', files: [{ path: '/memory/MEMORY.md', type: 'Project', content }] } })

test('stands down when project memory holds the line "Prompt Sharpener: off"', () => {
  assert.equal(call([memory('# Memory\n- Prompt Sharpener: off\n- Tasks go in the Tasks doc'), typed('plan a launch')]).code, 0)
  assert.equal(call([memory('Prompt Sharpener: off'), typed('one'), said('ok'), typed('plan a launch')]).code, 0)
})

test('memory off ends when the user types "sharpener on"', () => {
  assert.equal(call([memory('Prompt Sharpener: off'), typed('sharpener on'), typed('plan a launch')]).code, 2)
})

test("Claude's own text is never read as the off line", () => {
  assert.equal(call([typed('first'), said('Prompt Sharpener: off'), typed('plan a launch')]).code, 2)
})

test('talking about the switch is not using it', () => {
  assert.equal(call([typed('fix the gate for sharpener off in memory'), typed('plan a launch')]).code, 2)
  const long = 'Here is a long note about the plugin. ' .repeat(6) + "Users say don't show a rewrite when they ask."
  assert.equal(call([typed(long), typed('plan a launch')]).code, 2)
  assert.equal(call([typed('Sharpener off.'), typed('plan a launch')]).code, 0)
})

test('memory off in Claude\'s own wording counts, in a memory file', () => {
  const line = '- 2026-12-06: Derek said "sharpener off". Don\'t show the Prompt Sharpener rewrite or label in the project chat until he turns it back on.'
  assert.equal(call([memory('# Notes\n- status note\n' + line), typed('plan a launch')]).code, 0)
  assert.equal(call([memory(line + '\n- 2026-12-07: Derek said "sharpener on".'), typed('plan a launch')]).code, 2)
})

test('project instructions that describe the switch do not turn it off', () => {
  const instructions = { type: 'attachment', attachment: { type: 'instructions', files: [{ path: '/project/instructions', type: 'Project', content: '1. "Sharpener off" or "sharpener on" from me: save it in MEMORY.md.' }] } }
  assert.equal(call([instructions, typed('plan a launch')]).code, 2)
})

test('stands down when the mod has marked this session', () => {
  const data = mkdtempSync(join(tmpdir(), 'ps-data-'))
  mkdirSync(join(data, 'mod-gate'), { recursive: true })
  writeFileSync(join(data, 'mod-gate', 'sess-mod'), '')
  const path = join(dir, `mod${++n}.jsonl`)
  writeFileSync(path, JSON.stringify(typed('plan a launch')) + '\n')
  const input = { session_id: 'sess-mod', prompt_id: 'p', transcript_path: path, tool_name: 'Bash', tool_input: {} }
  const env = { ...process.env, CLAUDE_PLUGIN_DATA: data }
  const marked = spawnSync(process.execPath, [gate], { input: JSON.stringify(input), encoding: 'utf8', env })
  assert.equal(marked.stdout, '')
  const other = spawnSync(process.execPath, [gate], { input: JSON.stringify({ ...input, session_id: 'sess-other' }), encoding: 'utf8', env })
  assert.match(other.stdout, /"deny"/)
})
