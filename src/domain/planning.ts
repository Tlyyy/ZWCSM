import { dishTags } from './catalog'
import { recentIds, servingsSince } from './dates'
import { bill, yuan } from './money'
import { recommend, targetCount } from './recommend'
import type { Dish, LunchData, Meal, Settings } from './types'

export const defaults: Settings = {
  people: 4, budget: 10000, fee: 200, discount: 90, count: 0,
  mode: 'normal', minRating: 3, category: '', excluded: [], weeks: 1,
}

export interface Draft {
  settings: Settings
  ids: number[]
  fixed: number[]
  previous: number[][]
  turn: number
  error?: string
  savedId?: string
}

export function selectedDishes(data: LunchData, ids: number[]) {
  const byId = new Map(data.dishes.map(d => [d.id, d]))
  return ids.map(id => byId.get(id)).filter((dish): dish is Dish => !!dish)
}

export function hasConflict(dish: Dish, settings: Settings) {
  return dishTags(dish).some(tag => settings.excluded.includes(tag))
}

// An invalid request keeps locked dishes visible, so the user can unlock them.
export function plan(data: LunchData, settings: Settings, last?: Draft, now = new Date()): Draft {
  const previous = last?.previous ?? []
  const fixed = last?.fixed ?? []
  // 首桌用固定种子，只有主动换菜时才推进，调整设置再改回不会意外换掉整桌。
  const turn = last?.turn ?? 103
  const recent = recentIds(data.meals, settings.weeks, now)
  const history = servingsSince(data.meals, 4, now)
  const result = recommend(data.dishes, settings, { fixed, previous, seed: turn, recent, history })
  const ids = result.error ? fixed : result.ids
  return { settings, ids, fixed, previous, turn, error: result.error }
}

function remember(draft: Draft) {
  const previous = draft.ids.length ? [draft.ids, ...draft.previous].slice(0, 8) : draft.previous
  return { ...draft, previous, turn: draft.turn + 1, savedId: undefined }
}

export function shuffle(data: LunchData, draft: Draft, now = new Date()) {
  const next = plan(data, draft.settings, remember(draft), now)
  if (next.error || !next.ids.length) return next
  const same = (left: number[], right: number[]) => left.length === right.length && left.every(id => right.includes(id))
  const seen = (ids: number[]) => next.previous.some(past => same(past, ids))
  if (!seen(next.ids)) return next

  // 强偏好或候选很少时，降权仍可能得到原桌。逐一排除未锁菜，优先给出没出现过的组合。
  let fallback = next
  for (const id of draft.ids) {
    if (draft.fixed.includes(id)) continue
    const alternative = plan({ ...data, dishes: data.dishes.filter(d => d.id !== id) }, next.settings, next, now)
    if (alternative.error) continue
    if (!seen(alternative.ids)) return alternative
    if (same(fallback.ids, draft.ids)) fallback = alternative
  }
  return fallback
}

export function swap(data: LunchData, draft: Draft, id: number, now = new Date()) {
  if (!draft.ids.includes(id) || draft.fixed.includes(id)) return draft
  const next = remember(draft)
  const settings = { ...draft.settings, count: draft.ids.length }
  const result = recommend(data.dishes, settings, {
    fixed: draft.ids.filter(item => item !== id),
    recent: [id, ...recentIds(data.meals, settings.weeks, now)],
    history: servingsSince(data.meals, 4, now),
    previous: next.previous, seed: next.turn,
  })
  if (result.error) return draft
  const replacement = result.ids[result.ids.length - 1]
  return { ...next, ids: draft.ids.map(item => item === id ? replacement : item), error: undefined }
}

export function manual(draft: Draft, ids: number[], fixed: number[]): Draft {
  return { ...draft, ids, fixed, error: undefined, savedId: undefined }
}

// Catalogue edits must not silently replace a hand-picked table. Keep IDs and check
// their current prices, availability and dietary tags against the new catalogue.
export function reconcile(data: LunchData, draft: Draft): Draft {
  const settings = { ...draft.settings }
  if (!data.categories.includes(settings.category)) settings.category = ''
  const dishes = selectedDishes(data, draft.ids)
  const ids = dishes.map(d => d.id)
  const fixed = draft.fixed.filter(id => ids.includes(id))
  const next = { ...draft, settings, ids, fixed }
  if (draft.error) return plan(data, settings, next)
  const saved = data.meals.find(meal => meal.id === draft.savedId)
  const unchanged = saved && dishes.length === saved.dishes.length &&
    dishes.every((dish, i) => {
      const old = saved.dishes[i]
      return dish.id === old.id && dish.price === old.price && dish.name === old.name
    })
  return { ...next, savedId: unchanged ? draft.savedId : undefined }
}

export function snapshot(dishes: Dish[], settings: Settings): Meal {
  return {
    id: crypto.randomUUID?.() ?? String(Date.now()),
    savedAt: new Date().toISOString(),
    people: settings.people,
    total: bill(dishes, settings).due,
    dishes: structuredClone(dishes),
  }
}

export function describeMix(dishes: Dish[]) {
  const counts = (role: Dish['role']) => dishes.filter(d => d.role === role).length
  const parts = [counts('meat') + ' 荤', counts('veg') + ' 素', counts('other') + ' 配菜', counts('soup') + ' 汤']
  return parts.filter(part => !part.startsWith('0')).join('、')
}

export function describePlan(dishes: Dish[], settings: Settings, locked: number) {
  const diff = bill(dishes, settings).left
  const balance = diff < 0 ? '超出预算 ¥' + yuan(-diff) : '预算还剩 ¥' + yuan(diff)
  const target = targetCount(settings)
  const prefix = dishes.length === target ? '' : '原计划 ' + target + ' 道，'
  return prefix + describeMix(dishes)
    + (locked ? '，其中 ' + locked + ' 道已锁定' : '') + '。' + balance + '。'
}

export function menuText(dishes: Dish[], settings: Settings) {
  const { due, each } = bill(dishes, settings)
  return [
    '江西小炒 · ' + settings.people + ' 人用餐',
    ...dishes.map(d => d.name + ' ¥' + yuan(d.price)),
    '合计 ¥' + yuan(due, true) + '，人均 ¥' + yuan(each, true),
  ].join('\n')
}
