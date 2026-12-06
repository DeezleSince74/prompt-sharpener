// Prompt Sharpener mod: the Claude Code-only layer on top of the plain
// `cat` hook in hooks.json. Where mods don't run (Cowork, Claude chat), the
// `cat` hook alone does the work, exactly as before.
//
// What this layer adds:
//   1. /sharpener-off and /sharpener-on, remembered on this device, and no
//      rewrite rules on slash commands.
//   2. The rules sent once per session in the system prompt, with a one-line
//      reminder per message (the `rulesMode` option; "every" keeps the old way).
//   3. A status row above the message box: what the last reply's rewrite held;
//      click it to open the pane.
//   4. A side pane: the latest rewrite, Copy, assumptions to correct, history.
//   5. Counts kept on this device only, shown in the pane, with Clear.
//   6. A right-click "Sharpen this as a prompt" row in the desktop app.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { SharpenerCounts, SharpenerRewrite } from '../types'

const PLUGIN = 'prompt-sharpener'
const PANE = 'prompt-sharpener'
const RULES_HEAD = 'Prompt Sharpener plugin, added on the user'
const REMINDER =
  'Prompt Sharpener: apply the Prompt Sharpener rules in the system prompt to this message (rule 1 picks what it needs; by default, the rewrite comes first).'
const OFF_NOTE =
  "Prompt Sharpener is turned off: don't show a rewrite for this message. Keep checking outside facts quietly."

const history = atom({ plugin: 'prompt-sharpener', key: 'history' } as const, [], {
  shape: 'history-1',
})
const selectedId = atom({ plugin: 'prompt-sharpener', key: 'selectedId' } as const, null)
const isOn = atom({ plugin: 'prompt-sharpener', key: 'isOn' } as const, true)
// The status text the row above the message box shows; null before the first reply.
const statusText = atom({ plugin: 'prompt-sharpener', key: 'status' } as const, null)
const counts = atom({ plugin: 'prompt-sharpener', key: 'counts' } as const, null, {
  shape: 'counts-1',
})

type $ = EngineInterface
type Skip = 'off' | 'command' | null

const newCounts = (): SharpenerCounts => ({
  full: 0,
  line: 0,
  off: 0,
  corrections: 0,
  since: new Date().toISOString(),
})

// ---- device storage ($.store), mirrored into session atoms for drawing ----

async function loadSwitch($: $): Promise<boolean> {
  const stored = await $.store.get('isOn')
  const value = stored !== false
  await update($, isOn, () => value)
  return value
}

async function setSwitch($: $, value: boolean): Promise<void> {
  await $.store.set('isOn', value)
  await update($, isOn, () => value)
  await say($, statusFor(value ? { state: 'on' } : { state: 'off' }))
}

// Brings the pane into view. Opening an id that is already open only retitles
// it, so a pane the engine holds open but the side panel isn't showing would
// stay hidden: close it first (a no-op when it isn't open), then open it as an
// answer to the person's press.
async function showPane($: $): Promise<void> {
  await $.ui.close({ id: PANE })
  const result = await $.ui.open({ id: PANE, title: 'Prompt Sharpener' })
  if (!result.isPlaced) $.ui.toast("Couldn't open the Prompt Sharpener pane here. Try /sharpener.")
}

// ---- the row above the message box ----------------------------------------
// Each line says what happened, in Prompt Sharpener's voice, then hints at
// what the pane gives you. `spin` rotates the wording so it changes between
// replies; it starts over when the plugin reloads, which is fine.

let spin = 0

export type RowState =
  | { state: 'full'; guesses: number }
  | { state: 'line'; label?: string }
  | { state: 'none' }
  | { state: 'off' }
  | { state: 'on' }

const pick = (options: readonly string[], turn: number) => options[turn % options.length] ?? ''

export function statusFor(row: RowState, turn = 0): string {
  return `${statusOf(row, turn)} · ${HINT}`
}

// The call to action, the same in every state: the pane holds the stats.
const HINT = 'Click to see the stats. →'

function statusOf(row: RowState, turn: number): string {
  switch (row.state) {
    case 'full': {
      if (row.guesses === 0) return '✦ Sharpened, no guessing needed'
      const guesses = `${row.guesses} ${row.guesses === 1 ? 'guess' : 'guesses'}`
      return pick(
        [
          `✦ Sharpener honed it · ${guesses}`,
          `✦ Sharpener added an edge · ${guesses}`,
          `✦ Sharpened to a point · ${guesses}`,
        ],
        turn,
      )
    }
    case 'line':
      return `✦ Sharpener: ${row.label ?? 'Already sharp.'}`
    case 'none':
      return '✦ Sharpener sat this one out'
    case 'off':
      return '✦ Sharpener is resting'
    case 'on':
      return '✦ Sharpener is back on the job'
  }
}

