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
  income: ['Thu nhập', 'Hoàn tiền', 'Bán hàng', 'Khác'],
  expense: ['Ăn uống', 'Nhà cửa', 'Di chuyển', 'Mua sắm', 'Sức khỏe', 'Hóa đơn', 'Khác'],
}
const INCOME_SOURCES = ['Lương', 'Làm thêm', 'Kinh doanh', 'Đầu tư', 'Quà tặng', 'Hoàn tiền', 'Bán hàng', 'Khác']
const LEGACY_INCOME_SOURCES = ['Lương', 'Làm thêm', 'Đầu tư', 'Quà tặng', 'Khác']
const INCOME_ACCOUNTS = {
  banks: [
    'Vietcombank (VCB)', 'BIDV', 'VietinBank', 'Agribank', 'MB Bank', 'Techcombank',
    'ACB', 'VPBank', 'Sacombank', 'TPBank', 'HDBank', 'VIB', 'SHB', 'MSB', 'OCB',
    'SeABank', 'LPBank', 'Eximbank',
  ],
  wallets: ['MoMo', 'ZaloPay', 'VNPay', 'ShopeePay'],
} as const
const CATEGORY_ICONS: Record<string, LucideIcon> = {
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
  if (!transaction || transaction.type !== 'income') return 'Lương'
  if (transaction.incomeSource) return transaction.incomeSource
  if (LEGACY_INCOME_SOURCES.includes(transaction.category) && transaction.category !== 'Khác') return transaction.category
  if (INCOME_SOURCES.includes(transaction.note)) return transaction.note
  return 'Lương'
}

const getEditorCategory = (transaction: Transaction | null, type: TransactionType) => {
  if (!transaction) return CATEGORIES[type][0]
  if (transaction.type === 'income' && LEGACY_INCOME_SOURCES.includes(transaction.category) && transaction.category !== 'Khác') {
    return 'Thu nhập'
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

const money = (amount: number) => new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
}).format(amount)

const formatAmountInput = (value: string) => {
  const digits = value.replace(/\D/g, '')
  return digits ? new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(Number(digits)) : ''
}

