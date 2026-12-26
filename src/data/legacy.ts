import { z } from "zod";
import { catalog, dishTags } from "../domain/catalog";
import type { Dish, LunchData } from "../domain/types";

const id = z.int().positive();
const idKey = z.string().regex(/^[1-9]\d*$/);
const yuan = z.number().nonnegative();
const label = z.string().trim().min(1);

// 旧版仅保存与内置菜单不同的字段，缺省值必须从同一编号的菜品中还原。
const legacyCatalog = z.strictObject({
  version: z.literal([1, 2]).optional(),
  categories: z.array(label).optional(),
  dishCategories: z.record(idKey, z.array(label)).optional(),
  dishNames: z.record(idKey, label).optional(),
  dishPrices: z.record(idKey, yuan).optional(),
  deletedDishIds: z.array(id).optional(),
});

const legacyMeal = z.object({
  id,
  savedAt: z.string(),
  peopleCount: z.int().positive(),
  total: yuan,
  dishes: z.array(z.object({
    id,
    name: label,
    price: yuan,
    category: label.optional(),
    categories: z.array(label).optional(),
  })),
});

const legacyData = z.object({
  app: z.literal("ZWCSM"),
  schema: z.literal(2),
  categoryData: legacyCatalog.nullable(),
  dishRatings: z.record(idKey, z.int().min(0).max(5)),
  weeklyPlans: z.record(z.string(), z.array(legacyMeal)),
});

function refreshTags(dish: Dish): Dish {
  return { ...dish, tags: dishTags(dish) };
}

// 旧账单折后可能出现半分，先消除浮点乘法尾差，再四舍五入。
function cents(amount: number): number {
  return Math.round(Number((amount * 100).toFixed(6)));
}

export function migrateLegacy(value: unknown): LunchData {
  const { categoryData: overrides, dishRatings, weeklyPlans } = legacyData.parse(value);
  const deleted = new Set(overrides?.deletedDishIds);
  const dishes = catalog.filter(dish => !deleted.has(dish.id)).map(dish => {
    const price = overrides?.dishPrices?.[dish.id];
    return refreshTags({
      ...dish,
      name: overrides?.dishNames?.[dish.id] ?? dish.name,
      category: overrides?.dishCategories?.[dish.id]?.[0] ?? dish.category,
      price: price === undefined ? dish.price : cents(price),
      rating: dishRatings[dish.id] ?? 0,
    });
  });
  const categories = new Set(overrides?.categories);
  for (const dish of dishes) categories.add(dish.category);

  // 历史价格、菜名和总额来自当时的记录，菜单改名、调价和删除都不应改变它们。
  const byId = new Map(catalog.map(dish => [dish.id, dish]));
  const meals = Object.values(weeklyPlans).flat().map(plan => ({
    id: String(plan.id),
    savedAt: plan.savedAt,
    people: plan.peopleCount,
    total: cents(plan.total),
    dishes: plan.dishes.map((item): Dish => {
      const original = byId.get(item.id);
      return refreshTags({
        id: item.id,
        name: item.name,
        category: item.category ?? item.categories?.[0] ?? original?.category ?? "未分类",
        price: cents(item.price),
        role: original?.role ?? "other",
        tags: original?.tags ?? [],
        rating: dishRatings[item.id] ?? 0,
      });
    }),
  }));
  meals.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
  return { version: 3, dishes, categories: [...categories], meals };
}
