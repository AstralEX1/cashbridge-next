import { NextRequest, NextResponse } from 'next/server'
import { isScanAddress } from '@/lib/auto-bridge-contract'
import { clientIp, rateLimit } from '@/lib/rate-limit'
import { readOrderFeed } from '@/server/auto-bridge/proxy'
import { nearScanProblem, readNearTransfers } from '@/server/near-scan'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// Above the 20 s 1Click token read on a cold instance, so the feed still answers then.
export const maxDuration = 30

// The Cashbridge Router's newest orders and the site's NEAR Intents transfers for the scanner page, or with
// `?address=` the ones tied to that wallet. `orders: null` means the Router could not be read (or cannot search by
// address yet), `near: null` the NEAR Intents Explorer (`nearProblem` says why); the page still lists its other sources.
// The CDN keeps an answer briefly, so page views do not reach the Router or the explorer.
export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get('address')?.trim()
  if (address !== undefined) {
    if (!isScanAddress(address)) return NextResponse.json({ error: 'Invalid address' }, { status: 400 })
    if (rateLimit(req, 'scanner-address', 60) !== null) return NextResponse.json({ error: 'Too many requests' }, { status: 429 })
  }
  const [orders, near] = await Promise.all([
    readOrderFeed(address, clientIp(req)).then(found => found ?? null),
    readNearTransfers(address).then(found => found ?? null)
  ])
  return NextResponse.json(
    { orders, near, ...(near === null && { nearProblem: nearScanProblem() ?? 'unknown' }) },
    { headers: { 'Cache-Control': orders || near ? 'public, s-maxage=30, stale-while-revalidate=120' : 'public, s-maxage=10' } }
  )
}
