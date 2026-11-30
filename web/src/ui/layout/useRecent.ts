import { useCallback, useMemo, useState } from 'react'
import { useRecentMusicians } from '../../api/queries'
import { UPDATES } from '../../content/updates'
import { hasUnread, mergeRecent, readSeenAt, seenTime, writeSeenAt } from '../../core/recent/recent'

/**
 * «Останні» (D-78…D-80): the curated feed and the newest musicians in one list, and whether anything in it is newer than
 * the last opening of the panel. A failed musicians request leaves the curated rows in place.
 */
export function useRecent() {
  const musicians = useRecentMusicians()
  // the 90-day window is measured from the visit's start: the top bar stays mounted across pages
  const [now] = useState(() => Date.now())
  const [seenAt, setSeenAt] = useState(() => readSeenAt())
  const items = musicians.data?.items
  const rows = useMemo(() => mergeRecent(UPDATES, items ?? [], now), [items, now])

  const markSeen = useCallback(() => {
    const iso = seenTime(rows, Date.now())
    writeSeenAt(iso)
    setSeenAt(iso)
  }, [rows])

  return {
    rows,
    now,
    unread: hasUnread(rows, seenAt),
    markSeen,
    /** The musicians could not be loaded (after the query's own retry). */
    failed: musicians.isError,
    loading: musicians.isPending,
    retry: () => void musicians.refetch(),
  }
}

export type Recent = ReturnType<typeof useRecent>
