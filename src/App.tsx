import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Bus,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CreditCard,
  FileText,
  HeartPulse,
  House,
  LayoutDashboard,
  LogOut,
  Menu,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  TrendingUp,
  Utensils,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { connectGoogleDrive, disconnectGoogleDrive, saveTransactionsToDrive } from './googleDrive'
import { GoldSection } from './gold'
import { GOLD_LOCAL_PRODUCTS_KEY, GOLD_STORAGE_KEY, isGoldHolding, mergeLocalGoldProducts, readGoldHoldings, readLocalGoldProducts, type GoldHolding, type LocalGoldProduct } from './goldData'
import './App.css'

type TransactionType = 'income' | 'expense'
type Transaction = {
  id: string
  type: TransactionType
  category: string
  amount: number
  date: string
  note: string
  incomeSource?: string
  paymentAccount?: string
}

const STORAGE_KEY = 'giay-bac-transactions-v1'
const BUDGET_STORAGE_KEY = 'money-tracker-budget-limits-v1'
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ''
const GOOGLE_ALLOWED_EMAIL = import.meta.env.VITE_GOOGLE_ALLOWED_EMAIL ?? ''
const CATEGORIES: Record<TransactionType, string[]> = {
  income: ['Income', 'Refund', 'Sales', 'Other'],
  expense: ['Food & Drink', 'Housing', 'Transport', 'Shopping', 'Health', 'Bills', 'Other'],
}
const INCOME_SOURCES = ['Salary', 'Freelance', 'Business', 'Investment', 'Gift', 'Refund', 'Sales', 'Other']
const LEGACY_INCOME_SOURCES = ['Lương', 'Làm thêm', 'Đầu tư', 'Quà tặng', 'Khác']
const LEGACY_TO_INCOME_SOURCE: Record<string, string> = {
  'Lương': 'Salary', 'Làm thêm': 'Freelance', 'Kinh doanh': 'Business', 'Đầu tư': 'Investment',
  'Quà tặng': 'Gift', 'Hoàn tiền': 'Refund', 'Bán hàng': 'Sales', 'Khác': 'Other',
}
const INCOME_ACCOUNTS = {
  banks: [
    'Vietcombank (VCB)', 'BIDV', 'VietinBank', 'Agribank', 'MB Bank', 'Techcombank',
    'ACB', 'VPBank', 'Sacombank', 'TPBank', 'HDBank', 'VIB', 'SHB', 'MSB', 'OCB',
    'SeABank', 'LPBank', 'Eximbank',
  ],
  wallets: ['MoMo', 'ZaloPay', 'VNPay', 'ShopeePay'],
} as const
const CATEGORY_ICONS: Record<string, LucideIcon> = {
  Salary: CreditCard,
  Freelance: Sparkles,
  Investment: Wallet,
  Gift: Sparkles,
  'Food & Drink': Utensils,
  Housing: House,
  Transport: Bus,
  Shopping: ShoppingBag,
  Health: HeartPulse,
  Bills: FileText,
  Other: MoreHorizontal,
  Lương: CreditCard,
  'Làm thêm': Sparkles,
  'Đầu tư': Wallet,
  'Quà tặng': Sparkles,
  'Ăn uống': Utensils,
  'Nhà cửa': House,
  'Di chuyển': Bus,
  'Mua sắm': ShoppingBag,
  'Sức khỏe': HeartPulse,
  'Hóa đơn': FileText,
  Khác: MoreHorizontal,
}

const LEGACY_LABELS: Record<string, string> = {
  ...LEGACY_TO_INCOME_SOURCE,
  'Ăn uống': 'Food & Drink', 'Nhà cửa': 'Housing', 'Di chuyển': 'Transport', 'Mua sắm': 'Shopping',
  'Sức khỏe': 'Health', 'Hóa đơn': 'Bills', 'Thu nhập': 'Income', 'Tiền mặt': 'Cash',
}
const toEnglish = (value: string) => LEGACY_LABELS[value] ?? value

type AccountBrand = { short: string; color: string; kind: 'Bank' | 'E-wallet'; logo?: string }
// Icons are the official App Store app icons of each bank / e-wallet, stored in public/logos/.
// A brand without a logo file falls back to a colored badge.
const ACCOUNT_BRANDS: Record<string, AccountBrand> = {
  'Vietcombank (VCB)': { short: 'VCB', color: '#00693C', kind: 'Bank', logo: 'vcb.png' },
  BIDV: { short: 'BIDV', color: '#006B68', kind: 'Bank', logo: 'bidv.png' },
  VietinBank: { short: 'VTB', color: '#0D4DA1', kind: 'Bank', logo: 'icb.png' },
  Agribank: { short: 'AGR', color: '#AE1C3F', kind: 'Bank', logo: 'vba.png' },
  'MB Bank': { short: 'MB', color: '#141ED2', kind: 'Bank', logo: 'mb.png' },
  Techcombank: { short: 'TCB', color: '#E31837', kind: 'Bank', logo: 'tcb.png' },
  ACB: { short: 'ACB', color: '#1A4DA1', kind: 'Bank', logo: 'acb.png' },
  VPBank: { short: 'VPB', color: '#00884A', kind: 'Bank', logo: 'vpb.png' },
  Sacombank: { short: 'STB', color: '#0067AC', kind: 'Bank', logo: 'sacombank.png' },
  TPBank: { short: 'TPB', color: '#5E2D91', kind: 'Bank', logo: 'tpb.png' },
  HDBank: { short: 'HDB', color: '#D7141A', kind: 'Bank', logo: 'hdb.png' },
  VIB: { short: 'VIB', color: '#0066B3', kind: 'Bank', logo: 'vib.png' },
  SHB: { short: 'SHB', color: '#E0661B', kind: 'Bank', logo: 'shb.png' },
  MSB: { short: 'MSB', color: '#D21F26', kind: 'Bank', logo: 'msb.png' },
  OCB: { short: 'OCB', color: '#00884A', kind: 'Bank', logo: 'ocb.png' },
  SeABank: { short: 'SEA', color: '#C8102E', kind: 'Bank', logo: 'seab.png' },
  LPBank: { short: 'LPB', color: '#D9581E', kind: 'Bank', logo: 'lpbank.png' },
  Eximbank: { short: 'EIB', color: '#1B4F9C', kind: 'Bank', logo: 'eib.png' },
  MoMo: { short: 'momo', color: '#A50064', kind: 'E-wallet', logo: 'momo.png' },
  ZaloPay: { short: 'Zalo', color: '#0068FF', kind: 'E-wallet', logo: 'zalopay.png' },
  VNPay: { short: 'VNP', color: '#005BAA', kind: 'E-wallet', logo: 'vnpay.png' },
  ShopeePay: { short: 'SPay', color: '#D9431F', kind: 'E-wallet', logo: 'shopeepay.png' },
}

