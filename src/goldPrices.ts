// Gold prices: live quotes, valuation of holdings, and daily price history.
// All prices here are VND per chỉ (3.75 g).

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { GoldHolding, LocalGoldProduct } from './goldData'
import { localDay } from './ledger'

export type GoldKind = 'local' | 'bar' | 'ring' | 'jewelry'

export type GoldQuote = {
  id: string
  name: string
  kind: GoldKind
  source: 'vang.today' | 'PNJ' | 'local'
  /** What the shop pays you per chỉ (buy-back price), VND. */
  buy: number
  /** What the shop sells at per chỉ, VND. */
  sell: number | null
  /** Change of the buy-back price since the previous update, per chỉ, VND. */
  change: number | null
  updatedAt: number
}

export const CHI_PER_LUONG = 10
const PRICE_CACHE_KEY = 'money-tracker-gold-prices-v1'
const HISTORY_KEY = 'money-tracker-gold-history-v1'
export const SNAPSHOT_KEY = 'money-tracker-gold-snapshots-v1'
const REFRESH_MS = 5 * 60 * 1000
const SNAPSHOT_DAYS = 400

const VANG_TODAY_URL = 'https://www.vang.today/api/prices'
const PNJ_URL = 'https://edge-api.pnj.io/ecom-frontend/v1/get-gold-price?zone=00'
const VANG_TODAY_RINGS = new Set(['SJ9999', 'BT9999NTT', 'PQHN24NTT', 'DOJINHTV'])
const PNJ_RINGS = new Set(['N24K', 'KB', 'TL', 'PNJ'])
// vang.today's own names for SJC bars and rings are easy to mix up.
const VANG_TODAY_NAMES: Record<string, string> = { SJL1L10: 'SJC bar 9999', SJ9999: 'SJC ring 9999' }

// ---------- Live prices ----------

const fetchJson = async (url: string) => {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 12000)
  try {
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return await response.json() as unknown
  } finally {
    window.clearTimeout(timer)
  }
}

// vang.today quotes VND per lượng.
const fetchVangToday = async (): Promise<GoldQuote[]> => {
  const data = await fetchJson(VANG_TODAY_URL) as { timestamp?: number; prices?: Record<string, { name?: string; buy?: number; sell?: number; change_buy?: number; currency?: string }> }
  const updatedAt = (data.timestamp ?? Date.now() / 1000) * 1000
  return Object.entries(data.prices ?? {})
    .filter(([, quote]) => quote.currency === 'VND' && typeof quote.buy === 'number' && quote.buy > 0)
    .map(([code, quote]) => ({
      id: `vt:${code}`,
      name: VANG_TODAY_NAMES[code] ?? quote.name ?? code,
      kind: VANG_TODAY_RINGS.has(code) ? 'ring' : 'bar',
      source: 'vang.today',
      buy: quote.buy! / CHI_PER_LUONG,
      sell: typeof quote.sell === 'number' && quote.sell > 0 ? quote.sell / CHI_PER_LUONG : null,
      change: typeof quote.change_buy === 'number' ? quote.change_buy / CHI_PER_LUONG : null,
      updatedAt,
    }))
}

// PNJ quotes thousands of VND per chỉ; updateDate is "dd/mm/yyyy hh:mm:ss" in Vietnam time.
const fetchPnj = async (): Promise<GoldQuote[]> => {
  const data = await fetchJson(PNJ_URL) as { updateDate?: string; data?: { masp?: string; tensp?: string; giamua?: number; giaban?: number }[] }
  const match = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})/.exec(data.updateDate ?? '')
  const updatedAt = match ? Date.parse(`${match[3]}-${match[2]}-${match[1]}T${match[4]}:${match[5]}:00+07:00`) : Date.now()
  return (data.data ?? [])
    .filter((item) => item.masp && !item.masp.startsWith('RAW') && typeof item.giamua === 'number' && item.giamua > 0)
    .map((item) => ({
      id: `pnj:${item.masp}`,
      name: `PNJ · ${item.tensp ?? item.masp}`,
      kind: item.masp === 'SJC' ? 'bar' : PNJ_RINGS.has(item.masp!) ? 'ring' : 'jewelry',
      source: 'PNJ',
      buy: item.giamua! * 1000,
      sell: typeof item.giaban === 'number' && item.giaban > 0 ? item.giaban * 1000 : null,
      change: null,
      updatedAt,
    }))
}

export type PriceState = { quotes: GoldQuote[]; fetchedAt: number; status: 'loading' | 'ok' | 'error' }
export type GoldPrices = PriceState & { refresh: () => void }

const readPriceCache = (): PriceState => {
  try {
    const cached = JSON.parse(localStorage.getItem(PRICE_CACHE_KEY) ?? 'null') as { quotes?: GoldQuote[]; fetchedAt?: number } | null
    if (cached && Array.isArray(cached.quotes)) return { quotes: cached.quotes, fetchedAt: cached.fetchedAt ?? 0, status: 'loading' }
  } catch {
    // ignore a broken cache
  }
  return { quotes: [], fetchedAt: 0, status: 'loading' }
}

