import { useMemo, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, ChevronRight, FileText, Minus, MoreHorizontal, Pencil, Plus, X, type LucideIcon } from 'lucide-react'
import { budgetItems, elapsedDays } from './budget'
import { addMonths, atNoon, compactMoney as compact, daysInMonth, formatNumber, localDay as dayKey, monthName as fullMonthName } from './ledger'
import { useEscape } from './useEscape'

/** One expense, with its text already translated to English. */
export type SpendingEntry = { id: string; date: string; category: string; amount: number; note: string; account: string }

type Range = 'month' | 'week'

export type MonthTotals = { month: string; income: number; expense: number }

type Props = {
  expenses: SpendingEntry[]
  month: string
  today: string
  limits: Record<string, number>
  icons: Record<string, LucideIcon>
  /** Income and spending of the six months up to the selected one, oldest first. */
  months: MonthTotals[]
  onSelectMonth: (month: string) => void
  onEditLimits: () => void
  onAddExpense: () => void
  onEditExpense: (id: string) => void
}

type Bar = { key: string; label: string; tooltipDate: string; amount: number; count: number; future: boolean; today: boolean }


/** A clean axis: about four steps of 1, 2, 2.5 or 5 × 10^n. */
const niceTicks = (max: number) => {
  const raw = Math.max(max, 1) / 4
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const normalized = raw / magnitude
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10) * magnitude
  const top = Math.ceil(Math.max(max, 1) / step) * step
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, index) => index * step) }
}

const shortDate = (key: string) => new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(atNoon(key))
const monthName = (month: string, style: 'long' | 'short' = 'short') => fullMonthName(month, style)

