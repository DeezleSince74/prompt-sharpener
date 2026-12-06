// Tests for the Prompt Sharpener mod (hooks/register.tsx).
// Run: claude plugin test .
import { expect, test } from 'claude-code/testing'

import { GATE_HOLD, gateApplies, parseRewrite, rewriteShown, shortDate, statusFor, stopChange } from '../hooks/register'

const RULES =
  "Prompt Sharpener plugin, added on the user's behalf to every message:\n1. Pick what this message needs."

const REPLY_FULL = [
  '**Sharpened prompt**',
  '```text',
  'Write a launch plan for my app.',
  'Goal: ship by June.',
  '```',
  '**Assumptions** · a mobile app · launch in the U.S. · no ad budget',
  '',
  'Here is the plan...',
].join('\n')

const TYPED = { wait: false, origin: { kind: 'composer' } } as const
const RUN = { origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } } as const

const REPLY_LINE = '> **Prompt Sharpener: Already sharp.** Converting 5 miles to km, one decimal place.\n\n8.0 km'
const REPLY_OLD_LINE = '> **Taking this as:** convert 5 miles to km, one decimal place.\n\n8.0 km'

// Stands in for the engine: a device store, the cat hook, a typed message.
function engine(on: any, opts: { isOn?: boolean } = {}) {
  const store = new Map<string, unknown>()
  if (opts.isOn === false) store.set('isOn', false)
  const filled: string[] = []
  on('store.get', (_: unknown, e: any) => ({ value: store.get(e.key) }))
  on('store.set', (_: unknown, e: any) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('prompt.submit', (_: unknown, e: any) => ({ text: e.text }))
  on('classic.UserPromptSubmit', () => ({ additionalContext: [RULES, 'other plugin'] }))
  on('prompt.fill', (_: unknown, e: any) => {
    filled.push(e.text)
    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  return { store, filled }
}

test('reads the full rewrite block and its assumptions', async () => {
  const found = parseRewrite(REPLY_FULL)
  expect(found?.kind).toBe('full')
  expect(found?.prompt).toBe('Write a launch plan for my app.\nGoal: ship by June.')
  expect(found?.assumptions).toEqual(['a mobile app', 'launch in the U.S.', 'no ad budget'])
})

test('reads the one-line rewrite', async () => {
  const found = parseRewrite(REPLY_LINE)
  expect(found?.kind).toBe('line')
  expect(found?.prompt).toBe('Converting 5 miles to km, one decimal place.')
  expect(found?.label).toBe('Already sharp.')
  for (const label of ['No edits needed.', 'Sharp as written.', 'Nothing to sharpen.']) {
    const other = parseRewrite(REPLY_LINE.replace('Already sharp.', label))
    expect(other?.kind).toBe('line')
  }
  // Older replies with "Taking this as:" still read.
  expect(parseRewrite(REPLY_OLD_LINE)?.prompt).toBe('convert 5 miles to km, one decimal place.')
})

test('a reply with no rewrite reads as none', async () => {
  expect(parseRewrite('Thanks! Glad it helped.')).toBeNull()
})

test('on, rules once: the full rules become a one-line reminder', async ($, on) => {
  engine(on)
  await $.prompt.submit({ ...TYPED, text: 'help me plan a launch' })
  const result = await $.classic.UserPromptSubmit({ prompt: 'help me plan a launch' })
  expect(result.additionalContext?.length).toBe(2)
  expect(result.additionalContext?.[0]).toMatch(/^Prompt Sharpener: apply the Prompt Sharpener rules/)
  expect(result.additionalContext?.[1]).toBe('other plugin')
})

test('rules every message: the full rules stay', { options: { rulesMode: 'every' } }, async ($, on) => {
  engine(on)
  await $.prompt.submit({ ...TYPED, text: 'help me plan a launch' })
  const result = await $.classic.UserPromptSubmit({ prompt: 'help me plan a launch' })
  expect(result.additionalContext?.[0]).toBe(RULES)
})

test('off: the rules become a do-not-rewrite note', async ($, on) => {
  engine(on, { isOn: false })
  await $.prompt.submit({ ...TYPED, text: 'help me plan a launch' })
  const result = await $.classic.UserPromptSubmit({ prompt: 'help me plan a launch' })
  expect(result.additionalContext?.[0]).toMatch(/turned off/)
})

test('/sharpener-off then /sharpener-on flip the stored switch', async ($, on) => {
  const { store } = engine(on)
  on('command.register', (_: unknown, e: any) => ({ value: { command: e.name } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const off = await $.command.run({ ...RUN, command: 'sharpener-off', args: '' })
  expect(off.text).toMatch(/off on this device/)
  expect(store.get('isOn')).toBe(false)
  await $.command.run({ ...RUN, command: 'sharpener-on', args: '' })
  expect(store.get('isOn')).toBe(true)
})

const PANE = {
  plugin: 'prompt-sharpener',
  component: 'Pane',
  requestId: 'prompt-sharpener',
  props: {
    title: 'Prompt Sharpener',
    isFocused: false,
    bodyColumns: 50,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

test('the pane shows the last rewrite and fills a correction, on every surface', async ($, on) => {
  const { filled, store } = engine(on)
  on('session.messages', () => ({
    value: [
      { role: 'user', text: 'help me plan a launch', toolUses: [] },
      { role: 'assistant', text: REPLY_FULL, toolUses: [] },
    ],
  }))
  on('turn.complete', (_: unknown, e: any) => ({ text: e.answer }))

  await $.prompt.submit({ ...TYPED, text: 'help me plan a launch' })
  await $.turn.complete({ answer: 'Here is the plan', durationMs: 5, isAborted: false, turnId: 't1', reason: 'answer' })
  expect((store.get('counts') as any)?.full).toBe(1)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /Goal: ship by June/ }))?.text).toMatch(/launch plan/)
    await ui.press({ key: 'assume-1' })
    await ui.unmount()
  }
  expect(filled[0]).toBe('Change this assumption: "launch in the U.S.". Instead, ')
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^full rewrite$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^corrections$/ })).toBeDefined()
  // Says what lasts for the session and what stays on the device.
  expect(await ui.find({ type: 'Text', text: /^Cleared when the session ends$/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^KEPT ON THIS DEVICE$/ })).toBeDefined()
  await ui.unmount()
  expect((store.get('counts') as any)?.corrections).toBe(2)
})