// Both sources are asked at once; if one is down, the other still gives prices.
const fetchAllQuotes = async () => {
  const results = await Promise.allSettled([fetchVangToday(), fetchPnj()])
  return results.flatMap((result) => result.status === 'fulfilled' ? result.value : [])
}

/** Live quotes, refreshed every 5 minutes while the page is visible. Each refresh also records today's PNJ prices. */
export function useGoldPrices(): GoldPrices {
  const [state, setState] = useState<PriceState>(readPriceCache)

  const apply = useCallback((quotes: GoldQuote[]) => {
    if (!quotes.length) {
      setState((current) => ({ ...current, status: 'error' }))
      return
    }
    const next = { quotes, fetchedAt: Date.now() }
    localStorage.setItem(PRICE_CACHE_KEY, JSON.stringify(next))
    recordSnapshot(quotes)
    setState({ ...next, status: 'ok' })
  }, [])

  useEffect(() => {
    const load = () => fetchAllQuotes().then(apply)
    void load()
    const timer = window.setInterval(() => {
      if (!document.hidden) void load()
    }, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [apply])

  const refresh = useCallback(() => {
    setState((current) => ({ ...current, status: 'loading' }))
    void fetchAllQuotes().then(apply)
  }, [apply])

  return { ...state, refresh }
}

// ---------- Valuing holdings ----------

const followedQuote = (product: LocalGoldProduct | undefined, live: Map<string, GoldQuote>) =>
  product?.follow ? live.get(product.follow.quoteId) : undefined

/** A local product priced from the live quote it follows (plus its difference), or from the price entered by hand. */
export const localQuote = (product: LocalGoldProduct, live: Map<string, GoldQuote>): GoldQuote => {
  const reference = followedQuote(product, live)
  const offset = product.follow?.offset ?? 0
  return {
    id: product.id,
    name: product.name,
    kind: 'local',
    source: 'local',
    buy: reference ? Math.max(0, reference.buy + offset) : product.price?.buy ?? 0,
    sell: reference ? (reference.sell ? reference.sell + offset : null) : product.price?.sell ?? null,
    change: reference ? reference.change : null,
    updatedAt: reference ? reference.updatedAt : product.price?.updatedAt ?? 0,
  }
}

export { followedQuote }

export type HoldingRow = { holding: GoldHolding; quote: GoldQuote | undefined; cost: number; value: number | null; profit: number | null }

/** Every holding priced at today's buy-back price, plus the totals. */
export function useGoldValuation(holdings: GoldHolding[], localProducts: LocalGoldProduct[], quotes: GoldQuote[]) {
  return useMemo(() => {
    const liveById = new Map(quotes.map((quote) => [quote.id, quote]))
    const options = [...localProducts.map((product) => localQuote(product, liveById)), ...quotes]
    const quoteById = new Map(options.filter((quote) => quote.buy > 0).map((quote) => [quote.id, quote]))
    const rows: HoldingRow[] = holdings
      .map((holding) => {
        const quote = quoteById.get(holding.productId)
        const cost = holding.quantity * holding.price
        const value = quote ? holding.quantity * quote.buy : null
        return { holding, quote, cost, value, profit: value === null ? null : value - cost }
      })
      .sort((a, b) => b.holding.date.localeCompare(a.holding.date))
    const totals = rows.reduce((sum, row) => ({
      quantity: sum.quantity + row.holding.quantity,
      cost: sum.cost + row.cost,
      valuedCost: sum.valuedCost + (row.value === null ? 0 : row.cost),
      value: sum.value + (row.value ?? 0),
      missing: sum.missing || row.value === null,
    }), { quantity: 0, cost: 0, valuedCost: 0, value: 0, missing: false })
    return { liveById, options, quoteById, rows, totals }
  }, [holdings, localProducts, quotes])
}

// ---------- History ----------

/** vang.today code → [day, buy per chỉ], oldest first. */
type HistorySeries = Record<string, [string, number][]>
type HistoryCache = { fetchedOn: string; series: HistorySeries }

const readHistoryCache = (): HistoryCache | null => {
  try {
    const cached = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? 'null') as HistoryCache | null
    return cached && typeof cached.fetchedOn === 'string' && cached.series && typeof cached.series === 'object' ? cached : null
  } catch {
    return null
  }
}

const fetchHistory = async (): Promise<HistorySeries> => {
  const data = await fetchJson(`${VANG_TODAY_URL}?days=365`) as { history?: { date?: string; prices?: Record<string, { buy?: number }> }[] }
  const series: HistorySeries = {}
  for (const day of data.history ?? []) {
    if (!day.date || !/^\d{4}-\d{2}-\d{2}$/.test(day.date)) continue
    for (const [code, price] of Object.entries(day.prices ?? {})) {
      if (code === 'XAUUSD' || typeof price.buy !== 'number' || price.buy <= 0) continue
      ;(series[code] ??= []).push([day.date, price.buy / CHI_PER_LUONG])
    }
  }
  Object.values(series).forEach((points) => points.sort((a, b) => a[0].localeCompare(b[0])))
  return series
}

/** A year of daily prices, fetched again once a day. */
export function useGoldHistory(today: string) {
  const [cache, setCache] = useState<HistoryCache | null>(readHistoryCache)
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const stale = cache?.fetchedOn !== today

  useEffect(() => {
    if (!stale) return
    let active = true
    fetchHistory()
      .then((series) => {
        if (!active || !Object.keys(series).length) throw new Error('empty')
        const next = { fetchedOn: today, series }
        try {
          localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
        } catch {
          // Storage full: keep the history in memory only.
        }
        setCache(next)
        setStatus('idle')
      })
      .catch(() => {
        if (active) setStatus('error')
      })
    return () => {
      active = false
    }
  }, [stale, today])

  return { series: cache?.series ?? null, fetchedOn: cache?.fetchedOn ?? '', status: stale && status !== 'error' ? 'loading' : status }
}

// ---------- Daily snapshots of live prices ----------
// vang.today has no history for PNJ, so each day's PNJ prices are kept here as they are seen.

/** day → quote id → buy per chỉ */
export type GoldSnapshots = Record<string, Record<string, number>>

export const readSnapshots = (): GoldSnapshots => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SNAPSHOT_KEY) ?? '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as GoldSnapshots : {}
  } catch {
    return {}
  }
}

