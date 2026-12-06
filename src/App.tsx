import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronDown,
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
  Settings2,
  ShoppingBag,
  Sparkles,
  Trash2,
  Utensils,
  Wallet,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { connectGoogleDrive, disconnectGoogleDrive, saveTransactionsToDrive } from './googleDrive'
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
  Transport: Zap,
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
  'Di chuyển': Zap,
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

const getEditorCategory = (transaction: Transaction | null, type: TransactionType) => {
  if (!transaction) return CATEGORIES[type][0]
  if (transaction.type === 'income' && LEGACY_INCOME_SOURCES.includes(transaction.category) && transaction.category !== 'Khác') {
    return 'Income'
  }
  return CATEGORIES[type].includes(transaction.category) ? transaction.category : CATEGORIES[type][0]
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

const money = (amount: number) => new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
}).format(amount)

const formatAmountInput = (value: string) => {
  const digits = value.replace(/\D/g, '')
  return digits ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Number(digits)) : ''
}

const shortMoney = (amount: number) => {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}m`
  return `${Math.round(amount / 1_000)}k`
}

const formatDate = (value: string) => new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: '2-digit',
}).format(new Date(`${value}T00:00:00`))

function App() {
  const [transactions, setTransactions] = useState<Transaction[]>(readTransactions)
  const [budgetLimits, setBudgetLimits] = useState<Record<string, number>>(readBudgetLimits)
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
  const [selectedMonth, setSelectedMonth] = useState(() => currentDate.toISOString().slice(0, 7))
  const [chartRange, setChartRange] = useState<'week' | 'month'>('week')
  const [showAllTransactions, setShowAllTransactions] = useState(false)
  const today = currentDate.toISOString().slice(0, 10)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions))
  }, [transactions])

  useEffect(() => {
    localStorage.setItem(BUDGET_STORAGE_KEY, JSON.stringify(budgetLimits))
  }, [budgetLimits])

  useEffect(() => {
    if (!driveAccount) return
    let active = true
    const timer = window.setTimeout(() => {
      setDriveStatus('syncing')
      saveTransactionsToDrive(transactions, budgetLimits)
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
  }, [budgetLimits, driveAccount, transactions])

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
    const isCurrentMonth = selectedMonth === currentDate.toISOString().slice(0, 7)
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
        return { key: `${selectedMonth}-week-${index}`, label: `${firstDay}-${finalDay}`, amount }
      })
    }

    return Array.from({ length: 7 }, (_, index) => {
      const date = new Date(year, month - 1, rangeEnd - (6 - index), 12)
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      return {
        key,
        label: new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(date),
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
    return [...categories]
      .map((category, index) => ({
        category,
        spent: totalsByCategory.get(category) ?? 0,
        limit: budgetLimits[category] ?? 0,
        tone: tones[index % tones.length],
        percent: budgetLimits[category]
          ? Math.min(100, Math.round(((totalsByCategory.get(category) ?? 0) / budgetLimits[category]) * 100))
          : 0,
      }))
      .sort((a, b) => b.spent - a.spent || a.category.localeCompare(b.category, 'en'))
  }, [budgetLimits, monthTransactions])

  const filteredTransactions = useMemo(() => monthTransactions
    .filter((item) => activeFilter === 'all' || item.type === activeFilter)
    .filter((item) => `${item.note} ${item.category} ${item.incomeSource ?? ''} ${item.paymentAccount ?? ''}`.toLocaleLowerCase('en-US').includes(query.toLocaleLowerCase('en-US')))
    .sort((a, b) => b.date.localeCompare(a.date)), [monthTransactions, activeFilter, query])

  const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date(`${selectedMonth}-01T12:00:00`))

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

  const saveBudgetSettings = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const nextLimits: Record<string, number> = {}
    CATEGORIES.expense.forEach((category) => {
      const limit = Number(formData.get(category))
      if (Number.isFinite(limit) && limit > 0) nextLimits[category] = limit
    })
    setBudgetLimits(nextLimits)
    setIsBudgetModalOpen(false)
    setDataNotice('Budget limits saved.')
  }

  if ((GOOGLE_CLIENT_ID || GOOGLE_ALLOWED_EMAIL) && !driveAccount) {
    return (
      <main className="drive-auth-gate">
        <section className="auth-paper">
          <div className="auth-brand"><span className="brand-mark"><Wallet size={19} /></span><span>Money Tracker<small>PERSONAL LEDGER</small></span></div>
          <p className="section-index">PRIVATE PERSONAL LEDGER</p>
          <h1>Sign in to open your ledger</h1>
          <p className="auth-copy">Only the approved Google account can open and sync this personal data.</p>
          <button className="auth-connect" onClick={connectDrive} disabled={driveStatus === 'connecting' || !GOOGLE_CLIENT_ID || !GOOGLE_ALLOWED_EMAIL}><Cloud size={18} />{driveStatus === 'connecting' ? 'Connecting to Google...' : 'Continue with Google'}</button>
          {GOOGLE_ALLOWED_EMAIL && <p className="auth-account">Allowed account: <strong>{GOOGLE_ALLOWED_EMAIL}</strong></p>}
          {(!GOOGLE_CLIENT_ID || !GOOGLE_ALLOWED_EMAIL) && <p className="auth-error" role="alert">Google Client ID or allowed email is missing. The dashboard is locked.</p>}
          {dataNotice && <p className="auth-error" role="alert">{dataNotice}</p>}
          <div className="auth-privacy"><Wallet size={14} />Your data stays in your private Google Drive.</div>
        </section>
      </main>
    )
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNavOpen ? 'sidebar-open' : ''}`}>
        <a className="brand" href="#overview" aria-label="Money Tracker overview">
          <span className="brand-mark"><Wallet size={19} strokeWidth={2.2} /></span>
          <span>Money Tracker<small>PERSONAL LEDGER</small></span>
        </a>
        <div className="side-caption">YOUR LEDGER</div>
        <nav className="side-nav" aria-label="Primary navigation">
          <a className="nav-link active" href="#overview" onClick={() => setMobileNavOpen(false)}><LayoutDashboard size={17} />Overview<span className="nav-dot" /></a>
          <a className="nav-link" href="#transactions" onClick={() => setMobileNavOpen(false)}><FileText size={17} />Transactions</a>
          <a className="nav-link" href="#budgets" onClick={() => setMobileNavOpen(false)}><Settings2 size={17} />Budgets</a>
        </nav>
        <div className="sidebar-bottom">
          <div className="side-note"><span className="note-pin" /><p>“Care for every dollar,<br />breathe easier all month.”</p><small>SMALL NOTE · 01</small></div>
          <div className="profile-row">
            {drivePicture ? <img className="google-account-photo" src={drivePicture} alt="" referrerPolicy="no-referrer" /> : driveAccount ? <span className="google-account-mark" aria-hidden="true">G</span> : <div className="avatar"><Wallet size={16} /></div>}
            <div className="profile-details" title={driveAccount ? `${driveName} · ${driveAccount}` : 'Personal account'}>
              <strong>{driveAccount ? driveName : 'Personal'}</strong>
              <small className={`profile-sync ${driveStatus}`}>
                {driveAccount
                  ? driveStatus === 'syncing' ? 'Saving to Drive…' : driveStatus === 'synced' ? 'Saved to Drive' : driveStatus === 'error' ? 'Save error · click to retry' : 'Connecting to Drive'
                  : GOOGLE_CLIENT_ID && GOOGLE_ALLOWED_EMAIL ? 'Drive disconnected' : 'Saved on this device'}
              </small>
            </div>
          </div>
        </div>
      </aside>

      <main className="main-area" id="overview">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMobileNavOpen((open) => !open)} aria-label="Open menu"><Menu size={21} /></button>
          <div className="breadcrumb"><span>FINANCIAL LEDGER</span><ChevronRight size={14} /><strong>Overview</strong></div>
          <div className="top-actions"><button className="add-button" onClick={() => openModal()}><Plus size={17} />Add transaction</button></div>
        </header>

        <div className="page-content">
          <section className="page-heading">
            <div><p className="eyebrow">{new Intl.DateTimeFormat('en-US', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).format(currentDate).toUpperCase()}</p><h1>Good morning <span>✳</span></h1><p className="heading-subtitle">Take a quick look and make this month feel lighter.</p></div>
            <label className="month-picker calendar-picker" aria-label="Choose reporting month"><CalendarDays size={16} /><span>{monthLabel}</span><input type="month" value={selectedMonth} onChange={(event) => setSelectedMonth(event.target.value)} aria-label="Reporting month" /></label>
          </section>

          <section className="overview-grid" aria-label="Financial overview">
            <article className="balance-sheet">
              <div className="balance-top"><div><span className="label-caps light-label">CURRENT BALANCE</span><div className="balance-amount">{money(balance)}</div></div><div className="balance-stamp"><span>MONTH</span><strong>{new Intl.DateTimeFormat('en-US', { month: '2-digit' }).format(currentDate)}</strong></div></div>
              <div className="balance-bottom"><span><span className="balance-underline" />Available balance</span><span className="balance-change"><ArrowUpRight size={14} />stable this month</span></div>
              <div className="balance-ruled" />
            </article>
            <article className="summary-sheet income-sheet"><div className="summary-icon income-icon"><ArrowDownLeft size={17} /></div><div className="summary-label">TOTAL INCOME</div><div className="summary-amount">{money(totals.income)}</div><div className="summary-foot"><span className="mini-trend up"><ArrowUpRight size={13} />Income this month</span><span className="mini-mark">+</span></div></article>
            <article className="summary-sheet expense-sheet"><div className="summary-icon expense-icon"><ArrowUpRight size={17} /></div><div className="summary-label">TOTAL EXPENSES</div><div className="summary-amount">{money(totals.expense)}</div><div className="summary-foot"><span className="mini-trend down"><ArrowDownLeft size={13} />Spending this month</span><span className="mini-mark">−</span></div></article>
          </section>

          <section className="insights-grid">
            <article className="paper-panel spending-panel">
              <div className="panel-heading"><div><p className="section-index">01 / SPENDING RHYTHM</p><h2>{chartRange === 'week' ? 'Spending in the last 7 days' : 'Spending this month'}</h2></div><label className="select-chip"><select value={chartRange} onChange={(event) => setChartRange(event.target.value as 'week' | 'month')} aria-label="Chart time range"><option value="week">7 days</option><option value="month">Full month</option></select><ChevronDown size={14} /></label></div>
              <div className="chart-total"><strong>{money(weeklySpending.reduce((sum, day) => sum + day.amount, 0))}</strong><span>{chartRange === 'week' ? 'total for the last 7 days' : 'total for this month'}</span></div>
              <div className="bar-chart" role="img" aria-label={chartRange === 'week' ? 'Spending chart for the last 7 days' : `Weekly spending chart for ${monthLabel}`} style={{ gridTemplateColumns: `repeat(${weeklySpending.length}, minmax(0, 1fr))` }}>
                {weeklySpending.map((day, index) => <div className={`bar-column ${index === 6 ? 'today-column' : ''}`} key={day.key}><span className="bar-value">{day.amount > 0 ? shortMoney(day.amount) : ''}</span><div className="bar-track"><div className="bar-fill" style={{ height: `${day.amount ? Math.max(8, (day.amount / chartMax) * 100) : 3}%` }} /></div><span className="bar-day">{day.label}</span></div>)}
              </div>
              <div className="chart-footnote"><span className="legend-dot" />{chartRange === 'week' ? 'Each mark is one day' : 'Each mark is one week'} <span className="chart-note">· {weeklySpending.filter((day) => day.amount > 0).length} {chartRange === 'week' ? 'days' : 'weeks'} with activity</span></div>
            </article>

            <article className="paper-panel savings-panel">
              <div className="panel-heading"><div><p className="section-index">02 / AFTER EXPENSES</p><h2>Remaining</h2></div><span className="goal-spark"><Sparkles size={16} /></span></div>
              <p className="goal-copy">Income remaining after expenses this month.</p>
              <div className="goal-amounts"><strong>{money(savedThisMonth)}</strong></div>
              <div className="goal-track"><span style={{ width: `${savingsProgress}%` }} /></div>
              <div className="goal-bottom"><span>{savingsProgress}% of income retained</span><span className="goal-tag"><Check size={12} />income minus expenses</span></div>
              <div className="goal-stamp">INCOME<br />− EXPENSES</div>
            </article>
          </section>

          <section className="lower-grid">
            <article className="paper-panel transactions-panel" id="transactions">
              <div className="panel-heading transaction-heading"><div><p className="section-index">03 / LEDGER ENTRIES</p><h2>{showAllTransactions ? 'All transactions' : 'Recent transactions'}</h2></div>{filteredTransactions.length > 7 && <button className="text-button" onClick={() => setShowAllTransactions((show) => !show)}>{showAllTransactions ? 'Show less' : `View more (${filteredTransactions.length - 7})`}<ChevronRight size={15} /></button>}</div>
              <div className="transaction-tools"><div className="filter-tabs" role="tablist" aria-label="Filter transactions">{(['all', 'income', 'expense'] as const).map((filter) => <button key={filter} role="tab" aria-selected={activeFilter === filter} className={activeFilter === filter ? 'filter-tab selected' : 'filter-tab'} onClick={() => setActiveFilter(filter)}>{filter === 'all' ? 'All' : filter === 'income' ? 'Income' : 'Expenses'}</button>)}</div><label className="search-box"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search entries..." aria-label="Search transactions" /></label></div>
              <div className="transaction-list">
                {filteredTransactions.slice(0, showAllTransactions ? undefined : 7).map((transaction) => {
                  const Icon = CATEGORY_ICONS[transaction.category] ?? MoreHorizontal
                  return <div className="transaction-row" key={transaction.id}><div className={`transaction-icon ${transaction.type}`}><Icon size={17} /></div><div className="transaction-description"><strong>{transaction.note}</strong><span>{toEnglish(transaction.category)}<i />{formatDate(transaction.date)}</span>{transaction.type === 'income' && transaction.incomeSource && <span className="transaction-income-source"><Sparkles size={10} />Source: {LEGACY_TO_INCOME_SOURCE[transaction.incomeSource] ?? transaction.incomeSource}</span>}{transaction.paymentAccount && <span className="transaction-source"><Wallet size={10} />{toEnglish(transaction.paymentAccount)}</span>}</div><div className={`transaction-amount ${transaction.type}`}>{transaction.type === 'income' ? '+' : '−'}{money(transaction.amount)}</div><div className="transaction-actions"><button className="icon-button row-action" onClick={() => editTransaction(transaction)} aria-label={`Edit ${transaction.note}`} title="Edit transaction"><Pencil size={14} /></button><button className="icon-button row-action delete-action" onClick={() => deleteTransaction(transaction)} aria-label={`Delete ${transaction.note}`} title="Delete transaction"><Trash2 size={14} /></button></div></div>
                })}
                {filteredTransactions.length === 0 && <div className="empty-state"><span className="empty-icon"><FileText size={18} /></span><strong>No entries found</strong><span>Try changing your filters or add a new transaction.</span></div>}
              </div>
            </article>

            <article className="paper-panel budget-panel" id="budgets">
              <div className="panel-heading"><div><p className="section-index">04 / SPENDING BY CATEGORY</p><h2>Spending by category</h2></div><button className="text-button budget-settings-button" onClick={() => setIsBudgetModalOpen(true)}><Settings2 size={14} />Set limits</button></div>
              <div className="budget-list">{budgetItems.length ? budgetItems.map((item) => {
                const Icon = CATEGORY_ICONS[item.category] ?? MoreHorizontal
                return <div className="budget-row" key={item.category}><div className="budget-topline"><div className="budget-name"><span className={`budget-icon ${item.tone}`}><Icon size={15} /></span><strong>{item.category}</strong></div><span className="budget-numbers">{money(item.spent)}{item.limit > 0 && <> <i>/</i> {money(item.limit)}</>}</span></div><div className="budget-track"><span className={item.tone} style={{ width: `${item.percent}%` }} /></div><div className="budget-caption"><span>{item.limit > 0 ? item.spent > item.limit ? `Over by ${money(item.spent - item.limit)}` : `${money(item.limit - item.spent)} remaining` : 'No limit set'}</span></div></div>
              }) : <div className="budget-empty"><FileText size={19} /><strong>No expenses yet</strong><span>Your first expense will appear here.</span></div>}</div>
              <div className="budget-actions"><button className="budget-link" onClick={() => setIsBudgetModalOpen(true)}><Settings2 size={15} />Set monthly limits</button><button className="budget-link" onClick={() => openModal('expense')}><Plus size={15} />Add an expense</button></div>
            </article>
          </section>
          <footer className="page-footer"><span>KEEP RECORDS GENTLY, LIVE WITH EASE.</span><span>MADE FOR YOUR PERSONAL LEDGER <span className="footer-star">✳</span></span></footer>
        </div>
      </main>

      {dataNotice && <div className="data-notice" role="status" aria-live="polite">{dataNotice}<button className="icon-button" onClick={() => setDataNotice('')} aria-label="Close notification"><X size={15} /></button></div>}
      {isBudgetModalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setIsBudgetModalOpen(false) }}><section className="transaction-modal budget-modal" role="dialog" aria-modal="true" aria-labelledby="budget-modal-title"><header className="modal-header"><div><p className="section-index">MONTHLY SPENDING PLAN</p><h2 id="budget-modal-title">Monthly limits</h2></div><button className="icon-button" onClick={() => setIsBudgetModalOpen(false)} aria-label="Close"><X size={19} /></button></header><p className="budget-modal-copy">Leave a category blank if it does not need a limit this month.</p><form onSubmit={saveBudgetSettings}><div className="budget-editor-list">{CATEGORIES.expense.map((category) => <label className="budget-editor-row" key={category}><span>{category}</span><div className="budget-editor-input"><input name={category} type="number" min="0" step="1000" defaultValue={budgetLimits[category] ?? ''} placeholder="Not set" aria-label={`Limit for ${category}`} /><small>₫</small></div></label>)}</div><button className="submit-transaction" type="submit"><Check size={16} />Save limits</button><p className="privacy-note"><Cloud size={13} />Saved automatically on this device and Google Drive.</p></form></section></div>}
      {isModalOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            setIsModalOpen(false)
            setEditingTransaction(null)
          }
        }}>
          <section className="transaction-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <header className="modal-header">
              <div>
                <p className="section-index">{editingTransaction ? 'EDIT LEDGER ENTRY' : 'NEW LEDGER ENTRY'}</p>
                <h2 id="modal-title">{editingTransaction ? 'Edit transaction' : 'Add transaction'}</h2>
              </div>
              <button className="icon-button" onClick={() => {
                setIsModalOpen(false)
                setEditingTransaction(null)
              }} aria-label="Close"><X size={19} /></button>
            </header>
            <form key={editingTransaction?.id ?? 'new-transaction'} onSubmit={addTransaction}>
              <div className="type-switch" role="group" aria-label="Transaction type">
                <button type="button" className={formType === 'expense' ? 'type-option active expense-choice' : 'type-option'} onClick={() => setFormType('expense')}><ArrowUpRight size={16} />Expense</button>
                <button type="button" className={formType === 'income' ? 'type-option active income-choice' : 'type-option'} onClick={() => setFormType('income')}><ArrowDownLeft size={16} />Income</button>
              </div>
              <label className="form-field">
                <span>Amount</span>
                <div className="amount-input">
                  <input name="amount" type="text" inputMode="numeric" autoComplete="off" placeholder="0" value={amountInput} onChange={(event) => setAmountInput(formatAmountInput(event.target.value))} required autoFocus aria-label="Amount" />
                  <span>₫</span>
                </div>
              </label>
              <div className="form-two-col">
                <label className="form-field">
                  <span>Category</span>
                  <select name="category" key={formType} defaultValue={getEditorCategory(editingTransaction, formType)}>
                    {CATEGORIES[formType].map((category) => <option key={category}>{category}</option>)}
                  </select>
                </label>
                <label className="form-field">
                  <span>Date</span>
                  <input name="date" type="date" defaultValue={editingTransaction?.date ?? today} required />
                </label>
              </div>
              {formType === 'income' && (
                <label className="form-field income-account-field">
                  <span>Income source</span>
                  <select name="incomeSource" defaultValue={getIncomeSource(editingTransaction)} required>
                    {INCOME_SOURCES.map((source) => <option key={source}>{source}</option>)}
                  </select>
                </label>
              )}
              <label className="form-field income-account-field">
                <span>{formType === 'income' ? 'Received in' : 'Paid from'}</span>
                <select name="paymentAccount" defaultValue={toEnglish(editingTransaction?.paymentAccount ?? 'Cash')} required>
                  <option value="Cash">Cash</option>
                  <optgroup label="Vietnamese banks">{INCOME_ACCOUNTS.banks.map((account) => <option key={account} value={account}>{account}</option>)}</optgroup>
                  <optgroup label="Digital wallets">{INCOME_ACCOUNTS.wallets.map((account) => <option key={account} value={account}>{account}</option>)}</optgroup>
                </select>
              </label>
              <label className="form-field">
                <span>Note <small>optional</small></span>
                <input name="note" type="text" placeholder="Example: December salary" defaultValue={editingTransaction?.note} maxLength={70} />
              </label>
              {formError && <p className="form-error">{formError}</p>}
              <button className="submit-transaction" type="submit">{editingTransaction ? <Check size={17} /> : <Plus size={17} />}{editingTransaction ? 'Save changes' : 'Save transaction'}</button>
              <p className="privacy-note"><Wallet size={13} />Data is saved only on this device.</p>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}

export default App
