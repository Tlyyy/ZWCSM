'use client'

import { useRef, useState, type FormEvent } from 'react'
import { ChevronLeft, ChevronRight, FolderCog, Pencil, Plus, Search, Star, Trash2 } from 'lucide-react'
import { dishTags, editableTags } from '../domain/catalog'
import { toFen, yuan } from '../domain/money'
import type { Dish, LunchData, Role } from '../domain/types'
import { DishArt, IconButton, Modal, roleNames, TagGroup } from './common'
import { useMediaQuery } from './useMediaQuery'
import './catalog.css'
import MenuUpdate from './MenuUpdate'
import Image from 'next/image'

interface Props {
  data: LunchData
  commit: (next: LunchData) => boolean
  notify: (text: string) => void
}

type Editor = { type: 'dish', dish?: Dish } | { type: 'categories' } | { type: 'remove', dish: Dish }
const uncategorized = '未分类'
const pageSize = 12

function categoryCounts(dishes: Dish[]) {
  const counts = new Map<string, number>()
  for (const dish of dishes) counts.set(dish.category, (counts.get(dish.category) ?? 0) + 1)
  return counts
}

function nextId(data: LunchData) {
  const used = new Set(data.dishes.map(d => d.id))
  for (const meal of data.meals) for (const dish of meal.dishes) used.add(dish.id)
  let id = Date.now()
  while (used.has(id)) id++
  return id
}

function DishEditor({ data, dish, initialCategory, close, commit, notify, onAdd }: Props & {
  dish?: Dish, initialCategory: string, close: () => void, onAdd: () => void
}) {
  const [selected, setSelected] = useState(dish?.tags.filter(t => editableTags.includes(t)) ?? [])
  const [error, setError] = useState('')
  const categories = data.categories.length ? data.categories : [uncategorized]

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const name = String(fields.get('name')).trim()
    const price = toFen(String(fields.get('price')).trim())
    if (!name) return setError('请输入菜名。')
    if (data.dishes.some(item => item.id !== dish?.id && item.name === name)) return setError('已有同名菜品。')
    if (!Number.isInteger(price) || price > 9_999_999) return setError('价格须在 0 至 99999.99 元之间，最多保留两位小数。')

    const item: Dish = {
      id: dish?.id ?? nextId(data), name, price,
      category: String(fields.get('category')),
      role: fields.get('role') as Role,
      rating: dish?.rating ?? 0, tags: selected,
    }
    item.tags = dishTags(item)
    const dishes = dish ? data.dishes.map(d => d.id === dish.id ? item : d) : [item, ...data.dishes]
    if (commit({ ...data, categories, dishes })) {
      notify(dish ? '菜品已更新' : '已添加菜品')
      if (!dish) onAdd()
      close()
    } else setError('保存失败，修改尚未写入，请重试。')
  }

  return <Modal title={dish ? '编辑菜品' : '添加菜品'} onClose={close}>
    <form className="catalog-form" onSubmit={save}>
      <label>菜名<input name="name" autoFocus required maxLength={80} defaultValue={dish?.name} placeholder="输入菜名" /></label>
      <div className="catalog-pair">
        <label>价格（元）<input name="price" required inputMode="decimal" placeholder="0.00"
          defaultValue={dish && yuan(dish.price)} /></label>
        <label>类型<select name="role" defaultValue={dish?.role ?? 'meat'}>
          {Object.entries(roleNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
      </div>
      <label>分类<select name="category" defaultValue={dish?.category ?? (initialCategory || categories[0])}>
        {categories.map(name => <option key={name}>{name}</option>)}
      </select></label>
      <div className="catalog-tags">
        <span>食材与口味</span>
        <TagGroup options={editableTags} selected={selected} onChange={setSelected} />
        <small>汤类和高价菜（满 50 元）会根据类型和价格自动标记。</small>
      </div>
      {error && <p className="catalog-error" role="alert">{error}</p>}
      <div className="catalog-actions">
        <button className="btn" type="button" onClick={close}>取消</button>
        <button className="btn primary" type="submit">保存菜品</button>
      </div>
    </form>
  </Modal>
}

function CategoryEditor({ data, commit, notify, close }: Props & { close: () => void }) {
  const [editing, setEditing] = useState('')
  const [removing, setRemoving] = useState('')
  const [error, setError] = useState('')
  const counts = categoryCounts(data.dishes)

  function update(from: string, to: string) {
    const name = to.trim()
    if (name && data.categories.includes(name) && from !== name) {
      setError('分类名称已存在。')
      return false
    }
    const next = from ? data.categories.map(c => c === from ? name : c).filter(Boolean) : [...data.categories, name]
    const categories = new Set(next)
    const dishes = data.dishes.map(d => {
      if (d.category !== from) return d
      categories.add(name || uncategorized)
      return { ...d, category: name || uncategorized }
    })
    if (commit({ ...data, dishes, categories: [...categories] })) {
      setEditing('')
      setRemoving('')
      setError('')
      notify(!name ? '分类已删除' : from ? '已更新分类' : '已添加分类')
      return true
    }
    setError('保存失败，分类尚未更新，请重试。')
    return false
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('name')).trim()
    if (!name) return setError('请输入分类名称。')
    if (update(editing, name)) event.currentTarget.reset()
  }

  return <Modal title="分类管理" onClose={close}>
    <form className="catalog-category-form" onSubmit={submit} key={editing}>
      <input autoFocus={!!editing} required name="name" maxLength={40} defaultValue={editing} placeholder="新分类名称" aria-label="分类名称" />
      {editing && <button className="btn" type="button" onClick={() => { setEditing(''); setError('') }}>取消</button>}
      <button className="btn primary" type="submit">{editing ? '保存' : '新增'}</button>
    </form>
    {error && <p className="catalog-error" role="alert">{error}</p>}
    {data.categories.map(name => <div className="catalog-category" key={name}>
      {removing === name ? <>
        <span>删除「{name}」？{counts.has(name) && `${counts.get(name)} 道菜将移至未分类。`}</span>
        <button className="btn" onClick={() => setRemoving('')}>取消</button>
        <button className="btn danger" onClick={() => update(name, '')}>确认删除</button>
      </> : <>
        <span>{name} <small>{counts.get(name) ?? 0} 道</small></span>
        <IconButton label={`重命名${name}`} onClick={() => { setEditing(name); setRemoving(''); setError('') }}>
          <Pencil />
        </IconButton>
        {(name !== uncategorized || !counts.has(name)) &&
          <IconButton label={`删除分类${name}`} onClick={() => { setRemoving(name); setEditing(''); setError('') }}>
            <Trash2 />
          </IconButton>}
      </>}
    </div>)}
  </Modal>
}

