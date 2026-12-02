/* 計算：營養素、土地使用量、土地友善星級、提示 */

const NUTRIENTS = [
  ['protein', '蛋白質'],
  ['carb', '碳水化合物'],
  ['fat', '脂肪'],
  ['fiber', '膳食纖維']
];

const CARD_MAP = Object.fromEntries(CARDS.map(c => [c.id, c]));
const COOK_MAP = Object.fromEntries(COOKING.map(c => [c.id, c]));
const CAT_MAP = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));

/* 依門檻分級：值越低星級越高 */
function starsByCuts(value, cuts) {
  if (value <= cuts[0]) return 5;
  if (value <= cuts[1]) return 4;
  if (value <= cuts[2]) return 3;
  if (value <= cuts[3]) return 2;
  return 1;
}

/* 食材卡牌星級：有填 stars 用填的，沒填就依每公斤土地使用量分級 */
function cardStars(c) {
  return c.stars || starsByCuts(c.land, CONFIG.cardStarCuts);
}

/* 食材圖示：有圖片用圖片，沒有就用 emoji */
function foodIcon(c) {
  return c.img ? `<img class="food-img" src="${c.img}" alt="${c.name}" draggable="false">` : c.emoji;
}

function dishWeight() {
  return (CONFIG.mealTotal - CONFIG.rice) / 4;
}

/* 白飯土地使用量：熟飯重量先換回生米重量，再套生米數據 */
function riceLand() {
  const rawGrams = CONFIG.rice / RICE.cookedRatio;
  return rawGrams / 1000 * RICE.rawLandPerKg;
}

function emptyTotals() {
  return { land: 0, kcal: 0, protein: 0, carb: 0, fat: 0, fiber: 0, oil: 0 };
}

/* 營養素是否合格：有下限的要 ≥ 下限，有上限的（脂肪）要 ≤ 上限 */
function nutrientOk(k, v) {
  const min = CONFIG.nutrientMin[k], max = CONFIG.nutrientMax[k];
  return (min == null || v >= min) && (max == null || v <= max);
}
/* 標準數字：「31」「17～26」「上限 26」 */
function nutrientRange(k) {
  const min = CONFIG.nutrientMin[k], max = CONFIG.nutrientMax[k];
  if (min != null && max != null) return `${min}～${max}`;
  return max != null ? `上限 ${max}` : `${min}`;
}
/* 標準說明：「需 31 g」「需 17～26 g」「上限 26 g」 */
function nutrientNeed(k) {
  const r = nutrientRange(k);
  return r.startsWith('上限') ? `${r} g` : `需 ${r} g`;
}

function addNutrients(t, per100, grams) {
  t.kcal += grams / 100 * per100.kcal;
  for (const [k] of NUTRIENTS) t[k] += grams / 100 * per100[k];
}

/* 計算整份菜單；未完成的菜（沒有食材）也可計算，用於即時數值
   實際土地使用量＝食材重量（g）÷ 1000 × 每公斤土地使用量；整份菜單＝全部加總 */
function computeMenu(menu) {
  const t = emptyTotals();
  const items = []; // {dish, cardId, grams, land}
  addNutrients(t, RICE.per100, CONFIG.rice);
  t.land += riceLand();
  const w = dishWeight();
  menu.dishes.forEach((dish, d) => {
    const total = dish.items.reduce((s, it) => s + it.ratio, 0);
    dish.items.forEach(it => {
      const card = CARD_MAP[it.cardId];
      if (!card || !total) return;
      const grams = w * it.ratio / total;
      const land = grams / 1000 * card.land;
      addNutrients(t, card.per100, grams);
      t.land += land;
      items.push({ dish: d, cardId: it.cardId, grams, land });
    });
    // 辛香料：依學生選的克數另外加計（不佔每道菜的 87.5 g，也不計烹調油）
    (dish.spices || []).forEach(s => {
      const card = CARD_MAP[s.cardId];
      if (!card) return;
      const land = s.grams / 1000 * card.land;
      addNutrients(t, card.per100, s.grams);
      t.land += land;
      items.push({ dish: d, cardId: s.cardId, grams: s.grams, land });
    });
    // 烹調油量＝菜色食材重量 ÷ 100 × 烹調油量係數
    const cook = COOK_MAP[dish.cooking];
    if (cook && cook.oil && total) {
      const oil = w / 100 * cook.oil;
      t.oil += oil;
      t.fat += oil;
      t.kcal += oil * 9;
    }
  });
  return { ...t, items };
}

function gramsOf(dish, it) {
  const total = dish.items.reduce((s, x) => s + x.ratio, 0);
  return total ? dishWeight() * it.ratio / total : 0;
}

/* 整份菜單星級：依菜單土地使用量加總評定（不是把食材星星相加） */
function starsFor(land) {
  return starsByCuts(land, CONFIG.menuStarCuts);
}

/* 距離下一顆星還差多少 m² */
function landGap(land) {
  const s = starsFor(land);
  if (s >= 5) return null;
  const target = CONFIG.menuStarCuts[4 - s];
  return { target, need: land - target, nextStars: s + 1 };
}

/* 達到及格星級的門檻（m²） */
function passCut() {
  return CONFIG.menuStarCuts[5 - CONFIG.passStars];
}

/* 營養星級：四項營養素每達標一項加一顆，基本一顆（0 項＝1 顆 … 4 項全達標＝5 顆） */
function nutriMet(result) {
  return NUTRIENTS.filter(([k]) => nutrientOk(k, result[k])).length;
}
function nutriStars(result) {
  return 1 + nutriMet(result);
}

function deficits(result) {
  // over：超過上限（脂肪太多）；否則為不足
  return NUTRIENTS.filter(([k]) => !nutrientOk(k, result[k]))
    .map(([k, label]) => ({ key: k, label, over: CONFIG.nutrientMax[k] != null && result[k] > CONFIG.nutrientMax[k] }));
}

/* 菜單中脂肪最多的食材（不含烹調油） */
function topFat(result, n = 2) {
  const agg = {};
  result.items.forEach(it => { agg[it.cardId] = (agg[it.cardId] || 0) + it.grams / 100 * CARD_MAP[it.cardId].per100.fat; });
  return Object.entries(agg).filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]).slice(0, n).map(([id]) => CARD_MAP[id]);
}

/* 某營養素：含量高、且土地使用量低的食材 2～3 種 */
function suggestFoods(key, n = 3) {
  const pool = CARDS.filter(c => !c.seasoning && c.per100[key] > 0)
    .sort((a, b) => b.per100[key] - a.per100[key])
    .slice(0, 6)
    .sort((a, b) => a.land - b.land);
  return pool.slice(0, n);
}

/* 菜單中土地使用量最高的 3 種食材 */
function topLand(result, n = 3) {
  const agg = {};
  result.items.forEach(it => { agg[it.cardId] = (agg[it.cardId] || 0) + it.land; });
  return Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, n)
    .map(([id, v]) => ({ card: CARD_MAP[id], land: v }));
}

/* 激烈字眼偵測：回傳命中的詞或 null */
function findBadWord(text) {
  const norm = String(text || '').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
  return BAD_WORDS.find(w => norm.includes(w.toLowerCase())) || null;
}
