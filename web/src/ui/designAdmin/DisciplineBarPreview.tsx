import type { DisciplineBarStyle } from '../../core/map/disciplineBar'
import { DisciplineBar } from '../map/DisciplineBar'
import '../map/map.css'

/**
 * A live preview of a map.discipline-bar variant (D-153): the map's own DisciplineBar at the bottom of a stage of the
 * map's land. The buttons can be pressed here as on the map, to see the pressed look; they change nothing.
 */
export function DisciplineBarPreview({ variant }: { variant: DisciplineBarStyle }) {
  return (
    <div className="n-design-admin__stage n-design-admin__stage--bar" data-testid={`discipline-bar-stage-${variant.toLowerCase()}`}>
      <DisciplineBar variant={variant} />
    </div>
  )
}
