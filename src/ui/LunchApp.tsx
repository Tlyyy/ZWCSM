'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { CalendarDays, ChevronDown, CloudUpload, CookingPot, Layers, Soup, Store } from 'lucide-react'
import { DATA_KEY, loadLocal, saveLocal } from '../data/storage'
import { loadSettings, PREF_KEY, REV_KEY } from '../data/preferences'
import { hasConflict, manual, plan, reconcile, selectedDishes, type Draft } from '../domain/planning'
import type { LunchData, Meal } from '../domain/types'
import Planner from './Planner'
import './workspace.css'

const Catalog = dynamic(() => import('./Catalog'))
const History = dynamic(() => import('./History'))
const DataManager = dynamic(() => import('./DataManager'))

const tabs = [
  ['今日点菜', CookingPot], ['用餐记录', CalendarDays], ['菜品管理', Layers],
] as const

type Session = { data: LunchData; draft: Draft; revision: string | null; stored: string | null }

function readSession(): Session {
  const data = loadLocal(localStorage)
  const settings = loadSettings(localStorage, data.categories)
  return {
    data, draft: plan(data, settings),
    revision: localStorage.getItem(REV_KEY), stored: localStorage.getItem(DATA_KEY),
  }
}

export default function LunchApp() {
  const [session, setSession] = useState<Session>()
  const [error, setError] = useState('')
  const [tab, setTab] = useState(0)
  const [managing, setManaging] = useState(false)
  const [notice, show] = useState<{ text: string }>()

  function notify(text: string) { show({ text }) }

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => show(undefined), 3200)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    function load() {
      try {
        const next = readSession()
        setSession(current => current ? { ...next, draft: reconcile(next.data, current.draft) } : next)
        setError('')
      } catch (cause) {
        setSession(undefined)
        setError(cause instanceof Error ? cause.message : '浏览器存储不可用。')
      }
    }
    function refresh(event: StorageEvent) {
      if (event.key !== DATA_KEY && event.key !== REV_KEY && event.key !== null) return
      load()
      setManaging(false)
      show({ text: '已载入其他标签页的更新' })
    }
    load()
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [])

  if (!session) return <main className="startup" role="status">
    <Soup /><h1>中午吃什么</h1>
    {error ? <>
      <p role="alert">{error} 原始数据未被覆盖。可选择备份文件恢复。</p>
      <input aria-label="恢复备份" type="file" accept=".json" onChange={async event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (!file) return
        try {
          const { importBackup } = await import('../data/storage')
          const data = importBackup(await file.text())
          if (!window.confirm('用备份中的 ' + data.dishes.length + ' 道菜和 ' + data.meals.length + ' 条记录替换损坏的数据？')) return
          const raw = localStorage.getItem(DATA_KEY)
          if (raw) localStorage.setItem(DATA_KEY + ':damaged', raw)
          localStorage.removeItem(REV_KEY)
          saveLocal(localStorage, data)
          setSession(readSession())
        } catch (cause) { setError(cause instanceof Error ? cause.message : '恢复失败。') }
      }}/>
    </> : <p>正在准备菜单…</p>}
  </main>

  const { data, draft, revision, stored } = session
  function setDraft(next: Draft) {
    setSession(current => current && { ...current, draft: next })
    try { localStorage.setItem(PREF_KEY, JSON.stringify(next.settings)) }
    catch { notify('无法保存偏好设置，请检查浏览器存储空间') }
  }

  function commit(next: LunchData, replace = false) {
    try {
      if (localStorage.getItem(DATA_KEY) !== stored) {
        notify('其他标签页已更改数据，请刷新后重试')
        return false
      }
      saveLocal(localStorage, next)
      let newDraft = draft
      if (replace) newDraft = plan(next, loadSettings(localStorage, next.categories))
      else if (data.dishes !== next.dishes || data.categories !== next.categories) newDraft = reconcile(next, draft)
      setSession({ data: next, draft: newDraft, revision, stored: localStorage.getItem(DATA_KEY) })
      return true
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : '保存失败')
      return false
    }
  }

  function setRevision(value: string | null) {
    setSession(current => current && { ...current, revision: value })
    try {
      if (value) localStorage.setItem(REV_KEY, value)
      else localStorage.removeItem(REV_KEY)
    } catch { notify('下次打开时需重新拉取云端版本') }
  }

  function reuse(meal: Meal) {
    const ids = selectedDishes(data, meal.dishes.map(d => d.id))
      .filter(dish => !hasConflict(dish, draft.settings)).map(d => d.id)
    if (!ids.length) return notify('这桌菜已下架或与当前忌口冲突')
    const settings = { ...draft.settings, people: meal.people, count: ids.length <= 12 ? ids.length : 0 }
    setDraft(manual({ ...draft, settings }, ids, []))
    setTab(0)
    notify(ids.length < meal.dishes.length ? '已跳过下架或与忌口冲突的菜品，按现价计算' : '已按当前菜单价格重新计算')
  }

  return <div className="app-shell">
    <header className="site-header">
      <div className="wrap topbar">
        <button className="brand" onClick={() => setTab(0)}><span />中午吃什么</button>
        <nav aria-label="主导航">
          {tabs.map(([name, Icon], index) => <button key={name} onClick={() => setTab(index)}
            aria-current={tab === index ? 'page' : undefined}><Icon />{name}</button>)}
        </nav>
        <button className="btn data-open" onClick={() => setManaging(true)}>
          <CloudUpload />数据管理<ChevronDown />
        </button>
      </div>
    </header>
    <main className="wrap workspace">
      <section className="banner">
        <div>
          <h1>{tab === 0 ? '今天吃点啥？' : tabs[tab][0]}</h1>
          <p><Store />江西小炒<span>·</span>
            {tab === 1 ? data.meals.length + ' 条用餐记录' : data.dishes.length + ' 道菜可选'}
          </p>
        </div>
        <div className="mascot" aria-hidden="true" />
      </section>
      <div className="workspace-body">
        {tab === 0 && <Planner {...{ data, draft, setDraft, commit, notify }} />}
        {tab === 1 && <History {...{ data, commit, notify, reuse }} />}
        {tab === 2 && <Catalog {...{ data, commit, notify }} />}
      </div>
    </main>
    {managing && <DataManager {...{ data, notify, revision, setRevision }}
      replace={next => commit(next, true)} onClose={() => setManaging(false)} />}
    {notice && <div className="toast" role="status">{notice.text}</div>}
  </div>
}
