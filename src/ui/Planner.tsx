import { useRef, useState } from 'react'
import { Check, ChevronRight, Clipboard, ConciergeBell, ListPlus, Lock, LockOpen, Plus, RefreshCw, Save, X } from 'lucide-react'
import { bill, yuan } from '../domain/money'
import { defaults, describeMix, describePlan, hasConflict, manual, menuText, plan, selectedDishes, shuffle, snapshot, swap, type Draft } from '../domain/planning'
import type { Dish, LunchData, Settings } from '../domain/types'
import { DishArt, DishChoices, DishPicker, IconButton, Modal, roleNames } from './common'
import SettingsPanel from './SettingsPanel'
import { useMediaQuery } from './useMediaQuery'
import './planner.css'

interface Props {
  data: LunchData
  draft: Draft
  setDraft: (draft: Draft) => void
  commit: (data: LunchData) => boolean
  notify: (message: string) => void
}

function BillDetails({ dishes, draft, close, copy, clear }: {
  dishes: Dish[]
  draft: Draft
  close: () => void
  copy: (text: string) => void
  clear: () => void
}) {
  const [variant, setVariant] = useState(0)
  const s = draft.settings
  const { subtotal, fee, saved, due, each } = bill(dishes, s)
  const names = dishes.map(d => d.name).join('、')
  const reviews = [
    '今天 ' + s.people + ' 个人在江西小炒点了' + names + '。这桌搭配很合心意，大家围着一桌热菜，边吃边聊。结账一共 ¥' + yuan(due) + '，人均 ¥' + yuan(each, true) + '，下次还想再来。',
    '中午来江西小炒聚餐，' + names + '摆了一桌。最喜欢的是' + dishes[0].name + '，吃起来特别下饭。这顿算下来每人 ¥' + yuan(each, true) + '，是会推荐给朋友的家常小馆。',
  ]
  const [text, setText] = useState(reviews[0])
  return <Modal title="菜单明细" onClose={close}>
    <p className="explanation">{describePlan(dishes, s, draft.fixed.length)}</p>
    <dl className="bill-list">
      <div><dt>菜品小计</dt><dd>¥{yuan(subtotal, true)}</dd></div>
      <div><dt>餐具费 · {s.people} 人 × ¥{yuan(s.fee)}</dt><dd>¥{yuan(fee, true)}</dd></div>
      <div><dt>优惠 · 实付 {s.discount}%</dt><dd>−¥{yuan(saved, true)}</dd></div>
      <div><dt>合计</dt><dd>¥{yuan(due, true)}</dd></div>
    </dl>
    <div className="review">
      <div><b>用餐评价草稿</b><button onClick={() => {
        setText(reviews[1 - variant])
        setVariant(1 - variant)
      }}><RefreshCw />换一条</button></div>
      <textarea aria-label="用餐评价草稿" value={text} onChange={e => setText(e.target.value)} rows={4} />
      <div><button className="btn danger" onClick={clear}>清空本桌</button>
        <button className="btn" onClick={() => copy(text)} disabled={!text.trim()}><Clipboard />复制评价</button>
      </div>
    </div>
  </Modal>
}

