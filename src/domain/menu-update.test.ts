import assert from 'node:assert/strict'
import test from 'node:test'
import { catalog } from './catalog'
import { reviewMenu } from './menu-update'
import { restaurant } from './restaurant'
import type { Dish, LunchData } from './types'

function local(source: Dish[]): LunchData {
  const dishes = structuredClone(source)
  return { version: 3, dishes, categories: [...new Set(dishes.map(d => d.category))], meals: [] }
}

test('旧菜单变更与实拍版逐项一致，预览不写入，应用后不再提示', () => {
  const data = local(catalog)
  const before = structuredClone(data)
  const review = reviewMenu(data)
  assert.ok(review)
  assert.deepEqual(data, before)
  assert.equal(review.added.length, 21)
  assert.equal(review.removed.length, 18)
  assert.equal(review.changed.filter(({ before, after }) => before.price !== after.price).length, 8)
  assert.equal(review.changed.filter(({ before, after }) => before.name !== after.name).length, 8)
  assert.deepEqual(review.next, local(restaurant))
  assert.equal(reviewMenu(review.next), null)
})

test('改名调价后按编号匹配评分，保留自建菜、自定义分类和历史快照', () => {
  const data = local(catalog)
  const changed = data.dishes.find(item => item.id === 54)!
  changed.rating = 5
  const custom = { ...data.dishes[0], id: 1775000000000, name: '每日特供', category: '自选' }
  data.dishes.push(custom)
  data.categories.push('自选', '临时分类')
  data.meals.push({
    id: '1', savedAt: '2026-06-10T04:30:00Z', people: 4, total: changed.price,
    dishes: [structuredClone(changed)],
  })
  const before = structuredClone(data)
  const review = reviewMenu(data)
  assert.ok(review)
  const updated = review.next.dishes.find(item => item.id === changed.id)
  assert.ok(updated)
  assert.notEqual(updated.name, changed.name)
  assert.notEqual(updated.price, changed.price)
  assert.equal(updated.rating, 5)
  assert.deepEqual(review.next.dishes.find(item => item.id === custom.id), custom)
  assert.ok(review.next.categories.includes('临时分类'))
  assert.ok(review.next.categories.includes('自选'))
  assert.deepEqual(review.next.meals, before.meals)
  assert.deepEqual(data, before)
  assert.equal(reviewMenu(review.next), null)
})

test('同名自建菜保留原编号、价格与评分，不重复新增', () => {
  const data = local(catalog)
  const incoming = restaurant.find(item => !catalog.some(old => old.id === item.id))!
  const custom = { ...incoming, id: 1775000000000, price: 1840, rating: 3 }
  data.dishes.push(custom)
  const review = reviewMenu(data)
  assert.ok(review)
  assert.deepEqual(review.skipped, [incoming])
  assert.deepEqual(review.next.dishes.filter(item => item.name === incoming.name), [custom])
  assert.equal(reviewMenu(review.next), null)
})

test('评分、标签顺序、菜品顺序变化不会触发重置，删除内置菜后可选择恢复', () => {
  const data = local(restaurant)
  data.dishes.reverse()
  for (const dish of data.dishes) {
    dish.rating = 4
    dish.tags.reverse()
  }
  assert.equal(reviewMenu(data), null)
  const deleted = data.dishes.pop()!
  const review = reviewMenu(data)
  assert.ok(review)
  assert.deepEqual(review.added.map(item => item.id), [deleted.id])
  assert.equal(review.changed.length, 0)
  assert.ok(review.next.dishes.filter(item => item.id !== deleted.id).every(item => item.rating === 4))
})
