// Icons of the round buttons over the map (D-96, D-97, D-99, D-101): the same 24 px line style as the top bar's
// (tabler icons, MIT). Decorative: the name is on the button around them.

import { Line } from '../layout/navIcons'

/** Filters: a funnel (tabler filter). */
export const FilterIcon = () => (
  <Line>
    <path d="M4 4h16v2.172a2 2 0 0 1 -.586 1.414l-4.414 4.414v7l-6 2v-8.5l-4.48 -4.928a2 2 0 0 1 -.52 -1.345v-2.227z" />
  </Line>
)

/** The search by name: a magnifier (tabler search). */
export const SearchIcon = () => (
  <Line>
    <path d="M10 10m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0" />
    <path d="M21 21l-6 -6" />
  </Line>
)

/** Close the search: a cross in the same line (tabler x). */
export const CrossIcon = () => (
  <Line>
    <path d="M18 6l-12 12" />
    <path d="M6 6l12 12" />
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
