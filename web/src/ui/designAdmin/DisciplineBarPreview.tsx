import { useState } from 'react'
import type { DisciplineBarStyle } from '../../core/map/disciplineBar'
import { DisciplineBar } from '../map/DisciplineBar'
import '../map/map.css'

/**
 * A live preview of a map.discipline-bar variant (D-153): the map's own DisciplineBar at the bottom of a stage of the
 * map's land, wired to a selection of its own (on the map it is the discipline filter), to see the pressed look.
 */
export function DisciplineBarPreview({ variant }: { variant: DisciplineBarStyle }) {
  const [selected, setSelected] = useState<string[]>([])
  const toggle = (d: string) => setSelected((prev) => (prev.includes(d) ? prev.filter((v) => v !== d) : [...prev, d]))
  return (
    <div className="n-design-admin__stage n-design-admin__stage--bar" data-testid={`discipline-bar-stage-${variant.toLowerCase()}`}>
      <DisciplineBar variant={variant} selected={selected} onToggle={toggle} />
    </div>
  )
}
