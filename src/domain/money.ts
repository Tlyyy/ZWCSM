import type { Dish, Settings } from './types'

export function total(subtotal: number, settings: Settings) {
  return Math.round((subtotal + settings.fee * settings.people) * settings.discount / 100)
}

export function bill(dishes: Dish[], settings: Settings) {
  const subtotal = dishes.reduce((sum, dish) => sum + dish.price, 0)
  const fee = settings.fee * settings.people
  const due = total(subtotal, settings)
  return {
    subtotal, fee, due,
    saved: subtotal + fee - due,
    each: Math.round(due / settings.people),
    left: settings.budget - due,
  }
}

export function yuan(fen: number, fixed = false) {
  return fixed || fen % 100 !== 0 ? (fen / 100).toFixed(2) : String(fen / 100)
}

export function toFen(value: string) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return NaN
  return Math.round(Number(value) * 100)
}
