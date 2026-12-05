// State contract for the Prompt Sharpener mod (hooks/register.tsx).
// Session values live in $.state; the on/off switch and the counts live in
// $.store, on this device only, and are mirrored here so the pane redraws.

export type SharpenerRewrite = {
  /** The turn this rewrite came from. */
  id: string
  /** When the turn ended, as an ISO date. */
  at: string
  /** What the person typed. */
  asked: string
  /** `full`: the Sharpened prompt block. `line`: the one-line "Prompt Sharpener: Already sharp." form. */
  kind: 'full' | 'line'
  /** The sharpened prompt, or the one-line reading of the request. */
  prompt: string
  /** The guesses listed on the Assumptions line. */
  assumptions: string[]
  /** For `line`: the label the reply used, such as "Already sharp.". */
  label?: string
}

export type SharpenerCounts = {
  full: number
  line: number
  off: number
  corrections: number
  /** When counting started, as an ISO date. */
  since: string
}

declare module 'claude-code' {
  interface PluginState {
    'prompt-sharpener': {
      history: Shaped<SharpenerRewrite[]>
      selectedId: string | null
      isOn: boolean
      /** The status row's text; null before the first reply. */
      status: string | null
      counts: Shaped<SharpenerCounts | null>
    }
  }
}