function Rating({ dish, onChange }: { dish: Dish, onChange: (rating: number) => void }) {
  return <div className="catalog-stars" role="group" aria-label={`${dish.name}评分`}>
    {[1, 2, 3, 4, 5].map(value => {
      const active = dish.rating === value
      const label = active ? `清除${dish.name}的${value}星评分` : `给${dish.name}评${value}星`
      return <button key={value} aria-label={label} title={label} aria-pressed={active}
        onClick={() => onChange(active ? 0 : value)}>
        <Star className={value <= dish.rating ? 'catalog-filled' : undefined} />
      </button>
    })}
  </div>
}

export default function Catalog({ data, commit, notify }: Props) {
  const [editor, setEditor] = useState<Editor | null>(null)
  const [photo, setPhoto] = useState<1 | 2 | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [rating, setRating] = useState('')
  const [page, setPage] = useState(1)
  const mobile = useMediaQuery('(max-width: 760px)')
  const panel = useRef<HTMLElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const category = data.categories.includes(filter) ? filter : ''
  const text = query.trim().toLowerCase()
  const matches = data.dishes.filter(d =>
    (!rating || (rating === 'rated' ? d.rating > 0 : d.rating === Number(rating))) &&
    (!text || [d.name, d.category, roleNames[d.role], ...dishTags(d)].join(' ').toLowerCase().includes(text)),
  )
  const counts = categoryCounts(matches)
  const filtered = category ? matches.filter(dish => dish.category === category) : matches
  const pages = mobile ? Math.ceil(filtered.length / pageSize) : 1
  const current = Math.min(page, Math.max(1, pages))
  const visible = mobile ? filtered.slice((current - 1) * pageSize, current * pageSize) : filtered

  function selectCategory(name: string) {
    setFilter(name)
    resetList()
  }

  function resetFilters() {
    setQuery('')
    setFilter('')
    setRating('')
    resetList()
  }

  function resetList(target = 1) {
    setPage(target)
    if (list.current) list.current.scrollTop = 0
  }

  function goToPage(target: number) {
    resetList(target)
    panel.current?.scrollIntoView({ block: 'start' })
  }

  function rate(dish: Dish, value: number) {
    const dishes = data.dishes.map(d => d.id === dish.id ? { ...d, rating: value } : d)
    if (commit({ ...data, dishes })) notify(value ? `已为${dish.name}评 ${value} 星` : '已清除评分')
  }

  function remove(dish: Dish) {
    if (commit({ ...data, dishes: data.dishes.filter(d => d.id !== dish.id) })) {
      notify('菜品已删除')
      setEditor(null)
    }
  }

  return <section className="panel catalog" ref={panel}>
    <div className="catalog-header">
      <div className="catalog-title">
        <h2>{text || category || rating ? '筛选结果' : '全部菜品'} <small>{filtered.length} 道</small></h2>
        <button onClick={() => setPhoto(1)}>查看原菜单</button>
      </div>
      <button className="btn" onClick={() => setEditor({ type: 'categories' })}><FolderCog />分类管理</button>
      <button className="btn primary" onClick={() => setEditor({ type: 'dish' })}><Plus />添加菜品</button>
      <div className="catalog-filters">
        <label><Search />
          <input type="search" aria-label="搜索菜品" placeholder="搜索菜名、分类或标签" value={query}
            onChange={e => { setQuery(e.target.value); resetList() }} />
        </label>
        <select className="catalog-category-select" value={category} aria-label="筛选分类" onChange={e => selectCategory(e.target.value)}>
          <option value="">全部分类</option>
          {data.categories.map(name => <option key={name}>{name}</option>)}
        </select>
        <select value={rating} aria-label="筛选评分" onChange={e => { setRating(e.target.value); resetList() }}>
          <option value="">全部评分</option>
          <option value="0">未评分</option>
          <option value="rated">已评分</option>
          {[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n} 星</option>)}
        </select>
      </div>
    </div>
    <MenuUpdate data={data} commit={commit} notify={notify} />
    {photo && <Modal title="江西小炒 · 原菜单" onClose={() => setPhoto(null)}>
      <div className="catalog-photos">
        <div>
          <button className="btn" aria-pressed={photo === 1} onClick={() => setPhoto(1)}>第 1 页</button>
          <button className="btn" aria-pressed={photo === 2} onClick={() => setPhoto(2)}>第 2 页</button>
          <a href={`/menu-${photo}.jpg`} target="_blank" rel="noopener noreferrer">放大原图</a>
        </div>
        <Image key={photo} src={`/menu-${photo}.jpg`} alt={`江西小炒实拍菜单第 ${photo} 页`}
          width={1080} height={1920} unoptimized />
      </div>
    </Modal>}
    <div className="catalog-body">
      <nav className="catalog-categories" aria-label="筛选分类">
        <h3>菜品分类</h3>
        <div>
          {['', ...data.categories].map(name => <button key={name} aria-pressed={category === name}
            onClick={() => selectCategory(name)}>
            <span>{name || '全部分类'}</span><small>{name ? counts.get(name) ?? 0 : matches.length}</small>
          </button>)}
        </div>
      </nav>
      <div className="catalog-list" ref={list}>
        <div className="catalog-table">
          {[1, 2, 3].map(column => <div key={column} className="catalog-row catalog-head" aria-hidden="true">
            <span>菜品</span><span>分类</span><span>类型</span><span>价格</span><span>评分</span><span>操作</span>
          </div>)}
          {visible.map(dish => <article className="catalog-row" key={dish.id}>
            <div className="catalog-name">
              <DishArt dish={dish} />
              <div>
                <strong>{dish.name}</strong>
                <small className="catalog-labels">{dishTags(dish).join(' · ')}</small>
                <small className="catalog-compact">{dish.category} · {roleNames[dish.role]}</small>
              </div>
            </div>
            <span className="catalog-group">{dish.category}</span>
            <span className="catalog-role">{roleNames[dish.role]}</span>
            <b className="catalog-price">¥{yuan(dish.price)}</b>
            <Rating dish={dish} onChange={value => rate(dish, value)} />
            <div className="catalog-actions">
              <IconButton label={`编辑${dish.name}`} onClick={() => setEditor({ type: 'dish', dish })}><Pencil /></IconButton>
              <IconButton label={`删除${dish.name}`} onClick={() => setEditor({ type: 'remove', dish })}><Trash2 /></IconButton>
            </div>
          </article>)}
          {!visible.length && <div className="catalog-empty">
            {data.dishes.length ? <>没有符合条件的菜品<button className="btn" onClick={resetFilters}>清空筛选</button></> : '菜单还是空的，请先添加菜品。'}
          </div>}
        </div>
      </div>
    </div>
    {pages > 1 && <nav className="catalog-pages" aria-label="菜品分页">
      <button className="btn" aria-label="上一页" disabled={current <= 1} onClick={() => goToPage(current - 1)}><ChevronLeft /></button>
      <span>{current} / {pages}</span>
      <button className="btn" aria-label="下一页" disabled={current >= pages} onClick={() => goToPage(current + 1)}><ChevronRight /></button>
    </nav>}
    {editor?.type === 'dish' && <DishEditor data={data} dish={editor.dish} initialCategory={category}
      commit={commit} notify={notify} close={() => setEditor(null)} onAdd={resetFilters} />}
    {editor?.type === 'categories' && <CategoryEditor data={data} commit={commit} notify={notify} close={() => setEditor(null)} />}
    {editor?.type === 'remove' && <Modal title="删除菜品" onClose={() => setEditor(null)}>
      <p className="catalog-prompt">确定删除「{editor.dish.name}」？已保存的用餐记录会保留原有菜名和价格。</p>
      <div className="catalog-actions">
        <button className="btn" onClick={() => setEditor(null)}>取消</button>
        <button className="btn primary" onClick={() => remove(editor.dish)}>确认删除</button>
      </div>
    </Modal>}
  </section>
}
