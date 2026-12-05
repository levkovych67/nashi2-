import '../map.css'

/**
 * The full explanation of what a pin marks, as a line of text: the bar under the map (map.origin-notice = LEGEND_BAR)
 * and the note in the musician's card and profile, whatever the map shows (D-152).
 */
export function LegendBar({ text }: { text: string }) {
  return <p className="n-legend-bar">{text}</p>
}
