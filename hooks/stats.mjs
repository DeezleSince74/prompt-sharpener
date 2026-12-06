// Prompt Sharpener: exact counts in Claude Code Projects.
//
// In Projects the side pane and its on-device counts don't exist, and project
// memory is a hosted store only Claude can write (through its memory tool), so
// code counts and Claude copies:
// - Stop: after each reply, count this conversation's replies from its
//   transcript and, when the counts changed, ask Claude to set this
//   conversation's one line in prompt-sharpener.md. A line is set, never added
//   to, so a missed save is put right by the next one.
// - UserPromptSubmit: when the whole message is "sharpener stats", tell Claude
//   how to answer from that file.
// Runs only where CLAUDE_CODE_PROJECTS_SESSION is set; elsewhere it prints
// nothing. Stores counts and a conversation id, never prompt text. No network
// or process calls; any error prints nothing.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assistantText, eachLine, isTypedPrompt, loadTurn, memorySwitch, promptText, stopChange, strings } from './gate.mjs'

export const STATS_ASK = /^\s*(?:prompt )?sharpener stats[.!?]?\s*$/i
const FULL = /\*\*Sharpened prompt\*\*/
const LABEL = /Prompt Sharpener: (Already sharp|No edits needed|Sharp as written|Nothing to sharpen)\./
const SWITCH = /^\s*(?:prompt )?sharpener (off|on)[.!]?\s*$/i
export const FILE = 'prompt-sharpener.md'

export const STATS_ANSWER =
  'Prompt Sharpener stats were asked for. Answer in this conversation, never as a thread, and change nothing in project memory. ' +
  `Read ${FILE} in project memory. Each line "- <id>: full rewrites F, labels L, replies while off O" is one conversation: add them up. ` +
  'Open the reply with the line "> **Prompt Sharpener: Stats.** Counted since <date>." Take the date from the file\'s "Counted since:" line, which is in UTC: ' +
  'show it as a date in the user\'s time zone from the "Time zone:" line in project memory; if there is none, show it with "UTC" after it and, ' +
  'after the table, ask once which time zone to use and save the answer in project memory as "Time zone: <name>", for example America/New_York. ' +
  'Then a table with three rows: Full rewrites, One-line labels, Replies while off. ' +
  `If ${FILE} is missing or has no lines, say there are no counts yet.`

export function saveRequest(line, since) {
  return 'Prompt Sharpener stats, counted from this conversation by the plugin: ' +
    `in project memory, in ${FILE}, set the line for this conversation to exactly:\n${line}\n` +
    'Add it if it is missing, and change no other conversation\'s line. ' +
    `If the file has no "Counted since:" line, add "Counted since: ${since}" at the top. ` +
    'Remove any line in another form. Use only the memory tool, and write no text.'
}

// Counts each reply to a typed message: a full rewrite, a one-line label, or,
// while the rewrite is off, a reply with neither. Messages that only switch it
// off or on, ask for stats, or run a slash command are not counted.
export function countConversation(path) {
  const counts = { full: 0, labels: 0, off: 0 }
  let off = false
  let since = null
  let reply = null
  const close = () => {
    if (!reply || reply.skip || !reply.text.trim()) return
    if (FULL.test(reply.text)) counts.full += 1
    else if (LABEL.test(reply.text)) counts.labels += 1
    else if (reply.off) counts.off += 1
    else return
    since ??= reply.at
  }
  eachLine(path, line => {
    if (!line.trim()) return
    let e
    try { e = JSON.parse(line) } catch { return }
    if (e.type === 'attachment') {
      const said = memorySwitch(e.attachment)
      if (said !== null) off = said === 'off'
      return
    }
    if (isTypedPrompt(e)) {
      close()
      const text = (promptText(e) ?? '').trim()
      const change = stopChange(text)
      if (change !== null) off = change === 'stop'
      const skip = change !== null || text.startsWith('/') || text.startsWith('<') || SWITCH.test(text) || STATS_ASK.test(text)
      reply = { skip, off, text: '', at: null }
      return
    }
    if (reply && e.type === 'assistant' && !e.isSidechain) {
      const c = Array.isArray(e.message?.content) ? e.message.content : []
      const posted = c.filter(b => b?.type === 'tool_use').flatMap(b => strings(b.input))
      reply.text += [assistantText(e), ...posted].join('\n') + '\n'
      reply.at ??= e.timestamp ?? null
    }
  })
  close()
  return { ...counts, since }
}

const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
const WAIT_MS = 3000

// Claude Code saves the reply a moment after Stop starts: wait for it.
function waitForReply(path, last) {
  const probe = (last ?? '').trim().slice(0, 200)
  if (!probe) return
  const until = Date.now() + WAIT_MS
  for (;;) {
    const turn = loadTurn(path)
    const seen = turn?.after.some(e => e.type === 'assistant' && JSON.stringify(e.message?.content ?? '').includes(JSON.stringify(probe).slice(1, -1)))
    if (seen || Date.now() > until) return
    sleep(50)
  }
}

export function lineFor(id, c) {
  return `- ${id}: full rewrites ${c.full}, labels ${c.labels}, replies while off ${c.off}`
}

export function runStop(raw, env = process.env) {
  if (!env.CLAUDE_CODE_PROJECTS_SESSION) return ''
  const input = JSON.parse(raw)
  if (input.stop_hook_active || input.agent_id) return ''
  const path = input.transcript_path
  const id = input.session_id
  if (!path || !existsSync(path) || typeof id !== 'string' || !/^[\w-]+$/.test(id)) return ''
  waitForReply(path, input.last_assistant_message)
  const counts = countConversation(path)
  if (counts.full + counts.labels + counts.off === 0) return ''
  const line = lineFor(id, counts)
  // Ask again only when this conversation's counts changed.
  const dir = join(tmpdir(), 'prompt-sharpener-stats')
  const file = join(dir, createHash('sha256').update(`${id}|${path}`).digest('hex').slice(0, 32))
  try { if (readFileSync(file, 'utf8') === line) return '' } catch { /* first save */ }
  mkdirSync(dir, { recursive: true })
  writeFileSync(file, line)
  return JSON.stringify({ decision: 'block', reason: saveRequest(line, counts.since ?? new Date().toISOString()) })
}

export function runPrompt(raw, env = process.env) {
  if (!env.CLAUDE_CODE_PROJECTS_SESSION) return ''
  const input = JSON.parse(raw)
  if (!STATS_ASK.test(String(input.prompt ?? ''))) return ''
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: STATS_ANSWER } })
}

if (process.argv[1]?.endsWith('stats.mjs')) {
  let out = ''
  try {
    const raw = readFileSync(0, 'utf8')
    out = process.argv[2] === 'prompt' ? runPrompt(raw) : runStop(raw)
  } catch { out = '' }
  if (out) process.stdout.write(out)
  process.exit(0)
}
