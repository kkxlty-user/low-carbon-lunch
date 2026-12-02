/* 永續午餐營養師：老師後台 */
(function () {
  const PW_KEY = 'lclunch_teacher_pw';
  const CLASS_KEY = 'lclunch_teacher_class';
  const REFRESH_MS = 5000;

  const app = document.getElementById('app');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let pw = sessionStorage.getItem(PW_KEY) || '';
  let classCode = localStorage.getItem(CLASS_KEY) || '';
  let timer = null;
  let seen = new Set();

  let toastTimer;
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3000);
  }

  // 學生要開的網址：遊戲首頁＋課堂代碼
  function studentUrl(code) {
    const base = location.href.split(/[?#]/)[0].replace(/teacher\.html$/, '');
    return `${base}?c=${encodeURIComponent(code)}`;
  }
  function qrSvg(text) {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
  }
  function timeOf(iso) {
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  /* ---------- 尚未設定後台 ---------- */
  function renderNoBackend() {
    app.innerHTML = `<div class="panel teacher-login">
      <h1>老師後台</h1>
      <p>還沒有連接 Google 試算表。</p>
      <p class="muted">請依照「backend/設定說明.md」建立試算表，並把後台網址填進 js/data.js 的 <code>backendUrl</code>。</p>
    </div>`;
  }

  /* ---------- 登入 ---------- */
  function renderLogin() {
    app.innerHTML = `<div class="panel teacher-login">
      <h1>老師後台</h1>
      <p class="muted">永續午餐營養師</p>
      <input id="pw" type="password" placeholder="老師密碼" autocomplete="current-password">
      <button class="btn primary big" id="go">登入</button>
    </div>`;
    const input = app.querySelector('#pw');
    const btn = app.querySelector('#go');
    const submit = async () => {
      const v = input.value.trim();
      if (!v) return toast('請輸入密碼');
      btn.disabled = true; btn.textContent = '登入中…';
      try {
        await API.call('teacherLogin', { pw: v });
        pw = v; sessionStorage.setItem(PW_KEY, v);
        renderMain();
      } catch (e) {
        toast(e.message);
        btn.disabled = false; btn.textContent = '登入';
      }
    };
    btn.onclick = submit;
    input.onkeydown = e => { if (e.key === 'Enter') submit(); };
    input.focus();
  }

  /* ---------- 主畫面 ---------- */
  function renderMain() {
    stopRefresh();
    if (!classCode) {
      app.innerHTML = `<div class="panel">
        <div class="t-head"><h1>老師後台</h1><button class="linkbtn" id="logout">登出</button></div>
        <p>上課時先開一堂新的課，系統會產生 QR code，學生掃描後輸入名字就會出現在這裡。</p>
        <div class="row-btns"><button class="btn primary big" id="newClass">➕ 開始新的一堂課</button></div>
      </div>`;
      bindCommon();
      return;
    }
    const url = studentUrl(classCode);
    app.innerHTML = `<div class="panel">
        <div class="t-head">
          <h1>老師後台</h1>
          <div class="row-btns" style="margin:0">
            <button class="btn" id="newClass">➕ 開始新的一堂課</button>
            <button class="linkbtn" id="logout">登出</button>
          </div>
        </div>
      </div>
      <div class="t-grid">
        <div class="panel t-qr">
          <h2>學生掃描加入</h2>
          <div class="qr" id="qr">${qrSvg(url)}</div>
          <p class="t-code">課堂代碼 <b>${esc(classCode)}</b></p>
          <p class="t-url">${esc(url)}</p>
          <div class="row-btns">
            <button class="btn primary" id="big">🔍 放大投影</button>
            <button class="btn" id="copy">複製網址</button>
          </div>
        </div>
        <div class="panel">
          <p class="t-count">已經進來 <b id="count">0</b> 組</p>
          <div id="list"><p class="muted">載入中…</p></div>
          <p class="t-status" id="status"></p>
        </div>
      </div>`;
    bindCommon();
    app.querySelector('#big').onclick = () => {
      const full = document.createElement('div');
      full.className = 'qr-full';
      full.innerHTML = `<div class="qr">${qrSvg(url)}</div>
        <p class="t-code">課堂代碼 <b>${esc(classCode)}</b></p>
        <p class="muted">點一下畫面關閉</p>`;
      full.onclick = () => full.remove();
      document.body.appendChild(full);
    };
    app.querySelector('#copy').onclick = async () => {
      try { await navigator.clipboard.writeText(url); toast('網址已複製'); }
      catch (e) { toast('複製失敗，請手動選取網址'); }
    };
    seen = new Set();
    refresh();
  }

  function bindCommon() {
    app.querySelector('#logout').onclick = () => {
      stopRefresh();
      pw = ''; sessionStorage.removeItem(PW_KEY);
      renderLogin();
    };
    app.querySelector('#newClass').onclick = async e => {
      if (classCode && !confirm('確定要開始新的一堂課嗎？\n學生要重新掃描新的 QR code。上一堂課的資料仍保存在試算表裡。')) return;
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const r = await API.call('createClass', { pw });
        classCode = r.classCode;
        localStorage.setItem(CLASS_KEY, classCode);
        renderMain();
      } catch (err) {
        handleErr(err);
        btn.disabled = false;
      }
    };
  }

  function handleErr(err) {
    if (/密碼/.test(err.message)) { pw = ''; sessionStorage.removeItem(PW_KEY); renderLogin(); }
    toast(err.message);
  }

  /* ---------- 每 5 秒更新組別名單 ---------- */
  async function refresh() {
    const code = classCode;
    const status = app.querySelector('#status');
    try {
      const r = await API.call('listGroups', { pw, classCode: code });
      if (code !== classCode || !app.querySelector('#list')) return;
      renderGroups(r.groups);
      status.className = 't-status';
      status.textContent = `每 5 秒自動更新・最後更新 ${timeOf(new Date().toISOString())}`;
    } catch (err) {
      if (/密碼/.test(err.message)) return handleErr(err);
      if (/找不到這個課堂代碼/.test(err.message)) {
        classCode = ''; localStorage.removeItem(CLASS_KEY);
        toast('這堂課在試算表裡找不到了，請開始新的一堂課');
        return renderMain();
      }
      if (status) { status.className = 't-status err'; status.textContent = `更新失敗：${err.message}（會自動重試）`; }
    }
    if (code === classCode) timer = setTimeout(refresh, REFRESH_MS);
  }
  function stopRefresh() { clearTimeout(timer); timer = null; }

  function renderGroups(groups) {
    app.querySelector('#count').textContent = groups.length;
    const list = app.querySelector('#list');
    if (!groups.length) {
      list.innerHTML = '<p class="muted">還沒有組別進來。請學生用平板掃描左邊的 QR code。</p>';
      return;
    }
    const first = seen.size === 0;
    list.innerHTML = `<table class="t-table">
      <thead><tr><th>組別</th><th>組員</th><th>進入時間</th></tr></thead>
      <tbody>${groups.map(g => {
        const isNew = !first && !seen.has(g.groupNo);
        return `<tr class="${isNew ? 'new' : ''}"><td class="no">第 ${esc(g.groupNo)} 組</td><td>${esc(g.names)}</td><td>${esc(timeOf(g.joinedAt))}</td></tr>`;
      }).join('')}</tbody>
    </table>`;
    groups.forEach(g => seen.add(g.groupNo));
  }

  /* ---------- 開始 ---------- */
  if (!API.enabled()) renderNoBackend();
  else if (pw) renderMain();
  else renderLogin();
})();
