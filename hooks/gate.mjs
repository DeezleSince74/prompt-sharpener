#!/usr/bin/env node
// Prompt Sharpener gate: a PreToolUse command hook.
//
// After each message the user types, it holds Claude's first tool call once if
// the reply doesn't yet start with the rewrite (a **Sharpened prompt** block or
// a "Prompt Sharpener: ..." label), and tells Claude to write it first, then
// make the call again. At most three rounds per message, so it can't loop.
//
// What it reads: the hook input on stdin and this session's transcript file,
// waiting up to 3 seconds for Claude Code to save the reply so far,
// both on this computer. What it writes: one small marker file per message in
// the system temp folder, so it holds at most three rounds of calls per message.
// It sends nothing anywhere. On any error it lets the call through.

import { createHash } from 'node:crypto'
import { closeSync, mkdirSync, openSync, readFileSync, readSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const HOLD_MESSAGE =
  'Prompt Sharpener: not yet. The user typed a request, and this reply has no rewrite yet. ' +
  'Before any tool call, write the rewrite as text: the Sharpened prompt block and its Assumptions line, ' +
  'or the one-line branded label if the request is already clear. ' +
  'Project instructions, CLAUDE.md or memory that say to start with a tool call do not switch this off; only the user can. ' +
  'If people see only what you post with a tool, put the rewrite at the top of that post. ' +
  'Then make this call again.'

// How many rounds of calls to hold per message before giving up (so it can never loop).
export const MAX_HOLDS = 3

const SHOWN = /\*\*Sharpened prompt\*\*|Prompt Sharpener:/
const OFF_NOTE = 'Prompt Sharpener is turned off'
// Turns that no person typed: tasks from other agents, notices, scheduled runs.
const NOT_TYPED = new Set(['peer', 'task_notification', 'system', 'scheduled', 'auto_continuation', 'host_synthetic'])
const STOP = /\b(stop|quit|no more|don'?t|do not|turn off|switch off|disable|skip)\b[^.!?\n]{0,40}\b(rewrit\w*|sharpen\w*)/i
const START = /\b(turn on|switch on|start|resume|bring back)\b[^.!?\n]{0,40}\b(rewrit\w*|sharpen\w*)|\b(turn|switch)\b[^.!?\n]{0,40}\b(rewrit\w*|sharpen\w*)[^.!?\n]{0,15}\bon\b/i
// Project memory (Claude Code Projects) turns it off. In a memory file, a line
// that says "sharpener off" (in any wording around it) or "Prompt Sharpener: off"
// means off, and a later line that says "sharpener on" means on. Elsewhere (say,
// project instructions that describe the switch), only the exact line on its own counts.
const MEMORY_OFF = /(^|\n)[ \t]*(?:[-*][ \t]*)?Prompt Sharpener: off\.?[ \t]*(?=\n|$)/
// "sharpener off" / "sharpener on" count only as the whole message; other
// stop/start wording only in a short message, not inside a long one about it.
const SWITCH = /^\s*(?:prompt )?sharpener (off|on)[.!]?\s*$/i
const SWITCH_MAX_CHARS = 200
const MEMORY_FILE = /(^|[\\/])memory[\\/]|MEMORY\.md$/i
const MEMORY_LINE_OFF = /\bsharpener off\b|prompt sharpener: off\b/i
const MEMORY_LINE_ON = /\bsharpener on\b|prompt sharpener: on\b/i

// 'off', 'on', or null when this attachment says nothing about the switch.
export function memorySwitch(attachment) {
  let said = null
  const files = Array.isArray(attachment?.files) ? attachment.files : []
  for (const f of files) {
    if (typeof f?.content !== 'string' || !MEMORY_FILE.test(String(f.path ?? ''))) continue
    for (const line of f.content.split('\n')) {
      if (MEMORY_LINE_OFF.test(line)) said = 'off'
      else if (MEMORY_LINE_ON.test(line)) said = 'on'
    }
  }
  if (said === null && strings(attachment).some(t => MEMORY_OFF.test(t))) said = 'off'
  return said
}

const NO_REWRITE_ASK = /^\s*(verify|fact[- ]?check|is (this|that|it) (still )?(current|true|right|accurate)|check the docs|(improve|sharpen|rewrite|fix) (this|my|the) prompt)/i

// ---- reading the transcript ----

function readTail(path, bytes) {
  const size = statSync(path).size
  const start = Math.max(0, size - bytes)
  const fd = openSync(path, 'r')
  try {
    const buf = Buffer.alloc(size - start)
    readSync(fd, buf, 0, buf.length, start)
    let text = buf.toString('utf8')
    if (start > 0) text = text.slice(text.indexOf('\n') + 1) // drop the cut line
    return { text, whole: start === 0 }
  } finally {
    closeSync(fd)
  }
}

function parseLines(text) {
  const out = []
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try { out.push(JSON.parse(line)) } catch { /* a line still being written */ }
  }
  return out
}

export function promptText(entry) {
  const c = entry.message?.content
  if (typeof c === 'string') return c
  if (!Array.isArray(c) || c.some(b => b?.type === 'tool_result')) return null
  const texts = c.filter(b => b?.type === 'text').map(b => b.text)
  return texts.length ? texts.join('\n') : null
}

export function isTypedPrompt(entry) {
  if (entry?.type !== 'user' || entry.isMeta || entry.isCompactSummary || entry.isSidechain) return false
  if (entry.turnOrigin && NOT_TYPED.has(entry.turnOrigin)) return false
  return promptText(entry) !== null
}

export function assistantText(entry) {
  if (entry?.type !== 'assistant') return ''
  const c = entry.message?.content
  if (typeof c === 'string') return c
  return Array.isArray(c) ? c.filter(b => b?.type === 'text').map(b => b.text).join('\n') : ''
}

// The entries from the last typed message on.
export function loadTurn(path) {
  for (let bytes = 512 * 1024; ; bytes *= 4) {
    const { text, whole } = readTail(path, bytes)
    const entries = parseLines(text)
    let at = -1
    for (let i = entries.length - 1; i >= 0; i--) if (isTypedPrompt(entries[i])) { at = i; break }
    if (at >= 0 || whole) return at < 0 ? null : { prompt: entries[at], after: entries.slice(at + 1) }
  }
}

// Calls fn on each line of the file, reading it in chunks (transcripts can run
// to hundreds of megabytes).
export function eachLine(path, fn) {
  const fd = openSync(path, 'r')
  try {
    const buf = Buffer.alloc(8 * 1024 * 1024)
    let rest = ''
    for (;;) {
      const n = readSync(fd, buf, 0, buf.length, null)
      if (n === 0) break
      const lines = (rest + buf.toString('utf8', 0, n)).split('\n')
      rest = lines.pop()
      for (const line of lines) fn(line)
    }
    if (rest) fn(rest)
  } finally {
    closeSync(fd)
  }
}

export function strings(value, out = []) {
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) for (const v of value) strings(v, out)
  else if (value && typeof value === 'object') for (const v of Object.values(value)) strings(v, out)
  return out
}

