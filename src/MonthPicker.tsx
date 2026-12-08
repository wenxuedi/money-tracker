import { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function MonthPicker({ value, onChange, currentMonth, monthsWithData, longLabel, shortLabel }: {
  value: string
  onChange: (month: string) => void
  currentMonth: string
  monthsWithData: Set<string>
  longLabel: string
  shortLabel: string
}) {
  const [open, setOpen] = useState(false)
  const [viewYear, setViewYear] = useState(() => Number(value.slice(0, 4)))
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const toggle = () => {
    if (!open) setViewYear(Number(value.slice(0, 4)))
    setOpen((isOpen) => !isOpen)
  }

  const choose = (month: string) => {
    onChange(month)
    setOpen(false)
  }

  return (
    <div className="month-picker" ref={rootRef}>
      <button type="button" className="month-trigger" onClick={toggle} aria-haspopup="dialog" aria-expanded={open} aria-label={`Reporting month: ${longLabel}. Choose month`}>
        <CalendarDays size={15} />
        <span className="label-long">{longLabel}</span><span className="label-short">{shortLabel}</span>
        <ChevronDown size={14} className={`muted-icon${open ? ' flip' : ''}`} />
      </button>
      {open && (
        <div className="month-panel" role="dialog" aria-label="Choose reporting month">
          <div className="month-panel-head">
            <button type="button" className="icon-button" onClick={() => setViewYear((year) => year - 1)} aria-label="Previous year"><ChevronLeft size={18} /></button>
            <strong>{viewYear}</strong>
            <button type="button" className="icon-button" onClick={() => setViewYear((year) => year + 1)} aria-label="Next year"><ChevronRight size={18} /></button>
          </div>
          <div className="month-grid">
            {MONTH_NAMES.map((name, index) => {
              const month = `${viewYear}-${String(index + 1).padStart(2, '0')}`
              const classes = [month === value && 'selected', month === currentMonth && 'current'].filter(Boolean).join(' ')
              return (
                <button type="button" key={month} className={classes} aria-pressed={month === value} onClick={() => choose(month)}>
                  {name}
                  <i className={monthsWithData.has(month) ? 'has-data' : ''} aria-hidden="true" />
                </button>
              )
            })}
          </div>
          <div className="month-panel-foot">
            <span><i className="has-data" aria-hidden="true" />Has entries</span>
            <button type="button" className="link-button" onClick={() => choose(currentMonth)} disabled={value === currentMonth}>This month</button>
          </div>
        </div>
      )}
    </div>
  )
}
