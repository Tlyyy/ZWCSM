import assert from 'node:assert/strict';
import test from 'node:test';
import { catalog, dishTags, tags } from './catalog';
import { bill, total } from './money';
import { plan, swap } from './planning';
import { recommend, targetCount } from './recommend';
import { restaurant } from './restaurant';
import type { Dish, Settings } from './types';

const base: Settings = {
  people: 4, budget: 10000, fee: 200, discount: 90, count: 0,
  category: '', mode: 'normal', minRating: 3, weeks: 1, excluded: [],
};

function dish(id: number): Dish {
  const item = catalog.find(d => d.id === id);
  assert.ok(item);
  return item;
}

test('保留旧菜单编号，显式区分荤素、食材和口味，动态标签随改价和角色更新', () => {
  assert.deepEqual(catalog.map(d => d.id), [...Array.from({ length: 94 }, (_, i) => i + 1), 1001]);
  assert.ok(catalog.every(d => d.tags.every(tag => tags.includes(tag))));
  assert.equal(dish(5).role, 'meat'); // 肉末茄子
  assert.equal(dish(31).role, 'other'); // 青椒炒蛋
  assert.ok(dish(63).tags.includes('辣口'));
  assert.ok(dish(1001).tags.includes('辣口'));
  const changed = dishTags({ ...dish(40), price: 5000, role: 'meat' });
  assert.ok(changed.includes('高价菜'));
  assert.ok(!changed.includes('汤类'));
});

test('默认组合可复现，重抽回避最近方案，计入折扣及餐具后仍在预算内', () => {
  const previous: number[][] = [];
  const unique = new Set<string>();
  const before = structuredClone(catalog);
  for (let seed = 1; seed <= 6; seed++) {
    const result = recommend(catalog, base, { seed, previous });
    assert.deepEqual(recommend(catalog, base, { seed, previous }), result);
    const dishes = result.ids.map(dish);
    assert.equal(dishes.length, 4);
    assert.equal(new Set(result.ids).size, 4);
    assert.ok(dishes.some(d => d.role === 'meat'));
    assert.ok(dishes.some(d => d.role === 'veg'));
    assert.equal(dishes.filter(d => d.role === 'soup').length, 1);
    assert.ok(bill(dishes, base).left >= 0);
    previous.push(result.ids);
    unique.add([...result.ids].sort().join(','));
  }
  assert.deepEqual(previous[0], [59, 1, 25, 34]);
  assert.equal(bill(previous[0].map(dish), base).due, 9270);
  assert.equal(unique.size, previous.length);
  assert.deepEqual(catalog, before);
});

test('省钱模式降低消费，清淡模式偏好非辣口菜品，手动菜数优先', () => {
  const budget = { ...base, mode: 'budget' } as const;
  const light = { ...base, mode: 'light' } as const;
  assert.equal(targetCount({ ...budget, count: 6 }), 6);
  assert.ok(bill(recommend(catalog, budget).ids.map(dish), budget).due < 9270);
  assert.ok(recommend(catalog, light).ids.every(id => !dish(id).tags.includes('辣口')));
});

test('受限类别可单点同类四道，尊重评分、忌口、近期排除，候选不足时给出失败原因', () => {
  const settings = { ...base, budget: 25000, category: '鱼类', excluded: ['辣口'], count: 4 };
  const result = recommend(catalog, settings);
  assert.deepEqual(new Set(result.ids), new Set([89, 91, 92, 93]));
  const rated = catalog.map(d => d.id === 89 ? { ...d, rating: 1 } : d);
  const failure = recommend(rated, settings, { recent: [92] });
  assert.deepEqual(failure.ids, []);
  assert.match(failure.error ?? '', /仅有 2 道/);
});

test('固定菜可越过一般筛选，但不可越过忌口、预算、可用数量及下架限制', () => {
  const fixed = [59, 25];
  const result = recommend(catalog, { ...base, category: '家常小炒' }, { fixed, recent: fixed });
  assert.deepEqual(result.ids.slice(0, 2), fixed);
  assert.ok(result.ids.slice(2).every(id => dish(id).category === '家常小炒'));
  assert.match(recommend(catalog, { ...base, excluded: ['辣口'] }, { fixed }).error ?? '', /忌口/);
  assert.match(recommend(catalog, { ...base, count: 1 }, { fixed }).error ?? '', /固定菜太多/);
  assert.match(recommend(catalog, base, { fixed: [12345] }).error ?? '', /下架/);
  assert.match(recommend(catalog, base, { fixed: [53] }).error ?? '', /至少需要/);
});

