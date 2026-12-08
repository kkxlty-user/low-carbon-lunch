/* =========================================================
   永續午餐營養師：Google 試算表後台程式（Google Apps Script）
   用法：在 Google 試算表按「擴充功能 → Apps Script」，把這整份貼上，
        改掉下面的老師密碼，再按「部署 → 新增部署作業 → 網頁應用程式」。
   ※ 密碼只改在 Google 那邊，不要改在 GitHub 上的這份檔案（GitHub 是公開的）。
   ========================================================= */

const TEACHER_PASSWORD = '請改成你的密碼';

const CLASS_SHEET = '課堂';
const CLASS_HEAD = ['課堂代碼', '建立時間', '狀態', '互評名單', '第二次設計'];
const ROUND2_COL = 5;          // 課堂表「第二次設計」欄：老師按「開放第二次設計」後填「開放」
const GROUP_SHEET = '組別';
const GROUP_HEAD = ['課堂代碼', '組別', '組員', '進入時間', '裝置代碼', '退回要求'];
const RETURN_REQ_COL = 6;      // 組別表「退回要求」欄：老師最近一次按退回的內容（學生平板看到就照做）
const WORK_SHEET = '作品';
const WORK_HEAD = ['課堂代碼', '組別', '送出時間', '菜單', '圖片1', '圖片2', '圖片3', '圖片4', '退回'];
const RETURN_COL = 9;          // 作品表「退回」欄：老師按退回重做時填「退回」，學生重新送出就清空
const REVIEW_SHEET = '互評';
const REVIEW_HEAD = ['課堂代碼', '評分組', '被評組', '具體問題與建議', '星等', '時間'];
const LOG_SHEET = '設計紀錄';
const LOG_HEAD = ['課堂代碼', '組別', '更新時間', '設計次數', '每次菜單與反思'];
const REVIEWS_PER_GROUP = 3;   // 每組評幾組（排在後面的組別，最後一組接回第一組）
const MAX_CELL = 49000;        // 試算表一格最多 50,000 字
// 課堂進行到哪個階段（試算表「狀態」欄顯示中文）
const STAGES = { intro: '看情境', design: '設計菜單', review: '互評' };

function doGet() {
  return json_({ ok: true, message: '永續午餐營養師後台運作中' });
}

