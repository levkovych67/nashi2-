// Icons of the round buttons over the map (D-96, D-97, D-99, D-101): the same 24 px line style as the top bar's
// (tabler icons, MIT). Decorative: the name is on the button around them.

import { Line } from '../layout/navIcons'

/** Sound on: a speaker with waves (tabler volume). */
export const SpeakerIcon = () => (
  <Line>
    <path d="M15 8a5 5 0 0 1 0 8" />
    <path d="M17.7 5a9 9 0 0 1 0 14" />
    <path d="M6 15h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l3.5 -4.5a.8 .8 0 0 1 1.5 .5v14a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5" />
  </Line>
)

/** Sound off: the speaker crossed out (tabler volume-off). */
export const SpeakerOffIcon = () => (
  <Line>
    <path d="M15 8a5 5 0 0 1 1.912 4.934m-1.377 2.602a5 5 0 0 1 -.535 .464" />
    <path d="M17.7 5a9 9 0 0 1 2.362 11.086m-1.676 2.299a9 9 0 0 1 -.686 .615" />
    <path d="M9.069 5.054l.431 -.554a.8 .8 0 0 1 1.5 .5v2m0 4v8a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l1.294 -1.664" />
    <path d="M3 3l18 18" />
  </Line>
)

/** Filters: a funnel (tabler filter). */
export const FilterIcon = () => (
  <Line>
    <path d="M4 4h16v2.172a2 2 0 0 1 -.586 1.414l-4.414 4.414v7l-6 2v-8.5l-4.48 -4.928a2 2 0 0 1 -.52 -1.345v-2.227z" />
  </Line>
)

/** Random music: play (tabler player-play). */
export const PlayLineIcon = () => (
  <Line>
    <path d="M7 4v16l13 -8z" />
  </Line>
)

/** The next random musician: skip forward (tabler player-skip-forward). */
export const NextIcon = () => (
  <Line>
    <path d="M4 5v14l12 -7z" />
    <path d="M20 5l0 14" />
  </Line>
)

/** Another random musician and song: two crossing arrows (tabler arrows-shuffle). */
export const ShuffleIcon = () => (
  <Line>
    <path d="M18 4l3 3l-3 3" />
    <path d="M18 20l3 -3l-3 -3" />
    <path d="M3 7h3a5 5 0 0 1 5 5a5 5 0 0 0 5 5h5" />
    <path d="M21 7h-5a4.978 4.978 0 0 0 -3 1m-4 8a4.984 4.984 0 0 1 -3 1h-3" />
  </Line>
)

/** Show on the map: a map pin (tabler map-pin). */
export const MapPinIcon = () => (
  <Line>
    <path d="M9 11a3 3 0 1 0 6 0a3 3 0 0 0 -6 0" />
    <path d="M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0z" />
  </Line>
)

/** What a pin marks (D-152): an «i» in a circle (tabler info-circle). */
export const InfoIcon = () => (
  <Line>
    <path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" />
    <path d="M12 9h.01" />
    <path d="M11 12h1v4h1" />
  </Line>
)