test('right-clicking selected text offers to sharpen it', async ($, on) => {
  const { filled } = engine(on)
  const ui = await $.ui.mount({
    plugin: 'prompt-sharpener',
    surface: 'desktop',
    component: 'ContextMenu',
    props: { selection: { text: 'make a logo' } },
  })
  await ui.press({ key: 'sharpen' })
  expect(filled[0]).toBe('Sharpen this prompt and give me only the better prompt:\n\nmake a logo')
  await ui.unmount()
})

test('dates read as "Dec 5, 2026"', async () => {
  expect(shortDate('2026-12-05T03:01:51.744Z')).toBe('Dec 5, 2026')
  expect(shortDate('bad')).toBe('bad')
})

test('the row above the message box shows the status and opens the pane', async ($, on) => {
  engine(on)
  const calls: string[] = []
  on('ui.close', (_: unknown, e: any) => {
    calls.push(`close ${e.id}`)
    return { value: undefined }
  })
  on('ui.open', (_: unknown, e: any) => {
    calls.push(`open ${e.id}`)
    return { value: { isPlaced: true } }
  })
  on('session.messages', () => ({
    value: [
      { role: 'user', text: 'help me plan a launch', toolUses: [] },
      { role: 'assistant', text: REPLY_FULL, toolUses: [] },
    ],
  }))
  on('turn.complete', (_: unknown, e: any) => ({ text: e.answer }))
  const BAND = {
    plugin: 'prompt-sharpener',
    surface: 'desktop',
    component: 'AbovePrompt',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80 },
  } as const

  await $.prompt.submit({ ...TYPED, text: 'help me plan a launch' })
  await $.turn.complete({ answer: 'Here is the plan', durationMs: 5, isAborted: false, turnId: 't1', reason: 'answer' })

  const ui = await $.ui.mount(BAND as any)
  const row: any = await ui.find({ type: 'Button', key: 'open-pane' })
  expect(row?.props?.label ?? row?.label).toMatch(/^✦ Sharpener honed it · 3 guesses · Click to see the stats\. →$/)
  // The hint is drawn on its own, as the link-like part of the row.
  const hint: any = await ui.find({ type: 'Text', text: /^Click to see the stats\. →$/ })
  expect(hint?.props?.color ?? hint?.color).toBe('suggestion')
  calls.length = 0
  await ui.press({ key: 'open-pane' })
  // Close, then open: an already-open pane only retitles, so this brings it back into view.
  expect(calls).toEqual(['close prompt-sharpener', 'open prompt-sharpener'])
  await ui.unmount()
})

