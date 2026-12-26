import { z } from 'zod'
import { tags } from '../domain/catalog'
import { defaults } from '../domain/planning'
import type { Settings } from '../domain/types'

const preferences = z.object({
  people: z.int().min(1).max(100),
  budget: z.int().min(1).max(9_999_999),
  count: z.int().min(0).max(12),
  fee: z.int().min(0).max(99_999),
  discount: z.int().min(1).max(100),
  mode: z.enum(['normal', 'budget', 'light', 'hearty', 'treat']),
  weeks: z.int().min(0).max(4),
  minRating: z.int().min(0).max(5),
  category: z.string(),
  excluded: z.array(z.enum(tags)),
})

export const PREF_KEY = 'zwcsm:preferences:v1'
export const REV_KEY = 'zwcsm:revision:v1'

export function loadSettings(storage: Storage, categories: string[]): Settings {
  try {
    const settings = preferences.parse(JSON.parse(storage.getItem(PREF_KEY) ?? 'null'))
    if (!categories.includes(settings.category)) settings.category = ''
    return settings
  } catch {
    return defaults
  }
}
