import assert from 'node:assert/strict'
import test from 'node:test'
import { catalog, dishTags, tags } from './catalog'
import { restaurant } from './restaurant'

// 按原图各栏目从左栏到右栏、从上至下核对元价。特色菜略去两行重复项。
const prices = {
  特色菜: [98, 138, 55, 42, 48, 55, 48, 55, 32, 50, 45, 58, 35, 35, 42, 38, 38],
  荤菜类: [45, 39, 42, 45, 35, 38, 32, 48, 58, 35, 35, 28, 45, 42, 20, 35, 35, 42, 32],
  凉菜类: [38, 30, 15, 45, 10],
  鱼类: [58, 58, 38, 58, 45, 58],
  家常小炒: [25, 25, 20, 20, 20, 18, 18, 20, 18, 18, 20, 18, 16, 18, 18, 18, 20, 15, 20, 18, 35],
  田园时蔬: [13, 15, 15, 13, 15, 15, 13, 13, 18, 13, 15],
  暖味汤类: [13, 13, 15, 13, 15, 15, 48, 20],
  干锅类: [55, 55, 58, 55, 28, 28, 45, 45, 30, 30, 30],
}

test('两张实拍菜单共 100 行，合并 2 行后逐栏核对数量和价格', () => {
  assert.equal(restaurant.length, 98)
  for (const [category, amounts] of Object.entries(prices)) {
    const items = restaurant.filter(d => d.category === category)
    assert.deepEqual(items.map(d => d.price), amounts.map(yuan => yuan * 100), category)
  }
})

test('同名同价菜只出现一次，原图两道近似名称的白菜均保留', () => {
  assert.equal(new Set(restaurant.map(d => d.name)).size, 98)
  const check = (name: string, category: string, price: number) => {
    const matches = restaurant.filter(d => d.name === name)
    assert.deepEqual(matches.map(d => [d.category, d.price]), [[category, price]])
  }
  check('水煮牛肉', '特色菜', 5500)
  check('干锅牛蛙', '干锅类', 5500)
  check('酸辣白菜', '田园时蔬', 1300)
  check('酸辣大白菜', '田园时蔬', 1300)
  check('火爆肥肠', '荤菜类', 4200)
  check('山药玉米排骨汤', '暖味汤类', 4800)
})

test('同名菜保留旧编号，新菜编号独立，标签与价格和菜型一致', () => {
  const prior = new Map(catalog.map(d => [d.name, d.id]))
  assert.equal(new Set(restaurant.map(d => d.id)).size, restaurant.length)
  for (const dish of restaurant) {
    if (prior.has(dish.name)) assert.equal(dish.id, prior.get(dish.name))
    assert.deepEqual(dish.tags, dishTags(dish))
    assert.ok(dish.tags.every(tag => tags.includes(tag)))
    if (dish.category === '凉菜类') assert.equal(dish.role, 'other')
    if (dish.category === '暖味汤类') assert.equal(dish.role, 'soup')
  }
  const added = restaurant.filter(d => !catalog.some(old => old.id === d.id))
  assert.equal(added.length, 21)
  assert.ok(added.every(d => d.id >= 2001))
})
