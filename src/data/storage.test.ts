import assert from "node:assert/strict";
import { test } from "node:test";
import { restaurant } from "../domain/restaurant";
import { DATA_KEY, exportBackup, freshData, importBackup, loadLocal, parseData, saveLocal } from "./storage";

const legacy = {
  app: "ZWCSM",
  schema: 2,
  categoryData: {
    version: 2,
    categories: ["自选", "空分类"],
    dishNames: { 1: "青椒肉丝" },
    dishPrices: { 1: 52.5, 3: 0 },
    dishCategories: { 1: ["自选"] },
    deletedDishIds: [2],
  },
  weeklyPlans: {
    "2026-W14": [{
      id: 1775000000000,
      savedAt: "2026-04-01T03:45:00.000Z",
      peopleCount: 2,
      total: 40.995,
      dishes: [
        { id: 1, name: "尖椒肉丝", price: 25, category: "旧分类" },
        { id: 2, name: "笋干炒肉", price: 20.5 },
      ],
    }],
  },
  dishRatings: { 1: 5, 1001: 4 },
};

function memory() {
  const entries = new Map<string, string>();
  return {
    entries,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
  };
}

test("首次加载不写入，也不与内置菜谱共享引用", () => {
  const storage = memory();
  const first = loadLocal(storage);
  first.dishes[0].tags.length = 0;
  first.dishes.length = 0;
  assert.equal(storage.entries.size, 0);
  assert.deepEqual(freshData().dishes, restaurant);
  assert.ok(restaurant[0].tags.length);
});

test("旧云端数据迁移保留自定义分类、零价、评分、删除状态和历史快照", () => {
  const data = parseData(legacy);
  const first = data.dishes.find(dish => dish.id === 1)!;
  assert.equal(first.name, "青椒肉丝");
  assert.equal(first.price, 5250);
  assert.ok(first.tags.includes("高价菜"));
  assert.equal(first.rating, 5);
  assert.equal(first.category, "自选");
  assert.ok(data.categories.includes("空分类"));
  assert.equal(data.dishes.find(dish => dish.id === 2), undefined);
  assert.equal(data.dishes.find(dish => dish.id === 3)?.price, 0);
  assert.equal(data.dishes.find(dish => dish.id === 1001)?.rating, 4);
  const meal = data.meals[0];
  assert.equal(meal.total, 4100);
  assert.equal(meal.people, 2);
  assert.deepEqual(meal.dishes.map(dish => [dish.id, dish.name, dish.price]), [
    [1, "尖椒肉丝", 2500], [2, "笋干炒肉", 2050],
  ]);
  assert.equal(meal.dishes[0].category, "旧分类");
  assert.deepEqual(importBackup(exportBackup(data)), data);
});

test("旧浏览器与云端迁移结果一致，新数据独立保存并优先读取", () => {
  const store = memory();
  store.setItem("lunch-picker-category-data-v1", JSON.stringify(legacy.categoryData));
  store.setItem("lunch-picker-weekly-plans-v1", JSON.stringify(legacy.weeklyPlans));
  store.setItem("lunch-picker-dish-ratings-v1", JSON.stringify(legacy.dishRatings));
  const original = new Map(store.entries);
  const data = loadLocal(store);
  assert.deepEqual(data, importBackup(JSON.stringify(legacy)));
  assert.deepEqual(store.entries, original);
  saveLocal(store, freshData());
  for (const [key, value] of original) assert.equal(store.getItem(key), value);
  assert.deepEqual(loadLocal(store), freshData());
});

test("损坏的本地数据不降级或覆盖，保存失败会报错", () => {
  const store = memory();
  store.setItem("lunch-picker-dish-ratings-v1", "{");
  assert.throws(() => loadLocal(store), /JSON/);
  store.setItem(DATA_KEY, "{}");
  assert.throws(() => loadLocal(store), /格式无效/);
  assert.throws(() => saveLocal(store, { ...freshData(), categories: [] }), /categories/);
  assert.equal(store.getItem(DATA_KEY), "{}");
  assert.throws(() => saveLocal({ setItem() { throw new Error("QuotaExceededError"); } }, freshData()), /保存失败/);
});

test("拒绝跨版本、重复 ID、非法金额、未知标签、无效日期等损坏备份", () => {
  const data = parseData(legacy);
  const dish = data.dishes[0];
  const meal = data.meals[0];
  for (const value of [
    { ...legacy, schema: 99 },
    { ...legacy, app: "other" },
    { ...legacy, dishRatings: { 1: 6 } },
    { ...data, version: 99 },
    { ...data, dishes: [dish, dish] },
    { ...data, dishes: [{ ...dish, price: 1.5 }] },
    { ...data, dishes: [{ ...dish, price: -1 }] },
    { ...data, dishes: [{ ...dish, tags: ["未知标签"] }] },
    { ...data, meals: [meal, meal] },
    { ...data, meals: [{ ...meal, savedAt: "2026-02-31T00:00:00Z" }] },
    { ...data, meals: [{ ...meal, people: 0 }] },
  ]) assert.throws(() => importBackup(JSON.stringify(value)), /格式无效/);
});