const accountLabel = (name: string) => name.replace(/\s*\([^)]*\)$/, '')
const accountKind = (name: string) => name === 'Cash' ? 'In hand' : ACCOUNT_BRANDS[name]?.kind ?? 'Account'

function AccountLogo({ name, size = 'large' }: { name: string; size?: 'large' | 'small' }) {
  const brand = ACCOUNT_BRANDS[name]
  const className = `account-logo ${size}`
  if (name === 'Cash') return <span className={`${className} cash`} aria-hidden="true"><Banknote size={size === 'large' ? 18 : 13} /></span>
  if (brand?.logo) return <span className={`${className} logo-frame`}><img src={`${import.meta.env.BASE_URL}logos/${brand.logo}`} alt={`${accountLabel(name)} logo`} /></span>
  return <span className={className} style={{ background: brand?.color ?? '#4F5754' }} aria-hidden="true">{brand?.short ?? accountLabel(name).slice(0, 3).toUpperCase()}</span>
}

const ACCOUNT_GROUPS: { label: string; accounts: readonly string[] }[] = [
  { label: 'Cash', accounts: ['Cash'] },
  { label: 'Banks', accounts: INCOME_ACCOUNTS.banks },
  { label: 'E-wallets', accounts: INCOME_ACCOUNTS.wallets },
]

