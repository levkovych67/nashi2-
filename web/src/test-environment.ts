import { builtinEnvironments, type Environment } from 'vitest/environments'

// The jsdom environment replaces AbortController/AbortSignal with jsdom's own, but `Request` stays
// Node's undici, and since Node 24 it rejects a signal that is not a native one. React Router builds
// `new Request(url, { signal })` on every navigation, so the navigation tests fail there. This keeps
// the native pair and leaves the rest of jsdom as it is.
const jsdomWithNativeAbort: Environment = {
  ...builtinEnvironments.jsdom,
  name: 'jsdom-native-abort',
  async setup(global, options) {
    const { AbortController, AbortSignal } = global
    const environment = await builtinEnvironments.jsdom.setup(global, options)
    global.AbortController = AbortController
    global.AbortSignal = AbortSignal
    return environment
  },
}

export default jsdomWithNativeAbort
