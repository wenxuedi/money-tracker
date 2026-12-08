import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, Coins, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import { LOCAL_ID_PREFIX, isLocalProductId, type GoldHolding, type LocalGoldPrice, type LocalGoldProduct } from './goldData'

// ---------- Data ----------

type GoldKind = 'local' | 'bar' | 'ring' | 'jewelry'

type GoldQuote = {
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

const PRICE_CACHE_KEY = 'money-tracker-gold-prices-v1'
/** Select value for creating a new local shop product from the purchase form. */
const NEW_LOCAL = '__new_local'
/** A local price older than this gets a reminder to update it. */
const LOCAL_STALE_MS = 3 * 24 * 60 * 60 * 1000
const REFRESH_MS = 5 * 60 * 1000
const CHI_PER_LUONG = 10

/** Vietnamese gold units, in chỉ: 1 lượng = 10 chỉ = 100 phân. */
type GoldUnit = 'phan' | 'chi' | 'luong'
const UNIT_IN_CHI: Record<GoldUnit, number> = { phan: 0.1, chi: 1, luong: CHI_PER_LUONG }
const UNIT_LABELS: Record<GoldUnit, string> = { phan: 'phân', chi: 'chỉ', luong: 'lượng' }
const QUICK_QUANTITIES = ['0.1', '0.2', '0.5', '1']

const VANG_TODAY_URL = 'https://www.vang.today/api/prices'
const PNJ_URL = 'https://edge-api.pnj.io/ecom-frontend/v1/get-gold-price?zone=00'

const VANG_TODAY_RINGS = new Set(['SJ9999', 'BT9999NTT', 'PQHN24NTT', 'DOJINHTV'])
const PNJ_RINGS = new Set(['N24K', 'KB', 'TL', 'PNJ'])
// vang.today's own names for SJC bars and rings are easy to mix up.
const VANG_TODAY_NAMES: Record<string, string> = { SJL1L10: 'SJC bar 9999', SJ9999: 'SJC ring 9999' }

const KIND_LABELS: Record<GoldKind, string> = {
  local: 'Local shops (your price)',
  bar: 'Gold bars',
  ring: 'Rings & coins',
  jewelry: 'Jewelry (PNJ)',
}

// ---------- Live prices ----------

const fetchJson = async (url: string) => {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 10000)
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

type PriceState = { quotes: GoldQuote[]; fetchedAt: number; status: 'loading' | 'ok' | 'error' }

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

function useGoldPrices() {
  const [state, setState] = useState<PriceState>(readPriceCache)

  const apply = useCallback((quotes: GoldQuote[]) => {
    if (!quotes.length) {
      setState((current) => ({ ...current, status: 'error' }))
      return
    }
    const next = { quotes, fetchedAt: Date.now() }
    localStorage.setItem(PRICE_CACHE_KEY, JSON.stringify(next))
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

  const refresh = () => {
    setState((current) => ({ ...current, status: 'loading' }))
    void fetchAllQuotes().then(apply)
  }

  return { ...state, refresh }
}

// ---------- Formatting ----------

const formatVnd = (amount: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(amount))
const formatQuantity = (chi: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(chi)
const signed = (amount: number) => `${amount > 0 ? '+' : amount < 0 ? '−' : ''}${formatVnd(Math.abs(amount))}`
const formatPercent = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)}%`
const formatDay = (value: string) => new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value}T12:00:00`))
const formatUpdated = (time: number) => new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hour12: false, day: 'numeric', month: 'short' }).format(time)
const formatAge = (time: number) => {
  const days = Math.floor((Date.now() - time) / 86400000)
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`
}
const formatAmountInput = (value: string) => {
  const digits = value.replace(/\D/g, '')
  return digits ? formatVnd(Number(digits)) : ''
}
const priceSetNow = (buy: number, sell: number | null): LocalGoldPrice => ({ buy, sell, updatedAt: Date.now() })
const stampNow = () => Date.now()
const parseQuantity = (value: string) => Number(value.replace(',', '.'))

// ---------- Section ----------

const followedQuote = (product: LocalGoldProduct | undefined, live: Map<string, GoldQuote>) =>
  product?.follow ? live.get(product.follow.quoteId) : undefined

/** A local product priced from the live quote it follows (plus its difference), or from the price entered by hand. */
const localQuote = (product: LocalGoldProduct, live: Map<string, GoldQuote>): GoldQuote => {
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

/** Best live quote to follow for a local product, guessed from its name. */
const suggestReference = (name: string, quotes: GoldQuote[]) => {
  const text = name.toLocaleLowerCase('vi')
  const has = (id: string) => quotes.some((quote) => quote.id === id)
  const wanted = /9999|999\.9|24k/.test(text) ? (/nhẫn|nhan|ring/.test(text) ? 'pnj:N24K' : 'pnj:24K')
    : /nhẫn|nhan|ring/.test(text) ? 'pnj:N24K'
      : /99/.test(text) ? 'pnj:99'
        : 'pnj:24K'
  return has(wanted) ? wanted : quotes.find((quote) => quote.kind === 'jewelry')?.id ?? quotes[0]?.id ?? ''
}

const offsetLabel = (offset: number) => offset ? ` ${offset > 0 ? '+' : '−'} ${formatVnd(Math.abs(offset))}` : ''

export function GoldSection({ holdings, onChange, localProducts, onLocalProductsChange, today }: {
  holdings: GoldHolding[]
  onChange: (next: GoldHolding[]) => void
  localProducts: LocalGoldProduct[]
  onLocalProductsChange: (next: LocalGoldProduct[]) => void
  today: string
}) {
  const prices = useGoldPrices()
  const [editing, setEditing] = useState<GoldHolding | 'new' | null>(null)
  const [editingLocal, setEditingLocal] = useState<LocalGoldProduct | null>(null)
  // Local products are always offered; they only count as priced once the user has set a price.
  const liveById = useMemo(() => new Map(prices.quotes.map((quote) => [quote.id, quote])), [prices.quotes])
  const options = useMemo(() => [...localProducts.map((product) => localQuote(product, liveById)), ...prices.quotes], [liveById, localProducts, prices.quotes])
  const quoteById = useMemo(() => new Map(options.filter((quote) => quote.buy > 0).map((quote) => [quote.id, quote])), [options])
  const localById = useMemo(() => new Map(localProducts.map((product) => [product.id, product])), [localProducts])
  const [openedAt] = useState(Date.now)
  // A product that follows a live price never goes stale while that price is available.
  const isStale = (product?: LocalGoldProduct) => !followedQuote(product, liveById) && !!product?.price && openedAt - product.price.updatedAt > LOCAL_STALE_MS
  const heldLocal = localProducts.filter((product) => holdings.some((item) => item.productId === product.id))
  const unpricedLocal = heldLocal.find((product) => !product.price && !followedQuote(product, liveById))
  const staleLocal = heldLocal.filter((product) => isStale(product))

  const upsertLocal = (product: LocalGoldProduct) => {
    onLocalProductsChange(localById.has(product.id)
      ? localProducts.map((item) => item.id === product.id ? product : item)
      : [...localProducts, product])
  }

  const rows = useMemo(() => holdings
    .map((holding) => {
      const quote = quoteById.get(holding.productId)
      const cost = holding.quantity * holding.price
      const value = quote ? holding.quantity * quote.buy : null
      return { holding, quote, cost, value, profit: value === null ? null : value - cost }
    })
    .sort((a, b) => b.holding.date.localeCompare(a.holding.date)), [holdings, quoteById])

  const totals = rows.reduce((sum, row) => ({
    quantity: sum.quantity + row.holding.quantity,
    cost: sum.cost + row.cost,
    valuedCost: sum.valuedCost + (row.value === null ? 0 : row.cost),
    value: sum.value + (row.value ?? 0),
    missing: sum.missing || row.value === null,
  }), { quantity: 0, cost: 0, valuedCost: 0, value: 0, missing: false })
  const totalProfit = totals.value - totals.valuedCost
  const totalPercent = totals.valuedCost ? (totalProfit / totals.valuedCost) * 100 : 0
  const latestUpdate = Math.max(0, ...prices.quotes.map((quote) => quote.updatedAt))

  const save = (holding: GoldHolding, localProduct?: LocalGoldProduct) => {
    if (localProduct) upsertLocal(localProduct)
    onChange(holdings.some((item) => item.id === holding.id)
      ? holdings.map((item) => item.id === holding.id ? holding : item)
      : [holding, ...holdings])
    setEditing(null)
  }

  const remove = (holding: GoldHolding) => {
    if (!window.confirm(`Delete ${formatQuantity(holding.quantity)} chỉ of ${holding.productName}?`)) return
    onChange(holdings.filter((item) => item.id !== holding.id))
  }

  const priceStatus = prices.status === 'error'
    ? latestUpdate ? `Couldn't refresh · last prices from ${formatUpdated(latestUpdate)}` : 'Live prices unavailable right now'
    : latestUpdate ? `Live prices · updated ${formatUpdated(latestUpdate)}` : 'Loading live prices…'

  return (
    <section className="section" id="gold" aria-labelledby="gold-title">
      <div className="section-heading">
        <div>
          <h2 id="gold-title">Gold</h2>
          <p className={`gold-status ${prices.status}`}>
            <span className="gold-live-dot" aria-hidden="true" />{priceStatus}
            <button className="icon-button gold-refresh" onClick={prices.refresh} disabled={prices.status === 'loading'} aria-label="Refresh gold prices" title="Refresh gold prices"><RefreshCw size={13} className={prices.status === 'loading' ? 'spin' : ''} /></button>
          </p>
        </div>
        <button className="link-button" onClick={() => setEditing('new')}><Plus size={14} strokeWidth={2.6} />Add gold</button>
      </div>

      {rows.length ? (
        <>
          <div className="gold-summary">
            <div><span>Total held</span><strong>{formatQuantity(totals.quantity)} <small>chỉ</small></strong></div>
            <div><span>Paid</span><strong>{formatVnd(totals.cost)} <small>VND</small></strong></div>
            <div><span>Worth now</span><strong>{totals.value ? formatVnd(totals.value) : '—'} <small>VND</small></strong></div>
            <div>
              <span>Profit / loss</span>
              <strong className={totalProfit > 0 ? 'positive' : totalProfit < 0 ? 'negative' : ''}>{totals.value ? signed(totalProfit) : '—'} <small>{totals.value ? formatPercent(totalPercent) : 'VND'}</small></strong>
            </div>
          </div>
          {totals.missing && <p className="gold-footnote">Purchases without a current price are left out of “Worth now”.{unpricedLocal ? <> <button className="link-button inline-link" onClick={() => setEditingLocal(unpricedLocal)}>Set the price for {unpricedLocal.name}</button></> : null}</p>}
          {staleLocal.length > 0 && <p className="gold-footnote negative">Your price for {staleLocal.map((product) => product.name).join(', ')} is more than 3 days old. <button className="link-button inline-link" onClick={() => setEditingLocal(staleLocal[0])}>Update it</button> to keep the value accurate.</p>}
          <div className="gold-list">
            {rows.map(({ holding, quote, profit, cost }) => {
              const local = localById.get(holding.productId)
              const name = local?.name ?? holding.productName
              return (
              <div className="gold-row" key={holding.id}>
                <span className="gold-icon" aria-hidden="true"><Coins size={16} /></span>
                <div className="gold-main">
                  <strong title={name}>{name}</strong>
                  <span>{formatQuantity(holding.quantity)} chỉ · {formatDay(holding.date)}{holding.note ? ` · ${holding.note}` : ''}</span>
                </div>
                <div className="gold-prices">
                  <div className="gold-price"><span>Bought at</span><b>{formatVnd(holding.price)}</b></div>
                  <div className="gold-price">
                    <span>{local ? 'Your shop buys at' : 'Buy-back now'}</span>
                    <b>{quote ? formatVnd(quote.buy) : '—'}</b>
                    {quote?.change ? <small className={quote.change > 0 ? 'positive' : 'negative'}>{signed(quote.change)} today</small> : null}
                    {local && (() => {
                      const reference = followedQuote(local, liveById)
                      if (reference) {
                        return (
                          <small className="gold-local-age" title={`Follows ${reference.name}${offsetLabel(local.follow!.offset)}`}>
                            Follows {reference.name.replace(/^PNJ · /, 'PNJ ')}{offsetLabel(local.follow!.offset)} · <button className="link-button inline-link" onClick={() => setEditingLocal(local)}>Change</button>
                          </small>
                        )
                      }
                      return (
                        <small className={!local.price || isStale(local) ? 'negative' : 'gold-local-age'}>
                          {local.price ? `Set ${formatAge(local.price.updatedAt)} · ` : ''}
                          <button className="link-button inline-link" onClick={() => setEditingLocal(local)}>{local.price ? 'Update' : 'Set price'}</button>
                        </small>
                      )
                    })()}
                  </div>
                </div>
                <div className={`gold-profit ${profit === null ? '' : profit > 0 ? 'positive' : profit < 0 ? 'negative' : ''}`}>
                  {profit === null ? <b>—</b> : <><b>{signed(profit)} VND</b><small>{formatPercent((profit / cost) * 100)}</small></>}
                </div>
                <div className="transaction-actions">
                  <button className="icon-button" onClick={() => setEditing(holding)} aria-label={`Edit ${name}`} title="Edit purchase"><Pencil size={14} /></button>
                  <button className="icon-button danger" onClick={() => remove(holding)} aria-label={`Delete ${name}`} title="Delete purchase"><Trash2 size={14} /></button>
                </div>
              </div>
              )
            })}
          </div>
          <p className="gold-footnote">Prices per chỉ (3.75 g). “Worth now” uses what shops pay you today (buy-back price), from vang.today and PNJ. Local shop gold follows the live price you picked (plus your difference), or the price you entered.</p>
        </>
      ) : (
        <div className="empty-state">
          <Coins size={18} />
          <strong>No gold yet</strong>
          <span>Add gold you bought to compare it with today's price.</span>
          <button className="link-button" onClick={() => setEditing('new')}><Plus size={14} strokeWidth={2.6} />Add a purchase</button>
        </div>
      )}

      {editing && <GoldModal holding={editing === 'new' ? null : editing} quotes={options} localProducts={localProducts} today={today} onSave={save} onClose={() => setEditing(null)} />}
      {editingLocal && <LocalPriceModal product={editingLocal} liveQuotes={prices.quotes} onSave={(next) => { upsertLocal(next); setEditingLocal(null) }} onClose={() => setEditingLocal(null)} />}
    </section>
  )
}

