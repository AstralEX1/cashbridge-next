'use client'

import { useEffect, useMemo, useState } from 'react'
import type { FeedOrder } from '@/lib/auto-bridge-contract'
import { RUNS } from '@/lib/mainnet-runs'
import { scanRows, type NearTransfer } from '@/lib/scanner'

const REFRESH_MS = 30_000

// Cashbridge Router orders and NEAR Intents transfers from /api/scanner, refreshed while the tab is visible, merged
// with the verified runs. `live` is undefined while loading and false when neither feed can be reached.
type Feed = { orders: FeedOrder[] | null; near: NearTransfer[] | null }
export function useScanFeed() {
  const [feed, setFeed] = useState<Feed | null | undefined>(undefined)
  const [now, setNow] = useState<number>()

  useEffect(() => {
    let live = true
    const load = async () => {
      if (document.hidden) return
      try {
        const res = await fetch('/api/scanner', { cache: 'no-store' })
        const body = res.ok ? await res.json() : null
        if (live) setFeed(body && { orders: Array.isArray(body.orders) ? body.orders : null, near: Array.isArray(body.near) ? body.near : null })
      } catch {
        if (live) setFeed(null)
      }
      if (live) setNow(Date.now())
    }
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [])

  const rows = useMemo(() => scanRows(feed?.orders ?? [], RUNS, feed?.near ?? []), [feed])
  return { rows, now, live: feed === undefined ? undefined : !!(feed?.orders || feed?.near) }
}
