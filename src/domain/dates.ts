import type { Meal } from './types'

export function dayKey(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-')
}

export function weekStart(date: Date) {
  const day = new Date(date)
  day.setHours(0, 0, 0, 0)
  day.setDate(day.getDate() - (day.getDay() + 6) % 7)
  return day
}

export function servingsSince(meals: Meal[], weeks: number, now: Date) {
  if (!weeks) return []
  const start = weekStart(now)
  start.setDate(start.getDate() - 7 * (weeks - 1))
  const recent = meals.filter(meal => {
    const time = Date.parse(meal.savedAt)
    return time >= start.getTime() && time <= now.getTime()
  })
  return recent.flatMap(meal => meal.dishes.map(dish => dish.id))
}

export function recentIds(meals: Meal[], weeks: number, now: Date) {
  return [...new Set(servingsSince(meals, weeks, now))]
}
