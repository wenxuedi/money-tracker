import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Cloud, Coins, FileText, LayoutDashboard, LogOut, Menu, Plus, Receipt, Repeat, Search, Target, Wallet, X, type LucideIcon } from 'lucide-react'
import { accountLabel } from './accountData'
import { AdjustBalanceModal } from './AdjustBalanceModal'
import { BrandMark } from './BrandMark'
import { budgetItems } from './budget'
import { BudgetLimitsModal } from './BudgetLimitsModal'
import { CATEGORY_ICONS } from './categoryIcons'
import { PROFILE_PICTURE_KEY, readProfilePicture, setFavicon } from './favicon'
import { GoldSection } from './gold'
import { GOLD_LOCAL_PRODUCTS_KEY, GOLD_STORAGE_KEY, isGoldHolding, mergeLocalGoldProducts, readGoldHoldings, readLocalGoldProducts, type GoldHolding, type LocalGoldProduct } from './goldData'
import { mergeSnapshots, readSnapshots, useGoldPrices, useGoldValuation } from './goldPrices'
import { connectGoogleDrive, disconnectGoogleDrive, saveBackupToDrive } from './googleDrive'
import {
  accountBalancesOf, addMonths, ADJUSTMENT_CATEGORY, BUDGET_CATEGORIES, BUDGET_STORAGE_KEY, CATEGORIES, formatNumber, GOLD_ACCOUNT, INCOME_SOURCES, localDay, localMonth,
  isAdjustment, mergeById, monthYearLabel, newestFirst, readBudgetLimits, readTransactions, STORAGE_KEY, toEnglish, totalsByDay, totalsOf,
  TRANSFER_CATEGORY, type Transaction, type TransactionType,
} from './ledger'
import { MonthPicker } from './MonthPicker'
import { Overview } from './Overview'
import { QuickAdd } from './QuickAdd'
import { applyAutoRecurring, isDue, isRecurringRule, postFor, readRecurringRules, RECURRING_KEY, ruleFromTransaction, type RecurringRule } from './recurring'
import { RecurringModal } from './RecurringModal'
import { SpendingView } from './spending'
import { TransactionDays } from './TransactionList'
import { TransactionModal, type TransactionDraft } from './TransactionModal'
import './App.css'

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ''
const GOOGLE_ALLOWED_EMAIL = import.meta.env.VITE_GOOGLE_ALLOWED_EMAIL ?? ''
const RECENT_COUNT = 5

// Each tab lives in the URL hash, so a refresh or the back button keeps the page.
type Tab = 'overview' | 'transactions' | 'spending' | 'gold'
const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'transactions', label: 'Transactions', icon: Receipt },
  { id: 'spending', label: 'Spending', icon: Target },
  { id: 'gold', label: 'Gold', icon: Coins },
]
const readTab = (): Tab => {
  const hash = window.location.hash.slice(1)
  return TABS.find((tab) => tab.id === hash)?.id ?? 'overview'
}

/** Ledger as stored, with any due auto-repeats posted. Runs once when the app opens. */
const loadLedger = () => {
  const today = localDay(new Date())
  return applyAutoRecurring(readTransactions(), readRecurringRules(), today)
}

const goldPaymentId = (holding: GoldHolding) => `gold-${holding.id}`

type Filter = 'all' | TransactionType
const FILTER_LABELS: Record<Filter, string> = { all: 'All', income: 'Income', expense: 'Expenses', transfer: 'Transfers' }

