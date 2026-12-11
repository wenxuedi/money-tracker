import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { AccountPicker } from './accounts'
import { accountLabel } from './accountData'
import { formatAmountInput, formatNumber, money, parseAmount } from './ledger'
import { useEscape } from './useEscape'

/**
 * Set an account to the balance you actually have. The app records the difference as a
 * "Balance adjustment" entry, which changes the balance but not income, spending or budgets.
 */
export function AdjustBalanceModal({ account, today, balanceOf, onSave, onClose }: {
  account: string
  today: string
  /** Balance of an account from every entry except the adjustment being edited. */
  balanceOf: (account: string) => number
  onSave: (account: string, difference: number, date: string) => void
  onClose: () => void
}) {
  const [selected, setSelected] = useState(account)
  const [target, setTarget] = useState('')
  const [date, setDate] = useState(today)
  const [error, setError] = useState('')
  useEscape(onClose)

  const current = balanceOf(selected)
  const difference = target ? parseAmount(target) - current : 0
  const signed = (value: number) => `${value < 0 ? '−' : ''}${formatNumber(Math.abs(value))}`

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!target) return setError('Enter the balance you have now.')
    if (difference === 0) return setError(`${accountLabel(selected)} already shows this balance.`)
    onSave(selected, difference, date)
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="adjust-modal-title">
        <header className="modal-header">
          <div><h2 id="adjust-modal-title">Adjust balance</h2><p>Enter what the account really holds. The difference is added as an adjustment.</p></div>
          <button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <form onSubmit={submit}>
          <div className="form-field">
            <span id="adjust-account-label">Account</span>
            <AccountPicker name="account" labelId="adjust-account-label" defaultValue={account} onChange={(value) => { setSelected(value); setError('') }} />
          </div>
          <div className="form-two-col">
            <label className="form-field">
              <span>Actual balance</span>
              <div className="input-suffix input-amount">
                <input type="text" inputMode="numeric" autoComplete="off" placeholder={formatNumber(Math.max(0, current))} value={target} onChange={(event) => { setTarget(formatAmountInput(event.target.value)); setError('') }} autoFocus aria-label="Actual balance" />
                <small>VND</small>
              </div>
            </label>
            <label className="form-field">
              <span>Date</span>
              <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
            </label>
          </div>
          <dl className="adjust-summary">
            <div><dt>Shown now</dt><dd>{signed(current)} VND</dd></div>
            <div><dt>Adjustment</dt><dd className={difference > 0 ? 'positive' : difference < 0 ? 'negative' : ''}>{difference ? `${difference > 0 ? '+' : '−'}${money(Math.abs(difference))}` : '—'}</dd></div>
          </dl>
          <small className="gold-hint">Not counted as income or spending.</small>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary button-block" type="submit"><Check size={16} />Save balance</button>
        </form>
      </section>
    </div>
  )
}
