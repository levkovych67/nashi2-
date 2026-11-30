import type { components } from '../../../api/types.gen'
import { MusicianProfile } from '../MusicianProfile'

export interface MusicianPageSkinProps {
  musician: components['schemas']['MusicianDetails']
}

/**
 * musician.page = EDITORIAL: the shared profile (MusicianProfile) as a page. The map's profile window shows the same
 * profile, so the two never drift apart.
 */
export function EditorialPage({ musician }: MusicianPageSkinProps) {
  return <MusicianProfile musician={musician} />
}
