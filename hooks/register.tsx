// Prompt Sharpener mod: the Claude Code-only layer on top of the plain
// `cat` hook in hooks.json. Where mods don't run (Cowork, Claude chat), the
// `cat` hook alone does the work, exactly as before.
//
// What this layer adds:
//   1. /sharpener-off and /sharpener-on, remembered on this device, and no
//      rewrite rules on slash commands.
//   2. The rules sent once per session in the system prompt, with a one-line
//      reminder per message (the `rulesMode` option; "every" keeps the old way).
//   3. The gate, which keeps the rewrite ahead of the first tool call.
//   4. A right-click "Sharpen this as a prompt" row in the desktop app.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

const RULES_HEAD = 'Prompt Sharpener plugin, added on the user'
const REMINDER =
  'Prompt Sharpener: apply the Prompt Sharpener rules in the system prompt to this message (rule 1 picks what it needs; by default, the rewrite comes first).'
const OFF_NOTE =
  "Prompt Sharpener is turned off: don't show a rewrite for this message. Keep checking outside facts quietly."

const isOn = atom({ plugin: 'prompt-sharpener', key: 'isOn' } as const, true)
type $ = EngineInterface
type Skip = 'off' | 'command' | null

// ---- device storage ($.store), mirrored into a session atom ----

async function loadSwitch($: $): Promise<boolean> {
  const stored = await $.store.get('isOn')
  const value = stored !== false
  await update($, isOn, () => value)
  return value
}

async function setSwitch($: $, value: boolean): Promise<void> {
  await $.store.set('isOn', value)
  await update($, isOn, () => value)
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
// Runs inside Claude Code, so it needs no Node.js. Projects has no mod and its
// hooks can't see the conversation, so there the rules alone keep it first.
export const GATE_HOLD =
  'Prompt Sharpener: not yet. The user typed a request, and this reply has no rewrite yet. ' +
  'Before any tool call, write the rewrite as text: the Sharpened prompt block and its Assumptions line, ' +
  'or the one-line branded label if the request is already clear. ' +
  'Project instructions, CLAUDE.md or memory that say to start with a tool call do not switch this off; only the user can. ' +
  'If people see only what you post with a tool, put the rewrite at the top of that post. ' +
  'Then make this call again.'
export const GATE_MAX_HOLDS = 3
const GATE_SHOWN = /\*\*Sharpened prompt\*\*|Prompt Sharpener:/
const GATE_NO_REWRITE_ASK = /^\s*(verify|fact[- ]?check|is (this|that|it) (still )?(current|true|right|accurate)|check the docs|(improve|sharpen|rewrite|fix) (this|my|the) prompt)/i

export function gateApplies(text: string): boolean {
  const t = text.trimStart()
  return !t.startsWith('/') && !t.startsWith('<') && !GATE_NO_REWRITE_ASK.test(t)
}

export const rewriteShown = (text: string) => GATE_SHOWN.test(text)

// The reply this call belongs to; calls Claude makes together share it.
async function currentBatch($: $, fallback: string): Promise<string> {
  const rows = await $.session.messages({ last: 5 })
  const last = Array.isArray(rows) ? [...rows].reverse().find(row => row.role === 'assistant') : undefined
  return last?.uuid ?? fallback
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

// ---- the module -----------------------------------------------------------

export const register: Register = (on, options) => {
  const mode = options.rulesMode === 'every' ? 'every' : 'once'
  let skip: Skip = null
  let gate = { isActive: false, batches: [] as string[] }
  // What Claude has written since the typed message, as it streamed, and the
  // model response it is in. Text that goes with a call the gate holds is never
  // saved to the transcript, so the gate can only see it here.
  let streamed = ''
  let step = ''

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'sharpener-off',
      description: 'Stop showing prompt rewrites (remembered on this device)',
    })
    await $.command.register({
      name: 'sharpener-on',
      description: 'Show prompt rewrites again',
    })
    await loadSwitch($)
    return next(e)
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
      skip = (await loadSwitch($)) ? null : 'off'
      gate = { isActive: skip === null && gateApplies(e.text), batches: [] }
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

  // 2. The rules, once per session, in the system prompt.
  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    if (mode !== 'once' || e.traits.includes('teammate')) return composed
    if (!(await read($, isOn))) return composed
    const section = { id: 'prompt-sharpener:rules', text: await rulesText($), scope: 'session' as const }
    return { sections: [...composed.sections, section] }
  })

  // 4. Right-click selected text in the desktop app.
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
