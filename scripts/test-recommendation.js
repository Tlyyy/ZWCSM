const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const appSource = fs.readFileSync(path.join(root, "app.js"), "utf8");
const initializationMarker = "hydrateCategoryData(false);";
const initializationIndex = appSource.lastIndexOf(initializationMarker);

assert.notEqual(initializationIndex, -1, "找不到应用初始化入口");

let randomSeed = 20260810;
const seededMath = Object.create(Math);
seededMath.random = () => {
  randomSeed = (randomSeed * 16807) % 2147483647;
  return (randomSeed - 1) / 2147483646;
};

const emptyElement = {
  value: "",
  options: [],
  querySelectorAll: () => [],
  addEventListener: () => {},
  setAttribute: () => {},
  classList: {
    add: () => {},
    remove: () => {},
    toggle: () => {},
    contains: () => false,
  },
};
const storage = new Map();
const sandbox = {
  console,
  Math: seededMath,
  Date,
  Set,
  Map,
  URLSearchParams,
  document: {
    querySelector: () => ({ ...emptyElement }),
    querySelectorAll: () => [],
  },
  localStorage: {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: (key) => storage.delete(key),
  },
  window: {},
  navigator: {},
  fetch: async () => ({ ok: true, json: async () => ({}) }),
  setTimeout: () => 0,
  clearTimeout: () => {},
  setInterval: () => 0,
  clearInterval: () => {},
};

vm.createContext(sandbox);
vm.runInContext(
  `${appSource.slice(0, initializationIndex)}
    dishes = baseDishes.map((dish) => ({ ...dish, categories: [dish.category] }));
    globalThis.recommendationApi = {
      dishes,
      generateBalancedPlan,
      calculatePlanSummary,
      getBudgetBand,
      getTargetDishCount,
      getPlanSignature,
      getDishTags,
      isVegetable,
      isProteinDish,
      isSoup,
      createPreferenceProfile,
      getLearnedPreferenceScore,
      resetRecommendationHistory,
    };
  `,
  sandbox,
);

const api = sandbox.recommendationApi;
const baseSettings = {
  peopleCount: 4,
  totalBudget: 100,
  tablewareFee: 2,
  discount: 0.9,
  dishCountMode: "auto",
  category: "all",
  minRating: "none",
  mealMode: "normal",
  eatenWeekScope: 0,
  searchTerm: "",
  excludedTags: [],
};

function assertPlanBasics(plan, settings) {
  const targetCount = Math.min(api.getTargetDishCount(settings), api.dishes.length);
  const summary = api.calculatePlanSummary(plan, settings);
  const budgetBand = api.getBudgetBand(settings);

  assert.equal(plan.length, targetCount, "推荐菜数应满足目标菜数");
  assert.equal(new Set(plan.map((dish) => dish.id)).size, plan.length, "同一方案不应出现重复菜");
  assert.ok(summary.finalTotal >= budgetBand.lowerFinal, "正常候选集下不应明显低于预算区间");
  assert.ok(summary.finalTotal <= budgetBand.upperFinal, "正常候选集下不应超过预算区间");
  assert.ok(plan.some(api.isVegetable), "默认方案应包含素菜");
  assert.ok(plan.some(api.isProteinDish), "默认方案应包含蛋白质菜");
}

api.resetRecommendationHistory();
const normalPlan = api.generateBalancedPlan(api.dishes, baseSettings, []);
assertPlanBasics(normalPlan, baseSettings);
assert.ok(normalPlan.some(api.isSoup), "四人默认方案应包含汤");

const signatures = new Set([api.getPlanSignature(normalPlan)]);
for (let index = 0; index < 4; index += 1) {
  const nextPlan = api.generateBalancedPlan(api.dishes, baseSettings, []);
  const signature = api.getPlanSignature(nextPlan);
  assert.ok(!signatures.has(signature), "连续重抽不应重复最近生成过的整套菜单");
  signatures.add(signature);
  assertPlanBasics(nextPlan, baseSettings);
}

api.resetRecommendationHistory();
const budgetSettings = { ...baseSettings, mealMode: "budget" };
const budgetPlan = api.generateBalancedPlan(api.dishes, budgetSettings, []);
assertPlanBasics(budgetPlan, budgetSettings);

api.resetRecommendationHistory();
const fishCandidates = api.dishes.filter((dish) => dish.category === "鱼类");
const constrainedSettings = { ...baseSettings, totalBudget: 250, dishCountMode: 4 };
const constrainedPlan = api.generateBalancedPlan(fishCandidates, constrainedSettings, []);
assert.equal(constrainedPlan.length, 4, "单一菜品家族也应尽量满足用户指定的菜数");
assert.equal(new Set(constrainedPlan.map((dish) => dish.id)).size, 4, "放宽搭配约束时仍不能重复同一道菜");

const likedFish = api.dishes.find((dish) => dish.name === "红烧鲫鱼");
const similarFish = api.dishes.find((dish) => dish.name === "水煮鱼");
const neutralDish = api.dishes.find((dish) => dish.name === "糖醋里脊");
const likedProfile = api.createPreferenceProfile(api.dishes, { [likedFish.id]: 5 });
const dislikedProfile = api.createPreferenceProfile(api.dishes, { [likedFish.id]: 1 });
const likedContext = { preferenceProfile: likedProfile, learnedPreferenceScores: new Map() };
const dislikedContext = { preferenceProfile: dislikedProfile, learnedPreferenceScores: new Map() };

assert.ok(
  api.getLearnedPreferenceScore(similarFish, likedContext) > api.getLearnedPreferenceScore(neutralDish, likedContext),
  "高分菜应提升相似菜的推荐偏好",
);
assert.ok(api.getLearnedPreferenceScore(similarFish, dislikedContext) < 0, "低分菜应降低相似菜的推荐偏好");

const spicyNames = ["水煮牛肉", "毛血旺"];
spicyNames.forEach((name) => {
  const dish = api.dishes.find((item) => item.name === name);
  assert.ok(api.getDishTags(dish).includes("辣口"), `${name} 应被辣口排除标签识别`);
});
assert.equal(api.isVegetable(api.dishes.find((dish) => dish.name === "肉末茄子")), false, "带肉的混合菜不应冒充素菜");

console.log(`推荐算法回归测试通过：${signatures.size + 2} 套完整方案及偏好、标签、受限候选场景。`);
