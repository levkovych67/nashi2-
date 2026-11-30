import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { ApiProblem } from '../../api/client'
import { musicianQuery } from '../../api/queries'
import type { components } from '../../api/types.gen'
import { pickRandom, pickTrack, remember } from './pick'

type MapPin = components['schemas']['MapPin']
type MusicEmbed = components['schemas']['MusicEmbed']

export type RadioState =
  | { status: 'closed' }
  /** The musician is chosen, its profile (and so its track) is on the way. */
  | { status: 'loading'; pin: MapPin }
  | { status: 'playing'; pin: MapPin; track: MusicEmbed }

/** Profiles tried for one press before the radio says there is no music (a pin may promise a track its profile lacks). */
const ATTEMPTS = 3
const CLOSED: RadioState = { status: 'closed' }

/**
 * The map's random music (D-97, D-98): `next(pins)` picks a musician with a Deezer track among `pins` (the pins matching
 * the filters), not one of the last five, loads its profile with the profile's own query and plays a random Deezer track
 * of it; `close()` stops. The last press wins: an older answer that arrives late is dropped. `next`, `prepare` and
 * `close` keep their identity.
 *
 * One press, at once (D-119): `prepare(pins)` picks the next musician ahead and warms its profile in the query cache,
 * so the press that follows plays without waiting for the network. The map prepares one as soon as the pins are there,
 * and every track that starts prepares the one after it (the player's 🔀 and ⏭).
 */
export function useRadio({ onEmpty, onError, rng = Math.random }: {
  /** No musician among the pins has a track (or none of the tried profiles had one). */
  onEmpty(): void
  /** The profile failed to load. */
  onError(problem: ApiProblem): void
  rng?: () => number
}) {
  const client = useQueryClient()
  const [state, setState] = useState<RadioState>(CLOSED)
  const recent = useRef<string[]>([])
  /** The musician the next press plays, its profile already asked for (D-119). */
  const upcoming = useRef<MapPin | null>(null)
  const request = useRef(0)
  const callbacks = useRef({ onEmpty, onError, rng })
  useLayoutEffect(() => {
    callbacks.current = { onEmpty, onError, rng }
  })

  const prepare = useCallback(
    (pins: readonly MapPin[]) => {
      const pin = pickRandom(pins, recent.current, callbacks.current.rng)
      upcoming.current = pin
      if (pin) void client.prefetchQuery(musicianQuery(pin.slug)).catch(() => {})
    },
    [client],
  )

  const next = useCallback(
    (pins: readonly MapPin[]) => {
      const id = ++request.current
      const current = () => request.current === id
      // the prepared musician, while it still matches the filters and is not the one playing now
      const ahead = upcoming.current
      upcoming.current = null
      const ready = ahead && pins.some((p) => p.id === ahead.id) && recent.current.at(-1) !== ahead.id ? ahead : null
      const run = async () => {
        for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
          const pin = attempt === 0 && ready ? ready : pickRandom(pins, recent.current, callbacks.current.rng)
          if (!pin) break
          recent.current = remember(recent.current, pin.id)
          setState({ status: 'loading', pin })
          let music: readonly MusicEmbed[]
          try {
            music = (await client.fetchQuery(musicianQuery(pin.slug))).materials?.music ?? []
          } catch (problem) {
            if (!current()) return
            setState(CLOSED)
            callbacks.current.onError(problem as ApiProblem)
            return
          }
          if (!current()) return
          const track = pickTrack(music, callbacks.current.rng)
          if (track) {
            setState({ status: 'playing', pin, track })
            prepare(pins)
            return
          }
        }
        if (!current()) return
        setState((s) => (s.status === 'loading' ? CLOSED : s))
        callbacks.current.onEmpty()
      }
      void run()
    },
    [client, prepare],
  )

  const close = useCallback(() => {
    request.current++
    setState(CLOSED)
  }, [])

  return { state, next, prepare, close }
}