const shortMoney = (amount: number) => {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tr`
  return `${Math.round(amount / 1_000)}k`
}

const formatDate = (value: string) => new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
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
  const today = currentDate.toISOString().slice(10)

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
          setDataNotice(error instanceof Error ? `Drive chưa đồng bộ: ${error.message}` : 'Drive chưa đồng bộ được.')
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
        label: new Intl.DateTimeFormat('vi-VN', { weekday: 'short' }).format(date).replace('.', ''),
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
        totalsByCategory.set(transaction.category, (totalsByCategory.get(transaction.category) ?? 0) + transaction.amount)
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
      .sort((a, b) => b.spent - a.spent || a.category.localeCompare(b.category, 'vi'))
  }, [budgetLimits, monthTransactions])

  const filteredTransactions = useMemo(() => monthTransactions
    .filter((item) => activeFilter === 'all' || item.type === activeFilter)
    .filter((item) => `${item.note} ${item.category} ${item.incomeSource ?? ''} ${item.paymentAccount ?? ''}`.toLocaleLowerCase('vi').includes(query.toLocaleLowerCase('vi')))
    .sort((a, b) => b.date.localeCompare(a.date)), [monthTransactions, activeFilter, query])

  const monthLabel = new Intl.DateTimeFormat('vi-VN', { month: 'long', year: 'numeric' }).format(new Date(`${selectedMonth}-01T12:00:00`))

  const addTransaction = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const amount = Number(String(formData.get('amount') ?? '').replace(/\D/g, ''))
    const note = String(formData.get('note')).trim()
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('Số tiền cần lớn hơn 0.')
      return
    }
    const transaction: Transaction = {
      id: editingTransaction?.id ?? crypto.randomUUID(),
      type: formType,
      category: String(formData.get('category')),
      amount,
      date: String(formData.get('date')),
      note: note || String(formData.get('incomeSource') ?? formData.get('category')),
      incomeSource: formType === 'income' ? String(formData.get('incomeSource') ?? 'Lương') : undefined,
      paymentAccount: formType === 'income' ? String(formData.get('paymentAccount') ?? 'Tiền mặt') : String(formData.get('paymentAccount') ?? 'Tiền mặt'),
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
    if (!window.confirm(`Xóa giao dịch “${transaction.note}” khỏi sổ?`)) return
    setTransactions((current) => current.filter((item) => item.id !== transaction.id))
    setDataNotice('Đã xóa giao dịch. Thay đổi sẽ tự lưu.')
  }

  const connectDrive = async () => {
    if (!GOOGLE_CLIENT_ID || !GOOGLE_ALLOWED_EMAIL) {
      setDataNotice('Cần cấu hình Google Client ID và email được phép trong biến môi trường trước.')
      return
    }
    setDriveStatus('connecting')
    setDataNotice('Đang mở đăng nhập Google...')
    try {
      const remote = await connectGoogleDrive(GOOGLE_CLIENT_ID, GOOGLE_ALLOWED_EMAIL)
      const merged = new Map([...remote.transactions, ...transactions].map((item) => [item.id, item]))
      setTransactions([...merged.values()])
      if (Object.keys(budgetLimits).length === 0) setBudgetLimits(remote.budgetLimits)
      setDriveAccount(remote.email)
      setDriveName(remote.name)
      setDrivePicture(remote.picture)
      setDriveStatus('syncing')
      setDataNotice(`Đã đăng nhập ${remote.email}. Đang đồng bộ dữ liệu.`)
    } catch (error) {
      setDriveStatus('error')
      setDataNotice(error instanceof Error ? error.message : 'Không thể kết nối Google Drive.')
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
        setDataNotice('Phiên Google cần đăng nhập lại. Nhấn nút bên dưới để tiếp tục.')
      })
  }, [])

  const disconnectDrive = () => {
    disconnectGoogleDrive()
    setDriveAccount('')
    setDriveName('')
    setDrivePicture('')
    setDriveStatus('disconnected')
    setDataNotice('Đã ngắt Google Drive. Dữ liệu vẫn còn trên thiết bị và trong Drive.')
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
    setDataNotice('Đã lưu hạn mức ngân sách.')
  }

  if ((GOOGLE_CLIENT_ID || GOOGLE_ALLOWED_EMAIL) && !driveAccount) {
    return (
      <main className="drive-auth-gate">
        <section className="auth-paper">
          <div className="auth-brand"><span className="brand-mark"><Wallet size={19} /></span><span>Money Tracker<small>PERSONAL LEDGER</small></span></div>
          <p className="section-index">SỔ TÀI CHÍNH RIÊNG TƯ</p>
          <h1>Đăng nhập để mở sổ</h1>
          <p className="auth-copy">Chỉ tài khoản Google được cho phép mới có thể mở dữ liệu và đồng bộ với Drive cá nhân.</p>
          <button className="auth-connect" onClick={connectDrive} disabled={driveStatus === 'connecting' || !GOOGLE_CLIENT_ID || !GOOGLE_ALLOWED_EMAIL}><Cloud size={18} />{driveStatus === 'connecting' ? 'Đang kết nối Google...' : 'Tiếp tục với Google'}</button>
          {GOOGLE_ALLOWED_EMAIL && <p className="auth-account">Tài khoản được phép: <strong>{GOOGLE_ALLOWED_EMAIL}</strong></p>}
          {(!GOOGLE_CLIENT_ID || !GOOGLE_ALLOWED_EMAIL) && <p className="auth-error" role="alert">Thiếu cấu hình Google Client ID hoặc email allowlist. Dashboard đang khóa.</p>}
          {dataNotice && <p className="auth-error" role="alert">{dataNotice}</p>}
          <div className="auth-privacy"><Wallet size={14} />Dữ liệu nằm trong vùng riêng tư của Google Drive.</div>
        </section>
      </main>
    )
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNavOpen ? 'sidebar-open' : ''}`}>
        <a className="brand" href="#overview" aria-label="Money Tracker, về tổng quan">
          <span className="brand-mark"><Wallet size={19} strokeWidth={2.2} /></span>
          <span>Money Tracker<small>PERSONAL LEDGER</small></span>
        </a>
        <div className="side-caption">SỔ CỦA BẠN</div>
        <nav className="side-nav" aria-label="Điều hướng chính">
          <a className="nav-link active" href="#overview" onClick={() => setMobileNavOpen(false)}><LayoutDashboard size={17} />Tổng quan<span className="nav-dot" /></a>
          <a className="nav-link" href="#transactions" onClick={() => setMobileNavOpen(false)}><FileText size={17} />Giao dịch</a>
          <a className="nav-link" href="#budgets" onClick={() => setMobileNavOpen(false)}><Settings2 size={17} />Ngân sách</a>
        </nav>
        <div className="sidebar-bottom">
          <div className="side-note"><span className="note-pin" /><p>“Chăm chút từng đồng,<br />an tâm cả tháng.”</p><small>GHI CHÚ NHỎ · 01</small></div>
          <div className="profile-row">
            {drivePicture ? <img className="google-account-photo" src={drivePicture} alt="" referrerPolicy="no-referrer" /> : driveAccount ? <span className="google-account-mark" aria-hidden="true">G</span> : <div className="avatar"><Wallet size={16} /></div>}
            <div className="profile-details" title={driveAccount ? `${driveName} · ${driveAccount}` : 'Tài khoản cá nhân'}>
              <strong>{driveAccount ? driveName : 'Cá nhân'}</strong>
              <small className={`profile-sync ${driveStatus}`}>
                {driveAccount
                  ? driveStatus === 'syncing' ? 'Đang lưu lên Drive…' : driveStatus === 'synced' ? 'Đã lưu lên Drive' : driveStatus === 'error' ? 'Lỗi lưu · nhấn để thử lại' : 'Đang kết nối Drive'
                  : GOOGLE_CLIENT_ID && GOOGLE_ALLOWED_EMAIL ? 'Drive chưa kết nối' : 'Lưu trên thiết bị'}
              </small>
            </div>
            {(driveAccount || (GOOGLE_CLIENT_ID && GOOGLE_ALLOWED_EMAIL)) && <button className="icon-button profile-menu" onClick={driveAccount && driveStatus !== 'error' ? disconnectDrive : connectDrive} disabled={driveStatus === 'connecting'} aria-label={driveAccount && driveStatus !== 'error' ? `Ngắt Google Drive ${driveAccount}` : 'Kết nối Google Drive'} title={driveAccount && driveStatus !== 'error' ? 'Ngắt kết nối Google Drive' : 'Kết nối Google Drive'}>{driveAccount && driveStatus !== 'error' ? <LogOut size={17} /> : <Cloud size={17} />}</button>}
          </div>
        </div>
      </aside>

      <main className="main-area" id="overview">
        <header className="topbar">
          <button className="icon-button mobile-menu" onClick={() => setMobileNavOpen((open) => !open)} aria-label="Mở menu"><Menu size={21} /></button>
          <div className="breadcrumb"><span>SỔ TÀI CHÍNH</span><ChevronRight size={14} /><strong>Tổng quan</strong></div>
          <div className="top-actions"><button className="add-button" onClick={() => openModal()}><Plus size={17} />Thêm giao dịch</button></div>
        </header>

        <div className="page-content">
          <section className="page-heading">
            <div><p className="eyebrow">{new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).format(currentDate).toUpperCase()}</p><h1>Chào buổi sáng <span>✳</span></h1><p className="heading-subtitle">Một chút nhìn lại để tháng này nhẹ nhàng hơn.</p></div>
            <label className="month-picker calendar-picker" aria-label="Chọn tháng thống kê"><CalendarDays size={16} /><span>{monthLabel}</span><input type="month" value={selectedMonth} onChange={(event) => setSelectedMonth(event.target.value)} aria-label="Tháng thống kê" /></label>
          </section>

          <section className="overview-grid" aria-label="Tổng quan tài chính">
            <article className="balance-sheet">
              <div className="balance-top"><div><span className="label-caps light-label">SỐ DƯ HIỆN TẠI</span><div className="balance-amount">{money(balance)}</div></div><div className="balance-stamp"><span>THÁNG</span><strong>{new Intl.DateTimeFormat('vi-VN', { month: '2-digit' }).format(currentDate)}</strong></div></div>
              <div className="balance-bottom"><span><span className="balance-underline" />Số dư khả dụng</span><span className="balance-change"><ArrowUpRight size={14} />ổn định trong tháng</span></div>
              <div className="balance-ruled" />
            </article>
            <article className="summary-sheet income-sheet"><div className="summary-icon income-icon"><ArrowDownLeft size={17} /></div><div className="summary-label">TỔNG THU</div><div className="summary-amount">{money(totals.income)}</div><div className="summary-foot"><span className="mini-trend up"><ArrowUpRight size={13} />Thu nhập tháng này</span><span className="mini-mark">+</span></div></article>
            <article className="summary-sheet expense-sheet"><div className="summary-icon expense-icon"><ArrowUpRight size={17} /></div><div className="summary-label">TỔNG CHI</div><div className="summary-amount">{money(totals.expense)}</div><div className="summary-foot"><span className="mini-trend down"><ArrowDownLeft size={13} />Chi tiêu tháng này</span><span className="mini-mark">−</span></div></article>
          </section>

          <section className="insights-grid">
            <article className="paper-panel spending-panel">
              <div className="panel-heading"><div><p className="section-index">01 / NHỊP CHI TIÊU</p><h2>{chartRange === 'week' ? 'Chi tiêu trong 7 ngày' : 'Chi tiêu trong tháng'}</h2></div><label className="select-chip"><select value={chartRange} onChange={(event) => setChartRange(event.target.value as 'week' | 'month')} aria-label="Khoảng thời gian biểu đồ"><option value="week">7 ngày</option><option value="month">Cả tháng</option></select><ChevronDown size={14} /></label></div>
              <div className="chart-total"><strong>{money(weeklySpending.reduce((sum, day) => sum + day.amount, 0))}</strong><span>{chartRange === 'week' ? 'tổng chi trong 7 ngày' : 'tổng chi trong tháng'}</span></div>
              <div className="bar-chart" role="img" aria-label={chartRange === 'week' ? 'Biểu đồ chi tiêu trong 7 ngày gần nhất' : `Biểu đồ chi tiêu theo tuần trong ${monthLabel}`} style={{ gridTemplateColumns: `repeat(${weeklySpending.length}, minmax(0, 1fr))` }}>
                {weeklySpending.map((day, index) => <div className={`bar-column ${index === 6 ? 'today-column' : ''}`} key={day.key}><span className="bar-value">{day.amount > 0 ? shortMoney(day.amount) : ''}</span><div className="bar-track"><div className="bar-fill" style={{ height: `${day.amount ? Math.max(8, (day.amount / chartMax) * 100) : 3}%` }} /></div><span className="bar-day">{day.label}</span></div>)}
              </div>
              <div className="chart-footnote"><span className="legend-dot" />{chartRange === 'week' ? 'Mỗi vạch là một ngày' : 'Mỗi vạch là một tuần'} <span className="chart-note">· {weeklySpending.filter((day) => day.amount > 0).length} {chartRange === 'week' ? 'ngày' : 'tuần'} có phát sinh</span></div>
            </article>

            <article className="paper-panel savings-panel">
              <div className="panel-heading"><div><p className="section-index">02 / SAU KHI CHI</p><h2>Phần còn lại</h2></div><span className="goal-spark"><Sparkles size={16} /></span></div>
              <p className="goal-copy">Phần thu nhập còn lại sau các khoản chi trong tháng.</p>
              <div className="goal-amounts"><strong>{money(savedThisMonth)}</strong></div>
              <div className="goal-track"><span style={{ width: `${savingsProgress}%` }} /></div>
              <div className="goal-bottom"><span>{savingsProgress}% thu nhập được giữ lại</span><span className="goal-tag"><Check size={12} />thu trừ chi</span></div>
              <div className="goal-stamp">THU<br />− CHI</div>
            </article>
          </section>

          <section className="lower-grid">
            <article className="paper-panel transactions-panel" id="transactions">
              <div className="panel-heading transaction-heading"><div><p className="section-index">03 / SỔ GHI CHÉP</p><h2>{showAllTransactions ? 'Tất cả giao dịch' : 'Giao dịch gần đây'}</h2></div>{filteredTransactions.length > 7 && <button className="text-button" onClick={() => setShowAllTransactions((show) => !show)}>{showAllTransactions ? 'Thu gọn' : `Xem thêm (${filteredTransactions.length - 7})`}<ChevronRight size={15} /></button>}</div>
              <div className="transaction-tools"><div className="filter-tabs" role="tablist" aria-label="Lọc giao dịch">{(['all', 'income', 'expense'] as const).map((filter) => <button key={filter} role="tab" aria-selected={activeFilter === filter} className={activeFilter === filter ? 'filter-tab selected' : 'filter-tab'} onClick={() => setActiveFilter(filter)}>{filter === 'all' ? 'Tất cả' : filter === 'income' ? 'Khoản thu' : 'Khoản chi'}</button>)}</div><label className="search-box"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm ghi chép..." aria-label="Tìm giao dịch" /></label></div>
              <div className="transaction-list">
                {filteredTransactions.slice(0, showAllTransactions ? undefined : 7).map((transaction) => {
                  const Icon = CATEGORY_ICONS[transaction.category] ?? MoreHorizontal
                  return <div className="transaction-row" key={transaction.id}><div className={`transaction-icon ${transaction.type}`}><Icon size={17} /></div><div className="transaction-description"><strong>{transaction.note}</strong><span>{transaction.category}<i />{formatDate(transaction.date)}</span>{transaction.type === 'income' && transaction.incomeSource && <span className="transaction-income-source"><Sparkles size={10} />Nguồn: {transaction.incomeSource}</span>}{transaction.paymentAccount && <span className="transaction-source"><Wallet size={10} />{transaction.paymentAccount}</span>}</div><div className={`transaction-amount ${transaction.type}`}>{transaction.type === 'income' ? '+' : '−'}{money(transaction.amount)}</div><div className="transaction-actions"><button className="icon-button row-action" onClick={() => editTransaction(transaction)} aria-label={`Sửa ${transaction.note}`} title="Sửa giao dịch"><Pencil size={14} /></button><button className="icon-button row-action delete-action" onClick={() => deleteTransaction(transaction)} aria-label={`Xóa ${transaction.note}`} title="Xóa giao dịch"><Trash2 size={14} /></button></div></div>
                })}
                {filteredTransactions.length === 0 && <div className="empty-state"><span className="empty-icon"><FileText size={18} /></span><strong>Chưa có ghi chép nào</strong><span>Thử đổi bộ lọc hoặc thêm giao dịch mới nhé.</span></div>}
              </div>
            </article>

            <article className="paper-panel budget-panel" id="budgets">
              <div className="panel-heading"><div><p className="section-index">04 / CHI THEO DANH MỤC</p><h2>Chi theo danh mục</h2></div><button className="text-button budget-settings-button" onClick={() => setIsBudgetModalOpen(true)}><Settings2 size={14} />Thiết lập</button></div>
              <div className="budget-list">{budgetItems.length ? budgetItems.map((item) => {
                const Icon = CATEGORY_ICONS[item.category] ?? MoreHorizontal
                return <div className="budget-row" key={item.category}><div className="budget-topline"><div className="budget-name"><span className={`budget-icon ${item.tone}`}><Icon size={15} /></span><strong>{item.category}</strong></div><span className="budget-numbers">{money(item.spent)}{item.limit > 0 && <> <i>/</i> {money(item.limit)}</>}</span></div><div className="budget-track"><span className={item.tone} style={{ width: `${item.percent}%` }} /></div><div className="budget-caption"><span>{item.limit > 0 ? item.spent > item.limit ? `Vượt ${money(item.spent - item.limit)}` : `Còn ${money(item.limit - item.spent)}` : 'Chưa đặt hạn mức'}</span></div></div>
              }) : <div className="budget-empty"><FileText size={19} /><strong>Chưa có khoản chi nào</strong><span>Giao dịch chi đầu tiên sẽ hiện ở đây.</span></div>}</div>
              <div className="budget-actions"><button className="budget-link" onClick={() => setIsBudgetModalOpen(true)}><Settings2 size={15} />Thiết lập hạn mức</button><button className="budget-link" onClick={() => openModal('expense')}><Plus size={15} />Ghi khoản chi mới</button></div>
            </article>
          </section>
          <footer className="page-footer"><span>GHI CHÉP NHẸ NHÀNG, SỐNG THẢNH THƠI.</span><span>ĐƯỢC LÀM CHO RIÊNG BẠN <span className="footer-star">✳</span></span></footer>
        </div>
      </main>

      {dataNotice && <div className="data-notice" role="status" aria-live="polite">{dataNotice}<button className="icon-button" onClick={() => setDataNotice('')} aria-label="Đóng thông báo"><X size={15} /></button></div>}
      {isBudgetModalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setIsBudgetModalOpen(false) }}><section className="transaction-modal budget-modal" role="dialog" aria-modal="true" aria-labelledby="budget-modal-title"><header className="modal-header"><div><p className="section-index">KẾ HOẠCH CHI TIÊU</p><h2 id="budget-modal-title">Hạn mức mỗi tháng</h2></div><button className="icon-button" onClick={() => setIsBudgetModalOpen(false)} aria-label="Đóng"><X size={19} /></button></header><p className="budget-modal-copy">Để trống danh mục nếu tháng này không cần giới hạn.</p><form onSubmit={saveBudgetSettings}><div className="budget-editor-list">{CATEGORIES.expense.map((category) => <label className="budget-editor-row" key={category}><span>{category}</span><div className="budget-editor-input"><input name={category} type="number" min="0" step="1000" defaultValue={budgetLimits[category] ?? ''} placeholder="Chưa đặt" aria-label={`Hạn mức ${category}`} /><small>₫</small></div></label>)}</div><button className="submit-transaction" type="submit"><Check size={16} />Lưu hạn mức</button><p className="privacy-note"><Cloud size={13} />Tự lưu trên thiết bị và Google Drive.</p></form></section></div>}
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
                <p className="section-index">{editingTransaction ? 'CHỈNH SỬA SỔ GHI' : 'GHI CHÉP MỚI'}</p>
                <h2 id="modal-title">{editingTransaction ? 'Sửa giao dịch' : 'Thêm giao dịch'}</h2>
              </div>
              <button className="icon-button" onClick={() => {
                setIsModalOpen(false)
                setEditingTransaction(null)
              }} aria-label="Đóng"><X size={19} /></button>
            </header>
            <form key={editingTransaction?.id ?? 'new-transaction'} onSubmit={addTransaction}>
              <div className="type-switch" role="group" aria-label="Loại giao dịch">
                <button type="button" className={formType === 'expense' ? 'type-option active expense-choice' : 'type-option'} onClick={() => setFormType('expense')}><ArrowUpRight size={16} />Khoản chi</button>
                <button type="button" className={formType === 'income' ? 'type-option active income-choice' : 'type-option'} onClick={() => setFormType('income')}><ArrowDownLeft size={16} />Khoản thu</button>
              </div>
              <label className="form-field">
                <span>Số tiền</span>
                <div className="amount-input">
                  <input name="amount" type="text" inputMode="numeric" autoComplete="off" placeholder="0" value={amountInput} onChange={(event) => setAmountInput(formatAmountInput(event.target.value))} required autoFocus aria-label="Số tiền" />
                  <span>₫</span>
                </div>
              </label>
              <div className="form-two-col">
                <label className="form-field">
                  <span>Danh mục</span>
                  <select name="category" key={formType} defaultValue={getEditorCategory(editingTransaction, formType)}>
                    {CATEGORIES[formType].map((category) => <option key={category}>{category}</option>)}
                  </select>
                </label>
                <label className="form-field">
                  <span>Ngày</span>
                  <input name="date" type="date" defaultValue={editingTransaction?.date ?? today} required />
                </label>
              </div>
              {formType === 'income' && (
                <label className="form-field income-account-field">
                  <span>Nguồn thu</span>
                  <select name="incomeSource" defaultValue={getIncomeSource(editingTransaction)} required>
                    {INCOME_SOURCES.map((source) => <option key={source}>{source}</option>)}
                  </select>
                </label>
              )}
              <label className="form-field income-account-field">
                <span>{formType === 'income' ? 'Nhận vào đâu?' : 'Chi từ đâu?'}</span>
                <select name="paymentAccount" defaultValue={editingTransaction?.paymentAccount ?? 'Tiền mặt'} required>
                  <option value="Tiền mặt">Tiền mặt</option>
                  <optgroup label="Ngân hàng Việt Nam">{INCOME_ACCOUNTS.banks.map((account) => <option key={account} value={account}>{account}</option>)}</optgroup>
                  <optgroup label="Ví điện tử">{INCOME_ACCOUNTS.wallets.map((account) => <option key={account} value={account}>{account}</option>)}</optgroup>
                </select>
              </label>
              <label className="form-field">
                <span>Ghi chú <small>không bắt buộc</small></span>
                <input name="note" type="text" placeholder="Ví dụ: Lương tháng 12" defaultValue={editingTransaction?.note} maxLength={70} />
              </label>
              {formError && <p className="form-error">{formError}</p>}
              <button className="submit-transaction" type="submit">{editingTransaction ? <Check size={17} /> : <Plus size={17} />}{editingTransaction ? 'Lưu thay đổi' : 'Lưu giao dịch'}</button>
              <p className="privacy-note"><Wallet size={13} />Dữ liệu chỉ lưu trên thiết bị này.</p>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}

export default App
