import { useState } from 'react'
import { ArrowDownLeft, ArrowLeftRight, Check, Repeat, Trash2, X } from 'lucide-react'
import { accountLabel } from './accountData'
import { CATEGORY_ICONS } from './categoryIcons'
import { formatAmountInput, toEnglish } from './ledger'
import type { RecurringRule } from './recurring'
import { useEscape } from './useEscape'

const ordinal = (day: number) => `${day}${day % 10 === 1 && day !== 11 ? 'st' : day % 10 === 2 && day !== 12 ? 'nd' : day % 10 === 3 && day !== 13 ? 'rd' : 'th'}`

/** Edit monthly repeats: amount, day, auto-add, or remove. */
export function RecurringModal({ rules, onSave, onClose }: { rules: RecurringRule[]; onSave: (rules: RecurringRule[]) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(() => rules.map((rule) => ({ ...rule, amountInput: formatAmountInput(String(rule.amount)) })))
  const [error, setError] = useState('')
  useEscape(onClose)

  const update = (id: string, patch: Partial<(typeof draft)[number]>) => {
    setDraft((rows) => rows.map((row) => row.id === id ? { ...row, ...patch } : row))
    setError('')
  }

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const next: RecurringRule[] = []
    for (const row of draft) {
      const amount = Number(row.amountInput.replace(/\D/g, ''))
      if (!(amount > 0)) return setError(`Enter an amount for “${row.note}”.`)
      const { amountInput: _unused, ...rule } = row
      void _unused
      next.push({ ...rule, amount, day: Math.min(31, Math.max(1, Math.round(rule.day))) })
    }
    onSave(next)
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal recurring-modal" role="dialog" aria-modal="true" aria-labelledby="recurring-title">
        <header className="modal-header">
          <div><h2 id="recurring-title">Monthly repeats</h2><p>Entries that come back every month. Turn on “Add automatically” for fixed amounts like rent.</p></div>
          <button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <form onSubmit={submit}>
            {draft.length ? <ul className="recurring-list">
              {draft.map((rule) => {
                const Icon = rule.type === 'income' ? ArrowDownLeft : rule.type === 'transfer' ? ArrowLeftRight : CATEGORY_ICONS[toEnglish(rule.category)] ?? Repeat
                const account = accountLabel(toEnglish(rule.paymentAccount ?? 'Cash'))
                return (
                  <li key={rule.id}>
                    <span className={`transaction-icon ${rule.type}`}><Icon size={16} /></span>
                    <div className="recurring-main">
                      <strong>{toEnglish(rule.note)}</strong>
                      <span>{rule.type === 'transfer' ? `${account} → ${accountLabel(toEnglish(rule.toAccount ?? 'Cash'))}` : `${toEnglish(rule.category)} · ${account}`} · {ordinal(rule.day)} of each month</span>
                      <div className="recurring-fields">
                        <div className="input-suffix"><input type="text" inputMode="numeric" value={rule.amountInput} onChange={(event) => update(rule.id, { amountInput: formatAmountInput(event.target.value) })} aria-label={`Amount for ${rule.note}`} /><small>VND</small></div>
                        <label className="recurring-day">Day<input type="number" min={1} max={31} value={rule.day} onChange={(event) => update(rule.id, { day: Number(event.target.value) || 1 })} aria-label={`Day of month for ${rule.note}`} /></label>
                        <label className="check-row compact"><input type="checkbox" checked={rule.auto} onChange={(event) => update(rule.id, { auto: event.target.checked })} /><span>Add automatically</span></label>
                      </div>
                    </div>
                    <button type="button" className="icon-button danger" onClick={() => setDraft((rows) => rows.filter((row) => row.id !== rule.id))} aria-label={`Stop repeating ${rule.note}`} title="Stop repeating"><Trash2 size={14} /></button>
                  </li>
                )
              })}
            </ul> : <div className="empty-state"><Repeat size={18} /><strong>No monthly repeats{rules.length ? ' left' : ' yet'}</strong><span>When you add a transaction, tick “Repeat every month”.</span></div>}
            {draft.length > 0 && <p className="gold-hint">Removing a repeat keeps the entries it already added.</p>}
            {error && <p className="form-error">{error}</p>}
            {rules.length > 0 && <button className="button button-primary button-block" type="submit"><Check size={16} />Save repeats</button>}
          </form>
      </section>
    </div>
  )
}
