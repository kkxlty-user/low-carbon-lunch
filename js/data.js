/* =========================================================
   遊戲資料與參數：老師可以直接修改這個檔案
   土地使用量資料來源：Poore and Nemecek (2018)，由 Our World in Data 整理
   https://ourworldindata.org/grapher/land-use-per-kg-poore?tab=table
   ※ 資料為全球平均估計值，非台灣個別農場的實際土地使用量。
   ※ 土地友善星級為本教學遊戲自訂標準，並非官方永續評分。
   ※ 營養素為暫定值，正式上課前請以食藥署「食品營養成分資料庫」校正。
   ========================================================= */

const DATA_SOURCE = '資料來源：Poore and Nemecek (2018)，由 Our World in Data 整理。資料為全球平均估計值，非台灣個別農場的實際土地使用量；土地友善星級為教學遊戲自訂標準，並非官方永續評分。';

const CONFIG = {
  testMode: false,       // 測試模式：true 時反思沒寫也能按「跳過」、單機可評自己的菜單（只給老師自己試用）
  backendUrl: 'https://script.google.com/macros/s/AKfycbxRnKHN1aN_R1VtHrJ75vH9-afKnGg41wIefZxKjzBe1JW2Xiw0qViFeuhyz8zV9hGVbA/exec',        // Google 試算表後台的網址（部署 Apps Script 後拿到的 https://script.google.com/macros/s/…/exec）；空白＝單機版
  // 午餐總重量 600 g：參考教育部《學校午餐食物內容及營養基準》（109.12.28 修訂）及國健署《每日飲食指南手冊》食物代換表，
  // 以白飯 250 g、豬肉 35 g、傳統豆腐 80 g、蔬菜 200 g、烹調油 12.5 g 為參考組合（約 577.5 g，不含水果及飲品），
  // 考量操作便利與比較需求統一設為 600 g。此為參考官方資料制定的教學遊戲參數，並非官方規定的午餐重量。
  mealTotal: 600,        // a：午餐食材總重量（g）
  rice: 250,             // b：白飯（熟重 g，固定）→ 熱量 457.5 kcal、碳水 102.5 g、蛋白質 7.75 g、脂肪 0.75 g、纖維 1.5 g、土地 0.28 m²
                         // 其餘 600 − 250 ＝ 350 g 由學生搭配，四道菜各 87.5 g
  maxRounds: 2,          // 最多可設計幾次：第一次＋第二次（教師可改）
  introVideo: '',        // 開場影片路徑；空白則用繪本情境（STORY）
  nutrientMin: { protein: 31, carb: 100, fat: 17, fiber: 7 },  // 下限：至少要達到
  nutrientMax: { fat: 26 },                                    // 上限：總脂肪（含烹調油）不可超過 26 g（脂肪合格範圍 17～26 g）
  oilRef: 12.5,          // 整份午餐烹調油參考量（g），結果頁顯示供比較
  // 整份菜單土地友善星級（每人一餐土地使用量 m²）：≤1.5 五顆、≤2.5 四顆、≤4 三顆、≤10 兩顆、其餘一顆
  // ※ 依「整份菜單土地使用量加總」評星，不是把各食材星星相加
  menuStarCuts: [1.5, 2.5, 4, 10],
  passStars: 3,
  // 食材卡牌星級（每公斤土地使用量 m²）：≤1 五顆、≤5 四顆、≤10 三顆、≤50 兩顆、其餘一顆
  // （新增食材沒填 stars 時，會自動用這個標準分級）
  cardStarCuts: [1, 5, 10, 50],
  maxItemsPerDish: 6,
  reviewMinChars: 10,    // 互評「具體問題與建議」至少字數
  maxSpicesPerDish: 3,   // 每道菜最多 3 種辛香料（不選比例、不顯示克數，以各卡 spiceGrams 固定重量計算）
  maxRatio: 5
};

// 白飯（固定附餐，以熟飯重量計）
// 營養素：每 100 g 熟飯（依食藥署白飯樣品營養數值）
// 土地使用量：資料庫的白米數據為「生米」2.8 m²/kg；生米煮熟後重量約變為 2.5 倍，
//            所以要先把熟飯重量 ÷ 2.5 換回生米重量，再乘以 2.8（不可直接用熟飯重量套入生米數據）
//            例：熟飯 250 g ÷ 2.5 ＝ 生米 100 g → 100 ÷ 1000 × 2.8 ＝ 0.28 m²
const RICE = {
  name: '白飯', emoji: '🍚', img: 'images/foods/rice.webp',
  per100: { kcal: 183, protein: 3.1, carb: 41, fat: 0.3, fiber: 0.6 },
  rawLandPerKg: 2.8,
  cookedRatio: 2.5
};

