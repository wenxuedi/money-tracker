import { useEffect, useRef, useState } from 'react'
import { Banknote, Check, ChevronDown, Coins, Search } from 'lucide-react'
import { ACCOUNT_BRANDS, ACCOUNT_GROUPS, accountKind, accountLabel } from './accountData'
import { GOLD_ACCOUNT } from './ledger'

export function AccountLogo({ name, size = 'large' }: { name: string; size?: 'large' | 'small' }) {
  const brand = ACCOUNT_BRANDS[name]
  const className = `account-logo ${size}`
  const iconSize = size === 'large' ? 18 : 13
  if (name === 'Cash') return <span className={`${className} cash`} aria-hidden="true"><Banknote size={iconSize} /></span>
  if (name === GOLD_ACCOUNT) return <span className={`${className} gold`} aria-hidden="true"><Coins size={iconSize} /></span>
  if (brand?.logo) return <span className={`${className} logo-frame`}><img src={`${import.meta.env.BASE_URL}logos/${brand.logo}`} alt={`${accountLabel(name)} logo`} /></span>
  return <span className={className} style={{ background: brand?.color ?? '#4F5754' }} aria-hidden="true">{brand?.short ?? accountLabel(name).slice(0, 3).toUpperCase()}</span>
}

/** Bank / wallet / cash chooser with search. Posts its value through a hidden input named `name`. */
export function AccountPicker({ name, defaultValue, labelId, onChange }: { name: string; defaultValue: string; labelId: string; onChange?: (account: string) => void }) {
  const [value, setValue] = useState(defaultValue)
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    searchRef.current?.focus()
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const term = search.trim().toLocaleLowerCase('en-US')
  const groups = ACCOUNT_GROUPS
    .map((group) => ({ ...group, accounts: group.accounts.filter((account) => account.toLocaleLowerCase('en-US').includes(term)) }))
    .filter((group) => group.accounts.length)

  const choose = (account: string) => {
    setValue(account)
    setOpen(false)
    setSearch('')
    onChange?.(account)
  }

  return (
    <div
      className="account-picker"
      ref={rootRef}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation()
          setOpen(false)
        }
      }}
    >
      <input type="hidden" name={name} value={value} />
      <button type="button" className="account-picker-trigger" aria-haspopup="listbox" aria-expanded={open} aria-labelledby={labelId} onClick={() => setOpen((isOpen) => !isOpen)}>
        <AccountLogo name={value} size="small" />
        <span className="account-picker-value">{accountLabel(value)}<small>{accountKind(value)}</small></span>
        <ChevronDown size={15} className={open ? 'flip' : ''} />
      </button>
      {open && (
        <div className="account-picker-panel">
          <label className="account-picker-search"><Search size={14} /><input ref={searchRef} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search bank or wallet" aria-label="Search bank or wallet" /></label>
          <div className="account-picker-list" role="listbox" aria-labelledby={labelId}>
            {groups.map((group) => (
              <div className="account-picker-group" key={group.label}>
                {group.label !== 'Cash' && <span className="account-picker-group-label">{group.label}</span>}
                {group.accounts.map((account) => (
                  <button type="button" role="option" aria-selected={account === value} className={account === value ? 'selected' : ''} key={account} onClick={() => choose(account)}>
                    <AccountLogo name={account} size="small" />
                    <span>{account}</span>
                    {account === value && <Check size={15} />}
                  </button>
                ))}
              </div>
            ))}
            {groups.length === 0 && <p className="account-picker-empty">No bank or wallet matches “{search}”.</p>}
          </div>
        </div>
      )}
    </div>
  )
}
