// Ledger data: transaction shape, storage, labels and the sums every screen shares.

export type TransactionType = 'income' | 'expense' | 'transfer'

export type Transaction = {
  id: string
  type: TransactionType
  category: string
  amount: number
  date: string
  note: string
  incomeSource?: string
  /** Account the money comes from (expense, transfer) or lands in (income). */
  paymentAccount?: string
  /** Transfers only: the account the money moves to. */
  toAccount?: string
  /** Set when the entry was posted from a monthly recurring rule. */
  recurringId?: string
  /** Set when the entry pays for a gold purchase. */
  goldHoldingId?: string
}

export const STORAGE_KEY = 'giay-bac-transactions-v1'
export const BUDGET_STORAGE_KEY = 'money-tracker-budget-limits-v1'

/** Pseudo-account that gold purchases move money into; gold is valued from live prices instead. */
export const GOLD_ACCOUNT = 'Gold'
export const TRANSFER_CATEGORY = 'Transfer'
/** Corrects an account to its real balance; moves the balance but is not income or spending. */
export const ADJUSTMENT_CATEGORY = 'Balance adjustment'
export const isAdjustment = (transaction: Transaction) => transaction.type !== 'transfer' && transaction.category === ADJUSTMENT_CATEGORY

export const CATEGORIES: Record<'income' | 'expense', string[]> = {
  income: ['Income', 'Refund', 'Sales', 'Other'],
  expense: ['Food & Drink', 'Housing', 'Transport', 'Shopping', 'Health', 'Bills', 'Other'],
}
export const INCOME_SOURCES = ['Salary', 'Freelance', 'Business', 'Investment', 'Gift', 'Refund', 'Sales', 'Other']
const LEGACY_INCOME_SOURCES = ['Lương', 'Làm thêm', 'Đầu tư', 'Quà tặng', 'Khác']
const LEGACY_TO_INCOME_SOURCE: Record<string, string> = {
  'Lương': 'Salary', 'Làm thêm': 'Freelance', 'Kinh doanh': 'Business', 'Đầu tư': 'Investment',
  'Quà tặng': 'Gift', 'Hoàn tiền': 'Refund', 'Bán hàng': 'Sales', 'Khác': 'Other',
}
const LEGACY_LABELS: Record<string, string> = {
  ...LEGACY_TO_INCOME_SOURCE,
  'Ăn uống': 'Food & Drink', 'Nhà cửa': 'Housing', 'Di chuyển': 'Transport', 'Mua sắm': 'Shopping',
  'Sức khỏe': 'Health', 'Hóa đơn': 'Bills', 'Thu nhập': 'Income', 'Tiền mặt': 'Cash',
}
export const toEnglish = (value: string) => LEGACY_LABELS[value] ?? value

// Built-in categories that can carry a monthly limit. "Other" is left out: users add
// their own named limits instead, and each one becomes an expense category.
export const BUDGET_CATEGORIES = CATEGORIES.expense.filter((category) => category !== 'Other')

// ---------- Validation & storage ----------

const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
const optionalString = (value: unknown) => value === undefined || typeof value === 'string'

export const isTransaction = (value: unknown): value is Transaction => {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<Transaction>
  return typeof item.id === 'string'
    && (item.type === 'income' || item.type === 'expense' || (item.type === 'transfer' && typeof item.toAccount === 'string'))
    && typeof item.category === 'string'
    && typeof item.amount === 'number'
    && Number.isFinite(item.amount)
    && item.amount > 0
    && isDay(item.date)
    && typeof item.note === 'string'
    && optionalString(item.incomeSource)
    && optionalString(item.paymentAccount)
    && optionalString(item.toAccount)
    && optionalString(item.recurringId)
    && optionalString(item.goldHoldingId)
}

export const readTransactions = (): Transaction[] => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isTransaction).filter((item) => !item.id.startsWith('seed-'))
  } catch {
    return []
  }
}

export const cleanBudgetLimits = (value: unknown): Record<string, number> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(Object.entries(value)
    .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0))
}

export const readBudgetLimits = (): Record<string, number> => {
  try {
    return cleanBudgetLimits(JSON.parse(localStorage.getItem(BUDGET_STORAGE_KEY) ?? '{}'))
  } catch {
    return {}
  }
}

/** Entries from Drive and from this device, matched by id (this device wins). */
export const mergeById = <T extends { id: string }>(remote: T[], local: T[]) =>
  [...new Map([...remote, ...local].map((item) => [item.id, item])).values()]

// ---------- Formatting ----------

