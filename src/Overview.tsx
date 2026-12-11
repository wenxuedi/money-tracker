import { AlertTriangle, ArrowUpRight, Check, ChevronRight, FileText, Plus, Repeat, SlidersHorizontal, Wallet } from 'lucide-react'
import { AccountLogo } from './accounts'
import { accountKind, accountLabel } from './accountData'
import type { BudgetItem } from './budget'
import { atNoon, formatNumber, GOLD_ACCOUNT, money, toEnglish, type DayTotals, type Transaction } from './ledger'
import { QuickAdd } from './QuickAdd'
import { dueDate, type RecurringRule } from './recurring'
import { TransactionDays } from './TransactionList'
import type { TransactionDraft } from './TransactionModal'

const shortDate = (day: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(atNoon(day))

export type GoldSummary = { value: number; cost: number; priced: boolean } | null

export function Overview(props: {
  today: string
  monthLabel: string
  cashBalance: number
  gold: GoldSummary
  totals: { income: number; expense: number }
  accounts: { name: string; balance: number }[]
  dueRules: RecurringRule[]
  budgetAlerts: BudgetItem[]
  recent: Transaction[]
  recentTotals: DayTotals
  monthCount: number
  expenseCategories: string[]
  incomeNames: string[]
  onQuickAdd: (transaction: Transaction) => void
  onOpenDraft: (draft: TransactionDraft) => void
  onAddMoney: () => void
  onAdjust: (account: string) => void
  onPostRule: (rule: RecurringRule) => void
  onSkipRule: (rule: RecurringRule) => void
  onManageRecurring: () => void
  onEdit: (transaction: Transaction) => void
  onDelete: (transaction: Transaction) => void
}) {
  const { today, monthLabel, cashBalance, gold, totals, accounts, dueRules, budgetAlerts, recent } = props
  const goldWorth = gold ? (gold.priced ? gold.value : gold.cost) : 0
  const netWorth = cashBalance + goldWorth
  const saved = Math.max(0, totals.income - totals.expense)
  const savedShare = totals.income ? Math.round((saved / totals.income) * 100) : 0
  const goldProfit = gold?.priced ? gold.value - gold.cost : 0

  return (
    <>
      <QuickAdd today={today} expenseCategories={props.expenseCategories} incomeNames={props.incomeNames} onAdd={props.onQuickAdd} onOpenDetails={props.onOpenDraft} />

      <section className="hero" aria-label="Financial overview">
        <div className="hero-balance">
          <span className="eyebrow">Net worth</span>
          <div className="balance-amount"><span className={netWorth < 0 ? 'negative' : ''}>{netWorth < 0 ? '−' : ''}{formatNumber(Math.abs(netWorth))}</span><small>VND</small></div>
          {gold
            ? <span className="hero-note muted">Accounts {formatNumber(cashBalance)} · Gold {formatNumber(goldWorth)} VND{gold.priced ? '' : ' (at cost)'}</span>
            : null}
          {totals.income > 0
            ? <span className="hero-note"><ArrowUpRight size={14} strokeWidth={2.4} />{formatNumber(saved)} VND saved this month · {savedShare}% of income</span>
            : <span className="hero-note muted">No income recorded for {monthLabel} yet</span>}
        </div>
        <div className="hero-totals">
          <div><span className="legend"><i className="legend-income" />Income</span><strong>{formatNumber(totals.income)} <small>VND</small></strong></div>
          <div><span className="legend"><i className="legend-expense" />Expenses</span><strong>{formatNumber(totals.expense)} <small>VND</small></strong></div>
        </div>
      </section>

      {(dueRules.length > 0 || budgetAlerts.length > 0) && (
        <section className="section" aria-labelledby="attention-title">
          <div className="section-heading">
            <div><h2 id="attention-title">Needs attention</h2><p>Monthly entries that are due and budgets running ahead of the month</p></div>
            {dueRules.length > 0 && <button className="link-button" onClick={props.onManageRecurring}><Repeat size={14} />Manage repeats</button>}
          </div>
          <ul className="attention-list">
            {dueRules.map((rule) => (
              <li key={rule.id}>
                <span className={`transaction-icon ${rule.type}`}><Repeat size={16} /></span>
                <div className="attention-main">
                  <strong>{toEnglish(rule.note)} · {money(rule.amount)}</strong>
                  <span>Due {shortDate(dueDate(rule, today.slice(0, 7)))} · {rule.type === 'income' ? 'into' : 'from'} {accountLabel(toEnglish(rule.paymentAccount ?? 'Cash'))}{rule.type === 'transfer' ? ` → ${accountLabel(toEnglish(rule.toAccount ?? 'Cash'))}` : ''}</span>
                </div>
                <div className="attention-actions">
                  <button className="button button-secondary" onClick={() => props.onSkipRule(rule)}>Skip</button>
                  <button className="button button-primary" onClick={() => props.onPostRule(rule)}><Check size={15} />Add</button>
                </div>
              </li>
            ))}
            {budgetAlerts.map((item) => (
              <li key={item.name} className={item.state}>
                <span className={`attention-icon ${item.state}`}><AlertTriangle size={16} /></span>
                <div className="attention-main">
                  <strong>{item.state === 'over' ? `${item.name} is over budget` : `${item.name} may go over budget`}</strong>
                  <span>{formatNumber(item.spent)} of {formatNumber(item.limit)} VND{item.state === 'over' ? ` · over by ${formatNumber(item.spent - item.limit)}` : ` · at this pace about ${formatNumber(Math.round(item.projected / 1000) * 1000)} by month end`}</span>
                </div>
                <a className="link-button" href="#spending">Budgets<ChevronRight size={15} /></a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="section" aria-labelledby="accounts-title">
        <div className="section-heading">
          <div><h2 id="accounts-title">Accounts</h2><p>Remaining balance in each bank, wallet and cash</p></div>
          <div className="section-actions">
            <button className="link-button" onClick={() => props.onAdjust(accounts[0]?.name ?? 'Cash')}><SlidersHorizontal size={14} />Adjust balance</button>
            <button className="link-button" onClick={props.onAddMoney}><Plus size={14} strokeWidth={2.6} />Add money</button>
          </div>
        </div>
        {accounts.length || gold ? (
          <div className="account-grid">
            {accounts.map((account) => (
              <article className="account-tile" key={account.name}>
                <div className="account-tile-head">
                  <AccountLogo name={account.name} /><div><strong>{accountLabel(account.name)}</strong><span>{accountKind(account.name)}</span></div>
                  <button className="icon-button account-adjust" onClick={() => props.onAdjust(account.name)} aria-label={`Adjust ${accountLabel(account.name)} balance`} title="Adjust balance"><SlidersHorizontal size={14} /></button>
                </div>
                <div className={`account-amount ${account.balance < 0 ? 'negative' : ''}`}>{account.balance < 0 ? '−' : ''}{formatNumber(Math.abs(account.balance))} <small>VND</small></div>
              </article>
            ))}
            {gold && (
              <a className="account-tile account-tile-link" href="#gold">
                <div className="account-tile-head"><AccountLogo name={GOLD_ACCOUNT} /><div><strong>Gold</strong><span>{gold.priced ? <span className={goldProfit > 0 ? 'positive' : goldProfit < 0 ? 'negative' : ''}>{goldProfit >= 0 ? '+' : '−'}{formatNumber(Math.abs(goldProfit))} vs. paid</span> : 'At cost'}</span></div></div>
                <div className="account-amount">{formatNumber(goldWorth)} <small>VND</small></div>
              </a>
            )}
          </div>
        ) : <div className="empty-state"><Wallet size={18} /><strong>No accounts yet</strong><span>Add a transaction to see each account's balance here.</span></div>}
      </section>

      <section className="section" aria-labelledby="recent-title">
        <div className="section-heading">
          <div><h2 id="recent-title">Recent transactions</h2><p>Latest entries in {monthLabel}</p></div>
          {props.monthCount > 0 && <a className="link-button" href="#transactions">View all ({props.monthCount})<ChevronRight size={15} /></a>}
        </div>
        <div className="transaction-list">
          <TransactionDays list={recent} totals={props.recentTotals} today={today} onEdit={props.onEdit} onDelete={props.onDelete} />
          {recent.length === 0 && <div className="empty-state"><FileText size={18} /><strong>No transactions in {monthLabel}</strong><span>Add your first income or expense to get started.</span></div>}
        </div>
      </section>
    </>
  )
}