test('锁定顺序不影响剩余搭配，单换汤时优先换成另一份汤', () => {
  for (const fixed of [[3, 11], [3, 13, 19], [3, 13, 11], [3, 11, 34]]) {
    const forward = recommend(catalog, base, { fixed });
    const reverse = recommend(catalog, base, { fixed: [...fixed].reverse() });
    assert.deepEqual(forward.ids.slice(0, fixed.length), fixed);
    assert.deepEqual(forward.ids.slice(fixed.length), reverse.ids.slice(fixed.length));
    const roles = forward.ids.map(id => dish(id).role);
    assert.ok(roles.includes('meat') && roles.includes('veg'));
    assert.equal(roles.filter(r => r === 'soup').length, 1);
  }
  const data = { version: 3 as const, dishes: catalog, categories: [...new Set(catalog.map(d => d.category))], meals: [] };
  const draft = { ...plan(data, base), ids: [60, 18, 27, 36] };
  const changed = swap(data, draft, 36);
  assert.deepEqual(changed.ids.slice(0, 3), [60, 18, 27]);
  assert.notEqual(changed.ids[3], 36);
  assert.equal(dish(changed.ids[3]).role, 'soup');
});

test('预算刚够一荤一素一汤时优先配齐，绝不靠多点廉价汤占位', () => {
  for (const menu of [catalog, restaurant]) {
    for (const excluded of [[], ['辣口', '豆制品']]) {
      const sorted = menu.filter(d => !dishTags(d).some(tag => excluded.includes(tag))).sort((a, b) => a.price - b.price);
      const core = ['meat', 'veg', 'soup'].map(role => sorted.find(d => d.role === role)!);
      const sides = sorted.filter(d => d.role !== 'soup' && !core.includes(d));
      for (let count = 3; count <= 12; count++) {
        const settings = { ...base, people: count, count, excluded };
        const minimum = bill([...core, ...sides.slice(0, count - 3)], settings).due;
        for (const budget of [minimum, minimum + 50, minimum + 200]) {
          const { ids } = recommend(menu, { ...settings, budget });
          const dishes = sorted.filter(d => ids.includes(d.id));
          assert.equal(dishes.length, count);
          assert.ok(dishes.some(d => d.role === 'meat') && dishes.some(d => d.role === 'veg'));
          assert.equal(dishes.filter(d => d.role === 'soup').length, 1);
          assert.ok(bill(dishes, settings).due <= budget);
        }
      }
    }
  }
  const soups = recommend(catalog, { ...base, category: '暖味汤类' });
  assert.equal(soups.ids.length, 4);
  assert.ok(soups.ids.every(id => dish(id).role === 'soup'));
});

test('凉菜可补足紧张预算，热菜优先上桌，也可单选凉菜', () => {
  const hot = recommend(restaurant, { ...base, budget: 6000 });
  assert.equal(hot.ids.length, 4);
  assert.ok(!hot.ids.includes(2011));
  const tight = recommend(restaurant, { ...base, budget: 5580 });
  assert.ok(tight.ids.includes(2011));
  assert.equal(restaurant.find(d => d.id === tight.ids[0])?.role, 'meat');
  const cold = recommend(restaurant, { ...base, count: 2, category: '凉菜类' });
  assert.equal(cold.ids.length, 2);
  assert.ok(cold.ids.every(id => restaurant.find(d => d.id === id)?.category === '凉菜类'));
});

test('同价同类中优先高分菜品', () => {
  const pair = [dish(3), dish(4)];
  for (const favorite of pair) {
    const rated = pair.map(d => ({ ...d, rating: d === favorite ? 5 : 3 }));
    assert.deepEqual(recommend(rated, { ...base, count: 1 }).ids, [favorite.id]);
  }
});

test('检验费用取整边界，最低可行价恰能配齐，差一分则拒绝，不会返回半份方案', () => {
  const sorted = [...catalog].sort((a, b) => a.price - b.price);
  for (let count = 1; count <= 12; count++) {
    for (const discount of [33, 85, 100]) {
      const settings = { ...base, people: count + 1, fee: 125, count, discount };
      const minimum = total(sorted.slice(0, count).reduce((s, d) => s + d.price, 0), settings);
      const exact = recommend(catalog, { ...settings, budget: minimum });
      assert.equal(new Set(exact.ids).size, count);
      assert.equal(bill(exact.ids.map(dish), settings).due, minimum);
      const failed = recommend(catalog, { ...settings, budget: minimum - 1 });
      assert.deepEqual(failed.ids, []);
      assert.match(failed.error ?? '', /至少需要/);
    }
  }
});
