import type { ReactNode } from 'react'

/**
 * Full-size layer over the map for its controls (D-103). It lets pointer events through except on the controls
 * themselves, and is the positioned parent of the filter sheet. Top left: the filter button and «До всієї України»;
 * top right: the sound and the random music side by side, a hint under them. Both rows sit under the random music's
 * player while it is open (--n-map-player-h, set by the player).
 */
export function MapControls({ sound, status, children }: {
  sound: ReactNode
  /** Loading or error note, right under the row of controls however many lines it wraps to. */
  status?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="n-map-ui">
      <div className="n-map-ui__row">{children}</div>
      <div className="n-map-ui__status">{status}</div>
      <div className="n-map-ui__sound">{sound}</div>
    </div>
  )
}