/** A list of expenses: one day (from a column) or one category (from "Where it went"). */
function ExpenseListModal({ title, entries, monthTotal, icons, showDates, onEdit, onClose }: { title: string; entries: SpendingEntry[]; monthTotal: number; icons: Record<string, LucideIcon>; showDates: boolean; onEdit: (id: string) => void; onClose: () => void }) {
  useEscape(onClose)
  const total = entries.reduce((sum, entry) => sum + entry.amount, 0)
  const sorted = [...entries].sort((a, b) => showDates ? b.date.localeCompare(a.date) || b.amount - a.amount : b.amount - a.amount)

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal day-modal" role="dialog" aria-modal="true" aria-labelledby="day-modal-title">
        <header className="modal-header">
          <div>
            <h2 id="day-modal-title">{title}</h2>
            <p>{entries.length} {entries.length === 1 ? 'expense' : 'expenses'}{monthTotal ? ` · ${Math.round((total / monthTotal) * 100)}% of the month` : ''}</p>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close" autoFocus><X size={18} /></button>
        </header>
        <div className="day-total"><span>Total spent</span><strong>{formatNumber(total)} <small>VND</small></strong></div>
        <ul className="day-list">
          {sorted.map((entry) => {
            const Icon = icons[entry.category] ?? MoreHorizontal
            return (
              <li key={entry.id}>
                <span className="transaction-icon expense"><Icon size={16} /></span>
                <div className="day-main"><strong title={entry.note}>{entry.note}</strong><span>{showDates ? `${shortDate(entry.date)} · ${entry.account}` : `${entry.category} · ${entry.account}`}</span></div>
                <span className="day-amount">−{formatNumber(entry.amount)}</span>
                <button className="icon-button" onClick={() => onEdit(entry.id)} aria-label={`Edit ${entry.note}`} title="Edit"><Pencil size={14} /></button>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

/** Income against spending for six months; click a month to open it. */
function MonthsChart({ months, selected, onSelect }: { months: MonthTotals[]; selected: string; onSelect: (month: string) => void }) {
  const [active, setActive] = useState<number | null>(null)
  const max = Math.max(1, ...months.flatMap((item) => [item.income, item.expense]))
  const { top, ticks } = niceTicks(max)
  const activeMonth = active === null ? null : months[active]
  const savedTotal = months.reduce((sum, item) => sum + item.income - item.expense, 0)

  return (
    <section className="section" aria-labelledby="months-title">
      <div className="section-heading">
        <div>
          <h2 id="months-title">Last 6 months</h2>
          <p>{savedTotal >= 0 ? 'Saved' : 'Spent more than earned by'} {formatNumber(Math.abs(savedTotal))} VND from {monthName(months[0].month)} to {monthName(months[months.length - 1].month)}</p>
        </div>
      </div>
      <div className="spend-legend">
        <span><i className="months-key income" />Income</span>
        <span><i className="months-key expense" />Expenses</span>
        <span className="months-hint">Click a month to open it</span>
      </div>
      <div className="spend-chart months-chart" onPointerLeave={(event) => { if (event.pointerType === 'mouse') setActive(null) }}>
        <div className="spend-y" aria-hidden="true">
          {ticks.map((tick) => <span key={tick} style={{ bottom: `${(tick / top) * 100}%` }}>{compact(tick)}</span>)}
        </div>
        <div className="spend-plot">
          {ticks.map((tick) => <i key={tick} className="spend-grid" style={{ bottom: `${(tick / top) * 100}%` }} aria-hidden="true" />)}
          <div className="spend-bars">
            {months.map((item, index) => (
              <button
                type="button"
                key={item.month}
                className={`months-col${item.month === selected ? ' selected' : ''}${active === index ? ' active' : ''}`}
                aria-label={`${fullMonthName(item.month)}: income ${formatNumber(item.income)} VND, expenses ${formatNumber(item.expense)} VND`}
                aria-pressed={item.month === selected}
                onPointerEnter={(event) => { if (event.pointerType === 'mouse') setActive(index) }}
                onFocus={() => setActive(index)}
                onBlur={() => setActive(null)}
                onClick={() => onSelect(item.month)}
              >
                <span className="months-pair">
                  <span className="months-fill income" style={{ height: `${item.income ? Math.max(1.5, (item.income / top) * 100) : 0}%` }} />
                  <span className="months-fill expense" style={{ height: `${item.expense ? Math.max(1.5, (item.expense / top) * 100) : 0}%` }} />
                </span>
              </button>
            ))}
          </div>
          {activeMonth && (
            <div
              className={`spend-tooltip${active! === 0 ? ' start' : active! === months.length - 1 ? ' end' : ''}`}
              style={{ left: `${((active! + 0.5) / months.length) * 100}%`, bottom: `calc(${(Math.max(activeMonth.income, activeMonth.expense) / top) * 100}% + 10px)` }}
              role="status"
            >
              <span>{fullMonthName(activeMonth.month)} {activeMonth.month.slice(0, 4)}</span>
              <span className="tooltip-row"><i className="months-key income" />Income <b>{formatNumber(activeMonth.income)}</b></span>
              <span className="tooltip-row"><i className="months-key expense" />Expenses <b>{formatNumber(activeMonth.expense)}</b></span>
              <strong>{activeMonth.income - activeMonth.expense >= 0 ? 'Saved' : 'Short'} {formatNumber(Math.abs(activeMonth.income - activeMonth.expense))} VND</strong>
            </div>
          )}
        </div>
        <div className="spend-x months-x" aria-hidden="true">
          {months.map((item) => {
            const net = item.income - item.expense
            return (
              <span key={item.month} className={item.month === selected ? 'today' : ''}>
                {monthName(item.month)}
                <small className={net > 0 ? 'positive' : net < 0 ? 'negative' : ''}>{net > 0 ? '+' : ''}{compact(net)}</small>
              </span>
            )
          })}
        </div>
      </div>
    </section>
  )
}

export function SpendingView({ expenses, month, today, limits, icons, months, onSelectMonth, onEditLimits, onAddExpense, onEditExpense }: Props) {
  const [range, setRange] = useState<Range>('month')
  const [active, setActive] = useState<number | null>(null)
  const [openList, setOpenList] = useState<{ kind: 'day' | 'category'; key: string } | null>(null)

  const lastDay = daysInMonth(month)
  const isCurrent = today.startsWith(month)
  const elapsed = elapsedDays(month, today)

  const byDay = useMemo(() => {
    const map = new Map<string, { amount: number; count: number }>()
    expenses.forEach((entry) => {
      const day = map.get(entry.date) ?? { amount: 0, count: 0 }
      day.amount += entry.amount
      day.count += 1
      map.set(entry.date, day)
    })
    return map
  }, [expenses])

  const monthExpenses = useMemo(() => expenses.filter((entry) => entry.date.startsWith(month)), [expenses, month])
  const spent = monthExpenses.reduce((sum, entry) => sum + entry.amount, 0)

  // Compare with the same stretch of last month (Nov 1–8 when today is Dec 8).
  const prevMonth = addMonths(month, -1)
  const prevLastDay = daysInMonth(prevMonth)
  const compareUntil = isCurrent ? Math.min(elapsed, prevLastDay) : prevLastDay
  const prevSpent = expenses
    .filter((entry) => entry.date.startsWith(prevMonth) && Number(entry.date.slice(8, 10)) <= compareUntil)
    .reduce((sum, entry) => sum + entry.amount, 0)
  const prevLabel = isCurrent ? `${monthName(prevMonth)} 1–${compareUntil}` : monthName(prevMonth, 'long')

  const categories = useMemo(() => {
    const totals = new Map<string, number>()
    monthExpenses.forEach((entry) => totals.set(entry.category, (totals.get(entry.category) ?? 0) + entry.amount))
    return [...totals.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'en'))
  }, [monthExpenses])

  const bars = useMemo<Bar[]>(() => {
    const make = (key: string, label: string, future: boolean): Bar => ({
      key,
      label,
      tooltipDate: shortDate(key),
      amount: byDay.get(key)?.amount ?? 0,
      count: byDay.get(key)?.count ?? 0,
      future,
      today: key === today,
    })
    if (range === 'week') {
      const end = isCurrent ? today : `${month}-${String(lastDay).padStart(2, '0')}`
      return Array.from({ length: 7 }, (_, index) => {
        const date = atNoon(end)
        date.setDate(date.getDate() - (6 - index))
        const key = dayKey(date)
        return make(key, key === today ? 'Today' : new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(date), key > today)
      })
    }
    return Array.from({ length: lastDay }, (_, index) => {
      const key = `${month}-${String(index + 1).padStart(2, '0')}`
      return make(key, String(index + 1), key > today)
    })
  }, [byDay, isCurrent, lastDay, month, range, today])

  const pastBars = bars.filter((bar) => !bar.future)
  const rangeTotal = pastBars.reduce((sum, bar) => sum + bar.amount, 0)
  const rangeAverage = pastBars.length ? rangeTotal / pastBars.length : 0
  const peak = bars.reduce<Bar | null>((best, bar) => (bar.amount > (best?.amount ?? 0) ? bar : best), null)
  const { top, ticks } = niceTicks(peak?.amount ?? 0)
  const activeDays = pastBars.filter((bar) => bar.amount > 0).length
  const biggestDay = [...byDay.entries()].filter(([key]) => key.startsWith(month)).sort((a, b) => b[1].amount - a[1].amount)[0]

  // Month view labels every fifth day; "Today" replaces the numbers right next to it.
  const todayIndex = bars.findIndex((bar) => bar.today)
  const showLabel = (index: number) => {
    if (range === 'week' || index === todayIndex) return true
    if (todayIndex >= 0 && Math.abs(index - todayIndex) <= 2) return false
    const day = index + 1
    return day === 1 || day % 5 === 0
  }

  const delta = spent - prevSpent
  const deltaPercent = prevSpent ? Math.round((Math.abs(delta) / prevSpent) * 100) : 0
  const DeltaIcon = delta > 0 ? ArrowUpRight : delta < 0 ? ArrowDownRight : Minus
  const limited = budgetItems(new Map(categories.map((category) => [category.name, category.amount])), limits, month, today)
  const monthEnd = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(atNoon(`${month}-${String(lastDay).padStart(2, '0')}`))
  const unlimitedCount = categories.filter((category) => !(limits[category.name] > 0)).length
  const categoryMax = categories[0]?.amount ?? 1
  const activeBar = active === null ? null : bars[active]

  return (
    <div className="spending">
      <section className="spend-kpis" aria-label={`Spending summary for ${monthName(month, 'long')}`}>
        <div>
          <span>Spent in {monthName(month, 'long')}</span>
          <strong>{formatNumber(spent)} <small>VND</small></strong>
          {prevSpent > 0
            ? <em className={delta > 0 ? 'negative' : delta < 0 ? 'positive' : ''}><DeltaIcon size={13} strokeWidth={2.4} />{delta === 0 ? 'Same as' : `${deltaPercent}% ${delta > 0 ? 'more' : 'less'} than`} {prevLabel}</em>
            : <em>Nothing spent in {prevLabel}</em>}
        </div>
        <div>
          <span>Daily average</span>
          <strong>{formatNumber(elapsed ? Math.round(spent / elapsed) : 0)} <small>VND</small></strong>
          <em>Over {elapsed} {elapsed === 1 ? 'day' : 'days'}</em>
        </div>
        <div>
          <span>Biggest day</span>
          <strong>{biggestDay ? formatNumber(biggestDay[1].amount) : '—'} <small>VND</small></strong>
          <em>{biggestDay ? shortDate(biggestDay[0]) : 'No spending yet'}</em>
        </div>
        <div>
          <span>Top category</span>
          <strong>{categories[0]?.name ?? '—'}</strong>
          <em>{categories[0] ? `${Math.round((categories[0].amount / spent) * 100)}% of spending` : 'No spending yet'}</em>
        </div>
      </section>

      <section className="section" aria-labelledby="daily-title">
        <div className="section-heading">
          <div>
            <h2 id="daily-title">{range === 'week' ? 'Last 7 days' : 'Daily spending'}</h2>
            <p>{formatNumber(rangeTotal)} VND · spent on {activeDays} of {pastBars.length} {pastBars.length === 1 ? 'day' : 'days'}</p>
          </div>
          <div className="segmented" role="group" aria-label="Chart time range">
            <button className={range === 'month' ? 'selected' : ''} onClick={() => { setRange('month'); setActive(null) }}>Month</button>
            <button className={range === 'week' ? 'selected' : ''} onClick={() => { setRange('week'); setActive(null) }}>7 days</button>
          </div>
        </div>

        {rangeTotal === 0 ? (
          <div className="empty-state chart-empty"><FileText size={18} /><strong>No spending in this period</strong><span>Expenses you add will show up here.</span><button className="link-button" onClick={onAddExpense}><Plus size={14} strokeWidth={2.6} />Add an expense</button></div>
        ) : (
          <div className="spend-chart-wrap">
          <div className="spend-legend">
            <span><i className="spend-key-avg" />Daily average <b>{formatNumber(Math.round(rangeAverage))} VND</b></span>
            {bars.some((bar) => bar.today) && <span><i className="spend-key-today" />Today</span>}
          </div>
          <div className={`spend-chart ${range}`} onPointerLeave={(event) => { if (event.pointerType === 'mouse') setActive(null) }}>
            <div className="spend-y" aria-hidden="true">
              {ticks.map((tick) => <span key={tick} style={{ bottom: `${(tick / top) * 100}%` }}>{compact(tick)}</span>)}
            </div>
            <div className="spend-plot">
              {ticks.map((tick) => <i key={tick} className="spend-grid" style={{ bottom: `${(tick / top) * 100}%` }} aria-hidden="true" />)}
              {rangeAverage > 0 && (
                <div className="spend-average" style={{ bottom: `${(rangeAverage / top) * 100}%` }} aria-hidden="true" />
              )}
              <div className="spend-bars">
                {bars.map((bar, index) => {
                  const height = bar.amount ? Math.max(1.5, (bar.amount / top) * 100) : 0
                  return (
                    <button
                      type="button"
                      key={bar.key}
                      className={`spend-col${bar.today ? ' today' : ''}${active === index ? ' active' : ''}${bar.future ? ' future' : ''}`}
                      aria-label={`${bar.tooltipDate}: ${bar.future ? 'upcoming' : `${formatNumber(bar.amount)} VND`}`}
                      disabled={bar.future}
                      onPointerEnter={(event) => { if (event.pointerType === 'mouse') setActive(index) }}
                      onFocus={() => setActive(index)}
                      onBlur={() => setActive(null)}
                      onClick={() => {
                        // A day with expenses opens its list; an empty day just shows its tooltip.
                        if (bar.count) {
                          setActive(null)
                          setOpenList({ kind: 'day', key: bar.key })
                        } else setActive((current) => (current === index ? null : index))
                      }}
                    >
                      {bar.amount > 0
                        ? <span className="spend-fill" style={{ height: `${height}%` }}>{peak?.key === bar.key && <b className="spend-peak">{compact(bar.amount)}</b>}</span>
                        : !bar.future && <span className="spend-zero" />}
                    </button>
                  )
                })}
              </div>
              {activeBar && !activeBar.future && (
                <div
                  className={`spend-tooltip${active! < bars.length * 0.2 ? ' start' : active! > bars.length * 0.8 ? ' end' : ''}`}
                  style={{ left: `${((active! + 0.5) / bars.length) * 100}%`, bottom: `calc(${(activeBar.amount / top) * 100}% + 10px)` }}
                  role="status"
                >
                  <strong>{formatNumber(activeBar.amount)} VND</strong>
                  <span>{activeBar.tooltipDate} · {activeBar.count ? `${activeBar.count} ${activeBar.count === 1 ? 'expense' : 'expenses'}` : 'no expenses'}</span>
                  {activeBar.count > 0 && <span className="spend-tooltip-hint">Click to see details</span>}
                </div>
              )}
            </div>
            <div className="spend-x" aria-hidden="true">
              {bars.map((bar, index) => <span key={bar.key} className={bar.today ? 'today' : ''}>{showLabel(index) ? (bar.today ? 'Today' : bar.label) : ''}</span>)}
            </div>
          </div>
          </div>
        )}
      </section>

      <div className="spend-split">
        <section className="section" aria-labelledby="categories-title">
          <div className="section-heading">
            <div><h2 id="categories-title">Where it went</h2><p>{categories.length} {categories.length === 1 ? 'category' : 'categories'} in {monthName(month, 'long')} · click one to see its expenses</p></div>
          </div>
          {categories.length ? (
            <ol className="spend-categories">
              {categories.map((category) => {
                const Icon = icons[category.name] ?? MoreHorizontal
                return (
                  <li key={category.name}>
                    <button type="button" className="spend-cat-button" onClick={() => setOpenList({ kind: 'category', key: category.name })} aria-label={`${category.name}: ${formatNumber(category.amount)} VND. Show expenses`}>
                      <span className="spend-cat-icon"><Icon size={15} /></span>
                      <span className="spend-cat-body">
                        <span className="spend-cat-top">
                          <span className="spend-cat-name" title={category.name}>{category.name}</span>
                          <span className="spend-cat-amount"><b>{formatNumber(category.amount)}</b> VND</span>
                        </span>
                        <span className="spend-cat-bar"><span style={{ width: `${Math.max(1, (category.amount / categoryMax) * 100)}%` }} /></span>
                      </span>
                      <span className="spend-cat-share">{Math.round((category.amount / spent) * 100)}%</span>
                      <ChevronRight size={15} className="spend-cat-chevron" aria-hidden="true" />
                    </button>
                  </li>
                )
              })}
            </ol>
          ) : <div className="empty-state"><FileText size={18} /><strong>No expenses yet</strong><span>Your first expense will appear here.</span></div>}
        </section>

        <section className="section" aria-labelledby="budget-title">
          <div className="section-heading">
            <div><h2 id="budget-title">Budgets</h2><p>{monthName(month, 'long')} limits by category</p></div>
            <button className="link-button" onClick={onEditLimits}>Edit limits</button>
          </div>
          {limited.length ? (
            <div className="budget-list">
              {limited.map((item) => {
                const fill = item.state === 'over' ? 'over' : item.state === 'risk' ? 'warning' : ''
                return (
                  <div className="budget-row" key={item.name}>
                    <div className="budget-topline">
                      <span className="budget-name" title={item.name}>{item.name}</span>
                      <span className="budget-numbers"><b className={item.state === 'over' ? 'negative' : ''}>{formatNumber(item.spent)}</b> / {formatNumber(item.limit)} VND</span>
                    </div>
                    <div className="budget-track">
                      <span className={fill} style={{ width: `${Math.min(100, item.used * 100)}%` }} />
                      {isCurrent && <i className="budget-pace" style={{ left: `${item.pace * 100}%` }} title={`Day ${elapsed} of ${lastDay}`} />}
                    </div>
                    <span className={`budget-caption ${item.state === 'over' ? 'negative' : item.state === 'risk' ? 'warning' : ''}`}>
                      {item.state === 'over'
                        ? `Over by ${formatNumber(item.spent - item.limit)} VND`
                        : item.state === 'risk'
                          ? `${formatNumber(item.limit - item.spent)} VND left · at this pace about ${compact(Math.round(item.projected))} by ${monthEnd}`
                          : `${formatNumber(item.limit - item.spent)} VND left · ${Math.round(item.used * 100)}% used${isCurrent ? (item.used <= item.pace ? ' · on track' : '') : ''}`}
                    </span>
                  </div>
                )
              })}
              {isCurrent && <p className="budget-caption budget-pace-legend"><i aria-hidden="true" />Marks how far the month has gone (day {elapsed} of {lastDay})</p>}
              {unlimitedCount > 0 && <p className="budget-caption">{unlimitedCount} {unlimitedCount === 1 ? 'category has' : 'categories have'} no limit · <button className="link-button inline-link" onClick={onEditLimits}>Set limits</button></p>}
            </div>
          ) : (
            <div className="empty-state"><FileText size={18} /><strong>No limits yet</strong><span>Set a monthly limit to see how much is left in each category.</span><button className="link-button" onClick={onEditLimits}><Plus size={14} strokeWidth={2.6} />Set limits</button></div>
          )}
        </section>
      </div>

      {months.length > 1 && <MonthsChart months={months} selected={month} onSelect={onSelectMonth} />}

      {openList && (
        <ExpenseListModal
          title={openList.kind === 'day'
            ? new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(atNoon(openList.key))
            : `${openList.key} · ${fullMonthName(month)}`}
          entries={openList.kind === 'day' ? expenses.filter((entry) => entry.date === openList.key) : monthExpenses.filter((entry) => entry.category === openList.key)}
          monthTotal={openList.kind === 'category' || openList.key.startsWith(month) ? spent : 0}
          icons={icons}
          showDates={openList.kind === 'category'}
          onEdit={(id) => { setOpenList(null); onEditExpense(id) }}
          onClose={() => setOpenList(null)}
        />
      )}
    </div>
  )
}
