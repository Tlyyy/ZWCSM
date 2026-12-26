import { useState, type ReactNode } from 'react'
import { Download, ScanLine } from 'lucide-react'
import { reviewMenu } from '../domain/menu-update'
import { yuan } from '../domain/money'
import { restaurant } from '../domain/restaurant'
import type { Dish, LunchData } from '../domain/types'
import { Modal, roleNames } from './common'
import { download } from './download'
import './menu-update.css'

interface Props {
  data: LunchData
  commit: (next: LunchData) => boolean
  notify: (text: string) => void
}

function Group({ title, children }: { title: string; children: ReactNode[] }) {
  if (!children.length) return null
  return <details open={children.length <= 3}>
    <summary>{title} · {children.length} 道</summary>
    <ul>{children}</ul>
  </details>
}

function row(dish: Dish) {
  return <li key={dish.id}><span>{dish.name}</span><span>{dish.category} · ¥{yuan(dish.price)}</span></li>
}

function change({ before, after }: { before: Dish; after: Dish }) {
  const updates: string[] = []
  if (before.price !== after.price) updates.push(`¥${yuan(before.price)} → ¥${yuan(after.price)}`)
  if (before.category !== after.category) updates.push(`${before.category} → ${after.category}`)
  if (before.role !== after.role) updates.push(`${roleNames[before.role]} → ${roleNames[after.role]}`)
  for (const tag of before.tags) if (!after.tags.includes(tag)) updates.push(`移除「${tag}」`)
  for (const tag of after.tags) if (!before.tags.includes(tag)) updates.push(`添加「${tag}」`)
  return <li key={after.id}>
    <span>{before.name === after.name ? after.name : `${before.name} → ${after.name}`}</span>
    <span>{updates.join(' · ') || `¥${yuan(after.price)}`}</span>
  </li>
}

export default function MenuUpdate({ data, commit, notify }: Props) {
  const [preview, setPreview] = useState<LunchData | null>(null)
  const [error, setError] = useState('')
  const review = reviewMenu(data)
  if (!review) return null
  const { next, added, changed, removed, skipped } = review
  const renamedOrRepriced = changed.filter(({ before, after }) => before.name !== after.name || before.price !== after.price)
  const other = changed.filter(item => !renamedOrRepriced.includes(item))

  function apply() {
    if (!commit(next)) return setError('菜单没有更新，请检查本地数据后重试。')
    setPreview(null)
    notify('已按实拍菜单更新内置菜品')
  }

  function backup() {
    try {
      download(data, '更新前')
      setError('')
    } catch {
      setError('备份未能导出，请检查浏览器的下载设置。')
    }
  }

  return <>
    <div className="menu-update-entry">
      <button onClick={() => { setPreview(data); setError('') }}><ScanLine />核对实拍菜单</button>
      <span>有 {added.length + changed.length + removed.length} 道内置菜与照片版不同，确认后才会更新。</span>
    </div>
    {preview === data && <Modal title="核对实拍菜单" onClose={() => setPreview(null)}>
      <div className="menu-update-preview">
        <p>两张照片共整理出 {restaurant.length} 道菜。重复出现的水煮牛肉、干锅牛蛙各保留一份。</p>
        <Group title="新增或恢复">{added.map(row)}</Group>
        <Group title="调价或改名">{renamedOrRepriced.map(change)}</Group>
        <Group title="分类、类型或标签调整">{other.map(change)}</Group>
        <Group title="移出当前菜单">{removed.map(row)}</Group>
        {skipped.length > 0 && <p>与自建菜同名，本次跳过{skipped.map(item => `「${item.name}」`).join('、')}。</p>}
        <p>更新会覆盖内置菜品的手动修改，保留编号相同的菜品评分、自建菜和用餐记录。建议先导出备份。</p>
        {error && <p role="alert">{error}</p>}
        <div className="menu-update-actions">
          <button className="btn" onClick={backup}><Download />导出备份</button>
          <button className="btn" onClick={() => setPreview(null)}>取消</button>
          <button className="btn primary" onClick={apply}>确认更新内置菜品</button>
        </div>
      </div>
    </Modal>}
  </>
}
