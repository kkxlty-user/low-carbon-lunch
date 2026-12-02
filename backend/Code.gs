/* =========================================================
   永續午餐營養師：Google 試算表後台程式（Google Apps Script）
   用法：在 Google 試算表按「擴充功能 → Apps Script」，把這整份貼上，
        改掉下面的老師密碼，再按「部署 → 新增部署作業 → 網頁應用程式」。
   ※ 密碼只改在 Google 那邊，不要改在 GitHub 上的這份檔案（GitHub 是公開的）。
   ========================================================= */

const TEACHER_PASSWORD = '請改成你的密碼';

const CLASS_SHEET = '課堂';
const CLASS_HEAD = ['課堂代碼', '建立時間', '狀態'];
const GROUP_SHEET = '組別';
const GROUP_HEAD = ['課堂代碼', '組別', '組員', '進入時間', '裝置代碼'];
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
    case 'classStatus': return { ok: true, stage: findClass_(p.classCode).stage };
    case 'join': return withLock_(() => join_(p));
    default: throw new Error('未知的動作');
  }
}

function checkPw_(p) {
  if (TEACHER_PASSWORD === '請改成你的密碼') throw new Error('後台還沒設定老師密碼');
  if (String(p.pw || '') !== TEACHER_PASSWORD) throw new Error('密碼錯誤');
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function sheet_(name, head) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(head);
    sh.setFrozenRows(1);
  }
  return sh;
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
    return { sh, row: i + 2, stage };
  }
  throw new Error('找不到這個課堂代碼');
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
  const all = rows_(sh);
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
}

function listGroups_(code) {
  code = String(code || '').trim();
  const stage = findClass_(code).stage;
  const groups = rows_(sheet_(GROUP_SHEET, GROUP_HEAD))
    .filter(r => String(r[0]) === code)
    .map(r => ({
      groupNo: Number(r[1]),
      names: String(r[2]).replace(/^'/, ''),
      joinedAt: r[3] instanceof Date ? r[3].toISOString() : String(r[3])
    }))
    .sort((a, b) => a.groupNo - b.groupNo);
  return { ok: true, stage, groups };
}
