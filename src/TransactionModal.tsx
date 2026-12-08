import { useState } from 'react'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Check, Plus, Repeat, X } from 'lucide-react'
import { AccountPicker } from './accounts'
import { CategoryInput } from './CategoryInput'
import { plain } from './quickParse'
import { formatAmountInput, getEditorCategory, getIncomeSource, INCOME_SOURCES, toEnglish, TRANSFER_CATEGORY, type Transaction, type TransactionType } from './ledger'
import { useEscape } from './useEscape'

export type TransactionDraft = Partial<Transaction> & { type: TransactionType }

export function TransactionModal({ initial, isEdit, today, expenseCategories, incomeCategories, incomeSources, onSave, onClose, onManageRecurring }: {
  initial: TransactionDraft
  isEdit: boolean
  today: string
  expenseCategories: string[]
  incomeCategories: string[]
  incomeSources: string[]
  /** `repeat` asks for a monthly rule based on this entry. */
  onSave: (transaction: Transaction, repeat: boolean) => void
  onClose: () => void
  onManageRecurring: () => void
}) {
  const [type, setType] = useState<TransactionType>(initial.type)
  const [amount, setAmount] = useState(initial.amount ? formatAmountInput(String(initial.amount)) : '')
  const [date, setDate] = useState(initial.date ?? today)
  const [repeat, setRepeat] = useState(false)
  const [error, setError] = useState('')
  useEscape(onClose)

  const categories = type === 'expense' ? expenseCategories : incomeCategories
  // Keep whatever name the entry has, even one that isn't in the list. Old income entries stored their
  // source as the category ("Lương"); those open as "Income".
  const savedCategory = initial.type === type && initial.category ? toEnglish(initial.category) : ''
  const legacySource = type === 'income' && !categories.includes(savedCategory) && INCOME_SOURCES.includes(savedCategory)
  const startCategory = savedCategory && !legacySource ? savedCategory : getEditorCategory(initial, type === 'transfer' ? 'expense' : type, categories)
  const day = Number(date.slice(8, 10)) || 1
  const editingLegacy = isEdit ? initial as Transaction : null
  const startSource = initial.incomeSource ? toEnglish(initial.incomeSource) : getIncomeSource(editingLegacy)
  const sourceOptions = incomeSources.includes(startSource) ? incomeSources : [...incomeSources, startSource]

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const value = Number(amount.replace(/\D/g, ''))
    const note = String(formData.get('note') ?? '').trim()
    if (!(value > 0)) return setError('Amount must be greater than 0.')
    const from = String(formData.get('paymentAccount') ?? 'Cash')
    const to = String(formData.get('toAccount') ?? 'Cash')
    if (type === 'transfer' && from === to) return setError('Choose two different accounts.')
    const typed = String(formData.get('category') ?? '').trim().replace(/\s+/g, ' ')
    // "food & drink" or "tui than tai" reuse the name already in the list; an empty field is Other.
    const category = type === 'transfer' ? TRANSFER_CATEGORY : categories.find((option) => plain(option) === plain(typed)) ?? (typed ? typed.charAt(0).toLocaleUpperCase('vi') + typed.slice(1) : 'Other')
    const incomeSource = type === 'income' ? String(formData.get('incomeSource') ?? 'Salary') : undefined
    onSave({
      id: isEdit && initial.id ? initial.id : crypto.randomUUID(),
      type,
      category,
      amount: value,
      date,
      note: note || (type === 'transfer' ? 'Transfer' : incomeSource ?? category),
      incomeSource,
      paymentAccount: from,
      toAccount: type === 'transfer' ? to : undefined,
      recurringId: initial.recurringId,
      goldHoldingId: initial.goldHoldingId,
    }, repeat && !isEdit)
  }

  const typeButton = (value: TransactionType, label: string, Icon: typeof ArrowUpRight) => (
    <button type="button" className={`${type === value ? 'selected ' : ''}type-${value}`} onClick={() => { setType(value); setError('') }}><Icon size={15} />{label}</button>
  )

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <header className="modal-header">
          <h2 id="modal-title">{isEdit ? 'Edit transaction' : 'Add transaction'}</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <form onSubmit={submit}>
          <div className="segmented segmented-block segmented-three" role="group" aria-label="Transaction type">
            {typeButton('expense', 'Expense', ArrowUpRight)}
            {typeButton('income', 'Income', ArrowDownLeft)}
            {typeButton('transfer', 'Transfer', ArrowLeftRight)}
          </div>
          <label className="form-field">
            <span>Amount</span>
            <div className="input-suffix input-amount">
              <input name="amount" type="text" inputMode="numeric" autoComplete="off" placeholder="0" value={amount} onChange={(event) => setAmount(formatAmountInput(event.target.value))} required autoFocus aria-label="Amount" />
              <small>VND</small>
            </div>
          </label>
          {type === 'transfer' ? (
            <>
              <div className="form-two-col keep-cols">
                <div className="form-field">
                  <span id="transfer-from-label">From</span>
                  <AccountPicker name="paymentAccount" labelId="transfer-from-label" defaultValue={toEnglish(initial.paymentAccount ?? 'Vietcombank (VCB)')} />
                </div>
                <div className="form-field">
                  <span id="transfer-to-label">To</span>
                  <AccountPicker name="toAccount" labelId="transfer-to-label" defaultValue={toEnglish(initial.toAccount ?? 'Cash')} />
                </div>
              </div>
              <label className="form-field">
                <span>Date</span>
                <input name="date" type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
                <small className="gold-hint">Moves money between your own accounts. It is not counted as income or spending.</small>
              </label>
            </>
          ) : (
            <>
              <div className="form-two-col">
                <div className="form-field">
                  <span>Category</span>
                  <CategoryInput name="category" key={type} defaultValue={startCategory} options={categories} />
                </div>
                <label className="form-field">
                  <span>Date</span>
                  <input name="date" type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
                </label>
              </div>
              {/* Income puts "Income source" beside the account, so both types have the same number of rows. */}
              <div className={type === 'income' ? 'form-two-col keep-cols' : 'form-row'}>
                {type === 'income' && (
                  <label className="form-field">
                    <span>Income source</span>
                    <select name="incomeSource" defaultValue={startSource} required>
                      {sourceOptions.map((source) => <option key={source}>{source}</option>)}
                    </select>
                  </label>
                )}
                <div className="form-field">
                  <span id="payment-account-label">{type === 'income' ? 'Received in' : 'Paid from'}</span>
                  <AccountPicker name="paymentAccount" labelId="payment-account-label" defaultValue={toEnglish(initial.paymentAccount ?? 'Cash')} />
                </div>
              </div>
            </>
          )}
          <label className="form-field">
            <span>Note <small>optional</small></span>
            <input name="note" type="text" placeholder={type === 'transfer' ? 'Example: Top up MoMo' : 'Example: December salary'} defaultValue={initial.note ? toEnglish(initial.note) : undefined} maxLength={70} />
          </label>
          {isEdit
            ? initial.recurringId && <p className="repeat-note"><Repeat size={14} />Posted by a monthly repeat · <button type="button" className="link-button inline-link" onClick={onManageRecurring}>Manage repeats</button></p>
            : (
              <label className="check-row">
                <input type="checkbox" checked={repeat} onChange={(event) => setRepeat(event.target.checked)} />
                <span>Repeat every month<small>{repeat ? `On day ${day} of each month. You'll get a reminder to add it, or it can add itself.` : 'For rent, salary, bills and other monthly entries.'}</small></span>
              </label>
            )}
          {error && <p className="form-error">{error}</p>}
          <button className="button button-primary button-block" type="submit">{isEdit ? <Check size={16} /> : <Plus size={16} />}{isEdit ? 'Save changes' : 'Save transaction'}</button>
        </form>
      </section>
    </div>
  )
}
