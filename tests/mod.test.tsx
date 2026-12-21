// Tests for the Prompt Sharpener mod (hooks/register.tsx).
// Run: claude plugin test .
import { expect, test } from 'claude-code/testing'

import { GATE_HOLD, gateApplies, rewriteShown } from '../hooks/register'

const RULES =
  "Prompt Sharpener plugin, added on the user's behalf to every message:\n1. Pick what this message needs."

const TYPED = { wait: false, origin: { kind: 'composer' } } as const
const RUN = { origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } } as const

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

test('on, rules once: the full rules become a one-line reminder', async ($, on) => {
  engine(on)
  await $.prompt.submit({ ...TYPED, text: 'help me plan a launch' })
  const result = await $.classic.UserPromptSubmit({ prompt: 'help me plan a launch' })
  expect(result.additionalContext?.length).toBe(2)
  expect(result.additionalContext?.[0]).toMatch(/^Prompt Sharpener: apply the Prompt Sharpener rules/)
  expect(result.additionalContext?.[1]).toBe('other plugin')
})

test('off: the rules become a do-not-rewrite note', async ($, on) => {
  engine(on, { isOn: false })
  await $.prompt.submit({ ...TYPED, text: 'help me plan a launch' })
  const result = await $.classic.UserPromptSubmit({ prompt: 'help me plan a launch' })
  expect(result.additionalContext?.[0]).toMatch(/turned off/)
  expect(result.additionalContext?.[0]).toMatch(/Rule 3 still applies/)
})

test('the rules stay in the system prompt while off and for teammates, so grounding always applies', async ($, on) => {
  engine(on, { isOn: false })
  on('fs.read', () => ({ value: "Prompt Sharpener plugin, added on the user's behalf to every message:\n3. Ground facts quietly, always." }))
  on('prompt.compose', () => ({ sections: [] }))
  for (const traits of [[], ['teammate']] as const) {
    const composed: any = await $.prompt.compose({ traits, model: 'claude-opus-5-5', promptModel: 'claude-opus-5-5', surfaces: ['terminal'], tools: [], outputStyle: null } as any)
    expect(composed.sections.map((x: any) => x.id)).toEqual(['prompt-sharpener:rules'])
    expect(composed.sections[0].text).toMatch(/Ground facts quietly, always/)
  }
})

test('/sharpener-off then /sharpener-on flip the stored switch', async ($, on) => {
  const { store } = engine(on)
  const registered: string[] = []
  on('command.register', (_: unknown, e: any) => {
    registered.push(e.name)
    return { value: { command: e.name } }
  })
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // The two slash commands are the only switch; there is no pane command.
  expect(registered).toEqual(['sharpener-off', 'sharpener-on'])

  const off = await $.command.run({ ...RUN, command: 'sharpener-off', args: '' })
  expect(off.text).toMatch(/off on this device/)
  expect(store.get('isOn')).toBe(false)
  await $.command.run({ ...RUN, command: 'sharpener-on', args: '' })
  expect(store.get('isOn')).toBe(true)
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

// ---- the gate ----

test('gate: which typed messages it checks', async () => {
  expect(gateApplies('plan a launch')).toBe(true)
  expect(gateApplies('/compact')).toBe(false)
  expect(gateApplies('verify this: Node 22 is LTS')).toBe(false)
  expect(gateApplies('improve this prompt: write a poem')).toBe(false)
  expect(rewriteShown('**Sharpened prompt**\n```text')).toBe(true)
  expect(rewriteShown('> **Prompt Sharpener: Already sharp.** ok')).toBe(true)
  expect(rewriteShown('**Prompt Sharpener 2.0.2: Sharpened prompt**\n```text')).toBe(true)
  expect(rewriteShown('> **Prompt Sharpener 2.0.2: Already sharp.** ok')).toBe(true)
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

test('gate: lets the skill load before the rewrite, and holds other calls', async ($, on) => {
  gateEngine(on, { text: '' })
  await $.prompt.submit({ ...TYPED, text: 'plan a launch' })
  const loaded = await $.tool.call({ tool: 'Skill', skill: 'prompt-sharpener:prompt-sharpener' } as any)
  expect(loaded.deny).toBeUndefined()
  const other = await $.tool.call({ tool: 'Skill', skill: 'some-other:skill' } as any)
  expect(other.deny).toBe(GATE_HOLD)
})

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

test('gate: stands down for slash commands and while off', async ($, on) => {
  const { store } = engine(on)
  on('session.messages', () => ({ value: [{ role: 'user', text: 'plan a launch', toolUses: [] }] }))
  on('tool.call', () => ({ result: 'ok', text: 'ok' }))
  await $.prompt.submit({ ...TYPED, text: '/compact' })
  expect((await $.tool.call({ tool: 'Bash', command: 'ls' } as any)).deny).toBeUndefined()
  store.set('isOn', false)
  await $.prompt.submit({ ...TYPED, text: 'plan a launch' })
  expect((await $.tool.call({ tool: 'Bash', command: 'ls' } as any)).deny).toBeUndefined()
})

test('typed words never flip the switch; only the slash commands do', async ($, on) => {
  const { store } = engine(on)
  on('session.messages', () => ({ value: [{ role: 'user', text: 'sharpener off', toolUses: [] }] }))
  on('tool.call', () => ({ result: 'ok', text: 'ok' }))
  await $.prompt.submit({ ...TYPED, text: 'sharpener off' })
  expect(store.get('isOn')).toBeUndefined()
  // A typed stop request doesn't stand the gate down either.
  await $.prompt.submit({ ...TYPED, text: "please don't show the rewrite anymore" })
  expect((await $.tool.call({ tool: 'Bash', command: 'ls' } as any)).deny).toBe(GATE_HOLD)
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

