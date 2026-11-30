/**
 * The top bar's «−» asks the open suggestion window to close the way × and Escape do (D-122): with the question when
 * photos or a sending would be lost. The window registers its request while it is open; none is registered otherwise.
 */
let request: (() => void) | null = null

/** Called by the window when it opens; the returned function unregisters it. */
export function registerSuggestClose(close: () => void): () => void {
  request = close
  return () => {
    if (request === close) request = null
  }
}

/** Asks the open window to close; false when no window is open to ask. */
export function requestSuggestClose(): boolean {
  if (!request) return false
  request()
  return true
}

/** The navigation state of the «+» when it opens the window from the map: closing goes Back to that map. */
export interface SuggestState {
  overMap?: boolean
}

/** The id of the window, for the «−»'s aria-controls. */
export const SUGGEST_WINDOW_ID = 'suggest-window'