// ---------- Add / edit form ----------

function GoldModal({ holding, quotes, localProducts, today, onSave, onClose }: {
  holding: GoldHolding | null
  quotes: GoldQuote[]
  localProducts: LocalGoldProduct[]
  today: string
  onSave: (holding: GoldHolding, localProduct?: LocalGoldProduct) => void
  onClose: () => void
}) {
  // Keep a product that is no longer quoted selectable when editing.
  const options = useMemo(() => {
    const list = [...quotes]
    if (holding && !list.some((quote) => quote.id === holding.productId)) {
      list.unshift({ id: holding.productId, name: holding.productName, kind: 'bar', source: 'vang.today', buy: 0, sell: null, change: null, updatedAt: 0 })
    }
    return list
  }, [quotes, holding])

  const [productId, setProductId] = useState(holding?.productId ?? options.find((quote) => quote.id === 'vt:SJL1L10')?.id ?? options[0]?.id ?? '')
  const [unit, setUnit] = useState<GoldUnit>('chi')
  const [quantity, setQuantity] = useState(holding ? String(holding.quantity) : '')
  const [price, setPrice] = useState(holding ? formatVnd(holding.price) : '')
  const [date, setDate] = useState(holding?.date ?? today)
  const [note, setNote] = useState(holding?.note ?? '')
  const [error, setError] = useState('')
  const priceOf = (id: string) => localProducts.find((product) => product.id === id)?.price ?? null
  const [shopPrice, setShopPrice] = useState(() => {
    const current = priceOf(productId)
    return current ? formatVnd(current.buy) : ''
  })
  const [shopName, setShopName] = useState('')

  const factor = UNIT_IN_CHI[unit]
  const isNewLocal = productId === NEW_LOCAL
  const isLocal = isNewLocal || isLocalProductId(productId)
  const localPrice = isNewLocal ? null : priceOf(productId)
  const follow = isNewLocal ? undefined : localProducts.find((product) => product.id === productId)?.follow

  const chooseProduct = (id: string) => {
    setProductId(id)
    const current = priceOf(id)
    setShopPrice(current ? formatVnd(current.buy) : '')
  }
  const quote = quotes.find((item) => item.id === productId && item.buy > 0)
  const quantityValue = parseQuantity(quantity)
  const priceValue = Number(price.replace(/\D/g, ''))
  const total = quantityValue > 0 && priceValue > 0 ? quantityValue * priceValue : 0

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const switchUnit = (next: GoldUnit) => {
    if (next === unit) return
    // Keep the same amount of gold and the same price when switching units.
    const ratio = UNIT_IN_CHI[unit] / UNIT_IN_CHI[next]
    if (quantityValue > 0) setQuantity(String(Number((quantityValue * ratio).toFixed(4))))
    if (priceValue > 0) setPrice(formatVnd(priceValue / ratio))
    setUnit(next)
  }

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = shopName.trim()
    if (isNewLocal && !name) return setError('Name this gold, e.g. the shop and the type.')
    if (isNewLocal && localProducts.some((item) => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return setError(`“${name}” is already in the list. Choose it instead.`)
    const product = isNewLocal ? { id: `${LOCAL_ID_PREFIX}${crypto.randomUUID()}`, name } : options.find((item) => item.id === productId)
    if (!product) return setError('Choose a type of gold.')
    if (!(quantityValue > 0)) return setError('Enter how much gold you bought.')
    if (!(priceValue > 0)) return setError('Enter the price you paid.')
    const shopPriceValue = Number(shopPrice.replace(/\D/g, ''))
    const nextPrice: LocalGoldPrice | null = shopPriceValue > 0 && shopPriceValue !== localPrice?.buy
      ? priceSetNow(shopPriceValue, localPrice?.sell ?? null)
      : localPrice
    const localProduct = isNewLocal || (isLocal && nextPrice !== localPrice)
      ? { ...localProducts.find((item) => item.id === product.id), id: product.id, name: product.name, price: nextPrice }
      : undefined
    onSave({
      id: holding?.id ?? crypto.randomUUID(),
      productId: product.id,
      productName: product.name,
      quantity: quantityValue * factor,
      price: priceValue / factor,
      date,
      note: note.trim(),
    }, localProduct)
  }

  const groups = (['local', 'bar', 'ring', 'jewelry'] as const)
    .map((kind) => ({ kind, items: options.filter((item) => item.kind === kind) }))
    .filter((group) => group.items.length)

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="gold-modal-title">
        <header className="modal-header">
          <div><h2 id="gold-modal-title">{holding ? 'Edit gold purchase' : 'Add gold purchase'}</h2><p>Compare what you paid with today's price.</p></div>
          <button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <form onSubmit={submit}>
          <label className="form-field">
            <span>Type of gold</span>
            <select value={productId} onChange={(event) => chooseProduct(event.target.value)} required>
              {!options.length && <option value="">Loading prices…</option>}
              {groups.map((group) => (
                <optgroup key={group.kind} label={KIND_LABELS[group.kind]}>
                  {group.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  {group.kind === 'local' && <option value={NEW_LOCAL}>+ Another local shop…</option>}
                </optgroup>
              ))}
            </select>
            <small className="gold-hint">{follow && quote
              ? <>Price follows a live price · shop buys about {formatVnd(quote.buy)} VND per chỉ</>
              : isLocal
              ? 'Local shops each set their own price, so you enter it yourself below.'
              : quote ? <>Today per chỉ · shop buys {formatVnd(quote.buy)} · sells {quote.sell ? formatVnd(quote.sell) : '—'} VND</> : 'No live price for this item right now.'}</small>
          </label>
          {isNewLocal && (
            <label className="form-field">
              <span>Name</span>
              <input type="text" value={shopName} onChange={(event) => setShopName(event.target.value)} placeholder="e.g. Nguyễn Đầy Chín · Vàng nữ trang 99" maxLength={60} required />
              <small className="gold-hint">The shop and the type of gold, so you can pick it again next time.</small>
            </label>
          )}
          <div className="form-two-col keep-cols">
            <label className="form-field">
              <span>Quantity</span>
              <div className="input-suffix">
                <input type="text" inputMode="decimal" autoComplete="off" placeholder="e.g. 0.5" value={quantity} onChange={(event) => setQuantity(event.target.value.replace(/[^\d.,]/g, ''))} required autoFocus aria-label="Quantity" />
                <small>{UNIT_LABELS[unit]}</small>
              </div>
              <span className="gold-quick" role="group" aria-label="Quick quantity">
                {QUICK_QUANTITIES.map((value) => <button type="button" key={value} className={parseQuantity(quantity) === Number(value) ? 'selected' : ''} onClick={() => setQuantity(value)}>{value}</button>)}
              </span>
            </label>
            <div className="form-field">
              <span>Unit</span>
              <div className="segmented segmented-block gold-unit" role="group" aria-label="Unit">
                {(['phan', 'chi', 'luong'] as const).map((value) => (
                  <button type="button" key={value} className={unit === value ? 'selected' : ''} onClick={() => switchUnit(value)}>{UNIT_LABELS[value].charAt(0).toUpperCase() + UNIT_LABELS[value].slice(1)}</button>
                ))}
              </div>
              <small className="gold-hint">1 chỉ = 10 phân · 1 lượng = 10 chỉ</small>
            </div>
          </div>
          <label className="form-field">
            <span>Price paid per {UNIT_LABELS[unit]}</span>
            <div className="input-suffix">
              <input type="text" inputMode="numeric" autoComplete="off" placeholder="0" value={price} onChange={(event) => setPrice(formatAmountInput(event.target.value))} required aria-label="Price paid" />
              <small>VND</small>
            </div>
            <small className="gold-hint">
              {total ? <>Total paid {formatVnd(total)} VND</> : 'Enter the price per unit you paid.'}
              {quote?.sell ? <> · <button type="button" className="link-button inline-link" onClick={() => setPrice(formatVnd(quote.sell! * factor))}>Use today's selling price</button></> : null}
            </small>
          </label>
          {isLocal && !follow && (
            <label className="form-field">
              <span>Your shop buys at today, per chỉ <small>optional</small></span>
              <div className="input-suffix">
                <input type="text" inputMode="numeric" autoComplete="off" placeholder="Ask your shop" value={shopPrice} onChange={(event) => setShopPrice(formatAmountInput(event.target.value))} aria-label="Shop buy-back price per chỉ" />
                <small>VND</small>
              </div>
              <small className="gold-hint">{localPrice ? `Last set ${formatAge(localPrice.updatedAt)}. ` : ''}Used to value all your gold of this type. You can also make it follow a live price from the Gold list.</small>
            </label>
          )}
          <div className="form-two-col keep-cols">
            <label className="form-field">
              <span>Date bought</span>
              <input type="date" value={date} max={today} onChange={(event) => setDate(event.target.value)} required />
            </label>
            <label className="form-field">
              <span>Note <small>optional</small></span>
              <input type="text" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Shop, gift…" maxLength={40} />
            </label>
          </div>
          {error && <p className="form-error">{error}</p>}
          <button className="button button-primary button-block" type="submit">{holding ? <Check size={16} /> : <Plus size={16} />}{holding ? 'Save changes' : 'Save purchase'}</button>
        </form>
      </section>
    </div>
  )
}

// ---------- Local shop price ----------

function LocalPriceModal({ product, liveQuotes, onSave, onClose }: {
  product: LocalGoldProduct
  liveQuotes: GoldQuote[]
  onSave: (product: LocalGoldProduct) => void
  onClose: () => void
}) {
  const price = product.price
  const [name, setName] = useState(product.name)
  const [mode, setMode] = useState<'follow' | 'manual'>(product.follow || !price ? 'follow' : 'manual')
  const [quoteId, setQuoteId] = useState(product.follow?.quoteId ?? suggestReference(product.name, liveQuotes))
  const [direction, setDirection] = useState<'minus' | 'plus'>((product.follow?.offset ?? 0) > 0 ? 'plus' : 'minus')
  const [offset, setOffset] = useState(product.follow?.offset ? formatVnd(Math.abs(product.follow.offset)) : '')
  const [buy, setBuy] = useState(price ? formatVnd(price.buy) : '')
  const [sell, setSell] = useState(price?.sell ? formatVnd(price.sell) : '')
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const reference = liveQuotes.find((quote) => quote.id === quoteId)
  const offsetValue = Number(offset.replace(/\D/g, '')) * (direction === 'minus' ? -1 : 1)
  const groups = (['bar', 'ring', 'jewelry'] as const)
    .map((kind) => ({ kind, items: liveQuotes.filter((item) => item.kind === kind) }))
    .filter((group) => group.items.length)

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!name.trim()) return setError('Give this gold a name.')
    if (mode === 'follow') {
      if (!reference) return setError('Live prices are not loaded yet. Try again in a moment, or enter the price by hand.')
      if (reference.buy + offsetValue <= 0) return setError('That difference is larger than the live price.')
      return onSave({ id: product.id, name: name.trim(), price, follow: { quoteId, offset: offsetValue }, updatedAt: stampNow() })
    }
    const buyValue = Number(buy.replace(/\D/g, ''))
    const sellValue = Number(sell.replace(/\D/g, ''))
    if (!(buyValue > 0)) return setError('Enter the price your shop pays per chỉ.')
    if (sellValue > 0 && sellValue < buyValue) return setError('The selling price is usually higher than the buy-back price.')
    onSave({ id: product.id, name: name.trim(), price: priceSetNow(buyValue, sellValue > 0 ? sellValue : null), updatedAt: stampNow() })
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="local-price-title">
        <header className="modal-header">
          <div>
            <h2 id="local-price-title">Local shop price</h2>
            <p>Your shop does not publish prices online. Follow a similar live price, or enter your shop's price by hand.</p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <form onSubmit={submit}>
          <label className="form-field">
            <span>Name</span>
            <input type="text" value={name} onChange={(event) => setName(event.target.value)} maxLength={60} required />
          </label>
          <div className="segmented segmented-block" role="group" aria-label="Price source">
            <button type="button" className={mode === 'follow' ? 'selected' : ''} onClick={() => setMode('follow')}><RefreshCw size={14} />Follow a live price</button>
            <button type="button" className={mode === 'manual' ? 'selected' : ''} onClick={() => setMode('manual')}><Pencil size={14} />Enter by hand</button>
          </div>
          {mode === 'follow' ? (
            <>
              <label className="form-field">
                <span>Live price to follow</span>
                <select value={quoteId} onChange={(event) => setQuoteId(event.target.value)}>
                  {!liveQuotes.length && <option value="">Loading prices…</option>}
                  {groups.map((group) => (
                    <optgroup key={group.kind} label={KIND_LABELS[group.kind]}>
                      {group.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </optgroup>
                  ))}
                </select>
                <small className="gold-hint">{reference ? <>Today it buys back at {formatVnd(reference.buy)} VND per chỉ.</> : 'Pick the closest match, e.g. the same purity.'}</small>
              </label>
              <div className="form-field">
                <span>Your shop's difference, per chỉ <small>optional</small></span>
                <div className="gold-offset">
                  <div className="segmented" role="group" aria-label="Difference direction">
                    <button type="button" className={direction === 'minus' ? 'selected' : ''} onClick={() => setDirection('minus')} aria-label="Lower">−</button>
                    <button type="button" className={direction === 'plus' ? 'selected' : ''} onClick={() => setDirection('plus')} aria-label="Higher">+</button>
                  </div>
                  <div className="input-suffix">
                    <input type="text" inputMode="numeric" autoComplete="off" placeholder="0" value={offset} onChange={(event) => setOffset(formatAmountInput(event.target.value))} aria-label="Difference per chỉ" />
                    <small>VND</small>
                  </div>
                </div>
                <small className="gold-hint">
                  {reference
                    ? <>Your shop buys at about <b>{formatVnd(Math.max(0, reference.buy + offsetValue))} VND</b> per chỉ, updated automatically.</>
                    : 'Leave at 0 if your shop pays about the same.'}
                  {' '}Compare once with your shop's board to set the difference.
                </small>
              </div>
            </>
          ) : (
            <>
              <label className="form-field">
                <span>Shop buys at (buy-back), per chỉ</span>
                <div className="input-suffix">
                  <input type="text" inputMode="numeric" autoComplete="off" placeholder="0" value={buy} onChange={(event) => setBuy(formatAmountInput(event.target.value))} aria-label="Buy-back price per chỉ" />
                  <small>VND</small>
                </div>
                <small className="gold-hint">{price ? `Last set ${formatAge(price.updatedAt)}. ` : ''}You'll be reminded to update it after 3 days.</small>
              </label>
              <label className="form-field">
                <span>Shop sells at, per chỉ <small>optional</small></span>
                <div className="input-suffix">
                  <input type="text" inputMode="numeric" autoComplete="off" placeholder="0" value={sell} onChange={(event) => setSell(formatAmountInput(event.target.value))} aria-label="Selling price per chỉ" />
                  <small>VND</small>
                </div>
              </label>
            </>
          )}
          {error && <p className="form-error">{error}</p>}
          <button className="button button-primary button-block" type="submit"><Check size={16} />Save price</button>
        </form>
      </section>
    </div>
  )
}