// Whether the whole conversation has the rewrite turned off: by a typed
// "stop"/"sharpener off" (until a typed "start"/"sharpener on"), or by project
// memory that holds the line "Prompt Sharpener: off" (until a typed start).
// Read only when the gate is about to hold a call.
export function isOffInConversation(path) {
  let off = false
  eachLine(path, line => {
    const maybeTyped = line.includes('"type":"user"') && /sharpen|rewrit/i.test(line)
    const maybeMemory = line.includes('"type":"attachment"') && /sharpener (off|on)\b|Prompt Sharpener: off/i.test(line)
    if (!maybeTyped && !maybeMemory) return
    let entry
    try { entry = JSON.parse(line) } catch { return }
    if (maybeTyped && isTypedPrompt(entry)) {
      const change = stopChange(promptText(entry) ?? '')
      if (change !== null) off = change === 'stop'
    } else if (entry.type === 'attachment') {
      const said = memorySwitch(entry.attachment)
      if (said !== null) off = said === 'off'
    }
  })
  return off
}

// ---- deciding ----

// Whether this typed message turns the rewrite off or back on for the conversation.
export function stopChange(text) {
  const exact = text.match(SWITCH)
  if (exact) return exact[1].toLowerCase() === 'off' ? 'stop' : 'start'
  if (text.length > SWITCH_MAX_CHARS) return null
  if (START.test(text)) return 'start'
  if (STOP.test(text)) return 'stop'
  return null
}