const trimSnapshots = (snapshots: GoldSnapshots) =>
  Object.fromEntries(Object.entries(snapshots).sort((a, b) => b[0].localeCompare(a[0])).slice(0, SNAPSHOT_DAYS))

const recordSnapshot = (quotes: GoldQuote[]) => {
  const day = localDay(new Date())
  const prices = Object.fromEntries(quotes.filter((quote) => quote.source === 'PNJ').map((quote) => [quote.id, quote.buy]))
  if (!Object.keys(prices).length) return
  const snapshots = readSnapshots()
  snapshots[day] = { ...snapshots[day], ...prices }
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(trimSnapshots(snapshots)))
  } catch {
    // Storage full: skip today's snapshot.
  }
}

export const mergeSnapshots = (remote: unknown) => {
  if (!remote || typeof remote !== 'object' || Array.isArray(remote)) return
  const local = readSnapshots()
  const merged: GoldSnapshots = { ...local }
  for (const [day, prices] of Object.entries(remote as Record<string, unknown>)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !prices || typeof prices !== 'object') continue
    const clean = Object.fromEntries(Object.entries(prices).filter((entry): entry is [string, number] => typeof entry[1] === 'number' && entry[1] > 0))
    merged[day] = { ...clean, ...local[day] }
  }
  localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(trimSnapshots(merged)))
}

// ---------- Price on a past day ----------

const priceAt = (points: [string, number][] | undefined, day: string) => {
  if (!points?.length || day < points[0][0]) return null
  let low = 0
  let high = points.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (points[middle][0] <= day) low = middle
    else high = middle - 1
  }
  return points[low][1]
}

export type PricePoint = { price: number; estimated: boolean }

/**
 * Buy-back price of a product on a day.
 * vang.today items come from their history; PNJ from the daily snapshots, or else estimated
 * from the SJC ring (or bar) trend scaled to today's PNJ price; local products from what they follow.
 */
export const makePriceResolver = (series: HistorySeries | null, snapshots: GoldSnapshots, liveById: Map<string, GoldQuote>, localProducts: LocalGoldProduct[], today: string) => {
  const localById = new Map(localProducts.map((product) => [product.id, product]))
  const resolve = (productId: string, day: string): PricePoint | null => {
    const local = localById.get(productId)
    if (local) {
      if (local.follow) {
        const reference = resolve(local.follow.quoteId, day)
        return reference ? { price: Math.max(0, reference.price + local.follow.offset), estimated: reference.estimated } : null
      }
      return local.price ? { price: local.price.buy, estimated: day !== today } : null
    }
    const live = liveById.get(productId)
    if (day === today && live) return { price: live.buy, estimated: false }
    if (productId.startsWith('vt:')) {
      const price = priceAt(series?.[productId.slice(3)], day)
      return price ? { price, estimated: false } : null
    }
    const snapshot = snapshots[day]?.[productId]
    if (snapshot) return { price: snapshot, estimated: false }
    if (!live) return null
    const proxy = series?.[productId === 'pnj:SJC' ? 'SJL1L10' : 'SJ9999']
    const proxyToday = priceAt(proxy, today)
    const proxyThen = priceAt(proxy, day)
    return proxyToday && proxyThen ? { price: live.buy * (proxyThen / proxyToday), estimated: true } : null
  }
  return resolve
}
