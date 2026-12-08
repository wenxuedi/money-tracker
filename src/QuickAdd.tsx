import { useMemo, useState } from 'react'
import { CornerDownLeft, SlidersHorizontal, Zap } from 'lucide-react'
import { accountLabel } from './accountData'
import { dayHeading, formatNumber, type Transaction } from './ledger'
import { parseQuickEntry } from './quickParse'
import type { TransactionDraft } from './TransactionModal'

/** One line in, one transaction out: "cafe 35k momo". Shows what it understood before saving. */
export function QuickAdd({ today, expenseCategories, incomeNames, onAdd, onOpenDetails }: {
  today: string
  expenseCategories: string[]
  incomeNames: string[]
  onAdd: (transaction: Transaction) => void
  onOpenDetails: (draft: TransactionDraft) => void
}) {
  const [text, setText] = useState('')
  const draft = useMemo(() => text.trim() ? parseQuickEntry(text, today, expenseCategories, incomeNames) : null, [expenseCategories, incomeNames, text, today])

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!draft) return
    onAdd({ id: crypto.randomUUID(), ...draft })
    setText('')
  }

  const heading = draft ? dayHeading(draft.date, today) : null
  const sign = draft?.type === 'income' ? '+' : draft?.type === 'expense' ? '−' : ''

  return (
    <form className="quick-add" onSubmit={submit}>
      <label className="quick-add-box">
        <Zap size={16} aria-hidden="true" />
        <input value={text} onChange={(event) => setText(event.target.value)} placeholder="Quick add: cafe 35k momo · lương 15tr vcb · rút 2tr vcb" aria-label="Quick add a transaction" autoComplete="off" enterKeyHint="done" />
        <button type="submit" className="button button-primary quick-add-save" disabled={!draft} aria-label="Save quick entry"><CornerDownLeft size={15} /><span className="label-long">Save</span></button>
      </label>
      {text.trim() && (
        <div className="quick-add-preview" aria-live="polite">
          {draft ? (
            <>
              <span className={`quick-chip amount ${draft.type}`}>{sign}{formatNumber(draft.amount)} VND</span>
              <span className="quick-chip">{draft.type === 'transfer' ? 'Transfer' : draft.category}</span>
              <span className="quick-chip">{draft.type === 'transfer' ? `${accountLabel(draft.paymentAccount)} → ${accountLabel(draft.toAccount ?? 'Cash')}` : accountLabel(draft.paymentAccount)}</span>
              <span className="quick-chip">{heading?.relative || heading?.full}</span>
              <span className="quick-chip note" title={draft.note}>“{draft.note}”</span>
              <button type="button" className="link-button" onClick={() => { onOpenDetails(draft); setText('') }}><SlidersHorizontal size={13} />Edit details</button>
            </>
          ) : <span className="quick-add-hint">Add an amount, like 35k, 1.5tr or 200000.</span>}
        </div>
      )}
    </form>
  )
}