function App() {
  const [initial] = useState(loadLedger)
  const [transactions, setTransactions] = useState<Transaction[]>(initial.transactions)
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>(initial.rules)
  const [budgetLimits, setBudgetLimits] = useState<Record<string, number>>(readBudgetLimits)
  const [goldHoldings, setGoldHoldings] = useState<GoldHolding[]>(readGoldHoldings)
  const [goldLocalProducts, setGoldLocalProducts] = useState<LocalGoldProduct[]>(readLocalGoldProducts)
  const [activeFilter, setActiveFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [modal, setModal] = useState<{ initial: TransactionDraft; isEdit: boolean } | null>(null)
  const [adjusting, setAdjusting] = useState<{ account: string; editingId?: string } | null>(null)
  const [isBudgetModalOpen, setIsBudgetModalOpen] = useState(false)
  const [isRecurringOpen, setIsRecurringOpen] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [dataNotice, setDataNotice] = useState(() => initial.posted.length
    ? `Added ${initial.posted.length === 1 ? 'a monthly entry' : `${initial.posted.length} monthly entries`}: ${initial.posted.map((item) => toEnglish(item.note)).join(', ')}.`
    : '')
  const [driveAccount, setDriveAccount] = useState('')
  const [driveName, setDriveName] = useState('')
  const [drivePicture, setDrivePicture] = useState(readProfilePicture)
  const [driveStatus, setDriveStatus] = useState<'disconnected' | 'connecting' | 'syncing' | 'synced' | 'error'>('disconnected')
  const autoConnectAttempted = useRef(false)
  const [currentDate] = useState(() => new Date())
  const [selectedMonth, setSelectedMonth] = useState(() => localMonth(currentDate))
  const [tab, setTab] = useState<Tab>(readTab)
  const today = localDay(currentDate)
  const currentMonth = today.slice(0, 7)
  const goldPrices = useGoldPrices()
  const goldValuation = useGoldValuation(goldHoldings, goldLocalProducts, goldPrices.quotes)

  // ---------- Persistence ----------

  useEffect(() => {
    if (drivePicture) localStorage.setItem(PROFILE_PICTURE_KEY, drivePicture)
    else localStorage.removeItem(PROFILE_PICTURE_KEY)
    setFavicon(drivePicture)
  }, [drivePicture])

  useEffect(() => {
    const syncTab = () => {
      setTab(readTab())
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', syncTab)
    return () => window.removeEventListener('hashchange', syncTab)
  }, [])

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions)) }, [transactions])
  useEffect(() => { localStorage.setItem(BUDGET_STORAGE_KEY, JSON.stringify(budgetLimits)) }, [budgetLimits])
  useEffect(() => { localStorage.setItem(GOLD_STORAGE_KEY, JSON.stringify(goldHoldings)) }, [goldHoldings])
  useEffect(() => { localStorage.setItem(GOLD_LOCAL_PRODUCTS_KEY, JSON.stringify(goldLocalProducts)) }, [goldLocalProducts])
  useEffect(() => { localStorage.setItem(RECURRING_KEY, JSON.stringify(recurringRules)) }, [recurringRules])

  useEffect(() => {
    if (!driveAccount) return
    let active = true
    const timer = window.setTimeout(() => {
      setDriveStatus('syncing')
      saveBackupToDrive({ transactions, budgetLimits, gold: goldHoldings, goldLocalProducts, recurring: recurringRules, goldSnapshots: readSnapshots() })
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
  }, [budgetLimits, driveAccount, goldHoldings, goldLocalProducts, recurringRules, transactions])

  // ---------- Derived data ----------

  const monthsWithData = useMemo(() => new Set(transactions.map((item) => item.date.slice(0, 7))), [transactions])
  const monthTransactions = useMemo(() => transactions.filter((item) => item.date.startsWith(selectedMonth)), [transactions, selectedMonth])
  const totals = useMemo(() => totalsOf(monthTransactions), [monthTransactions])

  const { accounts, cashBalance } = useMemo(() => {
    const balances = accountBalancesOf(transactions)
    balances.delete(GOLD_ACCOUNT)
    const list = [...balances.entries()]
      .map(([name, balance]) => ({ name, balance }))
      .sort((a, b) => Number(a.name === 'Cash') - Number(b.name === 'Cash') || b.balance - a.balance)
    return { accounts: list, cashBalance: list.reduce((sum, item) => sum + item.balance, 0) }
  }, [transactions])

  const goldSummary = goldHoldings.length
    ? { value: goldValuation.totals.value + (goldValuation.totals.cost - goldValuation.totals.valuedCost), cost: goldValuation.totals.cost, priced: goldValuation.totals.value > 0 }
    : null

  const expenses = useMemo(() => transactions
    .filter((item) => item.type === 'expense' && !isAdjustment(item))
    .map((item) => ({ id: item.id, date: item.date, category: toEnglish(item.category), amount: item.amount, note: toEnglish(item.note), account: toEnglish(item.paymentAccount ?? 'Cash').replace(/\s*\([^)]*\)$/, '') })), [transactions])

  const sixMonths = useMemo(() => Array.from({ length: 6 }, (_, index) => {
    const month = addMonths(selectedMonth, index - 5)
    return { month, ...totalsOf(transactions.filter((item) => item.date.startsWith(month))) }
  }), [selectedMonth, transactions])

  // Built-in categories, then your own: named budget limits and any name you've typed on an expense.
  const expenseCategories = useMemo(() => {
    const custom = new Set(Object.keys(budgetLimits))
    transactions.forEach((item) => { if (item.type === 'expense' && !isAdjustment(item)) custom.add(toEnglish(item.category)) })
    CATEGORIES.expense.forEach((category) => custom.delete(category))
    return [...BUDGET_CATEGORIES, ...[...custom].sort((a, b) => a.localeCompare(b)), 'Other']
  }, [budgetLimits, transactions])

  // Income categories and sources, including names typed in quick add ("vcb 200k tiền lời").
  const incomeLists = useMemo(() => {
    const categories = new Set<string>(CATEGORIES.income)
    const sources = new Set<string>(INCOME_SOURCES)
    transactions.forEach((item) => {
      if (item.type !== 'income' || isAdjustment(item)) return
      // Old entries stored the source as their category ("Lương"); those aren't categories of their own.
      if (!INCOME_SOURCES.includes(toEnglish(item.category))) categories.add(toEnglish(item.category))
      if (item.incomeSource) sources.add(toEnglish(item.incomeSource))
    })
    return { categories: [...categories], sources: [...sources], names: [...new Set<string>([...categories, ...sources])] }
  }, [transactions])

  const dueRules = useMemo(() => recurringRules.filter((rule) => isDue(rule, today)), [recurringRules, today])
  // Alerts always look at this month, whatever month is being browsed.
  const budgetAlerts = useMemo(() => {
    const spent = new Map<string, number>()
    expenses.filter((item) => item.date.startsWith(currentMonth)).forEach((item) => spent.set(item.category, (spent.get(item.category) ?? 0) + item.amount))
    return budgetItems(spent, budgetLimits, currentMonth, today).filter((item) => item.state !== 'ok')
  }, [budgetLimits, currentMonth, expenses, today])

  const filteredTransactions = useMemo(() => {
    const term = query.toLocaleLowerCase('en-US')
    return newestFirst(monthTransactions
      .filter((item) => activeFilter === 'all' || item.type === activeFilter)
      .filter((item) => `${item.note} ${item.category} ${item.incomeSource ?? ''} ${item.paymentAccount ?? ''} ${item.toAccount ?? ''}`.toLocaleLowerCase('en-US').includes(term)))
  }, [monthTransactions, activeFilter, query])

  const recentTransactions = useMemo(() => newestFirst(monthTransactions).slice(0, RECENT_COUNT), [monthTransactions])
  const monthDayTotals = useMemo(() => totalsByDay(monthTransactions), [monthTransactions])
  const filteredDayTotals = useMemo(() => totalsByDay(filteredTransactions), [filteredTransactions])

  const goldPayments = useMemo(() => Object.fromEntries(transactions
    .filter((item) => item.goldHoldingId)
    .map((item) => [item.goldHoldingId!, toEnglish(item.paymentAccount ?? 'Cash')])), [transactions])

  const monthLabel = monthYearLabel(selectedMonth)
  const monthShortLabel = monthYearLabel(selectedMonth, 'short')

  // ---------- Actions ----------

  const openNew = (type: TransactionType = 'expense') => setModal({ initial: { type }, isEdit: false })
  const openDraft = (draft: TransactionDraft) => setModal({ initial: draft, isEdit: false })
  const editTransaction = (transaction: Transaction) => {
    if (transaction.goldHoldingId) {
      window.location.hash = 'gold'
      return
    }
    if (isAdjustment(transaction)) {
      setAdjusting({ account: toEnglish(transaction.paymentAccount ?? 'Cash'), editingId: transaction.id })
      return
    }
    setModal({ initial: transaction, isEdit: true })
  }
  const closeModal = useCallback(() => setModal(null), [])

  const saveTransaction = (transaction: Transaction, repeat: boolean) => {
    let entry = transaction
    if (repeat) {
      const rule = ruleFromTransaction(transaction)
      entry = { ...transaction, recurringId: rule.id }
      setRecurringRules((rules) => [...rules, rule])
      setDataNotice(`“${toEnglish(entry.note)}” will repeat on day ${rule.day} of each month.`)
    }
    setTransactions((current) => current.some((item) => item.id === entry.id)
      ? current.map((item) => item.id === entry.id ? entry : item)
      : [entry, ...current])
    setModal(null)
  }

  /** Balance an account would show without the adjustment being edited. */
  const balanceWithout = (account: string) => accountBalancesOf(transactions.filter((item) => item.id !== adjusting?.editingId)).get(account) ?? 0

  const saveAdjustment = (account: string, difference: number, date: string) => {
    const entry: Transaction = {
      id: adjusting?.editingId ?? crypto.randomUUID(),
      type: difference > 0 ? 'income' : 'expense',
      category: ADJUSTMENT_CATEGORY,
      amount: Math.abs(difference),
      date,
      note: ADJUSTMENT_CATEGORY,
      paymentAccount: account,
    }
    setTransactions((current) => [entry, ...current.filter((item) => item.id !== entry.id)])
    setAdjusting(null)
    setDataNotice(`${accountLabel(account)} balance updated (${difference > 0 ? '+' : '−'}${formatNumber(Math.abs(difference))} VND).`)
  }

  const quickAdd = (transaction: Transaction) => {
    setTransactions((current) => [transaction, ...current])
    setDataNotice(`Added “${toEnglish(transaction.note)}”.`)
  }

  const deleteTransaction = (transaction: Transaction) => {
    const message = transaction.goldHoldingId
      ? `Delete the payment for “${transaction.note}”? The gold stays in your holdings.`
      : `Delete “${transaction.note}” from the ledger?`
    if (!window.confirm(message)) return
    setTransactions((current) => current.filter((item) => item.id !== transaction.id))
    setDataNotice('Transaction deleted. Changes will save automatically.')
  }

  const postRule = (rule: RecurringRule) => {
    const entry = postFor(rule, currentMonth)
    setTransactions((current) => current.some((item) => item.id === entry.id) ? current : [entry, ...current])
    setRecurringRules((rules) => rules.map((item) => item.id === rule.id ? { ...item, lastPosted: currentMonth } : item))
    setDataNotice(`Added “${toEnglish(rule.note)}”.`)
  }
  const skipRule = (rule: RecurringRule) => {
    setRecurringRules((rules) => rules.map((item) => item.id === rule.id ? { ...item, lastPosted: currentMonth } : item))
  }

  /** Gold bought with money from an account is a transfer into the gold pseudo-account, not spending. */
  const recordGoldPayment = (holding: GoldHolding, account: string | null) => {
    setTransactions((current) => {
      const rest = current.filter((item) => item.goldHoldingId !== holding.id)
      if (!account) return rest
      const existing = current.find((item) => item.goldHoldingId === holding.id)
      return [{
        id: existing?.id ?? goldPaymentId(holding),
        type: 'transfer',
        category: TRANSFER_CATEGORY,
        amount: Math.round(holding.quantity * holding.price),
        date: holding.date,
        note: `Gold · ${holding.productName}`,
        paymentAccount: account,
        toAccount: GOLD_ACCOUNT,
        goldHoldingId: holding.id,
      }, ...rest]
    })
  }

  const applyRemote = (remote: Awaited<ReturnType<typeof connectGoogleDrive>>) => {
    setTransactions((current) => mergeById(remote.transactions, current))
    setBudgetLimits((current) => Object.keys(current).length ? current : remote.budgetLimits)
    setGoldHoldings((current) => mergeById(remote.gold.filter(isGoldHolding), current))
    setGoldLocalProducts((current) => mergeLocalGoldProducts(remote.goldLocalProducts, current))
    setRecurringRules((current) => mergeById(remote.recurring.filter(isRecurringRule), current))
    mergeSnapshots(remote.goldSnapshots)
    setDriveAccount(remote.email)
    setDriveName(remote.name)
    setDrivePicture(remote.picture)
    setDriveStatus('syncing')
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
      applyRemote(remote)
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
        applyRemote(remote)
        setDataNotice((notice) => notice.startsWith('Added') ? notice : '')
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

  const saveRecurring = (rules: RecurringRule[]) => {
    setRecurringRules(rules)
    setIsRecurringOpen(false)
    setDataNotice('Monthly repeats saved.')
  }

  // ---------- Sign-in gate ----------

  if ((GOOGLE_CLIENT_ID || GOOGLE_ALLOWED_EMAIL) && !driveAccount) {
    return (
      <main className="auth-gate">
        <section className="auth-card">
          <div className="brand"><BrandMark picture={drivePicture} />Money Tracker</div>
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

  // ---------- Layout ----------

  const hour = currentDate.getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const firstName = driveName && driveName !== 'Google Account' ? driveName.split(' ').slice(-1)[0] : ''
  const syncLabel = driveAccount
    ? driveStatus === 'syncing' ? 'Saving…' : driveStatus === 'synced' ? 'Synced' : driveStatus === 'error' ? 'Sync error' : 'Connecting…'
    : GOOGLE_CLIENT_ID && GOOGLE_ALLOWED_EMAIL ? 'Drive disconnected' : 'Saved on this device'

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNavOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-top">
          <a className="brand" href="#overview" onClick={() => setMobileNavOpen(false)} aria-label="Money Tracker overview"><BrandMark picture={drivePicture} />Money Tracker</a>
          <nav className="side-nav" aria-label="Primary navigation">
            {TABS.map(({ id, label, icon: Icon }) => (
              <a key={id} className={`nav-link ${tab === id ? 'active' : ''}`} href={`#${id}`} aria-current={tab === id ? 'page' : undefined} onClick={() => setMobileNavOpen(false)}><Icon size={16} />{label}</a>
            ))}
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

      <main className="main-area">
        <header className="page-header">
          <button className="icon-button mobile-menu" onClick={() => setMobileNavOpen((open) => !open)} aria-label="Open menu"><Menu size={20} /></button>
          <div className="page-title">
            <span className="muted-small">{new Intl.DateTimeFormat('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(currentDate)}</span>
            <h1>{tab === 'overview' ? `${greeting}${firstName ? `, ${firstName}` : ''}` : TABS.find((item) => item.id === tab)?.label}</h1>
          </div>
          {tab !== 'gold' && (
            <div className="header-actions">
              <MonthPicker value={selectedMonth} onChange={setSelectedMonth} currentMonth={currentMonth} monthsWithData={monthsWithData} longLabel={monthLabel} shortLabel={monthShortLabel} />
              <button className="button button-primary" onClick={() => openNew()}><Plus size={16} strokeWidth={2.4} /><span className="label-long">Add transaction</span><span className="label-short">Add</span></button>
            </div>
          )}
        </header>

        {tab === 'overview' && (
          <Overview
            today={today}
            monthLabel={monthLabel}
            cashBalance={cashBalance}
            gold={goldSummary}
            totals={totals}
            accounts={accounts}
            dueRules={dueRules}
            budgetAlerts={budgetAlerts}
            recent={recentTransactions}
            recentTotals={monthDayTotals}
            monthCount={monthTransactions.length}
            expenseCategories={expenseCategories}
            incomeNames={incomeLists.names}
            onQuickAdd={quickAdd}
            onOpenDraft={openDraft}
            onAddMoney={() => openNew('income')}
            onAdjust={(account) => setAdjusting({ account })}
            onPostRule={postRule}
            onSkipRule={skipRule}
            onManageRecurring={() => setIsRecurringOpen(true)}
            onEdit={editTransaction}
            onDelete={deleteTransaction}
          />
        )}

        {tab === 'gold' && (
          <GoldSection
            holdings={goldHoldings}
            onChange={setGoldHoldings}
            localProducts={goldLocalProducts}
            onLocalProductsChange={setGoldLocalProducts}
            today={today}
            prices={goldPrices}
            payments={goldPayments}
            onPayment={recordGoldPayment}
          />
        )}

        {tab === 'spending' && (
          <SpendingView
            expenses={expenses}
            month={selectedMonth}
            today={today}
            limits={budgetLimits}
            icons={CATEGORY_ICONS}
            months={sixMonths}
            onSelectMonth={setSelectedMonth}
            onEditLimits={() => setIsBudgetModalOpen(true)}
            onAddExpense={() => openNew('expense')}
            onEditExpense={(id) => { const transaction = transactions.find((item) => item.id === id); if (transaction) editTransaction(transaction) }}
          />
        )}

        {tab === 'transactions' && <>
          <QuickAdd today={today} expenseCategories={expenseCategories} incomeNames={incomeLists.names} onAdd={quickAdd} onOpenDetails={openDraft} />
          <section className="section" aria-labelledby="transactions-title">
            <div className="section-heading transactions-heading">
              <div>
                <h2 id="transactions-title">{monthLabel}</h2>
                <p>{filteredTransactions.length} {filteredTransactions.length === 1 ? 'entry' : 'entries'} · <button className="link-button inline-link" onClick={() => setIsRecurringOpen(true)}><Repeat size={12} />Monthly repeats ({recurringRules.length})</button></p>
              </div>
              <div className="transaction-tools">
                <div className="segmented" role="tablist" aria-label="Filter transactions">
                  {(['all', 'income', 'expense', 'transfer'] as const).map((filter) => <button key={filter} role="tab" aria-selected={activeFilter === filter} className={activeFilter === filter ? 'selected' : ''} onClick={() => setActiveFilter(filter)}>{FILTER_LABELS[filter]}</button>)}
                </div>
                <label className="search-box"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search transactions" aria-label="Search transactions" /></label>
              </div>
            </div>
            <div className="transaction-list">
              <TransactionDays list={filteredTransactions} totals={filteredDayTotals} today={today} onEdit={editTransaction} onDelete={deleteTransaction} />
              {filteredTransactions.length === 0 && <div className="empty-state"><FileText size={18} />{transactions.length ? <><strong>No entries found</strong><span>Try changing your filters or search.</span></> : <><strong>No transactions yet</strong><span>Add your first income or expense to get started.</span></>}</div>}
            </div>
          </section>
        </>}
      </main>

      <nav className="tab-bar" aria-label="Sections">
        {TABS.map(({ id, label, icon: Icon }) => (
          <a key={id} className={tab === id ? 'active' : ''} href={`#${id}`} aria-current={tab === id ? 'page' : undefined}><Icon size={20} /><span>{label}</span></a>
        ))}
      </nav>

      {dataNotice && <div className="toast" role="status" aria-live="polite">{dataNotice}<button className="icon-button" onClick={() => setDataNotice('')} aria-label="Close notification"><X size={15} /></button></div>}

      {adjusting && <AdjustBalanceModal account={adjusting.account} today={today} balanceOf={balanceWithout} onSave={saveAdjustment} onClose={() => setAdjusting(null)} />}
      {isBudgetModalOpen && <BudgetLimitsModal limits={budgetLimits} onSave={saveBudgetSettings} onClose={() => setIsBudgetModalOpen(false)} />}
      {isRecurringOpen && <RecurringModal rules={recurringRules} onSave={saveRecurring} onClose={() => setIsRecurringOpen(false)} />}
      {modal && (
        <TransactionModal
          key={modal.initial.id ?? 'new'}
          initial={modal.initial}
          isEdit={modal.isEdit}
          today={today}
          expenseCategories={expenseCategories}
          incomeCategories={incomeLists.categories}
          incomeSources={incomeLists.sources}
          onSave={saveTransaction}
          onClose={closeModal}
          onManageRecurring={() => { setModal(null); setIsRecurringOpen(true) }}
        />
      )}
    </div>
  )
}

export default App
