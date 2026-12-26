import assert from 'node:assert/strict'
import test from 'node:test'
import { catalog } from './catalog'
import { dayKey, recentIds, weekStart } from './dates'
import { bill, toFen, yuan } from './money'
import {
  defaults, describePlan, hasConflict, manual, menuText, plan, reconcile,
  selectedDishes, shuffle, snapshot, swap,
} from './planning'
import type { LunchData, Meal } from './types'

const data: LunchData = {
  version: 3, dishes: catalog, categories: [...new Set(catalog.map(d => d.category))], meals: [],
}
const now = new Date(2026, 0, 4, 12) // 周日，当周周一在上一年

function mealAt(date: Date, ...ids: number[]): Meal {
  const dishes = selectedDishes(data, ids)
  return {
    id: String(date.getTime()), savedAt: date.toISOString(), dishes,
    people: defaults.people, total: bill(dishes, defaults).due,
  }
}

test('跨年的整个自然周都从本地周一零点计算，不改动输入日期', () => {
  for (let i = 0; i < 7; i++) {
    const date = new Date(2025, 11, 29 + i, 23, 59, 59, 999)
    const original = date.getTime()
    assert.equal(weekStart(date).getTime(), new Date(2025, 11, 29).getTime())
    assert.equal(date.getTime(), original)
  }
  assert.equal(dayKey(weekStart(new Date(2026, 0, 5))), '2026-01-05')
})

test('近期去重包含周一和当前时刻，排除窗口外及未来记录，支持关闭', () => {
  const meals = [
    mealAt(new Date(2025, 11, 21, 23, 59, 59, 999), 1),
    mealAt(new Date(2025, 11, 22), 2),
    mealAt(new Date(2025, 11, 28, 23, 59, 59, 999), 3),
    mealAt(new Date(2025, 11, 29), 4, 5),
    mealAt(now, 4, 6),
    mealAt(new Date(now.getTime() + 1), 7),
  ]
  assert.deepEqual(recentIds(meals, 0, now), [])
  assert.deepEqual(recentIds(meals, 1, now), [4, 5, 6])
  assert.deepEqual(recentIds(meals, 2, now), [2, 3, 4, 5, 6])

  const first = plan(data, defaults, undefined, now)
  const withHistory = { ...data, meals: [mealAt(now, ...first.ids)] }
  const next = plan(withHistory, defaults, undefined, now)
  assert.equal(next.error, undefined)
  assert.ok(next.ids.every(id => !first.ids.includes(id)))
})

test('连续换桌八次不重复整套菜单，历史有界且换桌后清除已保存标记', () => {
  const seen = new Set<string>()
  let draft = plan(data, defaults, undefined, now)
  for (let round = 0; round <= 8; round++) {
    assert.equal(draft.error, undefined)
    assert.equal(draft.previous.length, round)
    assert.equal(draft.savedId, undefined)
    assert.equal(new Set(draft.ids).size, 4)
    assert.ok(bill(selectedDishes(data, draft.ids), defaults).left >= 0)
    seen.add([...draft.ids].sort((a, b) => a - b).join(','))
    draft = shuffle(data, { ...draft, savedId: 'old' }, now)
  }
  assert.equal(seen.size, 9)
  assert.equal(draft.previous.length, 8)
})

test('替换中间一道只改变原位置，锁定的菜保持原位，无候选时保留原方案', () => {
  const first = plan(data, defaults, undefined, now)
  const [a, b, c, d] = first.ids
  const draft = manual(first, [a, b, c, d], [c])
  assert.deepEqual(swap(data, draft, c, now), draft)
  const onlySelected = { ...data, dishes: selectedDishes(data, draft.ids) }
  assert.deepEqual(swap(onlySelected, draft, b, now), draft)
  const next = swap(data, draft, b, now)
  assert.deepEqual(next.fixed, [c])
  assert.deepEqual(next.ids, [a, next.ids[1], c, d])
  assert.ok(!draft.ids.includes(next.ids[1]))
  assert.deepEqual(draft.ids, [a, b, c, d])
  assert.ok(bill(selectedDishes(data, next.ids), defaults).left >= 0)
})

