// Gold holdings: the stored data and how it is read back. Kept apart from gold.tsx so that
// file only exports components.

/** One purchase of gold. Quantities are stored in chỉ (3.75 g); 1 lượng = 10 chỉ. */
export type GoldHolding = {
  id: string
  productId: string
  productName: string
  quantity: number
  /** Price paid per chỉ, VND. */
  price: number
  date: string
  note: string
}

export const GOLD_STORAGE_KEY = 'money-tracker-gold-v1'

export const isGoldHolding = (value: unknown): value is GoldHolding => {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<GoldHolding>
  return typeof item.id === 'string'
    && typeof item.productId === 'string'
    && typeof item.productName === 'string'
    && typeof item.quantity === 'number' && Number.isFinite(item.quantity) && item.quantity > 0
    && typeof item.price === 'number' && Number.isFinite(item.price) && item.price > 0
    && typeof item.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
    && typeof item.note === 'string'
}

export const readGoldHoldings = (): GoldHolding[] => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(GOLD_STORAGE_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isGoldHolding) : []
  } catch {
    return []
  }
}

/** "Vàng nhẫn địa phương": every local shop sets its own price, so there is no public feed.
 *  The user enters the price their shop quotes and updates it when they check. */
export const LOCAL_RING_ID = 'local:ring'
export const GOLD_LOCAL_PRICE_KEY = 'money-tracker-gold-local-price-v1'

export type LocalGoldPrice = {
  /** What the shop pays you per chỉ, VND. */
  buy: number
  /** What the shop sells at per chỉ, VND. */
  sell: number | null
  updatedAt: number
}

export const isLocalGoldPrice = (value: unknown): value is LocalGoldPrice => {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<LocalGoldPrice>
  return typeof item.buy === 'number' && Number.isFinite(item.buy) && item.buy > 0
    && (item.sell === null || (typeof item.sell === 'number' && Number.isFinite(item.sell) && item.sell > 0))
    && typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)
}

export const readLocalGoldPrice = (): LocalGoldPrice | null => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(GOLD_LOCAL_PRICE_KEY) ?? 'null')
    return isLocalGoldPrice(parsed) ? parsed : null
  } catch {
    return null
  }
}

/** A gold type from a local shop (e.g. "Nguyễn Đầy Chín · Vàng nữ trang 99") with the price the user enters. */
export type LocalGoldProduct = {
  id: string
  name: string
  /** Price entered by hand; also the fallback while a followed live price is unavailable. */
  price: LocalGoldPrice | null
  /** Track a live quote (e.g. PNJ 99% jewelry) plus a fixed difference per chỉ, so the price updates itself. */
  follow?: { quoteId: string; offset: number }
  /** When the user last changed this product; used to merge copies from Drive and this device. */
  updatedAt?: number
}

export const GOLD_LOCAL_PRODUCTS_KEY = 'money-tracker-gold-local-v1'
export const LOCAL_ID_PREFIX = 'local:'
export const isLocalProductId = (id: string) => id.startsWith(LOCAL_ID_PREFIX)

export const isLocalGoldProduct = (value: unknown): value is LocalGoldProduct => {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<LocalGoldProduct>
  return typeof item.id === 'string' && isLocalProductId(item.id)
    && typeof item.name === 'string' && item.name.trim().length > 0
    && (item.price === null || isLocalGoldPrice(item.price))
    && (item.follow === undefined || (typeof item.follow === 'object' && item.follow !== null
      && typeof item.follow.quoteId === 'string' && typeof item.follow.offset === 'number' && Number.isFinite(item.follow.offset)))
    && (item.updatedAt === undefined || (typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)))
}

export const readLocalGoldProducts = (): LocalGoldProduct[] => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(GOLD_LOCAL_PRODUCTS_KEY) ?? 'null')
    if (Array.isArray(parsed)) return parsed.filter(isLocalGoldProduct)
  } catch {
    // fall through to the default list
  }
  // First run, or data from the single-price version: start with the generic local ring.
  return [{ id: LOCAL_RING_ID, name: 'Vàng nhẫn địa phương', price: readLocalGoldPrice() }]
}

/** Merge local products from Drive and this device by id; the more recently changed copy wins. */
export const mergeLocalGoldProducts = (remote: unknown, local: LocalGoldProduct[]) => {
  const merged = new Map(local.map((item) => [item.id, item]))
  if (Array.isArray(remote)) {
    remote.filter(isLocalGoldProduct).forEach((item) => {
      const current = merged.get(item.id)
      const changedAt = (product: LocalGoldProduct) => Math.max(product.updatedAt ?? 0, product.price?.updatedAt ?? 0)
      if (!current || changedAt(item) > changedAt(current)) merged.set(item.id, item)
    })
  }
  return [...merged.values()]
}