export default function Planner({ data, draft, setDraft, notify, commit }: Props) {
  const [modal, setModal] = useState<'add' | 'details' | null>(null)
  const [copyFallback, setCopyFallback] = useState('')
  const menuList = useRef<HTMLUListElement>(null)
  const showPicker = useMediaQuery('(min-width: 1200px)')
  const { ids, fixed, settings } = draft
  const dishes = selectedDishes(data, ids)
  const conflict = dishes.find(dish => hasConflict(dish, settings))
  const error = draft.error ?? (conflict && '「' + conflict.name + '」与忌口冲突，请移除或调整设置。')
  const { subtotal, fee, saved: discount, due, each, left } = bill(dishes, settings)
  const saved = !!draft.savedId && data.meals.some(meal => meal.id === draft.savedId)
  const same = (other: Draft) => other.ids.length === ids.length && ids.every(id => other.ids.includes(id))

  function adjust(patch: Partial<Settings>) {
    if (Object.entries(patch).every(([key, value]) =>
      JSON.stringify(settings[key as keyof Settings]) === JSON.stringify(value))) return
    setDraft(plan(data, { ...settings, ...patch }, draft))
  }
  function draw() {
    const next = shuffle(data, draft)
    if (!next.error && same(next)) return notify('没有其他合适的组合，请调整筛选或解锁菜品')
    setDraft(next)
  }
  function toggle(id: number) {
    const locked = fixed.includes(id) ? fixed.filter(item => item !== id) : [...fixed, id]
    const next = { ...draft, fixed: locked }
    setDraft(error ? plan(data, settings, next) : next)
  }
  function exchange(id: number) {
    const next = swap(data, draft, id)
    if (next === draft) return notify('没有符合预算和筛选条件的替换菜品')
    setDraft(next)
  }
  function remove(id: number) {
    const next = manual(draft, ids.filter(i => i !== id), fixed.filter(i => i !== id))
    setDraft(error ? plan(data, settings, next) : next)
  }
  const choices = {
    dishes: settings.excluded.length ? data.dishes.filter(dish => !hasConflict(dish, settings)) : data.dishes,
    selected: ids,
    onPick(dish: Dish) {
      if (conflict || ids.includes(dish.id)) return
      setDraft(manual(draft, [...ids, dish.id], [...fixed, dish.id]))
      setModal(null)
      notify('已加入并锁定' + dish.name)
      requestAnimationFrame(() => {
        const list = menuList.current
        if (list) list.scrollTop = list.scrollHeight
      })
    },
  }
  function save() {
    if (error || !dishes.length || saved) return
    const meal = snapshot(dishes, settings)
    if (commit({ ...data, meals: [meal, ...data.meals] })) {
      setDraft({ ...draft, savedId: meal.id })
      notify('已保存到用餐记录')
    }
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setModal(null)
      notify('已复制到剪贴板')
    } catch {
      setModal(null)
      setCopyFallback(text)
    }
  }

  return <>
    <div className="planner workspace-columns">
      <SettingsPanel settings={settings} categories={data.categories} change={adjust}
        reset={() => setDraft(plan(data, defaults))} shuffle={draw} empty={!dishes.length || !!error} />
      <section className="panel menu">
        <div className="panel-head">
          <h2><ConciergeBell />今日菜单 <small>{dishes.length} 道菜</small></h2>
          <span className="menu-mix">{describeMix(dishes)}</span>
          <button className="btn outline" disabled={!!conflict} onClick={() => setModal('add')}><Plus />加菜</button>
        </div>
        {error && <p className="plan-warning" role="alert">{error}</p>}
        {!dishes.length && <div className="empty-plan">
          <ConciergeBell />{error ? '调整设置后会重新配菜' : '点「配一桌」或手动加菜'}
        </div>}
        <ul className="dish-list" ref={menuList} aria-label="今日菜单" aria-live="polite">
          {dishes.map(dish => {
            const locked = fixed.includes(dish.id)
            return <li key={dish.id}>
              <DishArt dish={dish} />
              <div className="dish-name">
                <strong>{dish.name}</strong>
                <small>{roleNames[dish.role]} · {dish.category}</small>
              </div>
              <b>¥{yuan(dish.price)}</b>
              <div className="dish-actions">
                <IconButton label={(locked ? '解锁' : '锁定') + dish.name} active={locked} onClick={() => toggle(dish.id)}>
                  {locked ? <Lock /> : <LockOpen />}
                </IconButton>
                <IconButton label={'替换' + dish.name} disabled={locked} onClick={() => exchange(dish.id)}><RefreshCw /></IconButton>
                <IconButton label={'移除' + dish.name} onClick={() => remove(dish.id)}><X /></IconButton>
              </div>
            </li>
          })}
        </ul>
        {dishes.length > 0 && !error && <>
          {left < 0 && <p className="plan-warning" role="alert">手选菜单超出预算 ¥{yuan(-left, true)}，换桌时会按预算重新配菜。</p>}
          <dl className="menu-cost">
            <div><dt>菜品小计</dt><dd>¥{yuan(subtotal)}</dd></div>
            <div><dt>餐具费 · {settings.people} 人</dt><dd>¥{yuan(fee)}</dd></div>
            <div><dt>优惠</dt><dd>{discount > 0 && '−'}¥{yuan(discount)}</dd></div>
            <div><dt>{left < 0 ? '超出预算' : '预算剩余'}</dt><dd>¥{yuan(Math.abs(left))}</dd></div>
          </dl>
          <div className="checkout">
            <button className="total" onClick={() => setModal('details')} aria-label="查看菜单明细与评价" title="查看菜单明细与评价">
              <strong>合计 <b>¥{yuan(due, true)}</b></strong>
              <span>人均 ¥{yuan(each, true)} <em>明细<ChevronRight /></em></span>
            </button>
            <div className="checkout-actions">
              <button className="btn outline" onClick={() => copy(menuText(dishes, settings))}><Clipboard />复制菜单</button>
              <button className="btn primary" disabled={saved} onClick={save}>
                {saved ? <><Check />已保存</> : <><Save />保存菜单</>}
              </button>
            </div>
          </div>
        </>}
      </section>
      {showPicker && <aside className="panel quick-add" aria-label="快捷加菜">
        <div className="panel-head">
          <h2><ListPlus />加菜</h2>
          <span>{choices.dishes.length} 道可选</span>
        </div>
        <DishChoices {...choices} inline disabled={!!conflict} />
      </aside>}
    </div>
    {modal === 'add' && <DishPicker {...choices} onClose={() => setModal(null)} />}
    {modal === 'details' && dishes.length > 0 && !error && <BillDetails {...{ dishes, draft, copy }}
      close={() => setModal(null)} clear={() => { setDraft(manual(draft, [], [])); setModal(null) }} />}
    {copyFallback && <Modal title="请选择并复制" onClose={() => setCopyFallback('')}>
      <textarea autoFocus onFocus={e => e.target.select()} readOnly rows={6} value={copyFallback} />
    </Modal>}
  </>
}