function doPost(e) {
  let p = {};
  try { p = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { /* 當成空的請求 */ }
  let out;
  try { out = route_(p); } catch (err) { out = { ok: false, error: String((err && err.message) || err) }; }
  return json_(out);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function route_(p) {
  switch (p.action) {
    case 'teacherLogin': checkPw_(p); return { ok: true };
    case 'createClass': checkPw_(p); return withLock_(createClass_);
    case 'listGroups': checkPw_(p); return listGroups_(p.classCode);
    case 'setStage': checkPw_(p); return withLock_(() => setStage_(p));
    case 'classStatus': { const c = findClass_(p.classCode); return { ok: true, stage: c.stage, round2: c.round2 }; }
    case 'openRound2': checkPw_(p); return withLock_(() => openRound2_(p));
    case 'join': return join_(p);  // 檢查在排隊外做，只有分配組別時排隊
    case 'startReview': checkPw_(p); return withLock_(() => startReview_(p));
    case 'submitWork': return submitWork_(p);  // 只有找列號時排隊，照片在排隊外寫入
    case 'reviewTasks': return reviewTasks_(p);
    case 'submitReview': return submitReview_(p);  // 檢查在排隊外做，只有寫入那一列時排隊
    case 'received': return received_(p);
    case 'saveRounds': return saveRounds_(p);  // 只有找列號時排隊
    case 'groupDetail': checkPw_(p); return groupDetail_(p);
    case 'returnWork': checkPw_(p); return withLock_(() => returnGroup_(Object.assign({}, p, { kind: 'work' })));
    case 'returnGroup': checkPw_(p); return withLock_(() => returnGroup_(p));
    case 'myStatus': return myStatus_(p);
    case 'restore': return withLock_(() => restore_(p));
    default: throw new Error('未知的動作');
  }
}

function checkPw_(p) {
  if (TEACHER_PASSWORD === '請改成你的密碼') throw new Error('後台還沒設定老師密碼');
  if (String(p.pw || '') !== TEACHER_PASSWORD) throw new Error('密碼錯誤');
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(60000);  // 很多組同時送出時要排隊，最多等 60 秒（平板會等 90 秒）
  try { return fn(); } finally { lock.releaseLock(); }
}

function sheet_(name, head) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (sh) return sh;
  try {
    sh = ss.insertSheet(name);
    sh.appendRow(head);
    sh.setFrozenRows(1);
  } catch (err) {
    // 很多組同時第一次用到這張表：別人剛建好，等它寫好標題列再用
    for (let k = 0; k < 10; k++) {
      sh = ss.getSheetByName(name);
      if (sh && sh.getLastRow() >= 1) return sh;
      if (typeof Utilities !== 'undefined') Utilities.sleep(300);
    }
    if (!sh) throw err;
  }
  return sh;
}

// 開課時先把所有分頁建好（老師開課時學生還沒進來，不會搶著建立）
function ensureSheets_() {
  sheet_(GROUP_SHEET, GROUP_HEAD);
  sheet_(LOG_SHEET, LOG_HEAD);
  sheet_(WORK_SHEET, WORK_HEAD);
  sheet_(REVIEW_SHEET, REVIEW_HEAD);
}

function rows_(sh) {
  return sh.getDataRange().getValues().slice(1);
}

// 避免文字被試算表當成公式
function safe_(s) {
  s = String(s);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function classExists_(code) {
  return rows_(sheet_(CLASS_SHEET, CLASS_HEAD)).some(r => String(r[0]) === code);
}

// 找課堂所在的列與目前階段；找不到就丟出錯誤
function findClass_(code) {
  code = String(code || '').trim();
  const sh = sheet_(CLASS_SHEET, CLASS_HEAD);
  const all = rows_(sh);
  for (let i = 0; i < all.length; i++) {
    if (String(all[i][0]) !== code) continue;
    const label = String(all[i][2]);
    const stage = Object.keys(STAGES).find(k => STAGES[k] === label) || 'intro';
    let order = [];
    try { order = JSON.parse(String(all[i][3] || '[]')).map(Number); } catch (err) { order = []; }
    const round2 = String(all[i][ROUND2_COL - 1] || '') !== '' || stage === 'review';
    return { sh, row: i + 2, stage, order, round2 };
  }
  throw new Error('找不到這個課堂代碼');
}

// 老師開放第二次設計：第一次做完的組別才能開始改進菜單（讓各組進度平均）
function openRound2_(p) {
  const c = findClass_(p.classCode);
  if (!String(c.sh.getRange(1, ROUND2_COL).getValue())) c.sh.getRange(1, ROUND2_COL).setValue(CLASS_HEAD[ROUND2_COL - 1]);
  c.sh.getRange(c.row, ROUND2_COL).setValue('開放');
  return { ok: true, round2: true };
}

function setStage_(p) {
  const stage = String(p.stage || '');
  if (!STAGES[stage]) throw new Error('未知的階段');
  const c = findClass_(p.classCode);
  c.sh.getRange(c.row, 3).setValue(STAGES[stage]);
  return { ok: true, stage };
}

function createClass_() {
  const sh = sheet_(CLASS_SHEET, CLASS_HEAD);
  ensureSheets_();
  const used = new Set(rows_(sh).map(r => String(r[0])));
  let code;
  do { code = String(Math.floor(1000 + Math.random() * 9000)); } while (used.has(code));
  sh.appendRow([code, new Date(), STAGES.intro]);
  return { ok: true, classCode: code };
}

function join_(p) {
  const code = String(p.classCode || '').trim();
  const names = (Array.isArray(p.names) ? p.names : [])
    .map(s => String(s).trim().slice(0, 10)).filter(Boolean).slice(0, 3);
  const device = String(p.deviceId || '').slice(0, 40);
  if (!names.length) throw new Error('至少輸入一位組員名稱');
  if (!classExists_(code)) throw new Error('找不到這個課堂代碼，請再掃一次 QR code');

  const sh = sheet_(GROUP_SHEET, GROUP_HEAD);
  // 排隊：組別號碼要一組一組發，才不會兩組拿到同一號
  return withLock_(() => {
    const all = cols_(sh, 5);
    let max = 0;
    for (let i = 0; i < all.length; i++) {
      const r = all[i];
      if (String(r[0]) !== code) continue;
      max = Math.max(max, Number(r[1]) || 0);
      // 同一台平板重新進入：沿用原本的組別，只更新名字
      if (device && String(r[4]) === device) {
        sh.getRange(i + 2, 3).setValue(safe_(names.join('、')));
        return { ok: true, groupNo: Number(r[1]) };
      }
    }
    const no = max + 1;
    sh.appendRow([code, no, safe_(names.join('、')), new Date(), device]);
    return { ok: true, groupNo: no };
  });
}

function listGroups_(code) {
  code = String(code || '').trim();
  const c = findClass_(code);
  const roundsOf = roundCounts_(code);
  const st = workStatus_(code);
  const submitted = new Set(Object.keys(st).filter(g => st[g] === 'ok').map(Number));
  const done = {}, starSum = {}, starCnt = {};
  rows_(sheet_(REVIEW_SHEET, REVIEW_HEAD)).forEach(r => {
    if (String(r[0]) !== code) return;
    done[Number(r[1])] = (done[Number(r[1])] || 0) + 1;
    const s = starsOf_(r[4]), t = Number(r[2]);
    if (s) { starSum[t] = (starSum[t] || 0) + s; starCnt[t] = (starCnt[t] || 0) + 1; }
  });
  const groups = rows_(sheet_(GROUP_SHEET, GROUP_HEAD))
    .filter(r => String(r[0]) === code)
    .map(r => {
      const no = Number(r[1]);
      const inReview = c.order.indexOf(no) >= 0;
      return {
        groupNo: no,
        names: String(r[2]).replace(/^'/, ''),
        joinedAt: r[3] instanceof Date ? r[3].toISOString() : String(r[3]),
        rounds: roundsOf[no] || 0,
        submitted: submitted.has(no),
        returned: st[no] === 'returned',
        inReview,
        reviewDone: done[no] || 0,
        starCount: starCnt[no] || 0,
        starTotal: starSum[no] || 0,
        reviewTotal: inReview ? targetsOf_(c.order, no).length : 0
      };
    })
    .sort((a, b) => a.groupNo - b.groupNo);
  return { ok: true, stage: c.stage, round2: c.round2, groups };
}

/* ---------- 互評 ---------- */

// 只讀前 n 欄（作品表有圖片，整張讀很慢）
function cols_(sh, n) {
  const last = sh.getLastRow();
  return last < 2 ? [] : sh.getRange(2, 1, last - 1, n).getValues();
}

// 用平板的裝置代碼找出是第幾組（學生不能冒用別組）
function groupOf_(code, device) {
  device = String(device || '');
  const r = device && rows_(sheet_(GROUP_SHEET, GROUP_HEAD))
    .find(r => String(r[0]) === code && String(r[4]) === device);
  if (!r) throw new Error('找不到你們的組別，請重新掃描 QR code 加入');
  return Number(r[1]);
}

// 這一組要評的組別：互評名單裡排在後面的幾組（繞回開頭）
function targetsOf_(order, no) {
  const i = order.indexOf(no);
  if (i < 0) return [];
  const k = Math.min(REVIEWS_PER_GROUP, order.length - 1);
  const out = [];
  for (let j = 1; j <= k; j++) out.push(order[(i + j) % order.length]);
  return out;
}

function submitWork_(p) {
  const code = String(p.classCode || '').trim();
  findClass_(code);
  const no = groupOf_(code, p.deviceId);
  const menu = JSON.stringify(p.menu || {});
  if (menu.length > MAX_CELL) throw new Error('菜單資料太大');
  const imgs = [0, 1, 2, 3].map(k => {
    const s = String((p.images || [])[k] || '');
    return /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(s) && s.length <= MAX_CELL ? s : '';
  });
  const row = [code, no, new Date(), menu].concat(imgs, ['']);  // 重新送出：清掉「退回」
  const sh = sheet_(WORK_SHEET, WORK_HEAD);
  // 排隊只為了找到（或新增）這一組的那一列，避免兩次送出變成兩列；照片很大，在排隊外寫入，別組不用等
  const at = withLock_(() => {
    const found = rowOf_(sh, code, no);
    if (found) return found;
    sh.appendRow([code, no, new Date()]);
    return sh.getLastRow();
  });
  sh.getRange(at, 1, 1, row.length).setValues([row]);
  return { ok: true, groupNo: no };
}

function startReview_(p) {
  const code = String(p.classCode || '').trim();
  const c = findClass_(code);
  const st = workStatus_(code);
  const order = Object.keys(st).filter(g => st[g] === 'ok').map(Number).sort((a, b) => a - b);
  if (order.length < 2) throw new Error('至少要有 2 組送出作品，才能開始互評');
  if (!String(c.sh.getRange(1, 4).getValue())) c.sh.getRange(1, 4).setValue(CLASS_HEAD[3]);
  c.sh.getRange(c.row, 3, 1, 2).setValues([[STAGES.review, JSON.stringify(order)]]);
  return { ok: true, stage: 'review', order };
}

// 這一組已經評過哪些組
function myReviews_(code, no) {
  return rows_(sheet_(REVIEW_SHEET, REVIEW_HEAD))
    .filter(r => String(r[0]) === code && Number(r[1]) === no);
}

function reviewTasks_(p) {
  const code = String(p.classCode || '').trim();
  const c = findClass_(code);
  if (c.stage !== 'review') return { ok: true, open: false };
  const no = groupOf_(code, p.deviceId);
  if (c.order.indexOf(no) < 0) return { ok: true, open: true, late: true, targets: [] };
  const targets = targetsOf_(c.order, no);
  // 只讀要評的那幾組（作品表有照片，整張讀會很慢；以前每堂課的作品都在同一張表）
  const works = {};
  const sh = sheet_(WORK_SHEET, WORK_HEAD);
  cols_(sh, 2).forEach((k, i) => {
    const g = Number(k[1]);
    if (String(k[0]) !== code || targets.indexOf(g) < 0) return;
    const r = sh.getRange(i + 2, 1, 1, 8).getValues()[0];
    let menu = null;
    try { menu = JSON.parse(String(r[3])); } catch (err) { menu = null; }
    works[g] = { menu, images: r.slice(4, 8).map(String) };
  });
  const done = myReviews_(code, no).map(r => Number(r[2]));
  return {
    ok: true, open: true, groupNo: no,
    targets: targets.map(g => ({ groupNo: g, work: works[g] || null })),
    done
  };
}

// 星等：1～5；舊資料的 ♥ 當作 0（沒有星等）
function starsOf_(v) {
  const n = Number(v);
  return n >= 1 && n <= 5 ? n : 0;
}

function submitReview_(p) {
  const code = String(p.classCode || '').trim();
  const c = findClass_(code);
  if (c.stage !== 'review') throw new Error('互評還沒開始');
  const no = groupOf_(code, p.deviceId);
  const target = Number(p.target);
  const targets = targetsOf_(c.order, no);
  if (targets.indexOf(target) < 0) throw new Error('這一組不是你們要評的組別');
  const text = String(p.text || '').trim().slice(0, 500);
  if (!text) throw new Error('請寫下建議');
  const stars = Math.round(Number(p.stars));
  if (!(stars >= 1 && stars <= 5)) throw new Error('請選擇 1～5 顆星');
  const row = [code, no, target, safe_(text), stars, new Date()];
  const sh = sheet_(REVIEW_SHEET, REVIEW_HEAD);
  // 排隊時只讀前三欄找有沒有寫過，再寫入這一列（越短越好，別組不用等太久）
  const found = withLock_(() => {
    const keys = cols_(sh, 3);
    for (let i = 0; i < keys.length; i++) {
      if (String(keys[i][0]) === code && Number(keys[i][1]) === no && Number(keys[i][2]) === target) {
        sh.getRange(i + 2, 1, 1, row.length).setValues([row]);
        return true;
      }
    }
    sh.appendRow(row);
    return false;
  });
  const done = new Set(myReviews_(code, no).map(r => Number(r[2])));
  if (!found) done.add(target);
  return { ok: true, done: targets.filter(g => done.has(g)).length, total: targets.length };
}

// 別組給這一組的建議：自己評完才看得到；不顯示是哪一組寫的
function received_(p) {
  const code = String(p.classCode || '').trim();
  const c = findClass_(code);
  if (c.stage !== 'review') return { ok: true, open: false };
  const no = groupOf_(code, p.deviceId);
  if (c.order.indexOf(no) < 0) return { ok: true, open: true, late: true, items: [] };
  const mine = targetsOf_(c.order, no);
  const all = rows_(sheet_(REVIEW_SHEET, REVIEW_HEAD)).filter(r => String(r[0]) === code);
  const doneSet = new Set(all.filter(r => Number(r[1]) === no).map(r => Number(r[2])));
  if (mine.some(g => !doneSet.has(g))) return { ok: true, open: true, locked: true, items: [] };
  const expected = c.order.filter(g => targetsOf_(c.order, g).indexOf(no) >= 0).length;
  const items = all
    .filter(r => Number(r[2]) === no && c.order.indexOf(Number(r[1])) >= 0)
    .map(r => ({ text: String(r[3]).replace(/^'/, '') }));  // 不告訴學生有沒有愛心，只有老師看得到
  return { ok: true, open: true, items, expected };
}

/* ---------- 設計紀錄：每次菜單與反思（老師後台查看用） ---------- */

function saveRounds_(p) {
  const code = String(p.classCode || '').trim();
  findClass_(code);
  const no = groupOf_(code, p.deviceId);
  const rounds = (Array.isArray(p.rounds) ? p.rounds : []).slice(0, 10).map(r => ({
    menu: r && r.menu || null,
    reflection: r && r.reflection || null,
    time: String(r && r.time || '')
  }));
  const text = JSON.stringify(rounds);
  if (text.length > MAX_CELL) throw new Error('菜單紀錄太大');
  const row = [code, no, new Date(), rounds.length, text];
  const sh = sheet_(LOG_SHEET, LOG_HEAD);
  const at = withLock_(() => {
    const found = rowOf_(sh, code, no);
    if (found) return found;
    sh.appendRow([code, no, new Date(), 0, '[]']);
    return sh.getLastRow();
  });
  sh.getRange(at, 1, 1, row.length).setValues([row]);
  return { ok: true, count: rounds.length };
}

// 每組設計了幾次（老師名單用）
function roundCounts_(code) {
  const out = {};
  cols_(sheet_(LOG_SHEET, LOG_HEAD), 4).forEach(r => {
    if (String(r[0]) === code) out[Number(r[1])] = Number(r[3]) || 0;
  });
  return out;
}

function groupDetail_(p) {
  const code = String(p.classCode || '').trim();
  const c = findClass_(code);
  const no = Number(p.groupNo);
  const g = rows_(sheet_(GROUP_SHEET, GROUP_HEAD)).find(r => String(r[0]) === code && Number(r[1]) === no);
  if (!g) throw new Error('找不到這一組');

  const rounds = roundsOf_(code, no);

  const work = workOf_(code, no);

  const all = rows_(sheet_(REVIEW_SHEET, REVIEW_HEAD)).filter(r => String(r[0]) === code);
  const pick = (r, key) => ({
    groupNo: Number(r[key]),
    text: String(r[3]).replace(/^'/, ''),
    stars: starsOf_(r[4])
  });
  return {
    ok: true, stage: c.stage,
    groupNo: no, names: String(g[2]).replace(/^'/, ''),
    restoreCode: restoreCode_(code, no),
    rounds, work,
    targets: targetsOf_(c.order, no),
    given: all.filter(r => Number(r[1]) === no).map(r => pick(r, 2)),
    received: all.filter(r => Number(r[2]) === no).map(r => pick(r, 1))
  };
}

/* ---------- 退回重做：學生誤交時，老師讓這一組回去繼續修改 ---------- */

// 每組作品狀態：'ok' 已送出、'returned' 被退回（只讀前兩欄和「退回」欄，不讀圖片）
function workStatus_(code) {
  const sh = sheet_(WORK_SHEET, WORK_HEAD);
  const last = sh.getLastRow();
  const out = {};
  if (last < 2) return out;
  const keys = sh.getRange(2, 1, last - 1, 2).getValues();
  const flags = sh.getRange(2, RETURN_COL, last - 1, 1).getValues();
  keys.forEach((r, i) => {
    if (String(r[0]) === code) out[Number(r[1])] = String(flags[i][0] || '') ? 'returned' : 'ok';
  });
  return out;
}


// 學生平板查詢：課堂階段、作品有沒有被退回

// 退回重做：kind = 'round' 退回最近一次菜單（刪掉那一次，回到設計畫面修改）；kind = 'work' 退回最終作品（回到結果頁）
function returnGroup_(p) {
  const code = String(p.classCode || '').trim();
  findClass_(code);
  const no = Number(p.groupNo);
  const kind = ['round', 'review'].indexOf(p.kind) >= 0 ? p.kind : 'work';
  const gsh = sheet_(GROUP_SHEET, GROUP_HEAD);
  const gi = rows_(gsh).findIndex(r => String(r[0]) === code && Number(r[1]) === no);
  if (gi < 0) throw new Error('找不到這一組');

  let round = 0;
  if (kind === 'round') {
    const lsh = sheet_(LOG_SHEET, LOG_HEAD);
    const li = rows_(lsh).findIndex(r => String(r[0]) === code && Number(r[1]) === no);
    let rounds = [];
    if (li >= 0) { try { rounds = JSON.parse(String(lsh.getRange(li + 2, 5).getValue())); } catch (err) { rounds = []; } }
    round = Number(p.round);
    if (!(round >= 1 && round <= rounds.length)) throw new Error('沒有這一次的菜單');  // 退回較早的一次，之後的也一起刪掉
    rounds = rounds.slice(0, round - 1);
    lsh.getRange(li + 2, 3, 1, 3).setValues([[new Date(), rounds.length, JSON.stringify(rounds)]]);
  }

  // 退回一則互評回饋：刪掉這則，這組要重寫給那一組的建議
  if (kind === 'review') {
    const target = Number(p.target);
    const rsh = sheet_(REVIEW_SHEET, REVIEW_HEAD);
    const ri = rows_(rsh).findIndex(r => String(r[0]) === code && Number(r[1]) === no && Number(r[2]) === target);
    if (ri < 0) throw new Error('找不到這則回饋');
    const old = rows_(rsh)[ri];
    rsh.deleteRow(ri + 2);
    if (!String(gsh.getRange(1, RETURN_REQ_COL).getValue())) gsh.getRange(1, RETURN_REQ_COL).setValue(GROUP_HEAD[RETURN_REQ_COL - 1]);
    // 原本寫的內容一起記下來，學生重寫時會放回輸入框
    gsh.getRange(gi + 2, RETURN_REQ_COL).setValue(JSON.stringify({ id: Date.now(), kind, target, text: String(old[3]).replace(/^'/, ''), stars: starsOf_(old[4]) }));
    return { ok: true, kind, target };
  }

  // 最終作品標成「退回」（退回菜單時，已送出的作品也一起退回）
  const sh = sheet_(WORK_SHEET, WORK_HEAD);
  if (!String(sh.getRange(1, RETURN_COL).getValue())) sh.getRange(1, RETURN_COL).setValue(WORK_HEAD[RETURN_COL - 1]);
  const keys = cols_(sh, 2);
  const wi = keys.findIndex(r => String(r[0]) === code && Number(r[1]) === no);
  if (wi >= 0) sh.getRange(wi + 2, RETURN_COL).setValue('退回');
  else if (kind === 'work') throw new Error('這一組還沒送出作品');

  if (!String(gsh.getRange(1, RETURN_REQ_COL).getValue())) gsh.getRange(1, RETURN_REQ_COL).setValue(GROUP_HEAD[RETURN_REQ_COL - 1]);
  gsh.getRange(gi + 2, RETURN_REQ_COL).setValue(JSON.stringify({ id: Date.now(), kind, round }));
  return { ok: true, kind, round };
}

// 學生平板查詢：課堂階段、作品狀態、老師的退回要求
function myStatus_(p) {
  const code = String(p.classCode || '').trim();
  const c = findClass_(code);
  const device = String(p.deviceId || '');
  const g = device && rows_(sheet_(GROUP_SHEET, GROUP_HEAD)).find(r => String(r[0]) === code && String(r[4]) === device);
  if (!g) throw new Error('找不到你們的組別，請重新掃描 QR code 加入');
  let ret = null;
  try { ret = g[RETURN_REQ_COL - 1] ? JSON.parse(String(g[RETURN_REQ_COL - 1])) : null; } catch (err) { ret = null; }
  return { ok: true, stage: c.stage, round2: c.round2, work: workStatus_(code)[Number(g[1])] || '', ret };
}

/* ---------- 讀單一組的資料（只讀那一列，不整張表讀，避免越來越慢） ---------- */

// 找到 (課堂, 組別) 在表裡的列號；只讀前兩欄
function rowOf_(sh, code, no) {
  const keys = cols_(sh, 2);
  for (let i = 0; i < keys.length; i++) {
    if (String(keys[i][0]) === code && Number(keys[i][1]) === no) return i + 2;
  }
  return 0;
}

function roundsOf_(code, no) {
  const sh = sheet_(LOG_SHEET, LOG_HEAD);
  const row = rowOf_(sh, code, no);
  if (!row) return [];
  try { return JSON.parse(String(sh.getRange(row, 5).getValue())); } catch (err) { return []; }
}

function workOf_(code, no) {
  const sh = sheet_(WORK_SHEET, WORK_HEAD);
  const row = rowOf_(sh, code, no);
  if (!row) return null;
  const r = sh.getRange(row, 1, 1, WORK_HEAD.length).getValues()[0];
  let menu = null;
  try { menu = JSON.parse(String(r[3])); } catch (err) { menu = null; }
  return { menu, images: r.slice(4, 8).map(String), returned: String(r[8] || '') !== '', time: r[2] instanceof Date ? r[2].toISOString() : String(r[2]) };
}

/* ---------- 接回進度：學生不小心關掉或清掉網頁時，用老師給的代碼回到原本進度 ---------- */

// 每組固定的 4 位數代碼（由老師密碼、課堂代碼、組別算出來，不用另外存）
function restoreCode_(code, no) {
  const s = TEACHER_PASSWORD + '|' + code + '|' + no;
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 1000003;
  return String(1000 + h % 9000);
}

function restore_(p) {
  const code = String(p.classCode || '').trim();
  const c = findClass_(code);
  const no = Number(p.groupNo);
  const device = String(p.deviceId || '').slice(0, 40);
  if (!device) throw new Error('缺少裝置代碼');
  if (String(p.code || '').trim() !== restoreCode_(code, no)) throw new Error('組別或代碼不對，請再跟老師確認');
  const sh = sheet_(GROUP_SHEET, GROUP_HEAD);
  const all = rows_(sh);
  const i = all.findIndex(r => String(r[0]) === code && Number(r[1]) === no);
  if (i < 0) throw new Error('找不到這一組');
  // 換成這台平板；原本的平板之後就不能再送出這一組的資料
  sh.getRange(i + 2, 5).setValue(device);
  let ret = null;
  try { ret = all[i][RETURN_REQ_COL - 1] ? JSON.parse(String(all[i][RETURN_REQ_COL - 1])) : null; } catch (err) { ret = null; }
  const given = myReviews_(code, no).map(r => ({ target: Number(r[2]), text: String(r[3]).replace(/^'/, ''), stars: starsOf_(r[4]) }));
  return {
    ok: true, stage: c.stage, groupNo: no,
    names: String(all[i][2]).replace(/^'/, ''),
    rounds: roundsOf_(code, no),
    work: workOf_(code, no),
    given, ret
  };
}
