import { useMemo, useState } from 'react'
import type { GoldHolding, LocalGoldProduct } from './goldData'
import { makePriceResolver, readSnapshots, useGoldHistory, type GoldQuote } from './goldPrices'
import { addDays, atNoon, compactMoney, formatNumber } from './ledger'

type Range = '1M' | '3M' | '1Y'
const RANGE_DAYS: Record<Range, number> = { '1M': 30, '3M': 91, '1Y': 365 }

type Point = { day: string; value: number; paid: number; estimated: boolean }

const shortDate = (day: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(atNoon(day))
const longDate = (day: string) => new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(atNoon(day))
const signed = (amount: number) => `${amount > 0 ? '+' : amount < 0 ? '−' : ''}${formatNumber(Math.abs(Math.round(amount)))}`

/** About four clean steps between min and max. */
const niceScale = (min: number, max: number) => {
  const span = Math.max(max - min, max * 0.02, 1)
  const raw = span / 4
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const normalized = raw / magnitude
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10) * magnitude
  const low = Math.max(0, Math.floor(min / step) * step)
  const high = Math.ceil(max / step) * step
  return { low, high, ticks: Array.from({ length: Math.round((high - low) / step) + 1 }, (_, index) => low + index * step) }
}

/** Daily worth of your gold (at that day's buy-back price) against what you paid for it. */
export function GoldValueChart({ holdings, localProducts, liveById, today }: { holdings: GoldHolding[]; localProducts: LocalGoldProduct[]; liveById: Map<string, GoldQuote>; today: string }) {
  const history = useGoldHistory(today)
  const [snapshots] = useState(readSnapshots)
  const [range, setRange] = useState<Range>('3M')
  const [active, setActive] = useState<number | null>(null)

  const points = useMemo<Point[]>(() => {
    if (!holdings.length) return []
    const resolve = makePriceResolver(history.series, snapshots, liveById, localProducts, today)
    const firstBuy = holdings.reduce((first, holding) => holding.date < first ? holding.date : first, today)
    const rangeStart = addDays(today, -(RANGE_DAYS[range] - 1))
    // Start at the first purchase if it is inside the range, a day early so the line starts at zero worth.
    const start = firstBuy > rangeStart ? addDays(firstBuy, -1) : rangeStart
    const list: Point[] = []
    for (let day = start; day <= today; day = addDays(day, 1)) {
      let value = 0
      let paid = 0
      let estimated = false
      let missing = false
      for (const holding of holdings) {
        if (holding.date > day) continue
        paid += holding.quantity * holding.price
        const price = resolve(holding.productId, day)
        if (!price) missing = true
        else {
          value += holding.quantity * price.price
          estimated ||= price.estimated
        }
      }
      if (!missing) list.push({ day, value, paid, estimated })
    }
    return list
  }, [history.series, holdings, liveById, localProducts, range, snapshots, today])

  if (!holdings.length) return null

  const first = points.find((point) => point.paid > 0)
  const last = points[points.length - 1]
  const change = first && last ? last.value - first.value - (last.paid - first.paid) : 0
  const base = first && last ? first.value + (last.paid - first.paid) : 0
  const estimatedUntil = points.filter((point) => point.estimated && point.day !== today).at(-1)?.day

  const max = Math.max(...points.map((point) => Math.max(point.value, point.paid)), 1)
  const min = Math.min(...points.filter((point) => point.paid > 0).map((point) => Math.min(point.value, point.paid)), max)
  const scale = niceScale(min, max)
  const y = (amount: number) => 100 - ((amount - scale.low) / (scale.high - scale.low)) * 100
  const x = (index: number) => (points.length > 1 ? (index / (points.length - 1)) * 100 : 50)
  // Before the first purchase there is nothing to draw, so the lines start where the gold does.
  const drawn = points.map((point, index) => ({ point, index })).filter(({ point }) => point.paid > 0)
  const linePath = (key: 'value' | 'paid') => drawn.map(({ point, index }, order) => `${order ? 'L' : 'M'}${x(index).toFixed(3)},${y(point[key]).toFixed(3)}`).join(' ')
  const areaPath = drawn.length ? `${linePath('value')} L${x(drawn[drawn.length - 1].index).toFixed(3)},100 L${x(drawn[0].index).toFixed(3)},100 Z` : ''
  const labelIndexes = points.length > 1 ? [0, Math.round((points.length - 1) / 3), Math.round(((points.length - 1) * 2) / 3), points.length - 1] : [0]
  const activePoint = active === null ? null : points[active]

  const pick = (clientX: number, element: HTMLElement) => {
    const box = element.getBoundingClientRect()
    const index = Math.round(((clientX - box.left) / box.width) * (points.length - 1))
    const clamped = Math.min(points.length - 1, Math.max(0, index))
    setActive(points[clamped].paid > 0 ? clamped : null)
  }

  return (
    <section className="section gold-chart" aria-labelledby="gold-chart-title">
      <div className="section-heading">
        <div>
          <h2 id="gold-chart-title">Value over time</h2>
          <p>
            {first && last
              ? <>Worth <b className={change > 0 ? 'positive' : change < 0 ? 'negative' : ''}>{signed(change)} VND</b>{base ? ` (${change >= 0 ? '+' : '−'}${Math.abs((change / base) * 100).toFixed(1)}%)` : ''} {range === '1Y' ? 'over the year' : range === '3M' ? 'in 3 months' : 'in 30 days'}, not counting new purchases</>
              : history.status === 'loading' ? 'Loading price history…' : 'No price history for this period yet'}
          </p>
        </div>
        <div className="segmented" role="group" aria-label="Chart period">
          {(['1M', '3M', '1Y'] as const).map((item) => <button key={item} className={range === item ? 'selected' : ''} onClick={() => { setRange(item); setActive(null) }}>{item}</button>)}
        </div>
      </div>

      {drawn.length > 1 ? (
        <div className="line-chart-wrap">
          <div className="spend-legend">
            <span><i className="line-key worth" />Worth (buy-back price)</span>
            <span><i className="line-key paid" />Paid</span>
          </div>
          <div className="line-chart">
            <div className="spend-y" aria-hidden="true">
              {scale.ticks.map((tick) => <span key={tick} style={{ bottom: `${100 - y(tick)}%` }}>{compactMoney(tick)}</span>)}
            </div>
            <div
              className="line-plot"
              onPointerMove={(event) => pick(event.clientX, event.currentTarget)}
              onPointerDown={(event) => pick(event.clientX, event.currentTarget)}
              onPointerLeave={(event) => { if (event.pointerType === 'mouse') setActive(null) }}
              role="img"
              aria-label={last ? `Gold worth ${formatNumber(Math.round(last.value))} VND today against ${formatNumber(Math.round(last.paid))} VND paid` : 'Gold value chart'}
            >
              {scale.ticks.map((tick) => <i key={tick} className="spend-grid" style={{ bottom: `${100 - y(tick)}%` }} aria-hidden="true" />)}
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <path d={areaPath} className="line-area" />
                <path d={linePath('paid')} className="line-paid" vectorEffect="non-scaling-stroke" />
                <path d={linePath('value')} className="line-worth" vectorEffect="non-scaling-stroke" />
              </svg>
              {last && <span className="line-dot worth" style={{ left: `${x(points.length - 1)}%`, top: `${y(last.value)}%` }} aria-hidden="true" />}
              {activePoint && (
                <>
                  <i className="line-cursor" style={{ left: `${x(active!)}%` }} aria-hidden="true" />
                  <span className="line-dot paid" style={{ left: `${x(active!)}%`, top: `${y(activePoint.paid)}%` }} aria-hidden="true" />
                  <span className="line-dot worth" style={{ left: `${x(active!)}%`, top: `${y(activePoint.value)}%` }} aria-hidden="true" />
                  <div className={`spend-tooltip line-tooltip${active! < points.length * 0.25 ? ' start' : active! > points.length * 0.75 ? ' end' : ''}`} style={{ left: `${x(active!)}%` }} role="status">
                    <span>{longDate(activePoint.day)}{activePoint.estimated ? ' · estimated' : ''}</span>
                    <strong>{formatNumber(Math.round(activePoint.value))} VND</strong>
                    <span>Paid {formatNumber(Math.round(activePoint.paid))} · {signed(activePoint.value - activePoint.paid)}</span>
                  </div>
                </>
              )}
            </div>
            <div className="line-x" aria-hidden="true">
              {labelIndexes.map((index, order) => <span key={index} className={order === 0 ? 'start' : order === labelIndexes.length - 1 ? 'end' : ''} style={{ left: `${x(index)}%` }}>{points[index].day === today ? 'Today' : shortDate(points[index].day)}</span>)}
            </div>
          </div>
        </div>
      ) : (
        <div className="empty-state chart-empty"><strong>{history.status === 'loading' ? 'Loading price history…' : 'Not enough history yet'}</strong><span>{history.status === 'error' ? 'Price history is unavailable right now. It will load again later.' : 'The chart fills in as days go by.'}</span></div>
      )}
      <p className="gold-footnote">
        Prices update automatically every day from vang.today (a year of history) and PNJ.
        {estimatedUntil ? ` PNJ and local shop prices up to ${shortDate(estimatedUntil)} are estimated from the SJC ring price trend; from now on they are recorded daily.` : ''}
      </p>
    </section>
  )
}
