import { useDesign } from '../../core/design/config'
import { resolveVariant } from '../variants'
import type { PreviewSkinProps } from './variants/ProfileDialog'

export type { PreviewTarget } from './variants/ProfileDialog'

/**
 * A musician opened on the map: its pin, a row of a pin stack, or by its slug alone (?musician=, «Останні»), also
 * without a pin (decision musician.preview).
 */
export function MusicianPreview(props: PreviewSkinProps) {
  const Skin = resolveVariant<PreviewSkinProps>('musician.preview', useDesign())
  return Skin ? <Skin {...props} /> : null
}
