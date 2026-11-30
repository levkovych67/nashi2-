import { useDesign } from '../../core/design/config'
import { resolveVariant } from '../variants'
import type { PreviewSkinProps } from './variants/ProfileDialog'

/** A musician opened from the map: its pin or a row of a pin stack (decision musician.preview). */
export function MusicianPreview(props: PreviewSkinProps) {
  const Skin = resolveVariant<PreviewSkinProps>('musician.preview', useDesign())
  return Skin ? <Skin {...props} /> : null
}
