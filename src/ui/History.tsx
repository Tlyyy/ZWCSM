import { useState, type FormEvent } from 'react'
import { ChevronLeft, ChevronRight, Plus, RotateCcw, Soup, Trash2, X } from 'lucide-react'
import { dayKey, weekStart } from '../domain/dates'
import { toFen, yuan } from '../domain/money'
import type { Dish, LunchData, Meal } from '../domain/types'
import { DishArt, DishPicker, IconButton, Modal } from './common'
import './history.css'

interface Props {
  data: LunchData
  commit: (next: LunchData) => boolean
  notify: (text: string) => void
  reuse: (meal: Meal) => void
}

type Period = 'week' | 'month' | 'day'
const weekdays = ['一', '二', '三', '四', '五', '六', '日']
const time = (date: Date) => date.toTimeString().slice(0, 5)
const shortDate = (date: Date) => `${date.getMonth() + 1}月${date.getDate()}日`

function Backfill({ dishes, date, close, save }: {
  dishes: Dish[]
  date: Date
  close: () => void
  save: (meal: Meal) => boolean
}) {
  const now = new Date()
  const [when, setWhen] = useState(date < now && dayKey(date) !== dayKey(now)
    ? `${dayKey(date)}T12:00` : `${dayKey(now)}T${time(now)}`)
  const [people, setPeople] = useState('4')
  const [amount, setAmount] = useState('')
  const [selected, setSelected] = useState<Dish[]>([])
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')
  const subtotal = selected.reduce((sum, dish) => sum + dish.price, 0)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!selected.length) return setError('请至少选择一道菜。')
    const total = amount ? toFen(amount) : subtotal
    if (!Number.isSafeInteger(total)) return setError('请输入有效金额，最多保留两位小数。')
    const saved = save({
      id: crypto.randomUUID?.() ?? String(Date.now()),
      savedAt: new Date(when).toISOString(),
      people: Number(people),
      total,
      dishes: structuredClone(selected),
    })
    if (!saved) setError('补录未保存，请检查浏览器存储权限和剩余空间。')
  }

  if (picking) return <DishPicker dishes={dishes} selected={selected.map(dish => dish.id)}
    onClose={() => setPicking(false)}
    onPick={dish => {
      setSelected([...selected, dish])
      setPicking(false)
      setError('')
    }} />

  return <Modal title="补录用餐" onClose={close}>
    <form className="history-form" onSubmit={submit}>
      <label>用餐时间
        <input type="datetime-local" required value={when} max={`${dayKey(now)}T${time(now)}`}
          onChange={event => setWhen(event.target.value)} />
      </label>
      <div className="history-fields">
        <label>用餐人数
          <input type="number" required min="1" max="100" step="1" value={people}
            onChange={event => setPeople(event.target.value)} />
        </label>
        <label>实付总额（元）
          <input type="number" min="0" step="0.01" value={amount} placeholder={yuan(subtotal, true)}
            onChange={event => setAmount(event.target.value)} />
        </label>
      </div>
      <div className="history-row">
        <strong>已选 {selected.length} 道菜</strong>
        <button type="button" className="btn" onClick={() => setPicking(true)}><Plus />添加菜品</button>
      </div>
      {selected.length > 0 && <div>
        {selected.map(dish => <div key={dish.id} className="history-chosen">
          <DishArt dish={dish} /><span>{dish.name}</span>¥{yuan(dish.price)}
          <button type="button" aria-label={`移除${dish.name}`}
            onClick={() => setSelected(selected.filter(item => item.id !== dish.id))}><X /></button>
        </div>)}
      </div>}
      <small>实付总额留空时，按菜品原价合计 ¥{yuan(subtotal, true)} 记录。</small>
      {error && <div role="alert">{error}</div>}
      <div className="history-actions">
        <button className="btn" type="button" onClick={close}>取消</button>
        <button className="btn primary" type="submit">保存记录</button>
      </div>
    </form>
  </Modal>
}