// 烹調方式：oil＝每 100 g 食材額外增加的油脂（g）
// 烹調油量＝菜色食材重量（g）÷ 100 × oil；新增熱量＝烹調油量 × 9 kcal
// 係數為參考營養師提供的估算範圍後制定的教學遊戲參數，並非所有食材的實際吸油量。
// 資料庫中沒有食用油的土地使用量，所以油只計入脂肪與熱量，不計入土地使用量。
const COOKING = [
  { id: 'steam', name: '清蒸', oil: 0 },
  { id: 'boil', name: '水煮', oil: 0 },
  { id: 'stirfry', name: '清炒', oil: 3 },
  { id: 'panfry', name: '油煎', oil: 5 },
  { id: 'deepfry', name: '油炸', oil: 10 }
];

const CATEGORIES = [
  { id: 'meat', name: '豆魚蛋肉類' },
  { id: 'dairy', name: '乳品類' },
  { id: 'veg', name: '蔬菜類' },
  { id: 'season', name: '辛香料' }
];

/* 食材卡牌
   land：每公斤土地使用量（m²/kg）
   stars：土地友善星級（1～5，土地使用量越低星級越高）
   per100：每 100 g 的熱量與營養素（g，暫定）
   estimate：有填就會在卡牌上標註（類別平均估計值）
   img：食材圖片路徑；沒填就顯示 emoji
   seasoning：（可不填）調味類，比例上限 1、不能單獨成菜 */