test('the row speaks in the Prompt Sharpener voice and rotates', async () => {
  const HINT = ' · Click to see the stats. →'
  expect(statusFor({ state: 'full', guesses: 1 }, 1)).toBe('✦ Sharpener added an edge · 1 guess' + HINT)
  expect(statusFor({ state: 'full', guesses: 2 }, 3)).toBe('✦ Sharpener honed it · 2 guesses' + HINT)
  expect(statusFor({ state: 'full', guesses: 0 })).toBe('✦ Sharpened, no guessing needed' + HINT)
  expect(statusFor({ state: 'line', label: 'Nothing to sharpen.' })).toBe('✦ Sharpener: Nothing to sharpen.' + HINT)
  expect(statusFor({ state: 'line' })).toBe('✦ Sharpener: Already sharp.' + HINT)
  expect(statusFor({ state: 'none' })).toBe('✦ Sharpener sat this one out' + HINT)
  expect(statusFor({ state: 'off' })).toBe('✦ Sharpener is resting' + HINT)
})

// ---- the gate ----

test('gate: which typed messages it checks', async () => {
  expect(gateApplies('plan a launch', false)).toBe(true)
  expect(gateApplies('plan a launch', true)).toBe(false)
  expect(gateApplies('/compact', false)).toBe(false)
  expect(gateApplies('verify this: Node 22 is LTS', false)).toBe(false)
  expect(gateApplies('improve this prompt: write a poem', false)).toBe(false)
  expect(stopChange('stop showing the rewrite please')).toBe('stop')
  expect(stopChange('sharpener off')).toBe('stop')
  expect(stopChange('turn the sharpener back on')).toBe('start')
  expect(stopChange('plan a launch')).toBeNull()
  expect(stopChange('fix the gate for sharpener off in memory')).toBeNull()
  expect(stopChange('Sharpener on')).toBe('start')
  expect(rewriteShown('**Sharpened prompt**\n```text')).toBe(true)
  expect(rewriteShown('> **Prompt Sharpener: Already sharp.** ok')).toBe(true)
  expect(rewriteShown('Sure, starting now.')).toBe(false)
})

// The conversation so far, as $.session.messages gives it, and a Bash tool that answers.
function gateEngine(on: any, reply: { text: string }) {
  engine(on)
  let n = 0
  on('session.messages', () => ({
    value: [
      { role: 'user', text: 'plan a launch', toolUses: [] },
      { role: 'assistant', text: reply.text, toolUses: [], uuid: `m${n}` },
    ],
  }))
  on('tool.call', () => ({ result: 'ok', text: 'ok' }))
  return { nextBatch: () => { n += 1 } }
}

test('gate: holds a tool call until the rewrite shows, then lets it through', async ($, on) => {
  const reply = { text: '' }
  gateEngine(on, reply)
  await $.prompt.submit({ ...TYPED, text: 'plan a launch' })
  const held = await $.tool.call({ tool: 'Bash', command: 'ls' } as any)
  expect(held.deny).toBe(GATE_HOLD)
  reply.text = '**Sharpened prompt**\n```text\nPlan a launch.\n```'
  const ran = await $.tool.call({ tool: 'Bash', command: 'ls' } as any)
  expect(ran.deny).toBeUndefined()
})