export const formatNumber = (amount: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(amount)
export const money = (amount: number) => `${formatNumber(amount)} VND`
export const formatAmountInput = (value: string) => {
  const digits = value.replace(/\D/g, '')
  return digits ? formatNumber(Number(digits)) : ''
}
export const parseAmount = (value: FormDataEntryValue | string | null) => Number(String(value ?? '').replace(/\D/g, ''))

/** Axis and label style: 0 / 500k / 1.5m. */
export const compactMoney = (amount: number) => {
  const sign = amount < 0 ? '−' : ''
  const value = Math.abs(amount)
  if (value === 0) return '0'
  if (value >= 1_000_000_000) return `${sign}${(value / 1_000_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}b`
  if (value >= 1_000_000) return `${sign}${(value / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}m`
  if (value >= 1_000) return `${sign}${(value / 1_000).toLocaleString('en-US', { maximumFractionDigits: 0 })}k`
  return `${sign}${formatNumber(value)}`
}

// ---------- Dates ----------

/** YYYY-MM-DD in the device's time zone (toISOString would give the UTC date). */
export const localDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
export const localMonth = (date: Date) => localDay(date).slice(0, 7)
export const atNoon = (day: string) => new Date(`${day}T12:00:00`)
export const addDays = (day: string, count: number) => {
  const date = atNoon(day)
  date.setDate(date.getDate() + count)
  return localDay(date)
}
export const addMonths = (month: string, count: number) => {
  const [year, value] = month.split('-').map(Number)
  return localMonth(new Date(year, value - 1 + count, 1, 12))
}
export const daysInMonth = (month: string) => {
  const [year, value] = month.split('-').map(Number)
  return new Date(year, value, 0).getDate()
}
export const monthName = (month: string, style: 'long' | 'short' = 'long') => new Intl.DateTimeFormat('en-US', { month: style }).format(atNoon(`${month}-01`))
export const monthYearLabel = (month: string, style: 'long' | 'short' = 'long') => new Intl.DateTimeFormat('en-US', { month: style, year: 'numeric' }).format(atNoon(`${month}-01`))

/** Heading for a day in the transaction list: "Today", "Yesterday", a weekday within the last week, plus the date. */
export const dayHeading = (day: string, today: string) => {
  const date = atNoon(day)
  const diff = Math.round((atNoon(today).getTime() - date.getTime()) / 86400000)
  const sameYear = day.slice(0, 4) === today.slice(0, 4)
  const full = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) }).format(date)
  const relative = diff === 0 ? 'Today'
    : diff === 1 ? 'Yesterday'
      : diff === -1 ? 'Tomorrow'
        : diff > 1 && diff < 7 ? new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(date)
          : ''
  return { relative, full: relative && diff > 1 ? full.replace(/^\w+, /, '') : full }
}

// ---------- Labels ----------

export const getIncomeSource = (transaction: Transaction | null) => {
  if (!transaction || transaction.type !== 'income') return 'Salary'
  if (transaction.incomeSource) return LEGACY_TO_INCOME_SOURCE[transaction.incomeSource] ?? transaction.incomeSource
  if (LEGACY_INCOME_SOURCES.includes(transaction.category) && transaction.category !== 'Khác') {
    return LEGACY_TO_INCOME_SOURCE[transaction.category] ?? 'Salary'
  }
  if (INCOME_SOURCES.includes(transaction.note)) return transaction.note
  if (LEGACY_TO_INCOME_SOURCE[transaction.note]) return LEGACY_TO_INCOME_SOURCE[transaction.note]
  return 'Salary'
}

export const getEditorCategory = (transaction: Partial<Transaction> | null, type: 'income' | 'expense', options: string[] = CATEGORIES[type]) => {
  if (!transaction?.category) return options[0]
  if (transaction.type === 'income' && LEGACY_INCOME_SOURCES.includes(transaction.category) && transaction.category !== 'Khác') {
    return 'Income'
  }
  const category = toEnglish(transaction.category)
  return options.includes(category) ? category : options[0]
}

// ---------- Sums ----------

export type DayTotals = Map<string, { income: number; expense: number }>

/** Income and spending only; transfers and balance adjustments are not either. */
export const totalsOf = (list: Transaction[]) => list.reduce((sum, item) => {
  if (item.type !== 'transfer' && !isAdjustment(item)) sum[item.type] += item.amount
  return sum
}, { income: 0, expense: 0 })

export const groupByDay = (list: Transaction[]) => list.reduce<{ day: string; items: Transaction[] }[]>((days, transaction) => {
  const last = days[days.length - 1]
  if (last?.day === transaction.date) last.items.push(transaction)
  else days.push({ day: transaction.date, items: [transaction] })
  return days
}, [])

export const totalsByDay = (list: Transaction[]): DayTotals => list.reduce((totals, transaction) => {
  if (transaction.type === 'transfer' || isAdjustment(transaction)) return totals
  const total = totals.get(transaction.date) ?? { income: 0, expense: 0 }
  total[transaction.type] += transaction.amount
  return totals.set(transaction.date, total)
}, new Map<string, { income: number; expense: number }>())

/** Balance of every account the entries touch, the gold pseudo-account included. */
export const accountBalancesOf = (list: Transaction[]) => {
  const balances = new Map<string, number>()
  const add = (account: string, amount: number) => balances.set(account, (balances.get(account) ?? 0) + amount)
  list.forEach((transaction) => {
    const from = toEnglish(transaction.paymentAccount ?? 'Cash')
    if (transaction.type === 'income') add(from, transaction.amount)
    else if (transaction.type === 'expense') add(from, -transaction.amount)
    else {
      add(from, -transaction.amount)
      add(toEnglish(transaction.toAccount ?? 'Cash'), transaction.amount)
    }
  })
  return balances
}

export const newestFirst = (list: Transaction[]) => [...list].sort((a, b) => b.date.localeCompare(a.date))
