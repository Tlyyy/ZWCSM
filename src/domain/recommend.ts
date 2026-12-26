import { dishTags } from './catalog';
import { total, yuan } from './money';
import type { Dish, Role, Settings } from './types';

interface Options {
  fixed?: number[];
  recent?: number[];
  history?: number[];
  previous?: number[][];
  seed?: number;
}

export function targetCount({ count, people, mode }: Settings): number {
  if (count) return count;
  const extra = mode === 'budget' ? -1 : mode === 'treat' ? 1 : 0;
  const base = people <= 2 ? people + 1 : Math.max(4, people);
  return Math.min(10, Math.max(2, base + extra));
}

const sum = (dishes: Dish[]) => dishes.reduce((subtotal, dish) => subtotal + dish.price, 0);
const roles: Role[] = ['meat', 'veg', 'soup', 'meat', 'veg', 'other', 'meat', 'veg', 'other', 'meat'];
const order: Role[] = ['meat', 'other', 'veg', 'soup'];
const weights: Record<Role, number> = { meat: 1, other: 0.8, veg: 0.6, soup: 0.55 };
const isSoup = (d: Dish) => d.role === 'soup';
const isCold = (d: Dish) => d.category === '凉菜类';
const servingOrder = (d: Dish) => isSoup(d) ? 2 : isCold(d) ? 1 : 0;

function reserve(pool: Dish[], fixed: Dish[], settings: Settings): Dish[] {
  const count = targetCount(settings);
  const needs = Array.from({ length: count }, (_, i) => roles[i] ?? (i % 2 ? 'meat' : 'veg'));
  // 固定菜先抵扣最优先的同类需求，再按剩余席位截断。配菜不能抢掉尚缺的荤、素、汤。
  for (const dish of fixed) {
    const index = needs.indexOf(dish.role);
    if (index !== -1) needs.splice(index, 1);
  }
  needs.length = count - fixed.length;

  // 预留成本只计算一份最便宜的汤。若这样连最低价都无法配齐，才放开汤数限制。
  const fixedCost = sum(fixed);
  const soup = fixed.some(isSoup) ? undefined : pool.find(isSoup);
  const limited = pool.filter(d => !isSoup(d) || d === soup);
  const candidates = limited.length >= needs.length &&
    total(fixedCost + sum(limited.slice(0, needs.length)), settings) <= settings.budget ? limited : pool;

  const reserved: Dish[] = [];
  for (const role of needs) {
    const left = candidates.filter(d => !reserved.includes(d));
    const floor = fixedCost + sum(reserved) + sum(left.slice(0, needs.length - reserved.length - 1));
    const feasible = left.filter(d => total(floor + d.price, settings) <= settings.budget);
    reserved.push(feasible.find(d => d.role === role)
      ?? feasible.find(d => !isSoup(d) && !isCold(d))
      ?? feasible.find(d => !isSoup(d)) ?? left[0]);
  }
  return reserved.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role) || b.price - a.price);
}

function preference(dishes: Dish[], mode: Settings['mode'], previous: number[][], history: number[], seed: number) {
  const repeats = new Map<number, number>();
  for (const id of previous.flat()) repeats.set(id, (repeats.get(id) ?? 0) + 1);
  const servings = new Map<number, number>();
  for (const id of history) servings.set(id, (servings.get(id) ?? 0) + 1);
  const categories = new Map<string, { score: number; count: number }>();
  for (const dish of dishes) {
    if (!dish.rating) continue;
    const group = categories.get(dish.category) ?? { score: 0, count: 0 };
    group.count++;
    group.score += dish.rating - 3;
    categories.set(dish.category, group);
  }
  const scores = new Map<number, number>();
  let state = seed << 5;
  for (const dish of dishes) {
    const group = categories.get(dish.category);
    const affinity = group ? group.score / (group.count + 1) : 0;
    const rich = dish.tags.some(tag => ['油炸干煸', '重口菜', '辣口', '腌腊类', '内脏'].includes(tag));
    const taste = mode === 'light' && rich ? -30 : mode === 'hearty' && rich ? 8 : 0;
    const strong = dish.tags.some(tag => tag === '内脏' || tag === '重口菜');
    const repeat = repeats.get(dish.id) ?? 0;
    // 用局部种子打破同分，重抽时可复现，不依赖全局随机数或系统时钟。
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const jitter = (state / 2 ** 32) * 5;
    const personal = dish.rating ? (dish.rating - 3) * 6 : affinity - (strong ? 6 : 0);
    const frequency = Math.min(3, servings.get(dish.id) ?? 0);
    scores.set(dish.id, personal + taste + jitter - repeat * 18 - frequency * 6 - (isCold(dish) ? 10 : 0));
  }
  return scores;
}