test('gate: at most three rounds per message, so it never loops', async ($, on) => {
  const reply = { text: 'Starting.' }
  const { nextBatch } = gateEngine(on, reply)
  await $.prompt.submit({ ...TYPED, text: 'plan a launch' })
  const denied: boolean[] = []
  for (let round = 0; round < 4; round += 1) {
    for (let call = 0; call < 2; call += 1) {
      const r = await $.tool.call({ tool: 'Bash', command: 'ls' } as any)
      denied.push(r.deny !== undefined)
    }
    nextBatch()
  }
  expect(denied).toEqual([true, true, true, true, true, true, false, false])
})

test('gate: stands down for slash commands, off, and a stop request', async ($, on) => {
  gateEngine(on, { text: '' })
  await $.prompt.submit({ ...TYPED, text: "please don't show the rewrite anymore" })
  expect((await $.tool.call({ tool: 'Bash', command: 'ls' } as any)).deny).toBeUndefined()
  await $.prompt.submit({ ...TYPED, text: 'plan a launch' })
  expect((await $.tool.call({ tool: 'Bash', command: 'ls' } as any)).deny).toBeUndefined()
})

test('gate: the Node.js gate stands down while the mod runs', async ($, on) => {
  engine(on)
  on('session.messages', () => ({ value: [{ role: 'assistant', text: '**Sharpened prompt** ok', toolUses: [] }] }))
  on('classic.PreToolUse', (_: unknown, e: any) =>
    e.tool === 'Bash' ? { deny: 'Prompt Sharpener: not yet. The user typed a request...' } : { deny: 'another plugin says no' })
  on('tool.call', () => ({ result: 'ok', text: 'ok' }))
  await $.prompt.submit({ ...TYPED, text: 'plan a launch' })
  const ours = await $.tool.call({ tool: 'Bash', command: 'ls' } as any)
  expect(ours.deny).toBeUndefined()
  expect((ours as any).isError).toBeUndefined()
  const theirs = await $.tool.call({ tool: 'Read', file_path: '/x' } as any)
  expect((theirs as any).isError ?? theirs.deny !== undefined).toBe(true)
})

test('typing "sharpener off" or "sharpener on" flips the stored switch too', async ($, on) => {
  const { store } = engine(on)
  on('ui.toast', () => ({ value: undefined }))
  await $.prompt.submit({ ...TYPED, text: 'sharpener off' })
  expect(store.get('isOn')).toBe(false)
  await $.prompt.submit({ ...TYPED, text: 'Sharpener on.' })
  expect(store.get('isOn')).toBe(true)
  await $.prompt.submit({ ...TYPED, text: 'fix the gate for sharpener off in memory' })
  expect(store.get('isOn')).toBe(true)
})

// Model responses streaming through the mod, as the engine sends them.
function stepEngine(on: any) {
  const next = { text: '' }
  on('turn.step', async function* (_: unknown, e: any) {
    if (next.text) yield { kind: 'text', index: 0, text: next.text }
    return { turnId: e.turnId, index: e.index, answer: next.text, toolUses: [] }
  })
  return async ($: any, turnId: string, index: number, text: string) => {
    next.text = text
    for await (const _chunk of $.turn.step({ turnId, index, model: 'claude-opus-5-5' })) { /* drain */ }
  }
}

test('gate: sees text that streamed with a held call, though the transcript never saved it', async ($, on) => {
  gateEngine(on, { text: '' })
  const streamStep = stepEngine(on)
  await $.prompt.submit({ ...TYPED, text: 'plan a launch' })
  await streamStep($, 't1', 0, '')
  expect((await $.tool.call({ tool: 'Bash', command: 'ls' } as any)).deny).toBe(GATE_HOLD)
  await streamStep($, 't1', 1, '> **Prompt Sharpener: Already sharp.** Planning a launch.')
  expect((await $.tool.call({ tool: 'Bash', command: 'ls' } as any)).deny).toBeUndefined()
})

test('gate: marks the session so the Node.js gate stands down', async ($, on) => {
  engine(on)
  const written: string[] = []
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: '/data/ps', CLAUDE_CODE_SESSION_ID: 'sess-1' } }))
  on('fs.write', (_: unknown, e: any) => { written.push(e.path); return { value: undefined } })
  on('fs.list', () => ({ value: [] }))
  on('command.register', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: false } }))
  on('ui.toast', () => ({ value: undefined }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/work' } as any)
  expect(written).toContain('/data/ps/mod-gate/sess-1')
})