function AccountPicker({ name, defaultValue, labelId }: { name: string; defaultValue: string; labelId: string }) {
  const [value, setValue] = useState(defaultValue)
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    searchRef.current?.focus()
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const term = search.trim().toLocaleLowerCase('en-US')
  const groups = ACCOUNT_GROUPS
    .map((group) => ({ ...group, accounts: group.accounts.filter((account) => account.toLocaleLowerCase('en-US').includes(term)) }))
    .filter((group) => group.accounts.length)

  const choose = (account: string) => {
    setValue(account)
    setOpen(false)
    setSearch('')
  }

  return (
    <div
      className="account-picker"
      ref={rootRef}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation()
          setOpen(false)
        }
      }}
    >
      <input type="hidden" name={name} value={value} />
      <button type="button" className="account-picker-trigger" aria-haspopup="listbox" aria-expanded={open} aria-labelledby={labelId} onClick={() => setOpen((isOpen) => !isOpen)}>
        <AccountLogo name={value} size="small" />
        <span className="account-picker-value">{accountLabel(value)}<small>{accountKind(value)}</small></span>
        <ChevronDown size={15} className={open ? 'flip' : ''} />
      </button>
      {open && (
        <div className="account-picker-panel">
          <label className="account-picker-search"><Search size={14} /><input ref={searchRef} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search bank or wallet" aria-label="Search bank or wallet" /></label>
          <div className="account-picker-list" role="listbox" aria-labelledby={labelId}>
            {groups.map((group) => (
              <div className="account-picker-group" key={group.label}>
                {group.label !== 'Cash' && <span className="account-picker-group-label">{group.label}</span>}
                {group.accounts.map((account) => (
                  <button type="button" role="option" aria-selected={account === value} className={account === value ? 'selected' : ''} key={account} onClick={() => choose(account)}>
                    <AccountLogo name={account} size="small" />
                    <span>{account}</span>
                    {account === value && <Check size={15} />}
                  </button>
                ))}
              </div>
            ))}
            {groups.length === 0 && <p className="account-picker-empty">No bank or wallet matches “{search}”.</p>}
          </div>
        </div>
      )}
    </div>
  )
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const localMonth = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`

function MonthPicker({ value, onChange, currentMonth, monthsWithData, longLabel, shortLabel }: {
  value: string
  onChange: (month: string) => void
  currentMonth: string
  monthsWithData: Set<string>
  longLabel: string
  shortLabel: string
}) {
  const [open, setOpen] = useState(false)
  const [viewYear, setViewYear] = useState(() => Number(value.slice(0, 4)))
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const toggle = () => {
    if (!open) setViewYear(Number(value.slice(0, 4)))
    setOpen((isOpen) => !isOpen)
  }

  const choose = (month: string) => {
    onChange(month)
    setOpen(false)
  }

  return (
    <div className="month-picker" ref={rootRef}>
      <button type="button" className="month-trigger" onClick={toggle} aria-haspopup="dialog" aria-expanded={open} aria-label={`Reporting month: ${longLabel}. Choose month`}>
        <CalendarDays size={15} />
        <span className="label-long">{longLabel}</span><span className="label-short">{shortLabel}</span>
        <ChevronDown size={14} className={`muted-icon${open ? ' flip' : ''}`} />
      </button>
      {open && (
        <div className="month-panel" role="dialog" aria-label="Choose reporting month">
          <div className="month-panel-head">
            <button type="button" className="icon-button" onClick={() => setViewYear((year) => year - 1)} aria-label="Previous year"><ChevronLeft size={18} /></button>
            <strong>{viewYear}</strong>
            <button type="button" className="icon-button" onClick={() => setViewYear((year) => year + 1)} aria-label="Next year"><ChevronRight size={18} /></button>
          </div>
          <div className="month-grid">
            {MONTH_NAMES.map((name, index) => {
              const month = `${viewYear}-${String(index + 1).padStart(2, '0')}`
              const classes = [month === value && 'selected', month === currentMonth && 'current'].filter(Boolean).join(' ')
              return (
                <button type="button" key={month} className={classes} aria-pressed={month === value} onClick={() => choose(month)}>
                  {name}
                  <i className={monthsWithData.has(month) ? 'has-data' : ''} aria-hidden="true" />
                </button>
              )
            })}
          </div>
          <div className="month-panel-foot">
            <span><i className="has-data" aria-hidden="true" />Has entries</span>
            <button type="button" className="link-button" onClick={() => choose(currentMonth)} disabled={value === currentMonth}>This month</button>
          </div>
        </div>
      )}
    </div>
  )
}

const isTransaction = (value: unknown): value is Transaction => {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<Transaction>
  return typeof item.id === 'string'
    && (item.type === 'income' || item.type === 'expense')
    && typeof item.category === 'string'
    && typeof item.amount === 'number'
    && Number.isFinite(item.amount)
    && item.amount > 0
    && typeof item.date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
    && typeof item.note === 'string'
    && (item.incomeSource === undefined || typeof item.incomeSource === 'string')
    && (item.paymentAccount === undefined || typeof item.paymentAccount === 'string')
}

const getIncomeSource = (transaction: Transaction | null) => {
  if (!transaction || transaction.type !== 'income') return 'Salary'
  if (transaction.incomeSource) return LEGACY_TO_INCOME_SOURCE[transaction.incomeSource] ?? transaction.incomeSource
  if (LEGACY_INCOME_SOURCES.includes(transaction.category) && transaction.category !== 'Khác') {
    return LEGACY_TO_INCOME_SOURCE[transaction.category] ?? 'Salary'
  }
  if (INCOME_SOURCES.includes(transaction.note)) return transaction.note
  if (LEGACY_TO_INCOME_SOURCE[transaction.note]) return LEGACY_TO_INCOME_SOURCE[transaction.note]
  return 'Salary'
}

const getEditorCategory = (transaction: Transaction | null, type: TransactionType, options: string[] = CATEGORIES[type]) => {
  if (!transaction) return options[0]
  if (transaction.type === 'income' && LEGACY_INCOME_SOURCES.includes(transaction.category) && transaction.category !== 'Khác') {
    return 'Income'
  }
  const category = toEnglish(transaction.category)
  return options.includes(category) ? category : options[0]
}

// Older entries had their note auto-filled with a Vietnamese category or source ("Khác", "Ăn uống"),
// so show it in English, and don't repeat the title underneath it.
const transactionSubtitle = (transaction: Transaction) => {
  const detail = transaction.type === 'income' ? getIncomeSource(transaction) : 'Expense'
  return detail === toEnglish(transaction.note) ? (transaction.type === 'income' ? 'Income' : 'Expense') : detail
}

const readTransactions = (): Transaction[] => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (!saved) return []
    const parsed: unknown = JSON.parse(saved)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isTransaction).filter((item) => !item.id.startsWith('seed-'))
  } catch {
    return []
  }
}

const readBudgetLimits = (): Record<string, number> => {
  try {
    const saved = localStorage.getItem(BUDGET_STORAGE_KEY)
    if (!saved) return {}
    const parsed: unknown = JSON.parse(saved)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed)
      .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0))
  } catch {
    return {}
  }
}

const formatNumber = (amount: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(amount)
const money = (amount: number) => `${formatNumber(amount)} VND`

const formatAmountInput = (value: string) => {
  const digits = value.replace(/\D/g, '')
  return digits ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Number(digits)) : ''
}

// Built-in categories that can carry a monthly limit. "Other" is left out: users add
// their own named limits instead, and each one becomes an expense category.
const BUDGET_CATEGORIES = CATEGORIES.expense.filter((category) => category !== 'Other')
const parseAmount = (value: FormDataEntryValue | string | null) => Number(String(value ?? '').replace(/\D/g, ''))

type CustomLimitRow = { id: string; name: string; limit: string; isNew?: boolean }

function BudgetLimitsModal({ limits, onSave, onClose }: { limits: Record<string, number>; onSave: (limits: Record<string, number>) => void; onClose: () => void }) {
  const [customRows, setCustomRows] = useState<CustomLimitRow[]>(() => Object.entries(limits)
    .filter(([category]) => !BUDGET_CATEGORIES.includes(category))
    .map(([name, limit]) => ({ id: crypto.randomUUID(), name, limit: formatAmountInput(String(limit)) })))
  const [error, setError] = useState('')

  const updateRow = (id: string, patch: Partial<CustomLimitRow>) => {
    setCustomRows((rows) => rows.map((row) => row.id === id ? { ...row, ...patch } : row))
    setError('')
  }

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const next: Record<string, number> = {}
    BUDGET_CATEGORIES.forEach((category) => {
      const limit = parseAmount(formData.get(category))
      if (limit > 0) next[category] = limit
    })
    const taken = new Set(BUDGET_CATEGORIES.map((category) => category.toLocaleLowerCase('en-US')))
    for (const row of customRows) {
      const name = row.name.trim().replace(/\s+/g, ' ')
      const limit = parseAmount(row.limit)
      if (!name && !limit) continue
      if (!name) return setError('Give each custom limit a name.')
      if (!limit) return setError(`Enter an amount for “${name}”.`)
      if (taken.has(name.toLocaleLowerCase('en-US'))) return setError(`“${name}” is already in the list.`)
      taken.add(name.toLocaleLowerCase('en-US'))
      next[name] = limit
    }
    onSave(next)
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="budget-modal-title">
        <header className="modal-header"><div><h2 id="budget-modal-title">Monthly limits</h2><p>Leave a category blank if it does not need a limit.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></header>
        <form onSubmit={submit}>
          <div className="budget-editor-list">
            {BUDGET_CATEGORIES.map((category) => (
              <label className="budget-editor-row" key={category}>
                <span>{category}</span>
                <div className="input-suffix"><input name={category} type="text" inputMode="numeric" autoComplete="off" defaultValue={limits[category] ? formatAmountInput(String(limits[category])) : ''} onChange={(event) => { event.currentTarget.value = formatAmountInput(event.currentTarget.value) }} placeholder="Not set" aria-label={`Limit for ${category}`} /><small>VND</small></div>
                <span aria-hidden="true" />
              </label>
            ))}
          </div>
          <div className="custom-limits">
            <div className="custom-limits-heading"><strong>Custom limits</strong><span>Each one also becomes an expense category.</span></div>
            {customRows.length > 0 && (
              <div className="budget-editor-list">
                {customRows.map((row) => (
                  <div className="budget-editor-row" key={row.id}>
                    <input className="custom-limit-name" value={row.name} onChange={(event) => updateRow(row.id, { name: event.target.value })} placeholder="e.g. Coffee, Travel" maxLength={30} autoFocus={row.isNew} aria-label="Custom limit name" />
                    <div className="input-suffix"><input type="text" inputMode="numeric" autoComplete="off" value={row.limit} onChange={(event) => updateRow(row.id, { limit: formatAmountInput(event.target.value) })} placeholder="Amount" aria-label={`Limit for ${row.name || 'custom category'}`} /><small>VND</small></div>
                    <button type="button" className="icon-button danger" onClick={() => setCustomRows((rows) => rows.filter((item) => item.id !== row.id))} aria-label={`Remove ${row.name || 'custom limit'}`} title="Remove"><Trash2 size={14} /></button>
                  </div>
                ))}
              </div>
            )}
            <button type="button" className="link-button" onClick={() => setCustomRows((rows) => [...rows, { id: crypto.randomUUID(), name: '', limit: '', isNew: true }])}><Plus size={14} strokeWidth={2.6} />Add a custom limit</button>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary button-block" type="submit"><Check size={16} />Save limits</button>
        </form>
      </section>
    </div>
  )
}

const shortMoney = (amount: number) => {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}m`
  return `${Math.round(amount / 1_000)}k`
}

