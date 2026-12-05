/**
 * map.discipline-bar (D-153): how the buttons of the artist types at the bottom of the map look. ICON_ROW — a row of
 * round white map buttons, glyph only; CHIPS — pills with the glyph and a short name; DOCK — one floating dock, the
 * glyph over a tiny caption in each cell. One button per discipline (core/map/mapData DISCIPLINES, music first). Styles
 * in ui/map/map.css under `.n-discipline-bar--<variant>`. A button toggles its discipline in the map's discipline
 * filter, the one of «Тип митця» (?discipline=). The owner approved ICON_ROW (2026-12-05).
 */
export const DISCIPLINE_BARS = ['ICON_ROW', 'CHIPS', 'DOCK'] as const
export type DisciplineBarStyle = (typeof DISCIPLINE_BARS)[number]

export const isDisciplineBar = (value: string): value is DisciplineBarStyle => (DISCIPLINE_BARS as readonly string[]).includes(value)