export function recommend(
  dishes: Dish[],
  settings: Settings,
  { fixed = [], recent = [], history = [], previous = [], seed = 1 }: Options = {},
): { ids: number[]; error?: string } {
  const fail = (error: string) => ({ ids: [], error });
  const count = targetCount(settings);
  const selected: Dish[] = [];
  for (const id of new Set(fixed)) {
    const dish = dishes.find(d => d.id === id);
    if (!dish) return fail('固定的菜品已下架，请重新选择。');
    selected.push(dish);
  }
  if (selected.length > count) return fail('固定菜太多，请增加菜数或取消部分固定。');
  const excluded = (d: Dish) => dishTags(d).some(tag => settings.excluded.includes(tag));
  const conflict = selected.find(excluded);
  if (conflict) return fail(`固定菜「${conflict.name}」与忌口冲突，请取消固定或调整忌口。`);

  const pool = dishes.filter(d =>
    !fixed.includes(d.id) && !excluded(d) && !recent.includes(d.id) &&
    (!settings.category || d.category === settings.category) &&
    (!d.rating || d.rating >= settings.minRating),
  ).sort((a, b) => a.price - b.price);
  const available = selected.length + pool.length;
  if (available < count) return fail(`仅有 ${available} 道菜符合条件，请减少菜数或调整筛选。`);
  const minimum = total(sum(selected) + sum(pool.slice(0, count - selected.length)), settings);
  if (minimum > settings.budget) {
    return fail(`配齐 ${count} 道菜至少需要 ¥${yuan(minimum, true)}，请提高预算或减少菜数。`);
  }

  // 逐道替换时仅重复的荤素位可换成配菜。最终价格始终通过统一计价函数校验。
  const fixedCount = selected.length;
  const slots = reserve(pool, selected, settings);
  const scores = preference(dishes, settings.mode, previous, history, seed);
  const share = settings.mode === 'budget' ? 0.65 : settings.mode === 'treat' ? 1 : 0.93;
  const target = (settings.budget * 100 / settings.discount - settings.fee * settings.people) * share;
  const portions = slots.map((d, i) => i === 0 && d.role === 'meat' && !selected.some(x => x.role === 'meat')
    ? 1.7 : weights[d.role]);
  for (const [i, slot] of slots.entries()) {
    const reserved = slots.slice(i + 1);
    const committed = sum(selected) + sum(reserved);
    const ideal = (target - sum(selected)) * portions[i] / portions.slice(i).reduce((a, b) => a + b);
    let best = slot;
    let bestScore = -Infinity;
    const allowSide = (slot.role === 'meat' || slot.role === 'veg') && selected.some(d => d.role === slot.role);
    for (const dish of pool) {
      const matches = dish.role === slot.role || (allowSide && dish.role === 'other');
      if (!matches || reserved.includes(dish) || selected.includes(dish)) continue;
      if (total(committed + dish.price, settings) > settings.budget) continue;
      const duplicate = selected.some(d => d.category === dish.category);
      const repeatedTag = dish.tags.some(tag =>
        ['蛋类', '鱼类', '豆制品', '内脏', '干锅'].includes(tag) && selected.some(d => d.tags.includes(tag)),
      );
      const fit = Math.abs(dish.price - ideal) / Math.max(100, ideal / 45);
      const score = (scores.get(dish.id) ?? 0) - (duplicate ? 5 : 0) - (repeatedTag ? 9 : 0) - fit;
      if (score > bestScore) {
        best = dish;
        bestScore = score;
      }
    }
    selected.push(best);
  }
  // 只调整自动补齐的顺序，固定菜和单道替换的位置不动。
  const additions = selected.slice(fixedCount).sort((a, b) => servingOrder(a) - servingOrder(b));
  return { ids: [...selected.slice(0, fixedCount), ...additions].map(d => d.id) };
}
