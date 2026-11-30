// The scanner's NEAR Intents source: swaps the NEAR Intents Explorer lists under Cash Bridge's referral, as rows,
// kept once beside the Router's own order, and found by the wallet that sent or received them.
// Run: npm run test:bridge
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { encodeBase58Address, encodeCashAddress } from '@bitauth/libauth'
import { nearOwnedBy, transferOf } from '../src/server/near-scan.ts'
import { rowFromNear, scanRows, walletRows } from '../src/lib/scanner.ts'
import { FEATURED_TOKENS } from '../src/lib/cauldron-tokens.ts'

// Rows as 1Click's /v0/tokens lists them.
const TOKENS = [
  { assetId: 'nep141:bch.omft.near', decimals: 8, blockchain: 'bch', symbol: 'BCH', price: 210, contractAddress: null },
  { assetId: 'nep141:sol-5ce3bf3a31af18be40ba30f721101b4341690186.omft.near', decimals: 6, blockchain: 'sol', symbol: 'USDC', price: 1, contractAddress: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' },
  { assetId: 'nep245:v2_1.omni.hot.tg:1117_', decimals: 9, blockchain: 'ton', symbol: 'GRAM', price: 1, contractAddress: null },
  { assetId: 'nep141:stellar.omft.near', decimals: 7, blockchain: 'stellar', symbol: 'XLM', price: 0.3, contractAddress: null }
]
const payload = new Uint8Array(20).fill(7)
const cashaddr = encodeCashAddress({ prefix: 'bitcoincash', type: 'p2pkh', payload }).address
const legacy = encodeBase58Address('p2pkh', payload)
const solana = 'AkpXp3pPbqnxCtDvmH5nGXmwsxhV9P3pR4n6dNfvKnQ7'
const SOL_SIG = '5'.repeat(88)

// One swap as GET /api/v0/transactions answers it: BCH out to USDC on Solana.
const explorerTx = (extra = {}) => ({
  originAsset: 'nep141:bch.omft.near',
  destinationAsset: 'nep141:sol-5ce3bf3a31af18be40ba30f721101b4341690186.omft.near',
  depositAddress: 'bitcoincash:qq' + '3'.repeat(40),
  depositMemo: null,
  recipient: solana,
  status: 'SUCCESS',
  createdAt: '2030-01-01T00:00:00.000Z',
  createdAtTimestamp: Date.UTC(2030, 0, 1) / 1000,
  referral: 'cashbridge',
  amountInFormatted: '1',
  amountOutFormatted: '210.505',
  originChainTxHashes: ['ab'.repeat(32)],
  destinationChainTxHashes: [SOL_SIG],
  refundTo: cashaddr,
  senders: [legacy],
  ...extra
})

test('an explorer swap becomes a scanner row with its deposit, NEAR Intents and payout steps', () => {
  const transfer = transferOf(TOKENS, explorerTx())
  assert.deepEqual([transfer.from, transfer.to], [{ ticker: 'BCH', chain: 'BCH', amount: '1' }, { ticker: 'USDC', chain: 'SOL', amount: '210.505' }])
  const row = rowFromNear(transfer)
  assert.deepEqual([row.status, row.router, row.time, row.key], ['completed', false, Date.UTC(2030, 0, 1), `near:${transfer.depositAddress}`])
  assert.deepEqual(row.legs.map(leg => leg.label), ['Bitcoin Cash deposit', 'NEAR Intents swap', 'Payout'])
  assert.match(row.legs[0].url, new RegExp(`explorer\\.selene\\.cash/tx/${'ab'.repeat(32)}$`))
  assert.equal(row.legs[1].url, `https://explorer.near-intents.org/transactions/${encodeURIComponent(transfer.depositAddress)}`)
  assert.ok(row.legs[2].url.endsWith(SOL_SIG), 'the payout opens on Solana')
  assert.deepEqual([row.to.icon, row.to.badge], ['/tokens/usdc.svg', '/networks/sol.svg'])

  assert.equal(transferOf(TOKENS, explorerTx({ originAsset: 'nep245:v2_1.omni.hot.tg:1117_' })).from.ticker, 'TON', '1Click names Toncoin GRAM')
  const refunded = rowFromNear(transferOf(TOKENS, explorerTx({ status: 'REFUNDED', destinationChainTxHashes: ['cd'.repeat(32)] })))
  assert.deepEqual([refunded.status, refunded.legs.at(-1).label], ['refunded', 'Refund'])
  assert.match(refunded.legs.at(-1).url, /selene/, 'a refund goes back on the source chain')
  const flight = transferOf(TOKENS, explorerTx({ status: 'PROCESSING', amountInFormatted: '0', destinationChainTxHashes: [] }))
  assert.equal(flight.from.amount, undefined, 'an in-flight 0 is not shown as an amount')
  assert.equal(rowFromNear(flight).status, 'pending')
  assert.equal(rowFromNear({ ...flight, payoutHashes: [SOL_SIG] }).status, 'completed', 'a payout with its hash counts')
  assert.equal(rowFromNear(transferOf(TOKENS, explorerTx({ status: 'FAILED' }))).status, 'review')

  for (const bad of [
    { depositAddress: '<script>' },
    { status: 'NOPE' },
    { createdAtTimestamp: '1' },
    { destinationAsset: 'nep141:stellar.omft.near' },
    { originAsset: 'nep141:unknown.near' }
  ]) assert.equal(transferOf(TOKENS, explorerTx(bad)), undefined, JSON.stringify(bad))
  assert.deepEqual(transferOf(TOKENS, explorerTx({ originChainTxHashes: ['javascript:alert(1)', 7] })).originHashes, [])
})

test('a swap the Router feed also has is listed once, as the Router order, and rows run newest first', () => {
  const PUSD = FEATURED_TOKENS[0]
  const sale = {
    ref: 'a1b2c3d4e5f6',
    kind: 'sale',
    state: 'completed',
    createdAt: Date.UTC(2030, 0, 2),
    updatedAt: 0,
    contract: true,
    near: true,
    nearDeposit: 'bitcoincash:qq' + '4'.repeat(40),
    category: PUSD.category,
    expectedBchSats: '0',
    sale: { tokenAmount: '339', buyAsset: 'BASE.USDC-0X833589FCD6EDB6E08F4C7C32D4F71B54BDA02913' },
    bchReceipts: [],
    settlement: { kind: 'deposit', txid: 'ef'.repeat(32), tokenAmount: '0', bchAmount: '1' }
  }
  const copy = transferOf(TOKENS, explorerTx({ depositAddress: 'qq' + '4'.repeat(40), createdAtTimestamp: Date.UTC(2030, 0, 2) / 1000 }))
  const manual = transferOf(TOKENS, explorerTx({ createdAtTimestamp: Date.UTC(2030, 0, 3) / 1000 }))
  const rows = scanRows([sale], [], [copy, manual])
  assert.deepEqual(rows.map(row => [row.key, row.router]), [[`near:${manual.depositAddress}`, false], [sale.ref, true]])
  const wallet = walletRows({ router: [], feed: rows, local: [], thorchain: [], near: [rowFromNear(manual)] })
  assert.deepEqual(wallet.map(row => row.key), [`near:${manual.depositAddress}`])
})

test("a wallet finds its NEAR Intents swaps as sender, recipient or refund address, in any of the address's forms", () => {
  const tx = explorerTx()
  assert.ok(nearOwnedBy(tx, cashaddr.slice('bitcoincash:'.length)), 'the refund address, without its prefix')
  assert.ok(nearOwnedBy({ ...tx, refundTo: undefined }, cashaddr), 'the explorer writes a BCH sender in legacy form')
  assert.ok(nearOwnedBy(tx, solana), 'the recipient')
  assert.equal(nearOwnedBy(tx, solana.toLowerCase()), false, 'a Solana address keeps its case')
  const evm = '0x' + 'aB'.repeat(20)
  assert.ok(nearOwnedBy({ ...tx, senders: [evm] }, evm.toLowerCase()), 'an EVM address in any case')
  assert.equal(nearOwnedBy(tx, 'bitcoincash:qq' + '9'.repeat(40)), false)
})
