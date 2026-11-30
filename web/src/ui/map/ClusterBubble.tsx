import { memo, type ComponentType, type CSSProperties } from 'react'
import { useCopy } from '../../core/i18n/copy'
import type { MapItem } from '../../core/map/aggregation'
import { itemKey, popDelayMs } from './markers'
import type { BubbleSkinProps } from './variants/BubbleCount'

export type ClusterItem = Extract<MapItem, { kind: 'placeCluster' | 'pinCluster' }>

/**
 * Merged places or pins. `name` is the place the cluster is named after; `showName` labels it on the map. A cluster of
 * pins pops up when it appears, like a pin (D-94).
 */
export const ClusterBubble = memo(function ClusterBubble({ item, name, showName, skin: Skin, onSelect }: {
  item: ClusterItem
  name: string
  showName: boolean
  skin: ComponentType<BubbleSkinProps> | null
  onSelect(item: ClusterItem): void
}) {
  const t = useCopy()
  const pop = item.kind === 'pinCluster'
  return (
    <button
      type="button"
      className={pop ? 'n-marker n-marker--pop' : 'n-marker'}
      style={pop ? ({ '--n-pop-delay': `${popDelayMs(itemKey(item))}ms` } as CSSProperties) : undefined}
      data-testid="cluster-bubble"
      aria-label={t('cluster.ariaLabel', { name, count: item.count })}
      onClick={() => onSelect(item)}
    >
      {Skin && <Skin count={item.count} tone="cluster" label={showName ? name : undefined} />}
    </button>
  )
})