/** YYYY-MM-DD in the device's time zone (toISOString would give the UTC date). */
const localDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

/** Heading for a day in the transaction list: "Today", "Yesterday", a weekday within the last week, plus the date. */
const dayHeading = (day: string, today: string) => {
  const date = new Date(`${day}T12:00:00`)
  const diff = Math.round((new Date(`${today}T12:00:00`).getTime() - date.getTime()) / 86400000)
  const sameYear = day.slice(0, 4) === today.slice(0, 4)
  const full = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) }).format(date)
  const relative = diff === 0 ? 'Today'
    : diff === 1 ? 'Yesterday'
      : diff === -1 ? 'Tomorrow'
        : diff > 1 && diff < 7 ? new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(date)
          : ''
  return { relative, full: relative && diff > 1 ? full.replace(/^\w+, /, '') : full }
}

// Gold from Drive and from this device, matched by id (this device wins).
const mergeGold = (remote: unknown[], local: GoldHolding[]) => {
  const merged = new Map([...remote.filter(isGoldHolding), ...local].map((item) => [item.id, item]))
  return [...merged.values()]
}

function App() {
  const [transactions, setTransactions] = useState<Transaction[]>(readTransactions)
  const [budgetLimits, setBudgetLimits] = useState<Record<string, number>>(readBudgetLimits)
  const [goldHoldings, setGoldHoldings] = useState<GoldHolding[]>(readGoldHoldings)
  const [goldLocalProducts, setGoldLocalProducts] = useState<LocalGoldProduct[]>(readLocalGoldProducts)
  const [activeFilter, setActiveFilter] = useState<'all' | TransactionType>('all')
  const [query, setQuery] = useState('')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isBudgetModalOpen, setIsBudgetModalOpen] = useState(false)
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [formType, setFormType] = useState<TransactionType>('expense')
  const [formError, setFormError] = useState('')
  const [dataNotice, setDataNotice] = useState('')
  const [driveAccount, setDriveAccount] = useState('')
  const [driveName, setDriveName] = useState('')
  const [drivePicture, setDrivePicture] = useState('')
  const [driveStatus, setDriveStatus] = useState<'disconnected' | 'connecting' | 'syncing' | 'synced' | 'error'>('disconnected')
  const [amountInput, setAmountInput] = useState('')
  const autoConnectAttempted = useRef(false)
  const [currentDate] = useState(() => new Date())
  const [selectedMonth, setSelectedMonth] = useState(() => localMonth(currentDate))
  const [chartRange, setChartRange] = useState<'week' | 'month'>('week')
  const [showAllTransactions, setShowAllTransactions] = useState(false)
  const today = localDay(currentDate)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions))
  }, [transactions])

  useEffect(() => {
    localStorage.setItem(BUDGET_STORAGE_KEY, JSON.stringify(budgetLimits))
  }, [budgetLimits])

  useEffect(() => {
    localStorage.setItem(GOLD_STORAGE_KEY, JSON.stringify(goldHoldings))
  }, [goldHoldings])

  useEffect(() => {
    localStorage.setItem(GOLD_LOCAL_PRODUCTS_KEY, JSON.stringify(goldLocalProducts))
  }, [goldLocalProducts])

  useEffect(() => {
    if (!driveAccount) return
    let active = true
    const timer = window.setTimeout(() => {
      setDriveStatus('syncing')
      saveTransactionsToDrive(transactions, budgetLimits, goldHoldings, goldLocalProducts)
        .then(() => {
          if (active) setDriveStatus('synced')
        })
        .catch((error: unknown) => {
          if (!active) return
          setDriveStatus('error')
          setDataNotice(error instanceof Error ? `Drive not synced: ${error.message}` : 'Drive could not sync.')
        })
    }, 350)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [budgetLimits, driveAccount, goldHoldings, goldLocalProducts, transactions])

  const monthsWithData = useMemo(() => new Set(transactions.map((item) => item.date.slice(0, 7))), [transactions])

  const monthTransactions = useMemo(() => {
    return transactions.filter((item) => item.date.startsWith(selectedMonth))
  }, [transactions, selectedMonth])

  const totals = useMemo(() => monthTransactions.reduce((sum, item) => {
    sum[item.type] += item.amount
    return sum
  }, { income: 0, expense: 0 }), [monthTransactions])

  const balance = transactions.reduce((sum, item) => (
    sum + (item.type === 'income' ? item.amount : -item.amount)
  ), 0)
  const savedThisMonth = Math.max(0, totals.income - totals.expense)
  const savingsProgress = totals.income ? Math.round((savedThisMonth / totals.income) * 100) : 0

  const weeklySpending = useMemo(() => {
    const [year, month] = selectedMonth.split('-').map(Number)
    const lastDay = new Date(year, month, 0).getDate()
    const isCurrentMonth = selectedMonth === localMonth(currentDate)
    const rangeEnd = isCurrentMonth ? currentDate.getDate() : lastDay

    if (chartRange === 'month') {
      return Array.from({ length: Math.ceil(lastDay / 7) }, (_, index) => {
        const firstDay = index * 7 + 1
        const finalDay = Math.min(firstDay + 6, lastDay)
        const amount = monthTransactions
          .filter((item) => {
            if (item.type !== 'expense') return false
            const day = Number(item.date.slice(-2))
            return day >= firstDay && day <= finalDay
          })
          .reduce((sum, item) => sum + item.amount, 0)
        const highlight = isCurrentMonth && rangeEnd >= firstDay && rangeEnd <= finalDay
        return { key: `${selectedMonth}-week-${index}`, label: `${firstDay}–${finalDay}`, amount, highlight }
      })
    }

    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(year, month - 1, rangeEnd - (6 - index), 12)
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      const highlight = index === 6
      return {
        key,
        highlight,
        label: highlight && isCurrentMonth ? 'Today' : new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(date),
        amount: monthTransactions
          .filter((item) => item.type === 'expense' && item.date === key)
          .reduce((sum, item) => sum + item.amount, 0),
      }
    })
  }, [chartRange, currentDate, monthTransactions, selectedMonth])
  const chartMax = Math.max(...weeklySpending.map((day) => day.amount), 1)

  const budgetItems = useMemo(() => {
    const totalsByCategory = new Map<string, number>()
    monthTransactions.forEach((transaction) => {
      if (transaction.type === 'expense') {
        const category = toEnglish(transaction.category)
        totalsByCategory.set(category, (totalsByCategory.get(category) ?? 0) + transaction.amount)
      }
    })
    const categories = new Set([...totalsByCategory.keys(), ...Object.keys(budgetLimits)])
    const tones = ['red', 'blue', 'green', 'yellow']
    const maxSpent = Math.max(1, ...totalsByCategory.values())
    return [...categories]
      .map((category, index) => ({
        category,
        spent: totalsByCategory.get(category) ?? 0,
        limit: budgetLimits[category] ?? 0,
        tone: tones[index % tones.length],
        percent: budgetLimits[category]
          ? Math.min(100, Math.round(((totalsByCategory.get(category) ?? 0) / budgetLimits[category]) * 100))
          : Math.round(((totalsByCategory.get(category) ?? 0) / maxSpent) * 100),
      }))
      .sort((a, b) => b.spent - a.spent || a.category.localeCompare(b.category, 'en'))
  }, [budgetLimits, monthTransactions])

  const expenseCategories = useMemo(() => {
    const custom = Object.keys(budgetLimits).filter((category) => !CATEGORIES.expense.includes(category))
    return [...BUDGET_CATEGORIES, ...custom, 'Other']
  }, [budgetLimits])
  const formCategories = formType === 'expense' ? expenseCategories : CATEGORIES.income

  const accountBalances = useMemo(() => {
    const balances = new Map<string, number>()
    transactions.forEach((transaction) => {
      const account = toEnglish(transaction.paymentAccount ?? 'Cash')
      balances.set(account, (balances.get(account) ?? 0) + (transaction.type === 'income' ? transaction.amount : -transaction.amount))
    })
    return [...balances.entries()]
      .map(([name, balance]) => ({ name, balance }))
      .sort((a, b) => Number(a.name === 'Cash') - Number(b.name === 'Cash') || b.balance - a.balance)
  }, [transactions])

  const filteredTransactions = useMemo(() => monthTransactions
    .filter((item) => activeFilter === 'all' || item.type === activeFilter)
    .filter((item) => `${item.note} ${item.category} ${item.incomeSource ?? ''} ${item.paymentAccount ?? ''}`.toLocaleLowerCase('en-US').includes(query.toLocaleLowerCase('en-US')))
    .sort((a, b) => b.date.localeCompare(a.date)), [monthTransactions, activeFilter, query])

  const visibleTransactions = filteredTransactions.slice(0, showAllTransactions ? undefined : 7)
  // Group the visible rows by day; totals cover every matching entry of that day, shown or not.
  const transactionDays = visibleTransactions.reduce<{ day: string; items: Transaction[] }[]>((days, transaction) => {
    const last = days[days.length - 1]
    if (last?.day === transaction.date) last.items.push(transaction)
    else days.push({ day: transaction.date, items: [transaction] })
    return days
  }, [])
  const dayTotals = filteredTransactions.reduce((totalsByDay, transaction) => {
    const total = totalsByDay.get(transaction.date) ?? { income: 0, expense: 0 }
    total[transaction.type] += transaction.amount
    return totalsByDay.set(transaction.date, total)
  }, new Map<string, { income: number; expense: number }>())

  const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date(`${selectedMonth}-01T12:00:00`))
  const monthShortLabel = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(new Date(`${selectedMonth}-01T12:00:00`))

  const addTransaction = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const amount = Number(String(formData.get('amount') ?? '').replace(/\D/g, ''))
    const note = String(formData.get('note')).trim()
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('Amount must be greater than 0.')
      return
    }
    const transaction: Transaction = {
      id: editingTransaction?.id ?? crypto.randomUUID(),
      type: formType,
      category: String(formData.get('category')),
      amount,
      date: String(formData.get('date')),
      note: note || String(formData.get('incomeSource') ?? formData.get('category')),
      incomeSource: formType === 'income' ? String(formData.get('incomeSource') ?? 'Salary') : undefined,
      paymentAccount: String(formData.get('paymentAccount') ?? 'Cash'),
    }
    setTransactions((current) => editingTransaction
      ? current.map((item) => item.id === editingTransaction.id ? transaction : item)
      : [transaction, ...current])
    setFormError('')
    setIsModalOpen(false)
    setEditingTransaction(null)
    setAmountInput('')
    event.currentTarget.reset()
  }

  const openModal = (type: TransactionType = 'expense') => {
    setEditingTransaction(null)
    setAmountInput('')
    setFormType(type)
    setFormError('')
    setIsModalOpen(true
    )
  }

  const editTransaction = (transaction: Transaction) => {
    setEditingTransaction(transaction)
    setAmountInput(formatAmountInput(String(transaction.amount)))
    setFormType(transaction.type)
    setFormError('')
    setIsModalOpen(true)
  }

  const deleteTransaction = (transaction: Transaction) => {
    if (!window.confirm(`Delete “${transaction.note}” from the ledger?`)) return
    setTransactions((current) => current.filter((item) => item.id !== transaction.id))
    setDataNotice('Transaction deleted. Changes will save automatically.')
  }

  const connectDrive = async () => {
    if (!GOOGLE_CLIENT_ID || !GOOGLE_ALLOWED_EMAIL) {
      setDataNotice('Configure the Google Client ID and allowed email in environment variables first.')
      return
    }
    setDriveStatus('connecting')
    setDataNotice('Opening Google sign-in...')
    try {
      const remote = await connectGoogleDrive(GOOGLE_CLIENT_ID, GOOGLE_ALLOWED_EMAIL)
      const merged = new Map([...remote.transactions, ...transactions].map((item) => [item.id, item]))
      setTransactions([...merged.values()])
      if (Object.keys(budgetLimits).length === 0) setBudgetLimits(remote.budgetLimits)
      setGoldHoldings((current) => mergeGold(remote.gold, current))
      setGoldLocalProducts((current) => mergeLocalGoldProducts(remote.goldLocalProducts, current))
      setDriveAccount(remote.email)
      setDriveName(remote.name)
      setDrivePicture(remote.picture)
      setDriveStatus('syncing')
      setDataNotice(`Signed in as ${remote.email}. Syncing data.`)
    } catch (error) {
      setDriveStatus('error')
      setDataNotice(error instanceof Error ? error.message : 'Could not connect to Google Drive.')
    }
  }

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !GOOGLE_ALLOWED_EMAIL || autoConnectAttempted.current) return
    autoConnectAttempted.current = true
    setDriveStatus('connecting')
    connectGoogleDrive(GOOGLE_CLIENT_ID, GOOGLE_ALLOWED_EMAIL, 'none')
      .then((remote) => {
        setTransactions((current) => {
          const merged = new Map([...remote.transactions, ...current].map((item) => [item.id, item]))
          return [...merged.values()]
        })
        setBudgetLimits((current) => Object.keys(current).length ? current : remote.budgetLimits)
        setGoldHoldings((current) => mergeGold(remote.gold, current))
        setGoldLocalProducts((current) => mergeLocalGoldProducts(remote.goldLocalProducts, current))
        setDriveAccount(remote.email)
        setDriveName(remote.name)
        setDrivePicture(remote.picture)
        setDriveStatus('syncing')
        setDataNotice('')
      })
      .catch(() => {
        setDriveStatus('error')
        setDataNotice('Your Google session needs to be renewed. Press the button below to continue.')
      })
  }, [])

  const disconnectDrive = () => {
    disconnectGoogleDrive()
    setDriveAccount('')
    setDriveName('')
    setDrivePicture('')
    setDriveStatus('disconnected')
    setDataNotice('Google Drive disconnected. Data remains on this device and in Drive.')
  }

  const saveBudgetSettings = (nextLimits: Record<string, number>) => {
    setBudgetLimits(nextLimits)
    setIsBudgetModalOpen(false)
    setDataNotice('Budget limits saved.')
  }

  if ((GOOGLE_CLIENT_ID || GOOGLE_ALLOWED_EMAIL) && !driveAccount) {
    return (
      <main className="auth-gate">
        <section className="auth-card">
          <div className="brand"><span className="brand-mark"><TrendingUp size={15} strokeWidth={2.4} /></span>Money Tracker</div>
          <h1>Sign in to open your ledger</h1>
          <p className="auth-copy">Only the approved Google account can open and sync this personal data.</p>
          <button className="button button-primary auth-connect" onClick={connectDrive} disabled={driveStatus === 'connecting' || !GOOGLE_CLIENT_ID || !GOOGLE_ALLOWED_EMAIL}><Cloud size={17} />{driveStatus === 'connecting' ? 'Connecting to Google...' : 'Continue with Google'}</button>
          {GOOGLE_ALLOWED_EMAIL && <p className="auth-account">Allowed account: <strong>{GOOGLE_ALLOWED_EMAIL}</strong></p>}
          {(!GOOGLE_CLIENT_ID || !GOOGLE_ALLOWED_EMAIL) && <p className="auth-error" role="alert">Google Client ID or allowed email is missing. The dashboard is locked.</p>}
          {dataNotice && <p className="auth-error" role="alert">{dataNotice}</p>}
          <p className="auth-privacy"><Wallet size={14} />Your data stays in your private Google Drive.</p>
        </section>
      </main>
    )
  }

  const hour = currentDate.getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const firstName = driveName && driveName !== 'Google Account' ? driveName.split(' ').slice(-1)[0] : ''
  const chartTotal = weeklySpending.reduce((sum, day) => sum + day.amount, 0)
  const activePeriods = weeklySpending.filter((day) => day.amount > 0).length
  const syncLabel = driveAccount
    ? driveStatus === 'syncing' ? 'Saving…' : driveStatus === 'synced' ? 'Synced' : driveStatus === 'error' ? 'Sync error' : 'Connecting…'
    : GOOGLE_CLIENT_ID && GOOGLE_ALLOWED_EMAIL ? 'Drive disconnected' : 'Saved on this device'

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNavOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-top">
          <a className="brand" href="#overview" aria-label="Money Tracker overview"><span className="brand-mark"><TrendingUp size={15} strokeWidth={2.4} /></span>Money Tracker</a>
          <nav className="side-nav" aria-label="Primary navigation">
            <a className="nav-link active" href="#overview" onClick={() => setMobileNavOpen(false)}><LayoutDashboard size={16} />Overview</a>
          </nav>
        </div>
        <div className="account-card">
          {drivePicture ? <img className="avatar" src={drivePicture} alt="" referrerPolicy="no-referrer" /> : <span className="avatar avatar-initial" aria-hidden="true">{(driveName || 'P').charAt(0).toUpperCase()}</span>}
          <div className="account-card-text" title={driveAccount ? `${driveName} · ${driveAccount}` : 'Personal account'}>
            <strong>{driveAccount ? driveName : 'Personal'}</strong>
            <small className={`sync-status ${driveStatus}`}><span className="sync-dot" />{syncLabel}</small>
          </div>
          {driveAccount
            ? <button className="icon-button" onClick={disconnectDrive} aria-label="Disconnect Google Drive" title="Disconnect Google Drive"><LogOut size={15} /></button>
            : driveStatus === 'error' && <button className="icon-button" onClick={connectDrive} aria-label="Reconnect Google Drive" title="Reconnect Google Drive"><Cloud size={15} /></button>}
        </div>
      </aside>
      {mobileNavOpen && <div className="sidebar-scrim" onClick={() => setMobileNavOpen(false)} />}

      <main className="main-area" id="overview">
        <header className="page-header">
          <button className="icon-button mobile-menu" onClick={() => setMobileNavOpen((open) => !open)} aria-label="Open menu"><Menu size={20} /></button>
          <div className="page-title">
            <span className="muted-small">{new Intl.DateTimeFormat('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(currentDate)}</span>
            <h1>{greeting}{firstName ? `, ${firstName}` : ''}</h1>
          </div>
          <div className="header-actions">
            <MonthPicker value={selectedMonth} onChange={setSelectedMonth} currentMonth={localMonth(currentDate)} monthsWithData={monthsWithData} longLabel={monthLabel} shortLabel={monthShortLabel} />
            <button className="button button-primary" onClick={() => openModal()}><Plus size={16} strokeWidth={2.4} /><span className="label-long">Add transaction</span><span className="label-short">Add</span></button>
          </div>
        </header>

        <section className="hero" aria-label="Financial overview">
          <div className="hero-balance">
            <span className="eyebrow">Current balance</span>
            <div className="balance-amount"><span className={balance < 0 ? 'negative' : ''}>{balance < 0 ? '−' : ''}{formatNumber(Math.abs(balance))}</span><small>VND</small></div>
            {totals.income > 0
              ? <span className="hero-note"><ArrowUpRight size={14} strokeWidth={2.4} />{formatNumber(savedThisMonth)} VND saved this month · {savingsProgress}% of income</span>
              : <span className="hero-note muted">No income recorded for {monthLabel} yet</span>}
          </div>
          <div className="hero-totals">
            <div><span className="legend"><i className="legend-income" />Income</span><strong>{formatNumber(totals.income)} <small>VND</small></strong></div>
            <div><span className="legend"><i className="legend-expense" />Expenses</span><strong>{formatNumber(totals.expense)} <small>VND</small></strong></div>
          </div>
        </section>

        <section className="section" aria-labelledby="accounts-title">
          <div className="section-heading">
            <div><h2 id="accounts-title">Accounts</h2><p>Remaining balance in each bank, wallet and cash</p></div>
            <button className="link-button" onClick={() => openModal('income')}><Plus size={14} strokeWidth={2.6} />Add money</button>
          </div>
          {accountBalances.length ? (
            <div className="account-grid">
              {accountBalances.map((account) => (
                <article className="account-tile" key={account.name}>
                  <div className="account-tile-head"><AccountLogo name={account.name} /><div><strong>{accountLabel(account.name)}</strong><span>{accountKind(account.name)}</span></div></div>
                  <div className={`account-amount ${account.balance < 0 ? 'negative' : ''}`}>{account.balance < 0 ? '−' : ''}{formatNumber(Math.abs(account.balance))} <small>VND</small></div>
                </article>
              ))}
            </div>
          ) : <div className="empty-state"><Wallet size={18} /><strong>No accounts yet</strong><span>Add a transaction to see each account's balance here.</span></div>}
        </section>

        <GoldSection holdings={goldHoldings} onChange={setGoldHoldings} localProducts={goldLocalProducts} onLocalProductsChange={setGoldLocalProducts} today={today} />

        <section className="insights">
          <article className="section chart-section" aria-labelledby="chart-title">
            <div className="section-heading">
              <div><h2 id="chart-title">{chartRange === 'week' ? 'Spending, last 7 days' : 'Spending this month'}</h2><p>{formatNumber(chartTotal)} VND total · {activePeriods} active {chartRange === 'week' ? (activePeriods === 1 ? 'day' : 'days') : (activePeriods === 1 ? 'week' : 'weeks')}</p></div>
              <div className="segmented" role="group" aria-label="Chart time range">
                <button className={chartRange === 'week' ? 'selected' : ''} onClick={() => setChartRange('week')}>7 days</button>
                <button className={chartRange === 'month' ? 'selected' : ''} onClick={() => setChartRange('month')}>Month</button>
              </div>
            </div>
            {chartTotal === 0 ? <div className="empty-state chart-empty"><FileText size={18} /><strong>No spending in this period</strong><span>Expenses you add will show up here.</span></div> : <div className="bar-chart" role="img" aria-label={chartRange === 'week' ? 'Spending chart for the last 7 days' : `Weekly spending chart for ${monthLabel}`}>
              {weeklySpending.map((day) => (
                <div className={`bar-column ${day.highlight ? 'highlight' : ''}`} key={day.key}>
                  <span className="bar-value">{day.amount > 0 ? shortMoney(day.amount) : '—'}</span>
                  <div className="bar-track"><div className={`bar-fill ${day.amount ? '' : 'empty'}`} style={{ height: day.amount ? `${Math.max(6, (day.amount / chartMax) * 100)}%` : '4px' }} /></div>
                  <span className="bar-label">{day.label}</span>
                </div>
              ))}
            </div>}
          </article>

          <article className="section budget-section" id="budgets" aria-labelledby="budget-title">
            <div className="section-heading">
              <div><h2 id="budget-title">Budgets</h2><p>{new Intl.DateTimeFormat('en-US', { month: 'long' }).format(new Date(`${selectedMonth}-01T12:00:00`))} limits by category</p></div>
              <button className="link-button" onClick={() => setIsBudgetModalOpen(true)}>Edit limits</button>
            </div>
            {budgetItems.length ? (
              <div className="budget-list">
                {budgetItems.map((item) => {
                  const over = item.limit > 0 && item.spent > item.limit
                  return (
                    <div className="budget-row" key={item.category}>
                      <div className="budget-topline"><span className="budget-name" title={item.category}>{item.category}</span><span className="budget-numbers"><b className={over ? 'negative' : ''}>{formatNumber(item.spent)}</b>{item.limit > 0 ? ` / ${formatNumber(item.limit)}` : ''} VND</span></div>
                      {item.limit > 0 && <div className="budget-track"><span className={over ? 'over' : ''} style={{ width: `${item.percent}%` }} /></div>}
                      {over ? <span className="budget-caption negative">Over by {money(item.spent - item.limit)}</span>
                        : item.limit === 0 ? <span className="budget-caption">No limit set · <button className="link-button inline-link" onClick={() => setIsBudgetModalOpen(true)}>Set a limit</button></span> : null}
                    </div>
                  )
                })}
              </div>
            ) : <div className="empty-state"><FileText size={18} /><strong>No expenses yet</strong><span>Your first expense will appear here.</span><button className="link-button" onClick={() => openModal('expense')}><Plus size={14} strokeWidth={2.6} />Add an expense</button></div>}
          </article>
        </section>

        <section className="section" id="transactions" aria-labelledby="transactions-title">
          <div className="section-heading transactions-heading">
            <h2 id="transactions-title">{showAllTransactions ? 'All transactions' : 'Recent transactions'}</h2>
            <div className="transaction-tools">
              <div className="segmented" role="tablist" aria-label="Filter transactions">
                {(['all', 'income', 'expense'] as const).map((filter) => <button key={filter} role="tab" aria-selected={activeFilter === filter} className={activeFilter === filter ? 'selected' : ''} onClick={() => setActiveFilter(filter)}>{filter === 'all' ? 'All' : filter === 'income' ? 'Income' : 'Expenses'}</button>)}
              </div>
              <label className="search-box"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search transactions" aria-label="Search transactions" /></label>
            </div>
          </div>
          <div className="transaction-list">
            {transactionDays.map(({ day, items }) => {
              const heading = dayHeading(day, today)
              const total = dayTotals.get(day) ?? { income: 0, expense: 0 }
              return (
                <div className="transaction-day" key={day}>
                  <div className="transaction-day-head">
                    <span>{heading.relative && <strong>{heading.relative}</strong>}{heading.relative ? <span className="transaction-day-date">{heading.full}</span> : <strong>{heading.full}</strong>}</span>
                    <span className="transaction-day-total">
                      {total.expense > 0 && <span>−{money(total.expense)}</span>}
                      {total.income > 0 && <span className="income">+{money(total.income)}</span>}
                    </span>
                  </div>
            {items.map((transaction) => {
              const Icon = transaction.type === 'income' ? ArrowDown : CATEGORY_ICONS[toEnglish(transaction.category)] ?? MoreHorizontal
              const account = toEnglish(transaction.paymentAccount ?? 'Cash')
              return (
                <div className="transaction-row" key={transaction.id}>
                  <div className={`transaction-icon ${transaction.type}`}><Icon size={16} /></div>
                  <div className="transaction-main"><strong>{toEnglish(transaction.note)}</strong><span>{transactionSubtitle(transaction)}</span></div>
                  <span className="transaction-category">{toEnglish(transaction.category)}</span>
                  <span className="transaction-account"><AccountLogo name={account} size="small" /><span className="account-text">{accountLabel(account)}</span></span>
                  <span className={`transaction-amount ${transaction.type}`}>{transaction.type === 'income' ? '+' : '−'}{money(transaction.amount)}</span>
                  <div className="transaction-actions">
                    <button className="icon-button" onClick={() => editTransaction(transaction)} aria-label={`Edit ${transaction.note}`} title="Edit transaction"><Pencil size={14} /></button>
                    <button className="icon-button danger" onClick={() => deleteTransaction(transaction)} aria-label={`Delete ${transaction.note}`} title="Delete transaction"><Trash2 size={14} /></button>
                  </div>
                </div>
              )
            })}
                </div>
              )
            })}
            {filteredTransactions.length === 0 && <div className="empty-state"><FileText size={18} />{transactions.length ? <><strong>No entries found</strong><span>Try changing your filters or search.</span></> : <><strong>No transactions yet</strong><span>Add your first income or expense to get started.</span></>}</div>}
          </div>
          {filteredTransactions.length > 7 && <button className="link-button show-more" onClick={() => setShowAllTransactions((show) => !show)}>{showAllTransactions ? 'Show less' : `View all (${filteredTransactions.length})`}<ChevronDown size={15} className={showAllTransactions ? 'flip' : ''} /></button>}
        </section>
      </main>

      {dataNotice && <div className="toast" role="status" aria-live="polite">{dataNotice}<button className="icon-button" onClick={() => setDataNotice('')} aria-label="Close notification"><X size={15} /></button></div>}

      {isBudgetModalOpen && <BudgetLimitsModal limits={budgetLimits} onSave={saveBudgetSettings} onClose={() => setIsBudgetModalOpen(false)} />}

      {isModalOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            setIsModalOpen(false)
            setEditingTransaction(null)
          }
        }}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <header className="modal-header">
              <h2 id="modal-title">{editingTransaction ? 'Edit transaction' : 'Add transaction'}</h2>
              <button className="icon-button" onClick={() => {
                setIsModalOpen(false)
                setEditingTransaction(null)
              }} aria-label="Close"><X size={18} /></button>
            </header>
            <form key={editingTransaction?.id ?? 'new-transaction'} onSubmit={addTransaction}>
              <div className="segmented segmented-block" role="group" aria-label="Transaction type">
                <button type="button" className={formType === 'expense' ? 'selected type-expense' : 'type-expense'} onClick={() => setFormType('expense')}><ArrowUpRight size={15} />Expense</button>
                <button type="button" className={formType === 'income' ? 'selected type-income' : 'type-income'} onClick={() => setFormType('income')}><ArrowDownLeft size={15} />Income</button>
              </div>
              <label className="form-field">
                <span>Amount</span>
                <div className="input-suffix input-amount">
                  <input name="amount" type="text" inputMode="numeric" autoComplete="off" placeholder="0" value={amountInput} onChange={(event) => setAmountInput(formatAmountInput(event.target.value))} required autoFocus aria-label="Amount" />
                  <small>VND</small>
                </div>
              </label>
              <div className="form-two-col">
                <label className="form-field">
                  <span>Category</span>
                  <select name="category" key={formType} defaultValue={getEditorCategory(editingTransaction, formType, formCategories)}>
                    {formCategories.map((category) => <option key={category}>{category}</option>)}
                  </select>
                </label>
                <label className="form-field">
                  <span>Date</span>
                  <input name="date" type="date" defaultValue={editingTransaction?.date ?? today} required />
                </label>
              </div>
              {/* Income puts "Income source" beside the account, so both types have the same number of rows. */}
              <div className={formType === 'income' ? 'form-two-col keep-cols' : 'form-row'}>
                {formType === 'income' && (
                  <label className="form-field">
                    <span>Income source</span>
                    <select name="incomeSource" defaultValue={getIncomeSource(editingTransaction)} required>
                      {INCOME_SOURCES.map((source) => <option key={source}>{source}</option>)}
                    </select>
                  </label>
                )}
                <div className="form-field">
                  <span id="payment-account-label">{formType === 'income' ? 'Received in' : 'Paid from'}</span>
                  <AccountPicker name="paymentAccount" labelId="payment-account-label" defaultValue={toEnglish(editingTransaction?.paymentAccount ?? 'Cash')} />
                </div>
              </div>
              <label className="form-field">
                <span>Note <small>optional</small></span>
                <input name="note" type="text" placeholder="Example: December salary" defaultValue={editingTransaction ? toEnglish(editingTransaction.note) : undefined} maxLength={70} />
              </label>
              {formError && <p className="form-error">{formError}</p>}
              <button className="button button-primary button-block" type="submit">{editingTransaction ? <Check size={16} /> : <Plus size={16} />}{editingTransaction ? 'Save changes' : 'Save transaction'}</button>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}

export default App
