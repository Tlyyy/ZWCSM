import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { catalog } from './catalog'
import { dishImage } from './dish-art'
import { restaurant } from './restaurant'

const menus = [...catalog, ...restaurant]
const byId = new Map(menus.map(dish => [dish.id, dish]))

test('实拍菜单与旧菜单按编号共 116 道菜，每道都有内容独立的 WebP', () => {
  assert.equal(restaurant.length, 98)
  assert.equal(catalog.length, 95)
  assert.equal(byId.size, 116)
  const seen = new Map<string, string>()
  for (const dish of byId.values()) {
    const path = dishImage(dish)
    assert.equal(path, `/dishes/${dish.id}.webp`, dish.name)
    const bytes = readFileSync(new URL(`../../public${path}`, import.meta.url))
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', path)
    assert.equal(bytes.readUInt32LE(4) + 8, bytes.length, path)
    assert.match(bytes.toString('ascii', 8, 16), /^WEBPVP8[ LX]$/, path)
    const size = bytes.readUInt32LE(16)
    assert.ok(size > 0 && size <= bytes.length - 20, path)
    const digest = createHash('sha256').update(bytes).digest('hex')
    assert.ok(!seen.has(digest), `${dish.name}和${seen.get(digest)}使用了相同的图片`)
    seen.set(digest, dish.name)
  }
})

test('历史快照保留新旧菜名对应的图片，临时编号也能按菜名匹配', () => {
  for (const { id, name } of menus) {
    const path = `/dishes/${id}.webp`
    assert.equal(dishImage({ id, name }), path, name)
    assert.equal(dishImage({ id: 1775000000000, name }), path, name)
  }
})

test('未知自建菜不套用同类菜品的图片', () => {
  for (const name of ['每日特供', '自制香辣烤鱼', '新款牛肉汤']) {
    assert.equal(dishImage({ id: 1775000000000, name }), undefined, name)
  }
})