const CARDS = [
  { id: 'beef', name: '牛肉', emoji: '🐄', img: 'images/foods/beef.webp', category: 'meat', land: 326.21, stars: 1,
    per100: { kcal: 180, protein: 20, carb: 0, fat: 11, fiber: 0 } },
  { id: 'pork', name: '豬肉', emoji: '🐖', img: 'images/foods/pork.webp', category: 'meat', land: 17.36, stars: 2,
    per100: { kcal: 150, protein: 21, carb: 0, fat: 7, fiber: 0 } },
  { id: 'chicken', name: '雞肉', emoji: '🍗', img: 'images/foods/chicken.webp', category: 'meat', land: 12.22, stars: 2,
    per100: { kcal: 140, protein: 18.5, carb: 0, fat: 7, fiber: 0 } },
  { id: 'lamb', name: '羊肉', emoji: '🐑', img: 'images/foods/lamb.webp', category: 'meat', land: 369.81, stars: 1,
    per100: { kcal: 200, protein: 18, carb: 0, fat: 14, fiber: 0 } },
  { id: 'tofu', name: '豆腐', emoji: '⬜', img: 'images/foods/tofu.webp', category: 'meat', land: 3.52, stars: 4,
    per100: { kcal: 88, protein: 8.5, carb: 6, fat: 3.4, fiber: 0.6 } },
  { id: 'egg', name: '雞蛋', emoji: '🥚', img: 'images/foods/egg.webp', category: 'meat', land: 6.27, stars: 3,
    per100: { kcal: 135, protein: 12.5, carb: 1.8, fat: 9, fiber: 0 } },

  { id: 'cheese', name: '起司', emoji: '🧀', img: 'images/foods/cheese.webp', category: 'dairy', land: 87.79, stars: 1,
    per100: { kcal: 350, protein: 22, carb: 3, fat: 28, fiber: 0 } },

  { id: 'cabbage', name: '高麗菜', emoji: '🥬', img: 'images/foods/cabbage.webp', category: 'veg', land: 0.55, stars: 5, estimate: '甘藍類蔬菜（Brassicas）類別平均估計值',
    per100: { kcal: 17, protein: 0.8, carb: 3.5, fat: 0, fiber: 1.1 } },
  { id: 'tomato', name: '番茄', emoji: '🍅', img: 'images/foods/tomato.webp', category: 'veg', land: 0.80, stars: 5,
    per100: { kcal: 16, protein: 0.7, carb: 3, fat: 0.1, fiber: 1 } },
  { id: 'radish', name: '白蘿蔔', emoji: '🤍', img: 'images/foods/radish.webp', category: 'veg', land: 0.33, stars: 5, estimate: '根莖類蔬菜（Root Vegetables）類別平均估計值',
    per100: { kcal: 14, protein: 0.5, carb: 2.8, fat: 0.1, fiber: 1.1 } },

  /* ↓ 新增食材（含上方高麗菜、番茄、白蘿蔔）：可利用碳水化合物、蛋白質、脂肪、膳食纖維為老師提供數值；
       熱量以 可利用碳水×4＋蛋白質×4＋脂肪×9 估算
       土地使用量：資料庫沒有個別品項，皆以最接近的類別估計（estimate 欄位會顯示在卡牌上） */
  { id: 'spinach', name: '菠菜', emoji: '🌿', img: 'images/foods/spinach.webp', category: 'veg', land: 0.38, stars: 5, estimate: '其他蔬菜（Other Vegetables）類別平均估計值',
    per100: { kcal: 14, protein: 2.2, carb: 0.5, fat: 0.3, fiber: 1.9 } },
  { id: 'sweetpotatoleaf', name: '地瓜葉', emoji: '🍃', img: 'images/foods/sweetpotatoleaf.webp', category: 'veg', land: 0.38, stars: 5, estimate: '其他蔬菜（Other Vegetables）類別平均估計值',
    per100: { kcal: 20, protein: 3.2, carb: 1.1, fat: 0.3, fiber: 3.3 } },
  { id: 'lettuce', name: '大陸妹', emoji: '🥗', img: 'images/foods/lettuce.webp', category: 'veg', land: 0.38, stars: 5, estimate: '其他蔬菜（Other Vegetables）類別平均估計值',
    per100: { kcal: 9, protein: 1, carb: 0.9, fat: 0.2, fiber: 1.4 } },
  { id: 'cauliflower', name: '白花椰菜', emoji: '🤍', img: 'images/foods/cauliflower.webp', category: 'veg', land: 0.55, stars: 5, estimate: '甘藍類蔬菜（Brassicas）類別平均估計值',
    per100: { kcal: 18, protein: 1.8, carb: 2.5, fat: 0.1, fiber: 2 } },
  { id: 'broccoli', name: '綠花椰菜', emoji: '🥦', img: 'images/foods/broccoli.webp', category: 'veg', land: 0.55, stars: 5, estimate: '甘藍類蔬菜（Brassicas）類別平均估計值',
    per100: { kcal: 32, protein: 3.4, carb: 3.7, fat: 0.4, fiber: 2.8 } },
  { id: 'bokchoy', name: '青江菜', emoji: '🥬', img: 'images/foods/bokchoy.webp', category: 'veg', land: 0.55, stars: 5, estimate: '甘藍類蔬菜（Brassicas）類別平均估計值',
    per100: { kcal: 10, protein: 1.34, carb: 1.06, fat: 0.08, fiber: 1.24 } },
  { id: 'mushroom', name: '香菇', emoji: '🍄', img: 'images/foods/mushroom.webp', category: 'veg', land: 0.38, stars: 5, estimate: '資料庫無菇類數據，暫以其他蔬菜（Other Vegetables）類別平均估計',
    per100: { kcal: 28, protein: 3, carb: 3.8, fat: 0.1, fiber: 3.8 } },
  { id: 'kingoyster', name: '杏鮑菇', emoji: '🍄', img: 'images/foods/kingoyster.webp', category: 'veg', land: 0.38, stars: 5, estimate: '資料庫無菇類數據，暫以其他蔬菜（Other Vegetables）類別平均估計',
    per100: { kcal: 33, protein: 2.7, carb: 5.2, fat: 0.2, fiber: 3.1 } },
  { id: 'onion', name: '洋蔥', emoji: '🧅', img: 'images/foods/onion.webp', category: 'veg', land: 0.39, stars: 5, estimate: '洋蔥及韭蔥類（Onions & Leeks）數據',
    per100: { kcal: 38, protein: 1, carb: 8.1, fat: 0.2, fiber: 1.4 } },
  { id: 'zucchini', name: '櫛瓜', emoji: '🥒', img: 'images/foods/zucchini.webp', category: 'veg', land: 0.38, stars: 5, estimate: '其他蔬菜（Other Vegetables）類別平均估計值',
    per100: { kcal: 12, protein: 2.2, carb: 0.9, fat: 0, fiber: 0.9 } },
  { id: 'carrot', name: '胡蘿蔔', emoji: '🥕', img: 'images/foods/carrot.webp', category: 'veg', land: 0.33, stars: 5, estimate: '根莖類蔬菜（Root Vegetables）類別平均估計值',
    per100: { kcal: 30, protein: 1.1, carb: 6.3, fat: 0.1, fiber: 2.6 } },
  { id: 'edamame', name: '毛豆仁', emoji: '🫛', img: 'images/foods/edamame.webp', category: 'meat', land: 7.46, stars: 3, estimate: '資料庫無毛豆數據，暫以豌豆類（Peas）估計',
    per100: { kcal: 112, protein: 14.6, carb: 6.1, fat: 3.3, fiber: 6.4 } },

  /* ↓ 辛香料（seasoning: true）：放在每道菜下方的辛香料格，一道菜最多 3 種；不選比例、不顯示克數
       每道菜建議可選重量：蒜頭、青蔥、九層塔 0～10 g；辣椒 0～3 g；薑、香菜 0～5 g；
       spiceGrams：遊戲計算用的固定重量（取建議範圍中間值，學生看不到），另外加計，不佔每道菜的重量
       碳水、蛋白質、脂肪、膳食纖維為老師提供數值；熱量以 碳水×4＋蛋白質×4＋脂肪×9 估算
       土地使用量：資料庫沒有個別品項，以最接近的類別估計 */
  { id: 'garlic', name: '蒜頭', emoji: '🧄', img: 'images/foods/garlic.webp', category: 'season', seasoning: true, maxGrams: 10, spiceGrams: 5, land: 0.39, stars: 5, estimate: '資料庫無蒜頭數據，暫以洋蔥及韭蔥類（Onions & Leeks）估計',
    per100: { kcal: 134, protein: 6.7, carb: 26.4, fat: 0.2, fiber: 4.2 } },
  { id: 'scallion', name: '青蔥', emoji: '🌱', img: 'images/foods/scallion.webp', category: 'season', seasoning: true, maxGrams: 10, spiceGrams: 5, land: 0.39, stars: 5, estimate: '資料庫無青蔥數據，暫以洋蔥及韭蔥類（Onions & Leeks）估計',
    per100: { kcal: 31, protein: 1.5, carb: 5.5, fat: 0.3, fiber: 2.6 } },
  { id: 'chili', name: '紅辣椒', emoji: '🌶️', img: 'images/foods/chili.webp', category: 'season', seasoning: true, maxGrams: 3, spiceGrams: 2, land: 0.38, stars: 5, estimate: '其他蔬菜（Other Vegetables）類別平均估計值',
    per100: { kcal: 31, protein: 2.3, carb: 4.2, fat: 0.5, fiber: 8.1 } },
  { id: 'youngginger', name: '嫩薑', emoji: '🫚', img: 'images/foods/youngginger.webp', category: 'season', seasoning: true, maxGrams: 5, spiceGrams: 3, land: 0.33, stars: 5, estimate: '根莖類蔬菜（Root Vegetables）類別平均估計值',
    per100: { kcal: 79, protein: 0.8, carb: 18.4, fat: 0.2, fiber: 1.4 } },
  { id: 'ginger', name: '老薑', emoji: '🫚', img: 'images/foods/ginger.webp', category: 'season', seasoning: true, maxGrams: 5, spiceGrams: 3, land: 0.33, stars: 5, estimate: '根莖類蔬菜（Root Vegetables）類別平均估計值',
    per100: { kcal: 55, protein: 1.5, carb: 11.3, fat: 0.4, fiber: 2.6 } },
  { id: 'basil', name: '九層塔', emoji: '🌿', img: 'images/foods/basil.webp', category: 'season', seasoning: true, maxGrams: 10, spiceGrams: 5, land: 0.38, stars: 5, estimate: '其他蔬菜（Other Vegetables）類別平均估計值',
    per100: { kcal: 32, protein: 2.9, carb: 4.4, fat: 0.3, fiber: 3.4 } },
  { id: 'coriander', name: '香菜', emoji: '🌿', img: 'images/foods/coriander.webp', category: 'season', seasoning: true, maxGrams: 5, spiceGrams: 3, land: 0.38, stars: 5, estimate: '其他蔬菜（Other Vegetables）類別平均估計值',
    per100: { kcal: 27, protein: 2.0, carb: 4.4, fat: 0.2, fiber: 3.9 } }
];

