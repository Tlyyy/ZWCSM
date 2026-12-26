import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Check, Plus, Search, X } from 'lucide-react'
import type { Dish, Role } from '../domain/types'
import { yuan } from '../domain/money'
import { dishImage } from '../domain/dish-art'

export const roleNames: Record<Role, string> = { meat: '荤菜', veg: '素菜', soup: '汤类', other: '配菜' }

export function IconButton({ label, onClick, children, disabled, active }: {
  label: string
  onClick: () => void
  children: ReactNode
  disabled?: boolean
  active?: boolean
}) {
  return <button type="button" className="icon-btn" title={label} aria-label={label}
    aria-pressed={active} onClick={onClick} disabled={disabled}>{children}</button>
}

export function Modal({ title, onClose, children }: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const label = useId()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-labelledby={label} onCancel={event => {
    event.preventDefault()
    onClose()
  }} onClick={event => {
    if (event.target === event.currentTarget) onClose()
  }}>
    <div className="dialog-body">
      <header className="dialog-head">
        <h2 id={label}>{title}</h2>
        <IconButton label="关闭" onClick={onClose}><X /></IconButton>
      </header>
      {children}
    </div>
  </dialog>
}

export function TagGroup({ options, selected, onChange }: {
  options: string[]
  selected: string[]
  onChange: (tags: string[]) => void
}) {
  return <div className="tag-group">{options.map(tag => {
    const active = selected.includes(tag)
    return <button type="button" key={tag} aria-pressed={active}
      onClick={() => onChange(active ? selected.filter(t => t !== tag) : [...selected, tag])}>
      {tag}
    </button>
  })}</div>
}

export function DishArt({ dish }: { dish: Dish }) {
  const src = dishImage(dish)
  if (!src) return <span className="dish-art dish-initials" aria-hidden="true">
    {Array.from(dish.name).slice(0, 2).join('')}
  </span>
  return <img className="dish-art" src={src} alt="" width={176} height={176} loading="lazy" decoding="async" />
}

interface ChoiceProps {
  dishes: Dish[]
  selected: number[]
  onPick: (dish: Dish) => void
}

export function DishChoices({ dishes, selected, onPick, inline, disabled }: ChoiceProps & {
  inline?: boolean
  disabled?: boolean
}) {
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const query = search.trim()
  const matches = dishes.filter(dish =>
    (!role || dish.role === role) && [dish.name, dish.category, ...dish.tags].some(item => item.includes(query)))
  const picked = new Set(selected)
  return <>
    <label className="picker-search">
      <Search /><input autoFocus={!inline} type="search" aria-label={inline ? '搜索加菜' : '搜索菜品'}
        placeholder="搜索菜名、分类或标签" value={search} onChange={e => {
          setSearch(e.target.value)
          list.current?.scrollTo(0, 0)
        }} />
    </label>
    {inline && <div className="picker-tabs" role="group" aria-label="按类型选菜">
      {Object.entries({ '': '全部', ...roleNames }).map(([value, label]) =>
        <button key={value} aria-pressed={role === value} onClick={() => {
          setRole(value)
          list.current?.scrollTo(0, 0)
        }}>{label}</button>)}
    </div>}
    <div className="picker-list" ref={list}>
      {!matches.length && <p>没有符合条件的菜品</p>}
      {matches.map(dish => <button key={dish.id} type="button" disabled={disabled || picked.has(dish.id)}
        aria-label={inline ? (picked.has(dish.id) ? '已加' : '添加') + dish.name + '，¥' + yuan(dish.price) : undefined}
        onClick={() => onPick(dish)}>
        <DishArt dish={dish} /><span>{dish.name}<small>{dish.category}</small></span>
        <b>¥{yuan(dish.price)}</b>
        {picked.has(dish.id) ? <Check /> : <Plus />}
      </button>)}
    </div>
  </>
}

export function DishPicker({ onClose, ...choices }: ChoiceProps & { onClose: () => void }) {
  return <Modal title="选择菜品" onClose={onClose}>
    <DishChoices {...choices} />
  </Modal>
}
