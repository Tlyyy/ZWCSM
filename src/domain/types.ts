export type Role = 'meat' | 'veg' | 'soup' | 'other'
export type Mode = 'normal' | 'light' | 'hearty' | 'budget' | 'treat'

// All monetary values are integer fen, discount is the percent paid.
export interface Dish {
  id: number
  name: string
  price: number
  category: string
  role: Role
  tags: string[]
  rating: number
}

export interface Settings {
  people: number
  budget: number
  fee: number
  discount: number
  count: number
  mode: Mode
  minRating: number
  category: string
  excluded: string[]
  weeks: number
}

export interface Meal {
  id: string
  savedAt: string
  people: number
  total: number
  dishes: Dish[]
}

export interface LunchData {
  version: 3
  dishes: Dish[]
  categories: string[]
  meals: Meal[]
}
