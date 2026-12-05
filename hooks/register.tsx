// Prompt Sharpener mod: the Claude Code-only layer on top of the plain
// `cat` hook in hooks.json. Where mods don't run (Cowork, Claude chat), the
// `cat` hook alone does the work, exactly as before.
//
// What this layer adds:
//   1. /sharpener-off and /sharpener-on, remembered on this device, and no
//      rewrite rules on slash commands.
//   2. The rules sent once per session in the system prompt, with a one-line
//      reminder per message (the `rulesMode` option; "every" keeps the old way).
//   3. A status line: what the last reply's rewrite held.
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
  $.ui.status(value ? undefined : 'Sharpener: off')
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
const LINE = /^>\s*\*\*Taking this as:?\*\*:?\s*(.+)$/m

export function parseRewrite(
  reply: string,
): Pick<SharpenerRewrite, 'kind' | 'prompt' | 'assumptions'> | null {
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
    return { kind: 'line', prompt: (one[1] ?? '').replace(/\*\*/g, '').trim(), assumptions: [] }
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

let rules: string | null = null

async function rulesText($: $): Promise<string> {
  if (rules === null) {
    const raw = await $.fs.read(`${$.plugin.root}/hooks/rules.txt`)
    const body = raw.split('\n').slice(1).join('\n').trim()
    rules =
      'Prompt Sharpener rules. They apply to each message the user types to you directly, ' +
      'not to tasks another agent hands you.\n' +
      body
  }
  return rules
}

const clip = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text

// ---- the module -----------------------------------------------------------

export const register: Register = (on, options) => {
  const mode = options.rulesMode === 'every' ? 'every' : 'once'
  let skip: Skip = null
  let asked = ''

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
    const value = await loadSwitch($)
    await loadCounts($)
    if (!value) $.ui.status('Sharpener: off')
    void $.ui.open({ id: PANE, title: 'Prompt Sharpener' })
    return next(e)
  })

  on('command.run', { command: 'sharpener' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Prompt Sharpener' })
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
    } else {
      skip = (await loadSwitch($)) ? null : 'off'
      asked = e.text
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

  // 2. The rules, once per session, in the system prompt.
  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    if (mode !== 'once' || e.traits.includes('teammate')) return composed
    if (!(await read($, isOn))) return composed
    const section = { id: 'prompt-sharpener:rules', text: await rulesText($), scope: 'session' as const }
    return { sections: [...composed.sections, section] }
  })

  // 3, 4, 5. After each reply on the main loop: read the rewrite, keep it,
  //    count it, and say what it held on the status line.
  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId !== undefined || e.reason !== 'answer' || skip === 'command') return done
    if (skip === 'off') {
      await bump($, 'off')
      return done
    }

    const found = parseRewrite(await lastReply($))
    if (found === null) {
      $.ui.status('Sharpener: no rewrite this time')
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

    const n = found.assumptions.length
    $.ui.status(
      found.kind === 'full'
        ? `Sharpener: sharpened · ${n} assumption${n === 1 ? '' : 's'}`
        : 'Sharpener: taken as stated',
    )
    return done
  })

  // 4 + 5. The side pane.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Text } = $.ui.resolve(e)
    const list = await read($, history)
    const picked = await read($, selectedId)
    const on_ = await read($, isOn)
    const tally = (await read($, counts)) ?? newCounts()
    const shown = list.find(item => item.id === picked) ?? list[list.length - 1]

    const correct = async (assumption: string) => {
      await bump($, 'corrections')
      await $.prompt.fill({
        text: `Change this assumption: "${assumption}". Instead, `,
        mode: 'insert',
      })
    }

    return (
      <Box flexDirection="column" gap={1}>
        <Box gap={1}>
          <Text bold>{on_ ? 'On' : 'Off'}</Text>
          <Button key="switch" label={on_ ? 'Turn off' : 'Turn on'} onPress={() => setSwitch($, !on_)} />
        </Box>

        {shown === undefined && (
          <Text dimColor>
            {on_ ? 'Your next request will show its sharpened prompt here.' : 'Turn the sharpener on to see rewrites here.'}
          </Text>
        )}

        {shown !== undefined && (
          <Box flexDirection="column">
            <Text bold>{shown.kind === 'full' ? 'Sharpened prompt' : 'Taking this as'}</Text>
            <Text dimColor wrap="wrap">You asked: {clip(shown.asked, 240)}</Text>
            <Text wrap="wrap">{shown.prompt}</Text>
            <Box gap={1} marginTop={1}>
              <Button
                key="copy"
                label="Copy prompt"
                onPress={async press => {
                  const copied = await $.ui.copy({ text: shown.prompt, surface: press.surface })
                  $.ui.toast(copied.isCopied ? 'Sharpened prompt copied' : "Couldn't copy the prompt")
                }}
              />
              <Button
                key="reuse"
                label="Put in message box"
                onPress={() => $.prompt.fill({ text: shown.prompt, mode: 'replace' })}
              />
            </Box>
          </Box>
        )}

        {shown !== undefined && shown.assumptions.length > 0 && (
          <Box flexDirection="column">
            <Text bold>Assumptions</Text>
            <Text dimColor>Press one to correct it in your next message.</Text>
            {shown.assumptions.map((assumption, i) => (
              <Button key={`assume-${i}`} label={`· ${assumption}`} onPress={() => correct(assumption)} />
            ))}
          </Box>
        )}

        {list.length > 1 && (
          <Box flexDirection="column">
            <Text bold>This session</Text>
            {list
              .slice(-8)
              .reverse()
              .map(item => (
                <Button
                  key={`h-${item.id}`}
                  label={`${item.id === shown?.id ? '▸ ' : ''}${clip(item.asked.replace(/\s+/g, ' '), 48)}`}
                  onPress={() => update($, selectedId, () => item.id)}
                />
              ))}
          </Box>
        )}

        <Box flexDirection="column">
          <Text bold>Counted on this device only</Text>
          <Text dimColor wrap="wrap">
            {tally.full} full rewrites · {tally.line} one-liners · {tally.off} replies while off ·{' '}
            {tally.corrections} corrections, since {tally.since.slice(0, 10)}. Nothing is sent anywhere.
          </Text>
          <Button
            key="clear"
            label="Clear counts"
            onPress={async () => {
              const fresh = newCounts()
              await $.store.set('counts', fresh)
              await update($, counts, () => fresh)
            }}
          />
        </Box>
      </Box>
    )
  })

  // 6. Right-click selected text in the desktop app.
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