export default function History({ data, commit, notify, reuse }: Props) {
  const today = new Date()
  const [period, setPeriod] = useState<Period>('week')
  const [focus, setFocus] = useState(today)
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<Meal[]>([])
  const [removeFailed, setRemoveFailed] = useState(false)
  const year = focus.getFullYear()
  const month = focus.getMonth()
  const todayKey = dayKey(today)
  const focusKey = dayKey(focus)
  const monthKey = focusKey.slice(0, 7)
  const backfillDate = period === 'week' || (period === 'month' && todayKey.startsWith(monthKey)) ? today : focus
  const first = new Date(year, month, 1)
  const monday = weekStart(today)
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  const start = dayKey(monday)
  const end = dayKey(sunday)
  const inWeek = (key: string) => key >= start && key <= end
  const title = period === 'week' ? `${shortDate(monday)} – ${shortDate(sunday)}`
    : period === 'month' ? `${year}年${month + 1}月` : `${year}年${shortDate(focus)}`
  const periodLabel = period === 'week' ? '本周' : period === 'month' ? `${month + 1}月` : shortDate(focus)
  const days = new Set<string>()
  const records = data.meals.filter(meal => {
    const key = dayKey(new Date(meal.savedAt))
    days.add(key)
    if (period === 'week') return inWeek(key)
    return period === 'month' ? key.startsWith(monthKey) : key === focusKey
  }).sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt))
  const total = records.reduce((sum, meal) => sum + meal.total, 0)
  const people = records.reduce((sum, meal) => sum + meal.people, 0)

  function show(next: Period, date: Date) {
    setPeriod(next)
    setFocus(date)
  }

  function save(meal: Meal) {
    if (!commit({ ...data, meals: [meal, ...data.meals] })) return false
    setAdding(false)
    show('day', new Date(meal.savedAt))
    notify('已补录用餐记录')
    return true
  }

  function remove() {
    const ids = new Set(removing.map(item => item.id))
    if (!commit({ ...data, meals: data.meals.filter(item => !ids.has(item.id)) })) {
      return setRemoveFailed(true)
    }
    setRemoving([])
    notify('已删除用餐记录')
  }

  return <section className="history-view workspace-columns" aria-label="用餐记录">
    <aside className="panel history-calendar" aria-label="用餐日历">
      <div className="history-row">
        <strong>{year}年{month + 1}月</strong>
        <div className="history-actions">
          <IconButton label="上个月" onClick={() => show('month', new Date(year, month - 1, 1))}><ChevronLeft /></IconButton>
          <button className="history-link" onClick={() => show('day', today)}>今天</button>
          <IconButton label="下个月" onClick={() => show('month', new Date(year, month + 1, 1))}><ChevronRight /></IconButton>
        </div>
      </div>
      <div className="history-days">
        {weekdays.map(day => <span key={day}>{day}</span>)}
        {Array.from({ length: new Date(year, month + 1, 0).getDate() }, (_, index) => {
          const date = new Date(year, month, index + 1)
          const key = dayKey(date)
          const active = period === 'day' && key === focusKey
          return <button key={key} aria-pressed={active} aria-current={key === todayKey ? 'date' : undefined}
            disabled={date > today && !days.has(key)}
            className={period === 'week' && inWeek(key) ? 'history-week' : ''}
            style={index === 0 ? { gridColumnStart: (first.getDay() + 6) % 7 + 1 } : undefined}
            aria-label={`${shortDate(date)}${days.has(key) ? '，有记录' : ''}`}
            onClick={() => show(active ? 'month' : 'day', date)}>
            {index + 1}{days.has(key) && <i />}
          </button>
        })}
      </div>
      <small><i />有用餐记录</small>
      <section className="history-summary">
        <h3>{periodLabel}统计</h3>
        <dl>
          <div><dt>用餐次数</dt><dd>{records.length}</dd></div>
          <div><dt>累计人次</dt><dd>{people}</dd></div>
          <div><dt>总花费</dt><dd className="history-cost">¥{yuan(total)}</dd></div>
          <div><dt>每人每餐</dt><dd>{people ? `¥${yuan(Math.round(total / people))}` : '—'}</dd></div>
        </dl>
      </section>
    </aside>

    <div className="history-detail">
      <div className="panel history-filter">
        <div className="history-row history-toolbar">
          <div className="history-tabs">
            <button aria-pressed={period === 'week'} onClick={() => show('week', today)}>本周</button>
            <button aria-pressed={period === 'month'} onClick={() => show('month', focus)}>整月</button>
          </div>
          <span>{title}</span>
          <button className="btn primary" onClick={() => setAdding(true)}><Plus />补录用餐</button>
        </div>
      </div>
      {!records.length && <div className="panel history-empty">
        <Soup />
        <strong>{periodLabel}还没有用餐记录</strong>
        <span>在点菜页保存菜单后，就能在这里查看。</span>
      </div>}
      {records.length > 0 && <div className="panel history-list" key={period + title}>
        {records.map(meal => {
          const date = new Date(meal.savedAt)
          return <article key={meal.id} className="history-meal">
            <div className="history-row">
              <strong>{shortDate(date)} · 周{weekdays[(date.getDay() + 6) % 7]}　{time(date)}</strong>
              <b>¥{yuan(meal.total)}</b>
            </div>
            <ul className="history-dishes">
              {meal.dishes.map(dish => <li key={dish.id}><DishArt dish={dish} />{dish.name}</li>)}
            </ul>
            <div className="history-row">
              <span>{meal.people} 人 · {meal.dishes.length} 道菜 · 人均 ¥{yuan(Math.round(meal.total / meal.people))}</span>
              <div className="history-actions">
                <button className="btn" onClick={() => reuse(meal)}><RotateCcw />复用菜单</button>
                <IconButton label="删除这餐" onClick={() => { setRemoveFailed(false); setRemoving([meal]) }}><Trash2 /></IconButton>
              </div>
            </div>
          </article>
        })}
        {period !== 'day' && records.length > 1 &&
          <button className="history-link" onClick={() => { setRemoveFailed(false); setRemoving(records) }}>
            清空{period === 'week' ? '本周' : '所选月份'}记录
          </button>}
      </div>}
    </div>
    {adding && <Backfill dishes={data.dishes} date={backfillDate}
      close={() => setAdding(false)} save={save} />}
    {removing.length > 0 && <Modal title="删除用餐记录" onClose={() => setRemoving([])}>
      <p className="history-warning">确定删除 {removing.length > 1
        ? title + ' 的 ' + removing.length + ' 条记录'
        : dayKey(new Date(removing[0].savedAt)) + ' 的这餐（¥' + yuan(removing[0].total) + '）'}吗？删除后无法恢复。</p>
      {removeFailed && <p role="alert">未能删除记录，请检查浏览器存储权限。</p>}
      <div className="history-actions">
        <button className="btn" onClick={() => setRemoving([])}>取消</button>
        <button className="btn danger" onClick={remove}>确认删除</button>
      </div>
    </Modal>}
  </section>
}
