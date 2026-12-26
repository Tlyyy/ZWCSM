import assert from 'node:assert/strict'
import { test } from 'node:test'
import { catalog, dishTags, tags } from './catalog'
import { total } from './money'
import { defaults } from './planning'
import { recommend, targetCount } from './recommend'
import { restaurant } from './restaurant'
import type { Dish, Mode, Settings } from './types'

const modes: Mode[] = ['normal', 'light', 'hearty', 'treat', 'budget']
const price = (items: Dish[]) => items.reduce((sum, item) => sum + item.price, 0)

// Independent feasibility check: reserve one cheapest missing role at a time,
// then complete at minimum cost with non-soup dishes.
function balancedPossible(pool: Dish[], fixed: Dish[], slots: number, settings: Settings) {
  if (fixed.filter(d => d.role === 'soup').length > 1) return false
  const core = [...fixed]
  for (const role of ['meat', 'veg', 'soup']) {
    if (core.some(item => item.role === role)) continue
    const first = pool.find(item => item.role === role)
    if (!first) return false
    core.push(first)
  }
  if (core.length > slots) return false
  const others = pool.filter(item => item.role !== 'soup' && !core.includes(item)).slice(0, slots - core.length)
  return core.length + others.length === slots && total(price(core) + price(others), settings) <= settings.budget
}

for (const menu of [catalog, restaurant]) {
  test(menu.length + ' 道菜单的 10000 组可复现约束组合', () => {
    let state = 20261226
    function random(limit: number) {
      state = Math.imul(state, 48271) >>> 0
      return Math.floor(state / 2 ** 32 * limit)
    }
    for (let i = 0; i < 10000; i++) {
      const dishes = menu.map(d => ({ ...d, rating: random(6) }))
      const settings: Settings = {
        ...defaults, people: 1 + random(12), budget: 1000 + random(30000), count: random(13),
        mode: modes[random(modes.length)], discount: 50 + random(51), fee: random(501),
        excluded: tags.filter(() => random(12) === 0), minRating: random(6),
        category: random(6) === 0 ? dishes[random(dishes.length)].category : '',
      }
      const count = targetCount(settings)
      const fixed = dishes.filter(() => random(55) === 0).slice(0, count)
      const recent = dishes.filter(() => random(8) === 0).map(d => d.id)
      const eligible = (d: Dish) => !dishTags(d).some(tag => settings.excluded.includes(tag))
      const pool = dishes.filter(d => !fixed.includes(d) && eligible(d) && !recent.includes(d.id)
        && (!settings.category || settings.category === d.category)
        && (!d.rating || d.rating >= settings.minRating)).sort((a, b) => a.price - b.price)
      const floor = price(fixed) + price(pool.slice(0, count - fixed.length))
      if (i % 3 === 0) settings.budget = Math.max(1, total(floor, settings) + random(3) - 1)
      const feasible = fixed.every(eligible) && pool.length + fixed.length >= count && total(floor, settings) <= settings.budget
      const result = recommend(dishes, settings, { fixed: fixed.map(d => d.id), recent, seed: i + 1 })
      const label = '样本 ' + i
      assert.equal(!result.error, feasible, label)
      if (!feasible) {
        assert.equal(result.ids.length, 0, label)
        continue
      }
      const picked = dishes.filter(d => result.ids.includes(d.id))
      assert.equal(result.ids.length, count, label)
      assert.equal(picked.length, count, label)
      assert.ok(fixed.every(d => picked.includes(d)), label)
      assert.ok(picked.every(d => fixed.includes(d) || pool.includes(d)), label)
      assert.ok(total(price(picked), settings) <= settings.budget, label)
      if (balancedPossible(pool, fixed, count, settings)) {
        assert.ok(picked.some(d => d.role === 'meat') && picked.some(d => d.role === 'veg'), label)
        assert.equal(picked.filter(d => d.role === 'soup').length, 1, label)
      }
    }
  })
}
