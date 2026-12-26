import { dishTags } from './catalog'
import type { Dish, Role } from './types'

// 按两张菜单的分栏顺序录入。沿用同一道菜的历史编号，不把空出的编号分配给新菜。
function section(category: string) {
  return (id: number, name: string, yuan: number, role: Role, ...tags: string[]): Dish => {
    const dish = { id, name, price: yuan * 100, category, role, tags, rating: 0 }
    return { ...dish, tags: dishTags(dish) }
  }
}

const special = section('特色菜')
const meat = section('荤菜类')
const cold = section('凉菜类')
const fish = section('鱼类')
const stirFry = section('家常小炒')
const greens = section('田园时蔬')
const soup = section('暖味汤类')
const pot = section('干锅类')

export const restaurant: Dish[] = [
  // 特色菜栏两行水煮牛肉合并；跨栏重复的干锅牛蛙计入干锅类。
  special(53, '特色烤鱼', 98, 'meat', '大菜', '鱼类', '辣口'),
  special(54, '肥肠纸包鱼', 138, 'meat', '大菜', '鱼类', '内脏'),
  special(57, '手抓扇子骨', 55, 'meat', '大菜', '骨头类'),
  special(59, '小炒黄牛肉', 42, 'meat', '大菜', '辣口'),
  special(60, '猪蹄压黄豆', 48, 'meat', '大菜', '骨头类', '豆制品'),
  special(61, '干锅黄金虾', 55, 'meat', '大菜', '干锅', '油炸干煸'),
  special(62, '莲花鸭血', 48, 'meat', '大菜', '重口菜'),
  special(63, '水煮牛肉', 55, 'meat', '大菜', '辣口'),
  special(64, '椒盐小酥肉', 32, 'meat', '大菜', '油炸干煸'),
  special(1001, '毛血旺', 50, 'meat', '大菜', '辣口', '重口菜', '内脏'),
  special(65, '红烧虾', 45, 'meat', '大菜'),
  special(66, '河虾', 58, 'meat', '大菜'),
  special(67, '腊肉', 35, 'meat', '大菜', '腌腊类', '重口菜'),
  special(68, '粉蒸肉', 35, 'meat', '大菜'),
  special(2001, '糖醋鱼', 42, 'meat', '大菜', '鱼类'),
  special(2002, '野生小鱼', 38, 'meat', '鱼类'),
  special(2003, '红烧肉', 38, 'meat', '大菜'),

  meat(70, '爆炒腰花', 45, 'meat', '内脏'),
  meat(71, '红烧鸡爪', 39, 'meat', '骨头类', '重口菜'),
  meat(72, '黄豆烧鸡爪', 42, 'meat', '骨头类', '重口菜', '豆制品'),
  meat(73, '红烧带鱼', 45, 'meat', '鱼类', '大菜'),
  meat(74, '生炒鸡', 35, 'meat', '骨头类'),
  meat(75, '尖椒猪耳朵', 38, 'meat', '辣口', '重口菜', '内脏'),
  meat(76, '农家小炒肉', 32, 'meat', '辣口'),
  meat(77, '红烧排骨仔排', 48, 'meat', '骨头类', '大菜'),
  meat(2004, '芋头烧牛肉', 58, 'meat', '大菜'),
  meat(78, '辣子鸡', 35, 'meat', '辣口', '骨头类', '油炸干煸'),
  meat(80, '酸萝卜鸡胗', 35, 'meat', '内脏', '腌腊类'),
  meat(81, '爆炒猪肝', 28, 'meat', '内脏'),
  meat(82, '爆炒牛肚', 45, 'meat', '内脏'),
  meat(84, '尖椒猪肚', 42, 'meat', '内脏', '辣口'),
  meat(85, '外婆菜', 20, 'other', '腌腊类'),
  meat(86, '梅菜扣肉', 35, 'meat', '腌腊类'),
  meat(2005, '酸辣鸡杂', 35, 'meat', '内脏', '辣口'),
  meat(2006, '火爆肥肠', 42, 'meat', '内脏', '辣口'),
  meat(88, '糖醋里脊', 32, 'meat', '油炸干煸'),

  // 凉菜是佐餐配菜，不用于满足首道荤菜或热炒时蔬的需求。
  cold(2007, '凉拌猪耳朵', 38, 'other', '内脏', '重口菜'),
  cold(2008, '凉拌猪头肉', 30, 'other', '重口菜'),
  cold(2009, '凉拌黄瓜', 15, 'other'),
  cold(2010, '凉拌牛腱肉', 45, 'other'),
  cold(2011, '花生米', 10, 'other'),

  fish(2012, '黑鱼酸菜鱼', 58, 'meat', '鱼类', '大菜', '腌腊类'),
  fish(90, '水煮鱼', 58, 'meat', '鱼类', '大菜', '辣口'),
  fish(91, '红烧鲫鱼', 38, 'meat', '鱼类', '大菜'),
  fish(92, '干锅鱼籽鱼泡', 58, 'meat', '鱼类', '大菜', '干锅', '油炸干煸'),
  fish(93, '昂刺鱼烧豆腐', 45, 'meat', '鱼类', '大菜', '豆制品'),
  fish(94, '剁椒鱼头', 58, 'meat', '鱼类', '大菜', '辣口'),

  stirFry(1, '尖椒肉丝', 25, 'meat', '辣口'),
  stirFry(2, '笋干炒肉', 25, 'meat'),
  stirFry(3, '蒜苔炒肉', 20, 'meat'),
  stirFry(4, '香菇炒肉', 20, 'meat'),
  stirFry(5, '肉沫茄子', 20, 'meat'),
  stirFry(6, '干张炒肉', 18, 'meat', '豆制品'),
  stirFry(7, '腐竹炒肉', 18, 'meat', '豆制品'),
  stirFry(8, '王中王火腿肠炒蛋', 20, 'meat', '蛋类'),
  stirFry(9, '香干炒肉', 18, 'meat', '豆制品'),
  stirFry(11, '丝瓜炒蛋', 18, 'other', '蛋类'),
  stirFry(2013, '玉米炒火腿肠', 20, 'meat'),
  stirFry(12, '苦瓜炒蛋', 18, 'other', '蛋类'),
  stirFry(13, '炝炒藕片', 16, 'veg'),
  stirFry(2014, '韭黄炒蛋', 18, 'other', '蛋类'),
  stirFry(16, '黄瓜炒火腿肠', 18, 'meat'),
  stirFry(17, '西红柿炒蛋', 18, 'other', '蛋类'),
  stirFry(2015, '江西炒粉', 20, 'other'),
  stirFry(19, '麻辣土豆片', 15, 'veg', '辣口'),
  stirFry(20, '外婆菜炒肉片', 20, 'meat', '腌腊类'),
  stirFry(22, '木耳炒肉', 18, 'meat'),
  stirFry(2016, '虾饼', 35, 'other', '油炸干煸'),

  greens(23, '酸辣土豆丝', 13, 'veg', '辣口'),
  greens(24, '蒜泥生菜', 15, 'veg'),
  greens(25, '蒜泥空心菜', 15, 'veg'),
  greens(26, '酸辣白菜', 13, 'veg', '辣口'),
  greens(27, '油麦菜', 15, 'veg'),
  greens(28, '家常豆腐', 15, 'veg', '豆制品'),
  greens(29, '麻辣豆腐', 13, 'veg', '豆制品', '辣口'),
  greens(30, '爆炒豆芽', 13, 'veg', '豆制品'),
  greens(31, '青椒炒蛋', 18, 'other', '蛋类'),
  greens(2017, '酸辣大白菜', 13, 'veg', '辣口'),
  greens(32, '手撕包菜', 15, 'veg'),

  soup(34, '西红柿蛋汤', 13, 'soup', '蛋类'),
  soup(35, '紫菜蛋汤', 13, 'soup', '蛋类'),
  soup(36, '榨菜肉丝汤', 15, 'soup', '腌腊类'),
  soup(37, '丝瓜蛋汤', 13, 'soup', '蛋类'),
  soup(38, '黄瓜皮蛋汤', 15, 'soup', '蛋类'),
  soup(39, '酸辣汤', 15, 'soup', '辣口'),
  soup(40, '山药玉米排骨汤', 48, 'soup', '骨头类', '大菜'),
  soup(41, '猪肝肉片汤', 20, 'soup', '内脏'),

  pot(43, '干锅牛蛙', 55, 'meat', '大菜', '干锅', '油炸干煸', '辣口', '重口菜'),
  pot(44, '干锅牛杂', 55, 'meat', '大菜', '干锅', '油炸干煸', '内脏', '辣口'),
  pot(2018, '干锅牛筋', 58, 'meat', '大菜', '干锅', '油炸干煸', '辣口'),
  pot(45, '干锅肥肠', 55, 'meat', '大菜', '干锅', '油炸干煸', '内脏', '辣口'),
  pot(2019, '干锅油渣白菜', 28, 'other', '干锅', '油炸干煸', '辣口'),
  pot(47, '干锅花菜', 28, 'veg', '干锅', '油炸干煸', '辣口'),
  pot(2020, '干锅三菌', 45, 'veg', '干锅', '油炸干煸', '辣口'),
  pot(2021, '干锅腐竹烧肉', 45, 'meat', '干锅', '油炸干煸', '豆制品', '辣口'),
  pot(49, '干锅土豆片', 30, 'veg', '干锅', '油炸干煸', '辣口'),
  pot(50, '干锅包菜', 30, 'veg', '干锅', '油炸干煸', '辣口'),
  pot(51, '干锅干叶豆腐', 30, 'veg', '干锅', '油炸干煸', '豆制品', '辣口'),
]