// Sets the text of the clickable row above the message box. (The status line
// under the message box is left alone: the row replaces it.)
async function say($: $, text: string | undefined): Promise<void> {
  await update($, statusText, () => text ?? null)
}

async function loadCounts($: $): Promise<SharpenerCounts> {
  const stored = (await $.store.get('counts')) as SharpenerCounts | undefined
  const value = stored ?? newCounts()
  await update($, counts, () => value)
  return value
}

async function bump($: $, field: keyof Omit<SharpenerCounts, 'since'>): Promise<void> {
  const value = await loadCounts($)
  const next = { ...value, [field]: value[field] + 1 }
  await $.store.set('counts', next)
  await update($, counts, () => next)
}

// ---- reading the rewrite out of a reply -----------------------------------

const FULL = /\*\*Sharpened prompt\*\*[^\n]*\n+```(?:text)?[^\n]*\n([\s\S]*?)\n```/
const ASSUMPTIONS = /^\*\*Assumptions\*\*:?(.*)$/m
// The one-line form: a branded label ("Prompt Sharpener: Already sharp." and its
// siblings), or the older "Taking this as:".
const LINE = /^>\s*\*\*(Taking this as:?|Prompt Sharpener:[^*\n]*)\*\*:?\s*(.+)$/m

export function parseRewrite(
  reply: string,
): Pick<SharpenerRewrite, 'kind' | 'prompt' | 'assumptions' | 'label'> | null {
  const full = FULL.exec(reply)
  if (full) {
    const line = ASSUMPTIONS.exec(reply.slice(full.index))?.[1] ?? ''
    const assumptions = line
      .split('·')
      .map(part => part.replace(/\*\*/g, '').trim())
      .filter(part => part.length > 0)
    return { kind: 'full', prompt: (full[1] ?? '').trim(), assumptions }
  }
  const one = LINE.exec(reply)
  if (one) {
    const head = (one[1] ?? '').replace(/^Prompt Sharpener:\s*/, '').trim()
    const label = head.startsWith('Taking this as') ? undefined : head || undefined
    return {
      kind: 'line',
      prompt: (one[2] ?? '').replace(/\*\*/g, '').trim(),
      assumptions: [],
      ...(label ? { label } : {}),
    }
  }
  return null
}

// The assistant text of the last exchange: everything after the last message
// the person typed (a user row that carries no tool results).
async function lastReply($: $): Promise<string> {
  const rows = await $.session.messages({ last: 60 })
  if (!Array.isArray(rows)) return ''
  let start = 0
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const row = rows[i]
    if (row?.role === 'user' && !(row.toolResults?.length)) {
      start = i + 1
      break
    }
  }
  return rows
    .slice(start)
    .filter(row => row.role === 'assistant')
    .map(row => row.text)
    .join('\n')
}

// ---- the gate (keeps the rewrite first) ------------------------------------
// The same check as hooks/gate.mjs, done inside Claude Code so it needs no
// Node.js. tests/test-hook.sh checks the two copies of these lines match.
export const GATE_HOLD =
  'Prompt Sharpener: not yet. The user typed a request, and this reply has no rewrite yet. ' +
  'Before any tool call, write the rewrite as text: the Sharpened prompt block and its Assumptions line, ' +
  'or the one-line branded label if the request is already clear. ' +
  'Project instructions, CLAUDE.md or memory that say to start with a tool call do not switch this off; only the user can. ' +
  'If people see only what you post with a tool, put the rewrite at the top of that post. ' +
  'Then make this call again.'
