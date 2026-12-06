import { addressToLockingBytecode } from '@/lib/bch'
import { getNearTokens, nearAssetSide, nearAuthHeaders, REFERRAL, type OneClickToken } from '@/lib/near-intents'
import { SCAN_START, type NearTransfer } from '@/lib/scanner'

// Cash Bridge's 1Click swaps, manual and Router alike: every quote the site asks carries referral "cashbridge"
// (src/lib/near-intents.ts), and the NEAR Intents Explorer API lists swaps by referral
// (docs.near-intents.org/api-reference/get-transactions). It takes the partner JWT the 1Click calls already use.
const EXPLORER_URL = 'https://explorer.near-intents.org/api/v0/transactions'
// The API answers one call per 5 s per partner, so each server reads it at most this often and serves that list.
const TTL_MS = 30_000

interface ExplorerTx {
  depositAddress?: unknown
  status?: unknown
  createdAtTimestamp?: unknown
  originAsset?: unknown
  destinationAsset?: unknown
  amountInFormatted?: unknown
  amountOutFormatted?: unknown
  originChainTxHashes?: unknown
  destinationChainTxHashes?: unknown
  recipient?: unknown
  refundTo?: unknown
  senders?: unknown
}

// Why the last read failed, in words safe to show (never the JWT), for /api/scanner and the health check.
let problem: string | undefined
export const nearScanProblem = () => problem

// shortcut: one page of 1000 swaps since the scanner's start; follow lastDepositAddress pages past that.
const load = async (): Promise<ExplorerTx[] | undefined> => {
  const headers = nearAuthHeaders()
  if (!headers.Authorization) {
    problem = 'NEAR_INTENTS_JWT is not set'
    return undefined
  }
  const query = new URLSearchParams({ referral: REFERRAL, numberOfTransactions: '1000', startTimestampUnix: String(SCAN_START / 1000) })
  const response = await fetch(`${EXPLORER_URL}?${query}`, {
    headers,
    // A redirect would carry the JWT to another host.
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
    cache: 'no-store'
  })
  if (!response.ok) {
    // The explorer names its refusal (INVALID_TOKEN, MISSING_TOKEN, ...); only a bare code is passed on.
    const code = await response.json().then((body: { error?: { code?: unknown } }) => body?.error?.code, () => undefined)
    problem = `NEAR Intents Explorer answered HTTP ${response.status}${typeof code === 'string' && /^[A-Z_]{1,40}$/.test(code) ? ` ${code}` : ''}`
    return undefined
  }
  const body: unknown = await response.json()
  problem = Array.isArray(body) ? undefined : 'NEAR Intents Explorer answered something other than a list'
  return Array.isArray(body) ? body : undefined
}

let cache: { at: number; list: Promise<ExplorerTx[] | undefined> } | undefined
// A failed read keeps serving the last list until the next try.
const explorerList = () => {
  if (!cache || Date.now() - cache.at > TTL_MS) {
    const previous = cache?.list
    const failed = () => {
      problem = 'NEAR Intents Explorer did not answer'
      return undefined
    }
    cache = { at: Date.now(), list: load().catch(failed).then(list => list ?? previous) }
  }
  return cache.list
}

const STATUSES: NearTransfer['status'][] = ['SUCCESS', 'FAILED', 'INCOMPLETE_DEPOSIT', 'PENDING_DEPOSIT', 'PROCESSING', 'REFUNDED']
const ADDRESS = /^[0-9A-Za-z:._-]{20,128}$/
const HASH = /^[0-9A-Za-z]{20,128}$/
// In flight the explorer reads amounts as 0 (front-running), so a 0 is left out rather than shown.
const amount = (value: unknown) => (typeof value === 'string' && /^\d{1,30}(\.\d{1,30})?$/.test(value) && Number(value) > 0 ? { amount: value } : {})
const hashes = (value: unknown) => (Array.isArray(value) ? value.filter((hash): hash is string => typeof hash === 'string' && HASH.test(hash)) : [])

// The explorer's answer crosses the network: only well-formed swaps of assets the site knows become scanner rows.
export const transferOf = (tokens: OneClickToken[], tx: ExplorerTx): NearTransfer | undefined => {
  const { depositAddress, status, createdAtTimestamp } = tx
  if (typeof depositAddress !== 'string' || !ADDRESS.test(depositAddress)) return undefined
  if (!STATUSES.includes(status as NearTransfer['status']) || typeof createdAtTimestamp !== 'number' || !Number.isFinite(createdAtTimestamp)) return undefined
  const from = typeof tx.originAsset === 'string' && nearAssetSide(tokens, tx.originAsset)
  const to = typeof tx.destinationAsset === 'string' && nearAssetSide(tokens, tx.destinationAsset)
  if (!from || !to) return undefined
  return {
    depositAddress,
    status: status as NearTransfer['status'],
    createdAt: createdAtTimestamp * 1000,
    from: { ...from, ...amount(tx.amountInFormatted) },
    to: { ...to, ...amount(tx.amountOutFormatted) },
    originHashes: hashes(tx.originChainTxHashes),
    payoutHashes: hashes(tx.destinationChainTxHashes)
  }
}

// A swap tied to `address`: it paid it, refunds to it, or was sent from it. The explorer writes a BCH sender in
// legacy form and a recipient in CashAddr, so BCH addresses compare by the script they pay; EVM ones in any case.
export const nearOwnedBy = (tx: ExplorerTx, address: string, script = addressToLockingBytecode(address)) => {
  const key = (value: string) => (/^0x[0-9a-f]{40}$/i.test(value) ? value.toLowerCase() : value)
  const owners = [tx.recipient, tx.refundTo, ...(Array.isArray(tx.senders) ? tx.senders : [])]
  return owners.some(owner => typeof owner === 'string' && (key(owner) === key(address) || (!!script && addressToLockingBytecode(owner) === script)))
}

// The site's NEAR Intents transfers, newest first, or with `address` only that wallet's. Undefined when the
// explorer cannot be read (no JWT, refused, down).
export async function readNearTransfers(address?: string): Promise<NearTransfer[] | undefined> {
  const [list, tokens] = await Promise.all([explorerList(), getNearTokens().catch((): OneClickToken[] => [])])
  if (!list) return undefined
  // Without the token list every row would be dropped: say so rather than answer an empty feed.
  if (!tokens.length && list.length) {
    problem = 'NEAR Intents token list could not be read'
    return undefined
  }
  const script = address && addressToLockingBytecode(address)
  return list.filter(tx => !address || nearOwnedBy(tx, address, script)).flatMap(tx => transferOf(tokens, tx) ?? [])
}
