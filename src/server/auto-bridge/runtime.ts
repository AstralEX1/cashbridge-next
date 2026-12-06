import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadConfig, readCredential } from '@/server/auto-bridge/config'
import { OrderStore } from '@/server/auto-bridge/store'

// An order request reuses a recent proof instead of queueing its own behind the worker's calls: on a slow provider (one
// request per 15 s) that wait outlasted the site's 12 s proxy deadline, the page showed "Router unavailable" for an order
// that was then created, and Try again made another one. The loop proves it again once a minute, not on every 5 s pass,
// so an idle Router does not spend a rate-limited node's calls on getblockchaininfo.
export const READY_REUSE_MS = 5 * 60_000
export const LOOP_READY_REUSE_MS = 60_000
export const readiness = (check: () => Promise<void>, now = Date.now) => {
  let provenAt = -Infinity
  return async (reuseMs = 0) => {
    if (now() - provenAt < reuseMs) return
    try {
      await check()
      provenAt = now()
    } catch (error) {
      provenAt = -Infinity
      throw error
    }
  }
}

export async function runWorker() {
  const [{ WorkerWallet }, { BchGateway }, { processOrder, processSale, reasonOf }] = await Promise.all([
    import('@/server/auto-bridge/wallet'),
    import('@/server/auto-bridge/gateway'),
    import('@/server/auto-bridge/worker')
  ])
  const config = loadConfig()
  const wallet = new WorkerWallet(readCredential(process.env.AUTO_BRIDGE_KEY_FILE, true))
  if (wallet.xpub !== config.xpub) throw new Error('Worker key does not match the deposit wallet')
  const orders = new OrderStore(config.database, config.xpub, config.limits, config.maxWaitMs, config.guardFile, config.contractOrders, config.saleOrders, config.nearOrders, config.saleRoutes, config.orderV2),
    gateway = new BchGateway()
  const ready = readiness(() => gateway.assertReady())
  const { startOrderServer, socketPath } = await import('@/server/auto-bridge/http')
  const { quoteToken } = await import('@/lib/cauldron')
  const server = await startOrderServer(
    orders,
    async (amount, category, side = 'buy') => {
      await ready(READY_REUSE_MS)
      return quoteToken({ category, side, amount })
    },
    socketPath(),
    () => gateway.inbound()
  )
  let stopping = false
  const stop = () => {
    stopping = true
  }
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
  // The per-minute health check restarts the worker when this file stops changing: a hung loop keeps the service "active".
  // systemd sets RUNTIME_DIRECTORY (RuntimeDirectory=cashbridge); elsewhere there is no heartbeat.
  const heartbeat = process.env.RUNTIME_DIRECTORY && join(process.env.RUNTIME_DIRECTORY.split(':')[0], 'heartbeat')
  const beat = () => {
    try {
      if (heartbeat) writeFileSync(heartbeat, `${Date.now()}\n`)
    } catch {}
  }
  console.info('Automatic bridge worker started')
  try {
    while (!stopping) {
      beat()
      if (orders.recoveryRequired) {
        console.warn('Order database recovery verification is required; admission and signing remain paused')
        await new Promise<void>(resolve => setTimeout(resolve, config.pollMs))
        continue
      }
      try {
        await ready(LOOP_READY_REUSE_MS)
      } catch (error) {
        console.warn(`BCH node is not ready; delaying order processing: ${reasonOf(error)}`)
        await new Promise<void>(resolve => setTimeout(resolve, config.pollMs))
        continue
      }
      for (const order of orders.nextWork()) {
        if (stopping) break
        beat()
        try {
          await (order.sale ? processSale : processOrder)(orders, gateway, wallet, order, config)
        } catch (error) {
          console.warn('Order observation unavailable; retrying on the next pass')
          console.warn(`Order ${order.id.slice(0, 8)} observation failed: ${reasonOf(error)}`)
        }
      }
      if (!stopping) await new Promise<void>(resolve => setTimeout(resolve, config.pollMs))
    }
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()))
    orders.close()
  }
}