// 第一次設計時的土地友善引導問題（點卡牌時出現）
const GUIDE_QUESTIONS = [
  '它是動物還是植物？',
  '養這種動物，除了住的地方，還需要種多少飼料？',
  '同樣吃一公斤，哪一種食材需要的土地比較少？',
  '有沒有可以代替肉類、又有蛋白質的食材？'
];

// 開場情境：每一頁一張滿版圖片＋下方字幕（speaker 空白＝旁白）
const STORY = [
  { img: 'images/story/story1.jpg', speaker: '', text: '在美麗的台灣島上，住著許許多多的動物。森林、草地和山林，都是牠們溫暖的家。' },
  { img: 'images/story/story2.jpg', speaker: '石虎', text: '咦？以前常常玩耍的地方，怎麼變得不一樣了？可以躲藏、休息和尋找食物的地方，好像越來越少了……' },
  { img: 'images/story/story3.jpg', speaker: '台灣黑熊', text: '人類需要土地來種植蔬菜、稻米，也需要土地來飼養動物。如果為了生產更多食物而不斷開闢新的農地，我們的家園就可能越來越小。' },
  { img: 'images/story/story4.jpg', speaker: '台灣藍鵲', text: '你們知道嗎？每一種食物背後，都藏著一個看不見的土地足跡。有些食物只需要一小片土地，有些卻需要很大一片土地才能生產呢！' },
  { img: 'images/story/story5.jpg', speaker: '穿山甲', text: '小朋友，你們願意幫幫我們嗎？我們希望你們每天都能吃得營養、健康，也希望能為我們留下一些生活的空間。' },
  { img: 'images/story/story6.jpg', speaker: '', text: '現在，輪到你們成為永續午餐營養師了！試著設計一份營養、美味，又能節省土地資源的午餐，一起守護動物們的家園吧！' }
];