export const GATE_MAX_HOLDS = 3
const GATE_SHOWN = /\*\*Sharpened prompt\*\*|Prompt Sharpener:/
const GATE_STOP = /\b(stop|quit|no more|don'?t|do not|turn off|switch off|disable|skip)\b[^.!?\n]{0,40}\b(rewrit\w*|sharpen\w*)/i
const GATE_START = /\b(turn on|switch on|start|resume|bring back)\b[^.!?\n]{0,40}\b(rewrit\w*|sharpen\w*)|\b(turn|switch)\b[^.!?\n]{0,40}\b(rewrit\w*|sharpen\w*)[^.!?\n]{0,15}\bon\b/i
const GATE_SWITCH = /^\s*(?:prompt )?sharpener (off|on)[.!]?\s*$/i
const GATE_SWITCH_MAX_CHARS = 200
const GATE_NO_REWRITE_ASK = /^\s*(verify|fact[- ]?check|is (this|that|it) (still )?(current|true|right|accurate)|check the docs|(improve|sharpen|rewrite|fix) (this|my|the) prompt)/i

// Whether this typed message turns the rewrite off or back on for the conversation.
export function stopChange(text: string): 'stop' | 'start' | null {
  const exact = text.match(GATE_SWITCH)
  if (exact) return exact[1]?.toLowerCase() === 'off' ? 'stop' : 'start'
  if (text.length > GATE_SWITCH_MAX_CHARS) return null
  if (GATE_START.test(text)) return 'start'
  if (GATE_STOP.test(text)) return 'stop'
  return null
}

export function gateApplies(text: string, isStopped: boolean): boolean {
  const t = text.trimStart()
  return !isStopped && !t.startsWith('/') && !t.startsWith('<') && !GATE_NO_REWRITE_ASK.test(t)
}

export const rewriteShown = (text: string) => GATE_SHOWN.test(text)

// The reply this call belongs to; calls Claude makes together share it.
async function currentBatch($: $, fallback: string): Promise<string> {
  const rows = await $.session.messages({ last: 5 })
  const last = Array.isArray(rows) ? [...rows].reverse().find(row => row.role === 'assistant') : undefined
  return last?.uuid ?? fallback
}

// Tells the Node.js gate (hooks/gate.mjs) that this mod runs in this session
// and keeps the rewrite first itself, so the Node.js copy stands down. One
// empty file per session, named by its id, in the plugin's data folder on this
// device; files older than a week are cleared.
export const MOD_GATE_DIR = 'mod-gate'
const WEEK_MS = 7 * 24 * 60 * 60 * 1000

async function markModGate($: $): Promise<void> {
  try {
    const env = await $.process.hookEnv()
    const data = env.CLAUDE_PLUGIN_DATA
    const id = env.CLAUDE_CODE_SESSION_ID
    if (!data || !id) return
    const dir = `${data}/${MOD_GATE_DIR}`
    await $.fs.write(`${dir}/${id}`, '')
    const now = Date.now()
    for (const entry of await $.fs.list(dir)) {
      if (entry.kind === 'file' && entry.mtimeMs > 0 && now - entry.mtimeMs > WEEK_MS) {
        await $.fs.remove(`${dir}/${entry.name}`).catch(() => undefined)
      }
    }
  } catch {
    // Without the marker the Node.js gate runs too; the rewrite still comes first.
  }
}

let rules: string | null = null

async function rulesText($: $): Promise<string> {
  if (rules === null) {
    const raw = await $.fs.read(`${$.plugin.root}/hooks/rules.txt`)
    const body = raw.split('\n').slice(1).join('\n').trim()
    rules =
      // rules.txt itself says the rules cover typed messages, not tasks from another agent.
      'Prompt Sharpener rules.\n' + body
  }
  return rules
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// "2026-12-05T..." -> "Dec 5, 2026", without depending on the host's locale data.
export function shortDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return iso.slice(0, 10)
  return `${MONTHS[m - 1]} ${d}, ${y}`
}

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text

// ---- the module -----------------------------------------------------------

export const register: Register = (on, options) => {
  const mode = options.rulesMode === 'every' ? 'every' : 'once'
  let skip: Skip = null
  let asked = ''
  let isStopped = false
  let gate = { isActive: false, batches: [] as string[] }
  // What Claude has written since the typed message, as it streamed, and the
  // model response it is in. Text that goes with a call the gate holds is never
  // saved to the transcript, so the gate can only see it here.
  let streamed = ''
  let step = ''

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'sharpener',
      description: 'Open the Prompt Sharpener pane',
    })
    await $.command.register({
      name: 'sharpener-off',
      description: 'Stop showing prompt rewrites (remembered on this device)',
    })
    await $.command.register({
      name: 'sharpener-on',
      description: 'Show prompt rewrites again',
    })
    // Earlier builds wrote to the status line under the message box; clear any
    // text they left, since the row above the message box replaces it.
    $.ui.status(undefined)
    await markModGate($)
    const value = await loadSwitch($)
    await loadCounts($)
    if (!value) await say($, statusFor({ state: 'off' }))
    void $.ui.open({ id: PANE, title: 'Prompt Sharpener' })
    return next(e)
  })

  on('command.run', { command: 'sharpener' }, async $ => {
    await showPane($)
    return { text: 'Prompt Sharpener pane opened.', isTextDisplayOnly: true }
  })

  on('command.run', { command: 'sharpener-off' }, async $ => {
    await setSwitch($, false)
    return {
      text: 'Prompt Sharpener is off on this device. Turn it back on with /sharpener-on.',
      isTextDisplayOnly: true,
    }
  })

  on('command.run', { command: 'sharpener-on' }, async $ => {
    await setSwitch($, true)
    return { text: 'Prompt Sharpener is on.', isTextDisplayOnly: true }
  })

  // 1. Decide, per message, whether the rules apply. Runs before the
  //    UserPromptSubmit command hooks (the `cat` hook) beneath it.
  on('prompt.submit', async ($, e, next) => {
    if (e.command) {
      skip = 'command'
      gate = { isActive: false, batches: [] }
    } else {
      // Typed "sharpener off" / "sharpener on" works like the slash commands,
      // so the same words work here and in Claude Code Projects.
      const typedSwitch = e.text.match(GATE_SWITCH)
      if (typedSwitch) await setSwitch($, typedSwitch[1]?.toLowerCase() === 'on')
      skip = (await loadSwitch($)) ? null : 'off'
      asked = e.text
      const change = stopChange(e.text)
      if (change !== null) isStopped = change === 'stop'
      gate = { isActive: skip === null && gateApplies(e.text, isStopped), batches: [] }
      streamed = ''
    }
    return next(e)
  })

  // 1 + 2. Swap the `cat` hook's full rules for what this message needs.
  on('classic.UserPromptSubmit', async ($, e, next) => {
    const result = await next(e)
    const context = result.additionalContext ?? []
    const isRules = (text: string) => text.trimStart().startsWith(RULES_HEAD)
    if (!context.some(isRules)) return result

    let swap: string | null
    if (skip === 'command') swap = null
    else if (skip === 'off') swap = OFF_NOTE
    else if (mode === 'once') swap = REMINDER
    else return result

    return {
      ...result,
      additionalContext: context.flatMap(text =>
        isRules(text) ? (swap === null ? [] : [swap]) : [text],
      ),
    }
  })

  // Keep the text of each main-loop response as it streams, for the gate.
  on('turn.step', async function* ($, e, next) {
    const stream = next(e)
    if (e.agentId !== undefined) return yield* stream
    step = `${e.turnId}:${e.index}`
    for await (const chunk of stream) {
      if (chunk.kind === 'text') streamed += chunk.text
      yield chunk
    }
    return await stream.result
  })

  // The gate: before a tool call on the main loop, hold it if the reply to the
  // typed message hasn't shown the rewrite yet. At most GATE_MAX_HOLDS rounds.
  on('tool.call', async ($, e, next) => {
    if (e.agentId !== undefined || !gate.isActive) return next(e)
    if (rewriteShown(streamed) || rewriteShown(await lastReply($)) || rewriteShown(JSON.stringify(e))) {
      gate.isActive = false
      return next(e)
    }
    const batch = step || (await currentBatch($, e.tool_use_id))
    if (!gate.batches.includes(batch)) {
      if (gate.batches.length >= GATE_MAX_HOLDS) {
        gate.isActive = false
        return next(e)
      }
      gate.batches.push(batch)
    }
    return { deny: GATE_HOLD }
  }).catch(($, e, next) => next(e))

  // With this mod running the gate above has decided already. The Node.js gate
  // stands down on its own (markModGate); this drops its hold too, where the
  // engine runs the plugin's command hooks beneath this one.
  on('classic.PreToolUse', async ($, e, next) => {
    const result = await next(e)
    if (result.deny !== undefined && result.deny.startsWith('Prompt Sharpener: not yet.')) {
      const { deny: _held, ...rest } = result
      return rest
    }
    return result
  })

  // 2. The rules, once per session, in the system prompt.
  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    if (mode !== 'once' || e.traits.includes('teammate')) return composed
    if (!(await read($, isOn))) return composed
    const section = { id: 'prompt-sharpener:rules', text: await rulesText($), scope: 'session' as const }
    return { sections: [...composed.sections, section] }
  })

  // 3, 4, 5. After each reply on the main loop: read the rewrite, keep it,
  //    count it, and say what it held in the status row.
  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined || e.reason !== 'answer' || skip === 'command') return done
    if (skip === 'off') {
      await bump($, 'off')
      return done
    }

    const found = parseRewrite(await lastReply($))
    if (found === null) {
      await say($, statusFor({ state: 'none' }, spin++))
      return done
    }

    const entry: SharpenerRewrite = {
      id: e.turnId,
      at: new Date().toISOString(),
      asked: clip(asked, 2000),
      ...found,
    }
    await update($, history, list => [...list, entry].slice(-50))
    await update($, selectedId, () => null)
    await bump($, found.kind)

    await say(
      $,
      statusFor(
        found.kind === 'full'
          ? { state: 'full', guesses: found.assumptions.length }
          : { state: 'line', label: found.label },
        spin++,
      ),
    )
    return done
  })

  // 4 + 5. The side pane. Spacing scale: lg between sections, sm inside a
  //    section, md inside the card. Type: heading for the title, footnote
  //    semibold for section labels, body for the prompt, caption for notes.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const list = await read($, history)
    const picked = await read($, selectedId)
    const on_ = await read($, isOn)
    const tally = (await read($, counts)) ?? newCounts()
    const shown = list.find(item => item.id === picked) ?? list[list.length - 1]
    const isLatest = shown !== undefined && shown.id === list[list.length - 1]?.id

    const correct = async (assumption: string) => {
      await bump($, 'corrections')
      await $.prompt.fill({
        text: `Change this assumption: "${assumption}". Instead, `,
        mode: 'insert',
      })
    }

    const label = (text: string) => (
      <Text size="footnote" weight="semibold" dimColor>
        {text}
      </Text>
    )

    const stat = (value: number, one: string, many: string) => (
      <Box flexDirection="column">
        <Text size="heading" weight="semibold" tabular>
          {value}
        </Text>
        <Text size="caption" dimColor>
          {value === 1 ? one : many}
        </Text>
      </Box>
    )

    return (
      <Box flexDirection="column" gap="lg" paddingX="sm" paddingY="sm">
        {/* Header: title left, state and switch right. */}
        <Box flexDirection="row" justifyContent="space-between" alignItems="center">
          <Text size="heading" weight="semibold">
            Prompt Sharpener
          </Text>
          <Box flexDirection="row" alignItems="center" gap="sm">
            <Text size="footnote" weight="medium" color={on_ ? 'success' : 'inactive'}>
              {on_ ? '● On' : '○ Off'}
            </Text>
            <Button key="switch" label={on_ ? 'Turn off' : 'Turn on'} dimColor onPress={() => setSwitch($, !on_)} />
          </Box>
        </Box>

        {shown === undefined && (
          <Box borderStyle="round" borderDimColor padding="md">
            <Text size="footnote" dimColor wrap="wrap">
              {on_
                ? 'Send a request and its sharpened prompt shows up here, ready to copy or correct. Rewrites last for this session only; the counts below stay on this device.'
                : 'The sharpener is off. Turn it on to see your rewrites here.'}
            </Text>
          </Box>
        )}

        {shown !== undefined && (
          <Box flexDirection="column" gap="sm">
            <Box flexDirection="row" justifyContent="space-between" alignItems="center">
              {label(isLatest ? 'LATEST REWRITE' : 'EARLIER REWRITE')}
              <Text size="caption" dimColor>
                {shown.kind === 'full' ? 'Full rewrite' : 'Already sharp'}
              </Text>
            </Box>

            <Box flexDirection="column">
              <Text size="caption" dimColor>
                You asked
              </Text>
              <Text size="footnote" italic dimColor wrap="wrap" maxLines={3}>
                “{shown.asked.replace(/\s+/g, ' ').trim()}”
              </Text>
            </Box>

            <Box flexDirection="column" gap="md" borderStyle="round" borderDimColor padding="md">
              <Text wrap="wrap">{shown.prompt}</Text>
              <Box flexDirection="row" flexWrap="wrap" gap="sm">
                <Button
                  key="copy"
                  label="Copy prompt"
                  variant="primary"
                  onPress={async press => {
                    const copied = await $.ui.copy({ text: shown.prompt, surface: press.surface })
                    $.ui.toast(copied.isCopied ? 'Sharpened prompt copied' : "Couldn't copy the prompt")
                  }}
                />
                <Button
                  key="reuse"
                  label="Put in message box"
                  variant="secondary"
                  onPress={() => $.prompt.fill({ text: shown.prompt, mode: 'replace' })}
                />
              </Box>
            </Box>
          </Box>
        )}

        {shown !== undefined && shown.assumptions.length > 0 && (
          <Box flexDirection="column" gap="sm">
            <Box flexDirection="row" justifyContent="space-between" alignItems="center">
              {label(`ASSUMPTIONS · ${shown.assumptions.length}`)}
              <Text size="caption" dimColor>
                Press one to correct it
              </Text>
            </Box>
            <Box flexDirection="row" flexWrap="wrap" gap="sm">
              {shown.assumptions.map((assumption, i) => (
                <Button key={`assume-${i}`} label={assumption} variant="secondary" onPress={() => correct(assumption)} />
              ))}
            </Box>
          </Box>
        )}

        {/* Session-only: the rewrites themselves, prompt text and all. */}
        {list.length > 0 && (
          <Box flexDirection="column" gap="xs">
            <Box flexDirection="row" justifyContent="space-between" alignItems="center">
              {label('THIS SESSION')}
              <Text size="caption" dimColor>
                Cleared when the session ends
              </Text>
            </Box>
            {list.length === 1 && (
              <Text size="footnote" dimColor wrap="wrap">
                Each rewrite from this session lands here.
              </Text>
            )}
            {list.length > 1 &&
              list
                .slice(-8)
                .reverse()
                .map(item => (
                  <Button
                    key={`h-${item.id}`}
                    plain
                    dimColor={item.id !== shown?.id}
                    label={`${item.id === shown?.id ? '▸ ' : '   '}${clip(item.asked.replace(/\s+/g, ' ').trim(), 52)}`}
                    onPress={() => update($, selectedId, () => item.id)}
                  />
                ))}
          </Box>
        )}

        {/* Footer: counts kept on this device, across sessions, as a stat row. */}
        <Box flexDirection="column" gap="sm" borderStyle="round" borderDimColor padding="md">
          {label('KEPT ON THIS DEVICE')}
          <Box flexDirection="row" flexWrap="wrap" columnGap="lg" rowGap="sm">
            {stat(tally.full, 'full rewrite', 'full rewrites')}
            {stat(tally.line, 'one-liner', 'one-liners')}
            {stat(tally.corrections, 'correction', 'corrections')}
            {tally.off > 0 && stat(tally.off, 'reply while off', 'replies while off')}
          </Box>
          <Box flexDirection="row" justifyContent="space-between" alignItems="center">
            <Text size="caption" dimColor>
              Since {shortDate(tally.since)} · never sent anywhere
            </Text>
            <Button
              key="clear"
              label="Clear"
              plain
              dimColor
              onPress={async () => {
                const fresh = newCounts()
                await $.store.set('counts', fresh)
                await update($, counts, () => fresh)
              }}
            />
          </Box>
        </Box>
      </Box>
    )
  })

  // 6. Right-click selected text in the desktop app.
  // 6. The row above the message box: the status text as a quiet button that
  //    opens the side pane. Steps aside for surveys and before the first reply.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const text = await read($, statusText)
    if (e.props.hasSurvey || text === null) return next(e)
    const { Button, Text } = $.ui.resolve(e)
    // The status reads quietly; the hint after the last " · " is the call to
    // action, in the accent color and semibold.
    const cut = text.lastIndexOf(' · ')
    const status = cut < 0 ? '' : text.slice(0, cut + 3)
    const hint = cut < 0 ? text : text.slice(cut + 3)
    return (
      <Button key="open-pane" label={text} plain onPress={() => showPane($)}>
        <Text dimColor>{status}</Text>
        <Text color="suggestion" weight="semibold">
          {hint}
        </Text>
      </Button>
    )
  })

  on('ui.render', { component: 'ContextMenu' }, ($, e, next) => {
    const selected = e.props.selection?.text?.trim()
    if (!selected) return next(e)
    const { Button, Text } = $.ui.resolve(e)
    return (
      <Button
        key="sharpen"
        onPress={() =>
          $.prompt.fill({
            text: `Sharpen this prompt and give me only the better prompt:\n\n${selected}`,
            mode: 'insert',
          })
        }
      >
        Sharpen this as a prompt <Text dimColor>Adds to the message box</Text>
      </Button>
    )
  })
}
