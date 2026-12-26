import { ChevronRight, Dices, Minus, Plus, RotateCw, SlidersHorizontal } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { tags } from '../domain/catalog'
import { toFen, yuan } from '../domain/money'
import { targetCount } from '../domain/recommend'
import type { Mode, Settings } from '../domain/types'
import { Modal, TagGroup } from './common'

const modes: Record<Mode, string> = {
  normal: '正常吃', light: '清淡点', hearty: '下饭点', budget: '省钱点', treat: '吃好点',
}

interface Props {
  settings: Settings
  categories: string[]
  change: (patch: Partial<Settings>) => void
  reset: () => void
  shuffle: () => void
  empty: boolean
}

function Advanced({ settings, categories, change, close }: Pick<Props, 'settings'|'categories'|'change'> & { close: () => void }) {
  const [excluded, setExcluded] = useState(settings.excluded)
  const [error, setError] = useState('')
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const fee = toFen(String(fields.get('fee')))
    if (!Number.isInteger(fee)) return setError('请填写有效餐具费，最多保留两位小数。')
    change({
      fee, discount: Number(fields.get('discount')), category: String(fields.get('category')),
      minRating: Number(fields.get('minRating')), excluded,
    })
    close()
  }
  return <Modal title="更多设置" onClose={close}>
    <form className="advanced" onSubmit={apply}>
      <label>餐具费（元 / 人）<input name="fee" defaultValue={yuan(settings.fee)} type="number" required min={0} max={999.99} step="0.01" /></label>
      <label>实付比例（%）<input name="discount" defaultValue={settings.discount} type="number" min={1} max={100} required /></label>
      <label>菜品分类<select name="category" defaultValue={settings.category}>
        <option value="">全部分类</option>{categories.map(c => <option key={c}>{c}</option>)}
      </select></label>
      <label>最低评分<select name="minRating" defaultValue={settings.minRating}>
        <option value={0}>不限</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} 星及以上</option>)}
      </select></label>
      <p>餐具费和菜价一起打折，九折填 90。未评分的菜仍可参与推荐。</p>
      <section>
        <h3>忌口与排除项</h3>
        <TagGroup options={tags} selected={excluded} onChange={setExcluded} />
        <p>锁定菜跳过分类、评分和近期筛选，仍需满足忌口与预算。食材和口味标签根据菜名估计，可在菜品管理中修改。</p>
      </section>
      {error && <p role="alert">{error}</p>}
      <button className="btn primary" type="submit">应用设置</button>
    </form>
  </Modal>
}

export default function SettingsPanel(props: Props) {
  const { settings: s, change, reset, shuffle, empty } = props
  const [more, setMore] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const value = editing === null ? s.budget : toFen(editing)
  const invalid = !(value >= 1 && value <= 9999999)
  return <aside className="panel controls">
    <div className="panel-head">
      <h2><SlidersHorizontal />配餐设置</h2>
      <button className="reset" onClick={() => { setEditing(null); reset() }}><RotateCw />重置</button>
    </div>
    <div className="fields">
      <div className="field">
        用餐人数
        <div className="stepper">
          <button aria-label="减少人数" disabled={s.people <= 1} onClick={() => change({ people: s.people - 1 })}><Minus /></button>
          <b>{s.people} 人</b>
          <button aria-label="增加人数" disabled={s.people >= 100} onClick={() => change({ people: s.people + 1 })}><Plus /></button>
        </div>
      </div>
      <label className="field">总预算
        <span className="amount">¥<input type="text" aria-label="总预算" inputMode="decimal" maxLength={8}
          value={editing ?? yuan(s.budget)} aria-invalid={invalid}
          onChange={event => {
            const text = event.target.value
            setEditing(text)
            const budget = toFen(text)
            if (budget > 0 && budget <= 9999999) change({ budget })
          }}
          onBlur={() => setEditing(null)}
          onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
          {invalid && <small>请输入 0.01 至 99999.99 元</small>}
        </span>
      </label>
      <label className="field">菜品数量
        <select value={s.count} onChange={e => change({ count: Number(e.target.value) })}>
          <option value={0}>自动（{targetCount({ ...s, count: 0 })} 道）</option>
          {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1} 道</option>)}
        </select>
      </label>
      <label className="field">口味偏好
        <select value={s.mode} onChange={e => change({ mode: e.target.value as Mode })}>
          {Object.entries(modes).map(([mode, text]) => <option key={mode} value={mode}>{text}</option>)}
        </select>
      </label>
      <label className="field">避免重复
        <select value={s.weeks} onChange={e => change({ weeks: Number(e.target.value) })}>
          <option value={0}>不排除</option><option value={1}>本周吃过</option>
          {[2, 3, 4].map(n => <option key={n} value={n}>最近 {n} 周</option>)}
        </select>
      </label>
      <label className="field inline-filter">菜品分类
        <select value={s.category} onChange={event => change({ category: event.target.value })}>
          <option value="">全部分类</option>
          {props.categories.map(category => <option key={category}>{category}</option>)}
        </select>
      </label>
      <label className="field inline-filter">最低评分
        <select value={s.minRating} onChange={event => change({ minRating: Number(event.target.value) })}>
          <option value="0">不限</option>
          {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} 星及以上</option>)}
        </select>
      </label>
      <section className="inline-exclusions">
        <h3>忌口与排除项</h3>
        <TagGroup options={tags} selected={s.excluded} onChange={excluded => change({ excluded })} />
      </section>
    </div>
    <button className="more" onClick={() => setMore(true)}>更多设置
      <span>{s.excluded.length ? '排除 ' + s.excluded.length + ' 项' : ''}</span><ChevronRight />
    </button>
    <button className="btn primary shuffle" onClick={shuffle}><Dices />{empty ? '配一桌' : '换一桌'}</button>
    {more && <Advanced {...props} close={() => setMore(false)} />}
  </aside>
}
