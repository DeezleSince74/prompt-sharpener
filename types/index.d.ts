// State contract for the Prompt Sharpener mod (hooks/register.tsx).
// The on/off switch lives in $.store, on this device only, and is mirrored
// here for the session.

declare module 'claude-code' {
  interface PluginState {
    'prompt-sharpener': {
      isOn: boolean
    }
  }
}
