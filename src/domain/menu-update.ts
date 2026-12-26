import { catalog } from './catalog'
import { restaurant } from './restaurant'
import type { Dish, LunchData } from './types'

const previousIds = new Set(catalog.map(dish => dish.id))
const currentIds = new Set(restaurant.map(dish => dish.id))
const previousCategories = new Set(catalog.map(dish => dish.category))

function differs(before: Dish, after: Dish) {
  return before.name !== after.name || before.price !== after.price ||
    before.category !== after.category || before.role !== after.role ||
    before.tags.length !== after.tags.length || before.tags.some(tag => !after.tags.includes(tag))
}

export function reviewMenu(data: LunchData) {
  const local = new Map(data.dishes.map(dish => [dish.id, dish]))
  const custom = data.dishes.filter(dish => !previousIds.has(dish.id) && !currentIds.has(dish.id))
  const customNames = new Set(custom.map(dish => dish.name))
  const removed = data.dishes.filter(dish => previousIds.has(dish.id) && !currentIds.has(dish.id))
  const added: Dish[] = []
  const changed: { before: Dish; after: Dish }[] = []
  const skipped: Dish[] = []
  const dishes = [...custom]

  for (const item of restaurant) {
    const before = local.get(item.id)
    // 自建菜拥有独立编号和历史，不能仅因同名而覆盖或重复添加。
    if (customNames.has(item.name)) {
      skipped.push(item)
      if (before) dishes.push(before)
      continue
    }
    const after = { ...item, tags: [...item.tags], rating: before?.rating ?? item.rating }
    if (!before) added.push(after)
    else if (differs(before, after)) changed.push({ before, after })
    dishes.push(after)
  }

  if (!added.length && !changed.length && !removed.length) return null
  const categories = new Set(dishes.map(dish => dish.category))
  for (const name of data.categories) {
    if (!previousCategories.has(name)) categories.add(name)
  }
  const next: LunchData = { ...data, dishes, categories: [...categories] }
  return { next, added, changed, removed, skipped }
}
