// Monthly recurring entries (rent, salary, bills).
// A rule is due once its day of the month has come and it has not been posted or skipped this month.
// Auto rules post themselves when the app opens; the others wait on the Overview for Add / Skip.

import { daysInMonth, type Transaction, type TransactionType } from './ledger'

export type RecurringRule = {
  id: string
  type: TransactionType
  category: string
  amount: number
  note: string
  incomeSource?: string
  paymentAccount?: string
  toAccount?: string
  /** Day of the month, 1–31; short months use their last day. */
  day: number
  /** Post without asking when due. */
  auto: boolean
  /** Last month (YYYY-MM) this rule was posted or skipped. */
  lastPosted: string
}

export const RECURRING_KEY = 'money-tracker-recurring-v1'

export const isRecurringRule = (value: unknown): value is RecurringRule => {
  if (!value || typeof value !== 'object') return false
  const rule = value as Partial<RecurringRule>
  return typeof rule.id === 'string'
    && (rule.type === 'income' || rule.type === 'expense' || rule.type === 'transfer')
    && typeof rule.category === 'string'
    && typeof rule.amount === 'number' && rule.amount > 0
    && typeof rule.note === 'string'
    && typeof rule.day === 'number' && rule.day >= 1 && rule.day <= 31
    && typeof rule.auto === 'boolean'
    && typeof rule.lastPosted === 'string' && /^\d{4}-\d{2}$/.test(rule.lastPosted)
}

export const readRecurringRules = (): RecurringRule[] => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RECURRING_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter(isRecurringRule) : []
  } catch {
    return []
  }
}

export const dueDate = (rule: RecurringRule, month: string) => `${month}-${String(Math.min(rule.day, daysInMonth(month))).padStart(2, '0')}`

export const isDue = (rule: RecurringRule, today: string) => {
  const month = today.slice(0, 7)
  return rule.lastPosted < month && today >= dueDate(rule, month)
}

/** The entry a rule posts for a month. Its id is fixed, so two devices never post it twice. */
export const postFor = (rule: RecurringRule, month: string): Transaction => ({
  id: `rec-${rule.id}-${month}`,
  type: rule.type,
  category: rule.category,
  amount: rule.amount,
  date: dueDate(rule, month),
  note: rule.note,
  incomeSource: rule.incomeSource,
  paymentAccount: rule.paymentAccount,
  toAccount: rule.toAccount,
  recurringId: rule.id,
})

export const ruleFromTransaction = (transaction: Transaction): RecurringRule => ({
  id: crypto.randomUUID(),
  type: transaction.type,
  category: transaction.category,
  amount: transaction.amount,
  note: transaction.note,
  incomeSource: transaction.incomeSource,
  paymentAccount: transaction.paymentAccount,
  toAccount: transaction.toAccount,
  day: Number(transaction.date.slice(8, 10)),
  auto: false,
  lastPosted: transaction.date.slice(0, 7),
})

/** Post every due auto rule for this month. Run once when the app opens. */
export const applyAutoRecurring = (transactions: Transaction[], rules: RecurringRule[], today: string) => {
  const month = today.slice(0, 7)
  const ids = new Set(transactions.map((item) => item.id))
  const posted: Transaction[] = []
  const nextRules = rules.map((rule) => {
    if (!rule.auto || !isDue(rule, today)) return rule
    const entry = postFor(rule, month)
    if (!ids.has(entry.id)) posted.push(entry)
    return { ...rule, lastPosted: month }
  })
  return { transactions: posted.length ? [...posted, ...transactions] : transactions, rules: nextRules, posted }
}
