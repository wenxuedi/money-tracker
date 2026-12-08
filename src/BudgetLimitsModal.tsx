import { useState } from 'react'
import { Check, Plus, Trash2, X } from 'lucide-react'
import { BUDGET_CATEGORIES, formatAmountInput, parseAmount } from './ledger'

type CustomLimitRow = { id: string; name: string; limit: string; isNew?: boolean }

export function BudgetLimitsModal({ limits, onSave, onClose }: { limits: Record<string, number>; onSave: (limits: Record<string, number>) => void; onClose: () => void }) {
  const [customRows, setCustomRows] = useState<CustomLimitRow[]>(() => Object.entries(limits)
    .filter(([category]) => !BUDGET_CATEGORIES.includes(category))
    .map(([name, limit]) => ({ id: crypto.randomUUID(), name, limit: formatAmountInput(String(limit)) })))
  const [error, setError] = useState('')

  const updateRow = (id: string, patch: Partial<CustomLimitRow>) => {
    setCustomRows((rows) => rows.map((row) => row.id === id ? { ...row, ...patch } : row))
    setError('')
  }

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const next: Record<string, number> = {}
    BUDGET_CATEGORIES.forEach((category) => {
      const limit = parseAmount(formData.get(category))
      if (limit > 0) next[category] = limit
    })
    const taken = new Set(BUDGET_CATEGORIES.map((category) => category.toLocaleLowerCase('en-US')))
    for (const row of customRows) {
      const name = row.name.trim().replace(/\s+/g, ' ')
      const limit = parseAmount(row.limit)
      if (!name && !limit) continue
      if (!name) return setError('Give each custom limit a name.')
      if (!limit) return setError(`Enter an amount for “${name}”.`)
      if (taken.has(name.toLocaleLowerCase('en-US'))) return setError(`“${name}” is already in the list.`)
      taken.add(name.toLocaleLowerCase('en-US'))
      next[name] = limit
    }
    onSave(next)
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="budget-modal-title">
        <header className="modal-header"><div><h2 id="budget-modal-title">Monthly limits</h2><p>Leave a category blank if it does not need a limit.</p></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></header>
        <form onSubmit={submit}>
          <div className="budget-editor-list">
            {BUDGET_CATEGORIES.map((category) => (
              <label className="budget-editor-row" key={category}>
                <span>{category}</span>
                <div className="input-suffix"><input name={category} type="text" inputMode="numeric" autoComplete="off" defaultValue={limits[category] ? formatAmountInput(String(limits[category])) : ''} onChange={(event) => { event.currentTarget.value = formatAmountInput(event.currentTarget.value) }} placeholder="Not set" aria-label={`Limit for ${category}`} /><small>VND</small></div>
                <span aria-hidden="true" />
              </label>
            ))}
          </div>
          <div className="custom-limits">
            <div className="custom-limits-heading"><strong>Custom limits</strong><span>Each one also becomes an expense category.</span></div>
            {customRows.length > 0 && (
              <div className="budget-editor-list">
                {customRows.map((row) => (
                  <div className="budget-editor-row" key={row.id}>
                    <input className="custom-limit-name" value={row.name} onChange={(event) => updateRow(row.id, { name: event.target.value })} placeholder="e.g. Coffee, Travel" maxLength={30} autoFocus={row.isNew} aria-label="Custom limit name" />
                    <div className="input-suffix"><input type="text" inputMode="numeric" autoComplete="off" value={row.limit} onChange={(event) => updateRow(row.id, { limit: formatAmountInput(event.target.value) })} placeholder="Amount" aria-label={`Limit for ${row.name || 'custom category'}`} /><small>VND</small></div>
                    <button type="button" className="icon-button danger" onClick={() => setCustomRows((rows) => rows.filter((item) => item.id !== row.id))} aria-label={`Remove ${row.name || 'custom limit'}`} title="Remove"><Trash2 size={14} /></button>
                  </div>
                ))}
              </div>
            )}
            <button type="button" className="link-button" onClick={() => setCustomRows((rows) => [...rows, { id: crypto.randomUUID(), name: '', limit: '', isNew: true }])}><Plus size={14} strokeWidth={2.6} />Add a custom limit</button>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-primary button-block" type="submit"><Check size={16} />Save limits</button>
        </form>
      </section>
    </div>
  )
}
