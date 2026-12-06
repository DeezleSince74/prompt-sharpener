// Prompt Sharpener: exact counts in Claude Code Projects.
//
// In Projects, hooks can't read the conversation file (its path leads nowhere
// in the sandbox), project memory is a hosted store only Claude can write, and a
// typed message reaches hooks wrapped in <wake><project><message from="human">.
// So the plugin counts from what each hook is handed, and Claude copies:
// - UserPromptSubmit ("prompt"): take the typed words out of the wrapper. For
//   "sharpener stats", tell Claude how to answer; otherwise note a reply is due.
// - PreToolUse ("tool"): a reply posted with a tool is noted as holding a
//   rewrite, a label or neither (never its text).
// - Stop: sort the reply (its text plus those notes), add it to this
//   conversation's counts, and ask Claude to set this conversation's one line in
//   prompt-sharpener.md in project memory. A line is set, never added to, so a
//   missed save is put right by the next one.
// Runs only where CLAUDE_CODE_PROJECTS_SESSION is set; elsewhere it prints
// nothing (in Claude Code the mod keeps its own counts on the device). Keeps
// counts and flags in one small temp file per conversation and stores counts
// and an id in project memory, never prompt or reply text. No network or process
// calls; any error prints nothing.
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const STATS_ASK = /^\s*(?:prompt )?sharpener stats[.!?]?\s*$/i
const SWITCH = /^\s*(?:prompt )?sharpener (off|on)[.!]?\s*$/i
const FULL = /\*\*Sharpened prompt\*\*/
const LABEL = /Prompt Sharpener: (Already sharp|No edits needed|Sharp as written|Nothing to sharpen)\./
export const FILE = 'prompt-sharpener.md'

const ENTITIES = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&amp;': '&' }
const unescape = text => text.replace(/&(lt|gt|quot|#39|apos|amp);/g, m => ENTITIES[m])

// The words a person typed. In Projects the prompt is a <wake> envelope: the
// last <message from="human"> holds them; with none (a thread reporting back,
// a scheduled run), nobody typed, so null. Elsewhere the prompt is the text.
export function typedText(prompt) {
  const text = String(prompt ?? '')
  if (!/^\s*<wake\b/.test(text)) return text
  const found = [...text.matchAll(/<message\b[^>]*\bfrom="human"[^>]*>([\s\S]*?)<\/message>/g)]
  return found.length ? unescape(found[found.length - 1][1]) : null
}

export const STATS_ANSWER =
  'Prompt Sharpener stats were asked for. Answer in this conversation, never as a thread, and change nothing in project memory. ' +
  `Read ${FILE} in project memory. Each line "- <id>: full rewrites F, labels L, replies without a rewrite N" is one stretch of one conversation: add them all up. ` +
  'Open the reply with the line "> **Prompt Sharpener: Stats.** Counted since <date>." Take the date from the file\'s "Counted since:" line, which is in UTC: ' +
  'show it as a date in the user\'s time zone from the "Time zone:" line in project memory; if there is none, show it with "UTC" after it and, ' +
  'after the table, ask once which time zone to use and save the answer in project memory as "Time zone: <name>", for example America/New_York. ' +
  'Then a table with three rows: Full rewrites, One-line labels, Replies without a rewrite. Under it, one line: the plugin counts these itself, ' +
  'and "replies without a rewrite" covers replies while the sharpener is off and replies to messages that are not requests. ' +
  `If ${FILE} is missing or has none of these lines, say there are no counts yet.`

export function saveRequest(line, since) {
  return 'Prompt Sharpener stats, counted by the plugin: ' +
    `in project memory, in ${FILE}, set the line that starts with the same id to exactly:\n${line}\n` +
    'Add it if it is missing. ' +
    `If the file has no "Counted since:" line, add "Counted since: ${since}" at the top. ` +
    'Keep the "Counted since:" line, a "Time zone:" line, and the other lines in this same form as they are. ' +
    'Delete every other line in the file, such as older hand-kept totals or notes, since only the plugin counts. ' +
    'Use only the memory tool, and write no text.'
}

export const lineFor = (key, c) =>
  `- ${key}: full rewrites ${c.full}, labels ${c.labels}, replies without a rewrite ${c.none}`

// One small file per conversation. A new file (a new sandbox, say) gets a new
// id, so its line is added beside the old one instead of replacing it.
function stateFile(sessionId) {
  const dir = join(tmpdir(), 'prompt-sharpener-stats')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  return join(dir, createHash('sha256').update(String(sessionId)).digest('hex').slice(0, 32) + '.json')
}
function load(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch {
    return { key: randomUUID().slice(0, 8), since: new Date().toISOString(), counts: { full: 0, labels: 0, none: 0 }, pending: null, saved: '' }
  }
}
const save = (file, state) => writeFileSync(file, JSON.stringify(state), { mode: 0o600 })

export function runPrompt(input, env = process.env) {
  if (!env.CLAUDE_CODE_PROJECTS_SESSION) return ''
  const typed = typedText(input.prompt)
  const file = stateFile(input.session_id)
  const state = load(file)
  if (typed === null) {
    state.pending = null
  } else {
    const text = typed.trim()
    const isStats = STATS_ASK.test(text)
    const skip = isStats || SWITCH.test(text) || text.startsWith('/')
    state.pending = { prompt: input.prompt_id ?? null, skip, full: false, label: false, isCounted: false }
    save(file, state)
    if (isStats) return JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: STATS_ANSWER } })
    return ''
  }
  save(file, state)
  return ''
}

const strings = (v, out = []) => {
  if (typeof v === 'string') out.push(v)
  else if (Array.isArray(v)) v.forEach(x => strings(x, out))
  else if (v && typeof v === 'object') Object.values(v).forEach(x => strings(x, out))
  return out
}

export function runTool(input, env = process.env) {
  if (!env.CLAUDE_CODE_PROJECTS_SESSION || input.agent_id) return ''
  const file = stateFile(input.session_id)
  const state = load(file)
  if (!state.pending || state.pending.isCounted) return ''
  const posted = strings(input.tool_input).join('\n')
  if (FULL.test(posted)) state.pending.full = true
  else if (LABEL.test(posted)) state.pending.label = true
  else return ''
  save(file, state)
  return ''
}

export function runStop(input, env = process.env) {
  if (!env.CLAUDE_CODE_PROJECTS_SESSION || input.stop_hook_active || input.agent_id) return ''
  const file = stateFile(input.session_id)
  const state = load(file)
  const p = state.pending
  if (!p || p.skip || p.isCounted) return ''
  const text = String(input.last_assistant_message ?? '')
  if (p.full || FULL.test(text)) state.counts.full += 1
  else if (p.label || LABEL.test(text)) state.counts.labels += 1
  else state.counts.none += 1
  p.isCounted = true
  const id = String(input.session_id ?? 'conversation').replace(/[^\w-]/g, '').slice(0, 12)
  const line = lineFor(`${id}-${state.key}`, state.counts)
  const isChanged = line !== state.saved
  state.saved = line
  save(file, state)
  return isChanged ? JSON.stringify({ decision: 'block', reason: saveRequest(line, state.since) }) : ''
}

if (process.argv[1]?.endsWith('stats.mjs')) {
  let out = ''
  try {
    const input = JSON.parse(readFileSync(0, 'utf8'))
    const mode = process.argv[2]
    out = mode === 'prompt' ? runPrompt(input) : mode === 'tool' ? runTool(input) : runStop(input)
  } catch { out = '' }
  if (out) process.stdout.write(out)
  process.exit(0)
}
