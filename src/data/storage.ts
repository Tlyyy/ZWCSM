import { z } from "zod";
import { tags } from "../domain/catalog";
import { restaurant } from "../domain/restaurant";
import type { LunchData } from "../domain/types";
import { migrateLegacy } from "./legacy";

export const DATA_KEY = "zwcsm:lunch:v3";

const unique = (items: unknown[]) => new Set(items).size === items.length;
const byId = (items: { id: string | number }[]) => unique(items.map(item => item.id));
const category = z.string().trim().min(1).max(40);
const dish = z.strictObject({
  id: z.int().positive(),
  name: z.string().trim().min(1).max(80),
  price: z.int().min(0).max(9_999_999),
  category,
  role: z.enum(["meat", "veg", "soup", "other"]),
  tags: z.array(z.enum(tags)).refine(unique),
  rating: z.int().min(0).max(5),
});
const meal = z.strictObject({
  id: z.string().trim().min(1).max(128),
  savedAt: z.iso.datetime({ offset: true }).refine(date => Number.isFinite(Date.parse(date))),
  people: z.int().min(1).max(100),
  total: z.int().nonnegative(),
  dishes: z.array(dish).min(1).refine(byId),
});
const current = z.strictObject({
  version: z.literal(3),
  categories: z.array(category).refine(unique),
  dishes: z.array(dish).refine(byId),
  meals: z.array(meal).refine(byId),
}).refine(data => {
  const categories = new Set(data.categories);
  return data.dishes.every(item => categories.has(item.category));
}, { path: ["categories"] });

export function freshData(): LunchData {
  return {
    version: 3,
    categories: [...new Set(restaurant.map(dish => dish.category))],
    dishes: structuredClone(restaurant),
    meals: [],
  };
}

export function parseData(value: unknown): LunchData {
  try {
    const legacy = value !== null && typeof value === "object" && "schema" in value && !("version" in value);
    return current.parse(legacy ? migrateLegacy(value) : value);
  } catch (error) {
    if (!(error instanceof z.ZodError)) throw error;
    const field = error.issues[0]?.path.join(".") || "根节点";
    throw new Error(`菜单数据格式无效，请检查 ${field}。`);
  }
}

function decode(text: string): unknown {
  try {
    return JSON.parse(text.trim());
  } catch {
    throw new Error("无法读取菜单数据，JSON 格式不完整或已损坏。");
  }
}

export function importBackup(text: string): LunchData {
  return parseData(decode(text));
}

export function exportBackup(data: LunchData): string {
  return JSON.stringify(parseData(data));
}

// 只读加载。已有新版数据即使损坏，也不以旧数据或默认值覆盖。
export function loadLocal(storage: Pick<Storage, "getItem">): LunchData {
  const stored = storage.getItem(DATA_KEY);
  if (stored !== null) return importBackup(stored);

  const categoryData = storage.getItem("lunch-picker-category-data-v1");
  const weeklyPlans = storage.getItem("lunch-picker-weekly-plans-v1");
  const dishRatings = storage.getItem("lunch-picker-dish-ratings-v1");
  if (categoryData === null && weeklyPlans === null && dishRatings === null) return freshData();

  return parseData({
    app: "ZWCSM",
    schema: 2,
    categoryData: categoryData === null ? null : decode(categoryData),
    weeklyPlans: weeklyPlans === null ? {} : decode(weeklyPlans),
    dishRatings: dishRatings === null ? {} : decode(dishRatings),
  });
}

export function saveLocal(storage: Pick<Storage, "setItem">, data: LunchData): void {
  const serialized = exportBackup(data);
  try {
    storage.setItem(DATA_KEY, serialized);
  } catch {
    throw new Error("本地保存失败，请检查浏览器存储权限与剩余空间。");
  }
}