test('锁定菜与忌口冲突时保留锁定项供解锁，解锁后按新条件配菜', () => {
  const settings = { ...defaults, excluded: ['辣口'] }
  const conflict = catalog.find(dish => hasConflict(dish, settings))
  assert.ok(conflict)
  const locked = manual(plan(data, defaults, undefined, now), [conflict.id], [conflict.id])
  const blocked = plan(data, settings, locked, now)
  assert.match(blocked.error ?? '', /忌口/)
  assert.deepEqual(blocked.ids, [conflict.id])
  assert.deepEqual(blocked.fixed, blocked.ids)
  const unlocked = manual(blocked, blocked.ids, [])
  assert.equal(unlocked.error, undefined)
  const next = shuffle(data, unlocked, now)
  assert.equal(next.error, undefined)
  assert.ok(selectedDishes(data, next.ids).every(dish => !hasConflict(dish, settings)))
})

test('金额按分解析，折后总额和人均在半分处分别进位，复制文本与账单一致', () => {
  assert.equal(toFen('0.29'), 29)
  assert.equal(toFen('18.5'), 1850)
  assert.equal(yuan(1800), '18')
  assert.equal(yuan(1800, true), '18.00')
  for (const invalid of ['', '-1', '1e2', '0.005']) assert.ok(Number.isNaN(toFen(invalid)))
  const dishes = [{ ...catalog[0], price: toFen('18.05') }]
  const settings = { ...defaults, people: 2, budget: 2000, fee: 100, discount: 90 }
  assert.deepEqual(bill(dishes, settings), {
    subtotal: 1805, fee: 200, due: 1805, saved: 200, each: 903, left: 195,
  })
  assert.match(menuText(dishes, settings), /合计 ¥18\.05，人均 ¥9\.03/)
  assert.match(describePlan(dishes, settings, 1), /¥1\.95/)
})

test('四周内常吃的菜降权，不排除时仍能作为唯一候选', () => {
  const settings = { ...defaults, count: 1, weeks: 0 }
  const pool = { ...data, dishes: catalog.filter(d => d.id === 3 || d.id === 4) }
  const [a] = plan(pool, settings, undefined, now).ids
  pool.meals = [mealAt(new Date(2025, 11, 26), a)]
  assert.ok(!plan(pool, settings, undefined, now).ids.includes(a))
  assert.deepEqual(plan({ ...pool, dishes: pool.dishes.filter(d => d.id === a) }, settings, undefined, now).ids, [a])
})

test('单菜重抽时即使存在极强价格偏好，也能切换到其他可选菜', () => {
  const pool = { ...data, dishes: catalog.filter(d => d.id === 3 || d.id === 52) }
  const single = plan(pool, { ...defaults, count: 1 }, undefined, now)
  assert.deepEqual(single.ids, [52])
  assert.deepEqual(shuffle(pool, single, now).ids, [3])
  assert.deepEqual(shuffle(pool, { ...single, fixed: single.ids }, now).ids, single.ids)
})

test('快照保留保存时的总额、菜价和标签，不受后续调价或编辑影响', () => {
  const dishes = structuredClone(catalog.slice(0, 3))
  const saved = snapshot(dishes, defaults)
  const before = structuredClone(saved)
  assert.equal(saved.total, bill(dishes, defaults).due)
  assert.equal(saved.people, defaults.people)
  dishes[0].price += 100
  dishes[0].name = '新菜名'
  dishes[0].tags.push('大菜')
  dishes.pop()
  assert.deepEqual(saved, before)
})

test('修改菜谱时保留手选桌，未变价不丢失保存标记，删除菜品时解除对应锁定', () => {
  const menu = structuredClone(data)
  const draft = manual(plan(menu, defaults), [1, 2, 3], [1, 3])
  const saved = snapshot(selectedDishes(menu, draft.ids), defaults)
  menu.meals.push(saved)
  draft.savedId = saved.id
  menu.dishes[4].rating = 5
  assert.deepEqual(reconcile(menu, draft), draft)
  menu.dishes[0].price += 1
  assert.equal(reconcile(menu, draft).savedId, undefined)
  menu.dishes.shift()
  const changed = reconcile(menu, draft)
  assert.deepEqual(changed.ids, [2, 3])
  assert.deepEqual(changed.fixed, [3])
})
