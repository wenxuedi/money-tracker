import { useId, useState } from 'react'
import { Check, MoreHorizontal, Plus } from 'lucide-react'
import { CATEGORY_ICONS } from './categoryIcons'
import { plain } from './quickParse'

/** Category field: type any name, or pick one you've used before. Posts its value through an input named `name`. */
export function CategoryInput({ name, defaultValue, options }: { name: string; defaultValue: string; options: string[] }) {
  const [value, setValue] = useState(defaultValue)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const id = useId()

  const term = plain(value.trim())
  const exact = options.some((option) => plain(option) === term)
  // Show everything while the field holds a known category, so it works like a dropdown too.
  const matches = !term || exact ? options : options.filter((option) => plain(option).includes(term))
  const isNew = !!term && !exact

  const choose = (option: string) => {
    setValue(option)
    setOpen(false)
    setActive(-1)
  }

  return (
    <div className="category-input">
      <input
        id={id}
        name={name}
        value={value}
        onChange={(event) => { setValue(event.target.value); setOpen(true); setActive(-1) }}
        onFocus={(event) => { event.currentTarget.select(); setOpen(true) }}
        onBlur={() => setOpen(false)}
        onKeyDown={(event) => {
          if (!open) return
          if (event.key === 'Escape') {
            // Close the list only; the dialog stays open.
            event.stopPropagation()
            setOpen(false)
          } else if (!matches.length) {
            return
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            const step = event.key === 'ArrowDown' ? 1 : -1
            setActive((current) => (current + step + matches.length) % matches.length)
          } else if (event.key === 'Enter' && active >= 0) {
            event.preventDefault()
            choose(matches[active])
          }
        }}
        placeholder="Type or pick a category"
        autoComplete="off"
        maxLength={40}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-label="Category"
      />
      {open && (matches.length > 0 || isNew) && (
        <div className="category-input-panel" id={`${id}-list`} role="listbox">
          {isNew && (
            <div className="category-input-new"><Plus size={14} />New category “{value.trim()}”</div>
          )}
          {matches.map((option, index) => {
            const Icon = CATEGORY_ICONS[option] ?? MoreHorizontal
            const selected = plain(option) === term
            return (
              <button
                type="button"
                role="option"
                aria-selected={selected}
                className={`${selected ? 'selected ' : ''}${index === active ? 'active' : ''}`}
                key={option}
                // mousedown keeps focus in the input, so blur doesn't close the list before the click lands.
                onMouseDown={(event) => { event.preventDefault(); choose(option) }}
              >
                <Icon size={15} />
                <span>{option}</span>
                {selected && <Check size={15} />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
