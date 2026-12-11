import { ArrowDown, ArrowLeftRight, Coins, MoreHorizontal, Pencil, Repeat, SlidersHorizontal, Trash2 } from 'lucide-react'
import { AccountLogo } from './accounts'
import { accountLabel } from './accountData'
import { CATEGORY_ICONS } from './categoryIcons'
import { dayHeading, GOLD_ACCOUNT, getIncomeSource, isAdjustment, groupByDay, money, toEnglish, type DayTotals, type Transaction } from './ledger'

// Older entries had their note auto-filled with a Vietnamese category or source ("Khác", "Ăn uống"),
// so show it in English, and don't repeat the title underneath it.
const subtitle = (transaction: Transaction) => {
  if (transaction.type === 'transfer') {
    const from = accountLabel(toEnglish(transaction.paymentAccount ?? 'Cash'))
    return transaction.toAccount === GOLD_ACCOUNT ? `Gold purchase · from ${from}` : `${from} → ${accountLabel(toEnglish(transaction.toAccount ?? 'Cash'))}`
  }
  if (isAdjustment(transaction)) return 'Not counted as income or spending'
  const detail = transaction.type === 'income' ? getIncomeSource(transaction) : 'Expense'
  return detail === toEnglish(transaction.note) ? (transaction.type === 'income' ? 'Income' : 'Expense') : detail
}

const iconFor = (transaction: Transaction) => {
  if (isAdjustment(transaction)) return SlidersHorizontal
  if (transaction.type === 'income') return ArrowDown
  if (transaction.type === 'transfer') return transaction.toAccount === GOLD_ACCOUNT ? Coins : ArrowLeftRight
  return CATEGORY_ICONS[toEnglish(transaction.category)] ?? MoreHorizontal
}

/** Entries grouped under "Today", "Yesterday", … with each day's spending and income. */
export function TransactionDays({ list, totals, today, onEdit, onDelete }: {
  list: Transaction[]
  totals: DayTotals
  today: string
  onEdit: (transaction: Transaction) => void
  onDelete: (transaction: Transaction) => void
}) {
  return groupByDay(list).map(({ day, items }) => {
    const heading = dayHeading(day, today)
    const total = totals.get(day) ?? { income: 0, expense: 0 }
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
          const Icon = iconFor(transaction)
          const account = toEnglish(transaction.paymentAccount ?? 'Cash')
          const to = toEnglish(transaction.toAccount ?? 'Cash')
          const isTransfer = transaction.type === 'transfer'
          const isGold = !!transaction.goldHoldingId
          return (
            <div className="transaction-row" key={transaction.id}>
              <div className={`transaction-icon ${isGold ? 'gold' : transaction.type}`}><Icon size={16} /></div>
              <div className="transaction-main">
                <strong>{toEnglish(transaction.note)}{transaction.recurringId && <Repeat size={12} className="repeat-mark" aria-label="Monthly repeat" />}</strong>
                <span>{subtitle(transaction)}</span>
              </div>
              <span className="transaction-category">{isTransfer ? (isGold ? 'Gold' : 'Transfer') : toEnglish(transaction.category)}</span>
              {isTransfer ? (
                <span className="transaction-account transfer-accounts" title={`${accountLabel(account)} → ${accountLabel(to)}`}>
                  <AccountLogo name={account} size="small" />
                  <span aria-hidden="true">→</span>
                  <AccountLogo name={to} size="small" />
                  <span className="visually-hidden">{accountLabel(account)} to {accountLabel(to)}</span>
                </span>
              ) : (
                <span className="transaction-account"><AccountLogo name={account} size="small" /><span className="account-text">{accountLabel(account)}</span></span>
              )}
              <span className={`transaction-amount ${transaction.type}`}>{transaction.type === 'income' ? '+' : transaction.type === 'expense' ? '−' : ''}{money(transaction.amount)}</span>
              <div className="transaction-actions">
                {isGold
                  ? <a className="icon-button" href="#gold" aria-label={`Edit ${transaction.note} in Gold`} title="Edit in Gold"><Pencil size={14} /></a>
                  : <button className="icon-button" onClick={() => onEdit(transaction)} aria-label={`Edit ${transaction.note}`} title="Edit transaction"><Pencil size={14} /></button>}
                <button className="icon-button danger" onClick={() => onDelete(transaction)} aria-label={`Delete ${transaction.note}`} title="Delete transaction"><Trash2 size={14} /></button>
              </div>
            </div>
          )
        })}
      </div>
    )
  })
}