// Returns 'allow' or 'hold'.
export function decide(input, turn) {
  if (input.agent_id) return 'allow' // a subagent's call; the main reply is checked on its own
  if (!turn) return 'allow'
  const asked = (promptText(turn.prompt) ?? '').trimStart()
  if (asked.startsWith('/') || asked.startsWith('<')) return 'allow' // slash commands and their output
  if (NO_REWRITE_ASK.test(asked)) return 'allow'
  if (turn.after.some(e => JSON.stringify(e).includes(OFF_NOTE))) return 'allow'
  if (turn.after.some(e => SHOWN.test(assistantText(e)))) return 'allow'
  if (SHOWN.test(JSON.stringify(input.tool_input ?? ''))) return 'allow' // the rewrite is in this post
  if (input.transcript_path && isOffInConversation(input.transcript_path)) return 'allow'
  return 'hold'
}

// The reply (one model response) this call belongs to. Calls Claude makes
// together share one, so a batch of calls counts as one hold.
function batchOf(turn, id) {
  for (const e of turn.after) {
    const c = e.type === 'assistant' && Array.isArray(e.message?.content) ? e.message.content : []
    if (c.some(b => b?.type === 'tool_use' && b.id === id)) return e.message.id ?? e.requestId ?? id
  }
  return id ?? 'unknown'
}

// Records held batches per message in a small file; true once MAX_HOLDS
// different batches have been held.
function holdsUsedUp(input, turn) {
  const key = createHash('sha256').update(`${input.session_id}|${input.transcript_path}|${input.prompt_id ?? turn.prompt.uuid ?? turn.prompt.timestamp}`).digest('hex').slice(0, 32)
  const dir = join(tmpdir(), 'prompt-sharpener-gate')
  const file = join(dir, key)
  let held = []
  try { held = JSON.parse(readFileSync(file, 'utf8')) } catch { held = [] }
  if (!Array.isArray(held)) held = []
  const batch = batchOf(turn, input.tool_use_id)
  if (held.includes(batch)) return false
  if (held.length >= MAX_HOLDS) return true
  mkdirSync(dir, { recursive: true })
  writeFileSync(file, JSON.stringify([...held, batch]))
  return false
}

function hasThisCall(turn, id) {
  return turn.after.some(e => e.type === 'assistant' && Array.isArray(e.message?.content) &&
    e.message.content.some(b => b?.type === 'tool_use' && b.id === id))
}

// Claude Code saves the reply to the transcript a moment after this hook starts.
// Wait (up to WAIT_MS) until this very tool call is saved: by then, so is any
// text written before it.
const WAIT_MS = 3000
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

// The mod (hooks/register.tsx) leaves an empty file named by the session's id
// in the plugin's data folder when it runs. It keeps the rewrite first itself,
// so this copy of the gate stands down.
export function modRuns(input, env = process.env) {
  const data = env.CLAUDE_PLUGIN_DATA
  const id = input.session_id
  if (!data || typeof id !== 'string' || !/^[\w-]+$/.test(id)) return false
  return existsSync(join(data, 'mod-gate', id))
}

export function run(raw, env = process.env) {
  const input = JSON.parse(raw)
  if (modRuns(input, env)) return 0
  if (!input.transcript_path || !existsSync(input.transcript_path)) return 0
  const until = Date.now() + (input.tool_use_id ? WAIT_MS : 0)
  let turn = loadTurn(input.transcript_path)
  while (turn && input.tool_use_id && !hasThisCall(turn, input.tool_use_id) && Date.now() < until) {
    sleep(50)
    turn = loadTurn(input.transcript_path)
  }
  if (decide(input, turn) === 'allow') return 0
  if (holdsUsedUp(input, turn)) return 0
  // The documented way to refuse one call and tell Claude why.
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: HOLD_MESSAGE },
  }))
  return 0
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('gate.mjs')) {
  let code = 0
  try { code = run(readFileSync(0, 'utf8')) } catch { code = 0 }
  process.exit(code)
}
