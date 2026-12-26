import { catalog } from './catalog'
import { restaurant } from './restaurant'
import type { Dish } from './types'

// 内置菜沿用历史编号。导入的同名菜可能有自己的编号，只按完整的菜名匹配。
const dishes = [...catalog, ...restaurant]
const ids = new Set(dishes.map(dish => dish.id))
const byName = new Map(dishes.map(dish => [dish.name, dish.id]))

export function dishImage({ id, name }: Pick<Dish, 'id' | 'name'>) {
  const imageId = ids.has(id) ? id : byName.get(name.trim())
  return imageId === undefined ? undefined : `/dishes/${imageId}.webp`
}