// 結果畫面插圖（沿用情境圖片）
const SCENE_IMG = {
  worried: 'images/story/story2.jpg', // 土地使用量太多：家園變小的石虎
  happy: 'images/story/story1.jpg',   // 達標：動物們溫暖的家
  tired: 'images/kid.webp'             // 營養素不足：沒有精神的小學生
};

// 網站上方「任務說明」「操作步驟」按鈕的內容
const MISSION_TEXT = [
  '我們每天吃的食物，都需要土地才能生產。當人類為了生產更多食物而開闢新的農地時，動物們的家園可能會越來越小。',
  '現在，你將化身為永續午餐營養師，幫助小朋友吃得健康的同時，也為動物們守護家園！'
];
const MISSION_GOAL = '設計四道美味、營養且土地友善的午餐餐點。';
const STEPS = [
  '討論營養午餐菜色並命名',
  '拖曳所需食材至方格中',
  '根據理想菜色比例調整食材比例',
  '選取烹飪方式'
];

// 互評「具體問題與建議」的引導句（顯示在文字框上方）
const REVIEW_GUIDE = '我喜歡___這個菜色，整體而言，如果可將___換成___可能可以得到更高的土地友善星星。';

// 評分守則（互評時上方按鈕；按「我要評分」時也會先跳出）
const REVIEW_RULES = [
  '先仔細看別組的餐盤、土地友善星星和營養星星。',
  '和小組成員討論後再填寫評價。',
  '用引導句寫出你喜歡的菜色，以及可以讓土地更友善的食材替換建議。',
  '用友善、具體的文字，只討論菜單，不批評同學。',
  '和組員討論後，給這份菜單 1～5 顆星：越喜歡、越土地友善，星星越多。'
];

const ENDING_LINE = '動物們謝謝大家！因為你們設計了土地友善的午餐，森林、草地和山林都能留下來，大家又有溫暖的家了！';

// 激烈字眼詞庫（老師可自行增加）；比對前會移除空白與標點
const BAD_WORDS = [
  '幹你', '幹您', '幹林', '靠北', '靠杯', '靠腰', '白痴', '白癡', '智障', '去死', '廢物', '他媽', '你媽', '媽的',
  '王八', '混蛋', '北七', '醜八怪', '賤', '滾開', '閉嘴', '笨蛋', '低能',
  'fuck', 'shit', 'wtf', 'bitch'
];
