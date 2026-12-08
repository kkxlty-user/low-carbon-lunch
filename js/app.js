/* 永續午餐營養師：主程式（單機版，資料存在這台平板的瀏覽器） */
(function () {
  const KEY = 'lclunch_v2'; // v2：改為土地友善版（舊的碳足跡紀錄不再沿用）
  const FLAG_KEY = 'lclunch_flags';
  const ROLES = ['主菜', '副菜', '副菜', '青菜'];
  const ROUND_NAMES = ['第一次', '第二次', '第三次', '第四次', '第五次'];

  const app = document.getElementById('app');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d);
  const clone = o => JSON.parse(JSON.stringify(o));

  function emptyMenu() {
    return { dishes: [0, 1, 2, 3].map(() => ({ name: '', cooking: '', items: [], spices: [] })) };
  }
  function newState() {
    return {
      phase: 'login', names: ['', '', ''], introSeen: false, tipPending: false, reviews: [], received: [], submitted: false,
      rounds: [], draft: emptyMenu(), reflection: { change: '', evidence: '', thoughts: '' },
      plate: [null, null, null, null]
    };
  }
  function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
  let S = load() || newState();
  S.reviews = S.reviews || [];
  S.received = S.received || [];
  // 掃 QR code 進來：網址帶有課堂代碼 ?c=1234；換了新的一堂課就從頭開始
  const urlCode = (new URLSearchParams(location.search).get('c') || '').trim();
  if (urlCode && urlCode !== S.classCode) { S = newState(); S.classCode = urlCode; }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { toast('儲存空間不足，請換小一點的圖片'); }
  }

  function go(phase) { S.phase = phase; save(); render(); window.scrollTo(0, 0); }

  function render() {
    const views = { login: renderLogin, intro: renderIntro, wait: renderWait, design: renderDesign, result: renderResult, plate: renderPlate, done: renderDone, review: renderReview };
    // 連線上課時，情境由老師投影播放；平板停在「看情境」的舊進度改成「請看大螢幕」
    if (S.phase === 'intro' && API.enabled() && S.classCode) { S.phase = 'wait'; save(); }
    stopWait(); // 換畫面時停掉上一個畫面的自動更新
    topNav.hidden = S.phase === 'login' || S.phase === 'intro' || S.phase === 'wait';
    // 連線上課時不顯示「重新開始」，避免小朋友誤按清掉菜單；換新的一堂課掃新的 QR code 就會自動從頭開始
    document.getElementById('resetBtn').hidden = API.enabled() && !!S.classCode;
    topNav.querySelector('#navRules').hidden = S.phase !== 'review';
    const badge = topNav.querySelector('#groupBadge');
    badge.hidden = !S.groupNo;
    badge.textContent = S.groupNo ? `第 ${S.groupNo} 組` : '';
    (views[S.phase] || renderLogin)();
    if (S.phase === 'design' && S.tipPending) showStartTip();
  }

  /* ---------- 網站上方：任務說明、操作步驟 ---------- */
  const topNav = document.createElement('nav');
  topNav.className = 'topnav';
  topNav.hidden = true;
  topNav.innerHTML = `<span class="group-badge" id="groupBadge" hidden></span>
    <button class="btn" id="navMission">📋 任務說明</button>
    <button class="btn" id="navSteps">🧭 操作步驟</button>
    <button class="btn" id="navRules" hidden>📝 評分守則</button>`;
  document.body.insertBefore(topNav, app);
  topNav.querySelector('#navMission').onclick = () => modal(`<div class="info-box">
      <h2>📋 任務說明</h2>
      ${MISSION_TEXT.map(p => `<p>${esc(p)}</p>`).join('')}
      <h3>你的任務</h3>
      <p class="goal">${esc(MISSION_GOAL)}</p>
      <div class="row-btns"><button class="btn primary" data-close>我知道了</button></div>
    </div>`);
  topNav.querySelector('#navSteps').onclick = () => modal(`<div class="info-box">
      <h2>🧭 操作步驟</h2>
      <ol class="steps">${STEPS.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      <div class="row-btns"><button class="btn primary" data-close>我知道了</button></div>
    </div>`);
  function showRules(btnText = '我知道了') {
    modal(`<div class="info-box">
      <h2>📝 評分守則</h2>
      <ol class="steps">${REVIEW_RULES.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      <div class="row-btns"><button class="btn primary" data-close>${esc(btnText)}</button></div>
    </div>`);
  }
  topNav.querySelector('#navRules').onclick = () => showRules();

  /* 開始遊戲時：箭頭指向上方兩個按鈕，按確定才正式開始 */
  function showStartTip() {
    if (document.querySelector('.coach')) return;
    const coach = document.createElement('div');
    coach.className = 'coach';
    coach.innerHTML = `<div class="coach-arrow">⬆</div>
      <div class="coach-box">
        <p>請先觀看上方的<b>「任務說明」</b>及<b>「操作步驟」</b></p>
        <button class="btn primary big" id="coachOk">確定</button>
      </div>`;
    document.body.appendChild(coach);
    topNav.classList.add('lit');
    window.scrollTo(0, 0);
    coach.querySelector('#coachOk').onclick = () => {
      S.tipPending = false; save();
      coach.remove(); topNav.classList.remove('lit');
    };
  }

  /* ---------- 共用：提示、對話框 ---------- */
  let toastTimer;
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  function modal(html, onMount) {
    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.innerHTML = `<div class="modal" role="dialog">${html}</div>`;
    document.body.appendChild(wrap);
    const close = () => wrap.remove();
    wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-close]')) close(); });
    if (onMount) onMount(wrap.querySelector('.modal'), close);
    return close;
  }

  /* 激烈字眼：無法送出並出現提醒畫面，同時記錄（之後送到教師後台） */
  function checkWords(fields) {
    for (const [label, text] of fields) {
      const w = findBadWord(text);
      if (w) {
        try {
          const log = JSON.parse(localStorage.getItem(FLAG_KEY) || '[]');
          log.push({ time: new Date().toISOString(), names: S.names.filter(Boolean), field: label, text, word: w });
          localStorage.setItem(FLAG_KEY, JSON.stringify(log));
        } catch (e) { /* 忽略 */ }
        modal(`<div class="warn-screen">
            <div class="warn-emoji">🙅</div>
            <h2>請用友善的文字喔</h2>
            <p>「${esc(label)}」裡有不適合的字眼，修改後才能送出。</p>
            <button class="btn primary" data-close>我去修改</button>
          </div>`);
        return false;
      }
    }
    return true;
  }

  /* ---------- 登入 ---------- */
  function renderLogin() {
    const online = API.enabled();
    const codeRow = !online ? ''
      : S.classCode ? `<p class="class-code">課堂代碼：<b>${esc(S.classCode)}</b></p>`
      : `<input class="name-in" id="codeIn" inputmode="numeric" maxlength="4" placeholder="課堂代碼（4 位數字，看老師的螢幕）">`;
    app.innerHTML = `<div class="screen center">
      <div class="panel login">
        <h1>永續午餐營養師</h1>
        ${codeRow}
        <p class="muted">請輸入組員名稱（1～3 人）</p>
        ${[0, 1, 2].map(i => `<input class="name-in" data-i="${i}" maxlength="10" placeholder="組員 ${i + 1}${i ? '（可不填）' : ''}" value="${esc(S.names[i])}">`).join('')}
        <button class="btn primary big" id="enter">進入</button>
        ${online ? '<button class="linkbtn restore-link" id="restore">🔑 已經加入過、資料不見了？接回原本的進度</button>' : ''}
      </div>
    </div>`;
    if (online) app.querySelector('#restore').onclick = () => restoreDialog();
    // 學生輸入名字時，先在背景下載情境前兩張圖
    if (!online) STORY.slice(0, 2).forEach(p => { new Image().src = p.img; }); // 連線上課時情境由老師投影，平板不用下載
    const enter = app.querySelector('#enter');
    enter.onclick = async () => {
      const names = [...app.querySelectorAll('.name-in[data-i]')].map(i => i.value.trim());
      if (!names.some(Boolean)) return toast('至少輸入一位組員名稱');
      if (!checkWords(names.filter(Boolean).map(n => ['組員名稱', n]))) return;
      if (!online) { S.names = names; go('intro'); return; }

      const codeIn = app.querySelector('#codeIn');
      const code = codeIn ? codeIn.value.trim() : S.classCode;
      if (!/^\d{4}$/.test(code)) return toast('請輸入 4 位數字的課堂代碼');
      enter.disabled = true; enter.textContent = '連線中…';
      try {
        const r = await API.call('join', { classCode: code, names, deviceId: API.deviceId() });
        S.classCode = code; S.names = names; S.groupNo = r.groupNo; save();
        modal(`<div class="story-done">
            <h2>歡迎加入！</h2>
            <p class="group-big">你們是 <b>第 ${esc(r.groupNo)} 組</b></p>
            <div class="row-btns"><button class="btn primary big" data-close>開始</button></div>
          </div>`, (m, close) => { m.querySelector('[data-close]').onclick = () => { close(); go('wait'); }; });
      } catch (e) {
        toast(e.message);
        enter.disabled = false; enter.textContent = '進入';
      }
    };
  }

  /* ---------- 接回進度：平板資料不見時，輸入組別和老師給的代碼，從後台拿回原本的菜單、作品和回饋 ---------- */
  function restoreDialog() {
    modal(`<div class="restore-box">
        <h2>🔑 接回原本的進度</h2>
        <p class="muted">請老師在後台點你們的組別，告訴你們「接回進度代碼」。</p>
        ${S.classCode ? `<p>課堂代碼：<b>${esc(S.classCode)}</b></p>` : '<input class="name-in" id="rsClass" inputmode="numeric" maxlength="4" placeholder="課堂代碼（4 位數字）">'}
        <input class="name-in" id="rsGroup" inputmode="numeric" maxlength="2" placeholder="我們是第幾組（數字）">
        <input class="name-in" id="rsCode" inputmode="numeric" maxlength="4" placeholder="接回進度代碼（4 位數字）">
        <div class="row-btns"><button class="btn" data-close>取消</button><button class="btn primary" id="rsGo">接回進度</button></div>
      </div>`, (m, close) => {
      const go2 = m.querySelector('#rsGo');
      go2.onclick = async () => {
        const classCode = S.classCode || m.querySelector('#rsClass').value.trim();
        const groupNo = Number(m.querySelector('#rsGroup').value.trim());
        const code = m.querySelector('#rsCode').value.trim();
        if (!/^\d{4}$/.test(classCode)) return toast('請輸入 4 位數字的課堂代碼');
        if (!(groupNo >= 1)) return toast('請輸入組別號碼');
        if (!/^\d{4}$/.test(code)) return toast('請輸入 4 位數字的接回進度代碼');
        go2.disabled = true; go2.textContent = '讀取中…';
        try {
          const r = await API.call('restore', { classCode, groupNo, code, deviceId: API.deviceId() });
          applyRestore(classCode, r);
          close();
          toast(`已接回第 ${r.groupNo} 組的進度！`);
          render();
        } catch (e) {
          toast(e.message);
          go2.disabled = false; go2.textContent = '接回進度';
        }
      };
    });
  }

  function applyRestore(classCode, r) {
    const s = newState();
    s.classCode = classCode;
    s.groupNo = r.groupNo;
    const names = String(r.names || '').split('、').map(x => x.trim()).filter(Boolean).slice(0, 3);
    s.names = [0, 1, 2].map(i => names[i] || '');
    s.introSeen = true;
    s.rounds = (r.rounds || []).filter(x => x && x.menu).map(x => ({ menu: x.menu, result: computeMenu(x.menu), reflection: x.reflection || null, time: x.time || '' }));
    const last = s.rounds[s.rounds.length - 1];
    if (last) s.draft = clone(last.menu);
    if (r.work) s.plate = [0, 1, 2, 3].map(k => (r.work.images || [])[k] || null);
    s.submitted = !!(r.work && !r.work.returned);
    s.reviews = (r.given || []).map(g => ({ target: g.target, text: g.text, stars: g.stars, time: '' }));
    if (r.ret && r.ret.id) {
      s.retHandled = r.ret.id;  // 老師之前的退回已經反映在後台資料裡，不用再做一次
      if (r.ret.kind === 'review') s.reviewDrafts = { [r.ret.target]: { text: r.ret.text || '', stars: r.ret.stars || 0 } };
    }
    s.phase = r.stage === 'intro' ? 'wait' : s.submitted ? 'done' : s.rounds.length ? 'result' : 'design';
    S = s;
    save();
  }

  /* ---------- 等老師播放情境：學生平板顯示「請看大螢幕」 ---------- */
  let waitTimer = null, watchTimer = null, waitGen = 0;
  function stopWait() { clearTimeout(waitTimer); clearTimeout(watchTimer); waitTimer = watchTimer = null; waitGen++; }
  function renderWait() {
    app.innerHTML = `<div class="screen center"><div class="panel wait">
      <div class="wait-emoji">👀</div>
      <h1>請看大螢幕</h1>
      <p class="muted">老師播放完情境後，這裡會自動進入菜單設計。</p>
      ${S.groupNo ? `<p class="group-big">你們是 <b>第 ${esc(S.groupNo)} 組</b></p>` : ''}
      <p class="t-status" id="waitStatus"></p>
    </div></div>`;
    stopWait();
    const gen = waitGen;
    const poll = async () => {
      if (S.phase !== 'wait' || gen !== waitGen) return;
      try {
        const r = await API.call('classStatus', { classCode: S.classCode });
        if (S.phase !== 'wait' || gen !== waitGen) return;
        if (r.stage && r.stage !== 'intro') {
          S.introSeen = true; S.tipPending = true;
          go('design');
          return;
        }
        const st = document.getElementById('waitStatus');
        if (st) { st.className = 't-status'; st.textContent = ''; }
      } catch (e) {
        const st = document.getElementById('waitStatus');
        if (st) { st.className = 't-status err'; st.textContent = `${e.message}（會自動重試）`; }
      }
      if (gen === waitGen) waitTimer = setTimeout(poll, 4000);
    };
    poll();
  }

  /* ---------- 開場 ---------- */
  function renderIntro() {
    const canSkip = S.introSeen;
    const start = () => { S.introSeen = true; S.tipPending = true; go('design'); };
    if (CONFIG.introVideo) {
      app.innerHTML = `<div class="screen center"><div class="panel intro">
        <video id="iv" src="${esc(CONFIG.introVideo)}" controls playsinline></video>
        <div class="row-btns">
          ${canSkip ? '<button class="btn" id="skip">跳過</button>' : ''}
          <button class="btn primary big" id="start" ${canSkip ? '' : 'hidden'}>開始遊戲</button>
        </div></div></div>`;
      const v = app.querySelector('#iv');
      v.addEventListener('ended', () => { app.querySelector('#start').hidden = false; });
      app.querySelector('#start').onclick = start;
      if (canSkip) app.querySelector('#skip').onclick = start;
      return;
    }
    let i = 0;
    const last = STORY.length - 1;
    app.innerHTML = `<div class="story">
      <div class="story-pic">
        ${STORY.map((p, k) => `<img alt="" data-k="${k}"${k ? ' hidden' : ' fetchpriority="high"'}>`).join('')}
        ${canSkip ? '<button class="story-skip" id="skip">跳過 ⏭</button>' : ''}
      </div>
      <div class="story-bar">
        <button class="pill" id="prev">上一頁</button>
        <p class="story-text" id="line"></p>
        <button class="pill" id="next">下一頁</button>
      </div>
    </div>`;
    const imgs = app.querySelectorAll('.story-pic img');
    const line = app.querySelector('#line');
    const prev = app.querySelector('#prev');
    const next = app.querySelector('#next');
    const show = () => {
      const p = STORY[i];
      // 只載入目前這頁和下一頁的圖片，避免六張同時下載搶網路
      [i, i + 1].forEach(k => { if (imgs[k] && !imgs[k].getAttribute('src')) imgs[k].src = STORY[k].img; });
      imgs.forEach((im, k) => { im.hidden = k !== i; });
      line.innerHTML = (p.speaker ? `<b>${esc(p.speaker)}：</b>` : '') + esc(p.text);
      prev.style.visibility = i === 0 ? 'hidden' : 'visible';
      next.textContent = i === last ? '我看完了' : '下一頁';
    };
    prev.onclick = () => { if (i > 0) { i--; show(); } };
    next.onclick = () => {
      if (i < last) { i++; show(); return; }
      modal(`<div class="story-done">
          <h2>情境看完囉！</h2>
          <p>要再看一次，還是開始設計午餐呢？</p>
          <div class="row-btns">
            <button class="btn big" id="again">再看一次</button>
            <button class="btn primary big" id="go">開始遊戲</button>
          </div>
        </div>`, (m, close) => {
        m.querySelector('#again').onclick = () => { close(); i = 0; show(); };
        m.querySelector('#go').onclick = () => { close(); start(); };
      });
    };
    if (canSkip) app.querySelector('#skip').onclick = start;
    show();
  }

  /* ---------- 成績列（上方） ---------- */
  function scoreChip(r, idx) {
    const res = r.result;
    const def = deficits(res).map(d => d.key);
    const val = (k, label) => `<span class="${def.includes(k) ? 'bad' : ''}">${label} ${fmt(res[k])} g</span>`;
    return `<button class="chip" data-round="${idx}">
      <b>${ROUND_NAMES[idx]}菜單</b>${starTag(starsFor(res.land), 'land')}${starTag(nutriStars(res), 'nutri')}
      <span class="${starsFor(res.land) < CONFIG.passStars ? 'bad' : ''}">土地使用 ${fmt(res.land, 2)} m²</span>
      ${NUTRIENTS.map(([k, l]) => val(k, l)).join('')}
    </button>`;
  }
  function scoreBar() {
    if (!S.rounds.length) return '';
    return `<div class="scorebar">${S.rounds.map(scoreChip).join('')}</div>`;
  }
  function bindScoreBar(root) {
    root.querySelectorAll('.chip[data-round]').forEach(b => {
      b.onclick = () => showMenuDetail(+b.dataset.round);
    });
  }
  function showMenuDetail(idx) {
    const r = S.rounds[idx];
    const dishes = r.menu.dishes.map((d, k) => `<div class="md-dish">
        <div class="role">${ROLES[k]}</div>
        <b>${esc(d.name)}</b><span class="muted">（${esc(COOK_MAP[d.cooking]?.name || '')}）</span>
        <div>${d.items.map(it => `${foodIcon(CARD_MAP[it.cardId])}${esc(CARD_MAP[it.cardId].name)} ×${it.ratio}`).join('、')}</div>
        ${(d.spices || []).length ? `<div class="muted small">辛香料：${d.spices.map(s => `${foodIcon(CARD_MAP[s.cardId])}${esc(CARD_MAP[s.cardId].name)}`).join('、')}</div>` : ''}
      </div>`).join('');
    modal(`<h2>${ROUND_NAMES[idx]}菜單</h2>
      <div class="md-grid">${dishes}</div>
      ${r.reflection ? `<div class="md-ref"><p><b>我的修改部分：</b>${esc(r.reflection.change)}</p><p><b>看到的證據及修改理由：</b>${esc(r.reflection.evidence)}</p><p><b>我的心得：</b>${esc(r.reflection.thoughts)}</p></div>` : ''}
      <div class="row-btns"><button class="btn" data-close>關閉</button></div>`);
  }

  /* ---------- 菜單設計 ---------- */
  let trayFilter = 'all';

  function renderDesign() {
    const round = S.rounds.length + 1;
    const live = round >= 2;
    const prev = S.rounds[S.rounds.length - 1];
    let hint = '';
    if (live) {
      const tops = topLand(prev.result).map(t => `${foodIcon(t.card)}${esc(t.card.name)}`).join('、');
      hint = `<div class="hint">💡 上一次菜單中土地使用量最高的食材：<b>${tops || '—'}</b>。可以透過修改這些食材來減少土地使用，替動物們留下家園喔！</div>`;
    }
    app.innerHTML = `<div class="screen design">
      ${scoreBar()}
      <div class="design-head">
        <h2>${ROUND_NAMES[round - 1]}菜單設計</h2>
      </div>
      ${hint}
      ${live ? '<div class="live" id="live"></div>' : ''}
      <div class="dishes" id="dishes"></div>
      <div class="submit-row"><button class="btn primary big" id="submit">繳交菜單</button></div>
      <div class="tray-wrap">
        <div class="tabs" id="tabs"></div>
        <div class="tray" id="tray"></div>
        <p class="muted small">把食材卡拖到上面的菜裡，或點一下卡牌選擇要放進哪一道菜。</p>
      </div>
      ${live ? '<button class="fab" id="catalog" aria-label="卡牌圖鑑">📖<span>圖鑑</span></button>' : ''}
    </div>`;
    bindScoreBar(app);
    renderDishes();
    renderTabs();
    renderTray();
    if (live) { renderLive(); app.querySelector('#catalog').onclick = showCatalog; }
    app.querySelector('#submit').onclick = trySubmit;
  }

  function isLive() { return S.rounds.length >= 1; }

  function renderLive() {
    const el = document.getElementById('live');
    if (!el) return;
    const res = computeMenu(S.draft);
    const st = starsFor(res.land);
    const def = deficits(res).map(d => d.key);
    // 土地友善星級：四道菜都放了食材才顯示，之前一律 0 顆星（避免一邊放食材一邊看到星星往下掉）
    const allFilled = S.draft.dishes.every(d => d.items.some(it => !CARD_MAP[it.cardId].seasoning));
    const landTag = allFilled ? starTag(st, 'land')
      : `${starTag(0, 'land')}<small class="muted">（四道菜都放入食材後顯示）</small>`;
    el.innerHTML = `<b>目前菜單</b>${landTag}${starTag(nutriStars(res), 'nutri')}
      <span class="${!allFilled ? '' : st < CONFIG.passStars ? 'bad' : 'good'}">土地使用 ${fmt(res.land, 2)} m²</span>
      ${NUTRIENTS.map(([k, l]) => `<span class="${def.includes(k) ? 'bad' : 'good'}">${l} ${fmt(res[k])}／${nutrientRange(k)} g</span>`).join('')}`;
  }

  function renderDishes() {
    const box = document.getElementById('dishes');
    const live = isLive();
    box.innerHTML = S.draft.dishes.map((d, k) => `
      <div class="dish" data-d="${k}">
        <div class="role">${ROLES[k]}</div>
        <input class="dname" data-d="${k}" maxlength="12" placeholder="菜名" value="${esc(d.name)}">
        <select class="dcook" data-d="${k}">
          <option value="">烹調方式</option>
          ${COOKING.map(c => `<option value="${c.id}" ${d.cooking === c.id ? 'selected' : ''}>${c.name}</option>`).join('')}
        </select>
        <div class="drop">
          ${d.items.length ? d.items.map((it, j) => {
            const c = CARD_MAP[it.cardId];
            return `<div class="item cat-${c.category}">
              <span class="emo">${foodIcon(c)}</span>
              <span class="iname">${esc(c.name)}${live ? `<small>${fmt(gramsOf(d, it), 0)} g</small>` : ''}</span>
              <span class="ratio" title="比例">
                <button data-act="dec" data-d="${k}" data-j="${j}" aria-label="減少">−</button>
                <b>${it.ratio}</b>
                <button data-act="inc" data-d="${k}" data-j="${j}" aria-label="增加">+</button>
              </span>
              <button class="x" data-act="rm" data-d="${k}" data-j="${j}" aria-label="移除">×</button>
            </div>`;
          }).join('') : '<div class="drop-hint">把食材拖到這裡</div>'}
        </div>
        ${d.items.length ? '<div class="ratio-note">數字＝比例</div>' : ''}
        <div class="spice-box">
          <div class="spice-title">🧄 辛香料 <small>（最多 ${CONFIG.maxSpicesPerDish} 種）</small></div>
          ${(d.spices || []).length ? d.spices.map((s, j) => {
            const c = CARD_MAP[s.cardId];
            return `<div class="item spice">
              <span class="emo">${foodIcon(c)}</span>
              <span class="iname">${esc(c.name)}</span>
              <button class="x" data-sact="rm" data-d="${k}" data-j="${j}" aria-label="移除">×</button>
            </div>`;
          }).join('') : '<div class="drop-hint small">把辛香料拖到這裡（可不加）</div>'}
        </div>
      </div>`).join('');

    box.querySelectorAll('.dname').forEach(inp => {
      inp.oninput = () => { S.draft.dishes[+inp.dataset.d].name = inp.value; save(); };
    });
    box.querySelectorAll('.dcook').forEach(sel => {
      sel.onchange = () => { S.draft.dishes[+sel.dataset.d].cooking = sel.value; save(); renderLive(); };
    });
    box.querySelectorAll('[data-act]').forEach(b => {
      b.onclick = () => {
        const d = S.draft.dishes[+b.dataset.d];
        const it = d.items[+b.dataset.j];
        if (b.dataset.act === 'rm') d.items.splice(+b.dataset.j, 1);
        if (b.dataset.act === 'dec') { if (it.ratio > 1) it.ratio--; else d.items.splice(+b.dataset.j, 1); }
        if (b.dataset.act === 'inc') {
          if (it.ratio < CONFIG.maxRatio) it.ratio++;
          else toast(`比例最多 ${CONFIG.maxRatio}`);
        }
        save(); renderDishes(); renderLive();
      };
    });
    // 辛香料：只能移除（重量固定，不顯示給學生）
    box.querySelectorAll('[data-sact="rm"]').forEach(b => {
      b.onclick = () => {
        S.draft.dishes[+b.dataset.d].spices.splice(+b.dataset.j, 1);
        save(); renderDishes(); renderLive();
      };
    });
  }

  function addSpice(d, cardId) {
    const dish = S.draft.dishes[d];
    const card = CARD_MAP[cardId];
    dish.spices = dish.spices || [];
    if (dish.spices.some(s => s.cardId === cardId)) return toast(`這道菜已經有${card.name}了`);
    if (dish.spices.length >= CONFIG.maxSpicesPerDish) return toast(`一道菜最多 ${CONFIG.maxSpicesPerDish} 種辛香料`);
    dish.spices.push({ cardId, grams: card.spiceGrams });
    save(); renderDishes(); renderLive();
    const el = document.querySelector(`.dish[data-d="${d}"]`);
    if (el) { el.classList.add('pop'); setTimeout(() => el.classList.remove('pop'), 300); }
  }

  function addItem(d, cardId) {
    const dish = S.draft.dishes[d];
    const card = CARD_MAP[cardId];
    if (card.seasoning) return addSpice(d, cardId);
    const found = dish.items.find(it => it.cardId === cardId);
    if (found) {
      if (found.ratio < CONFIG.maxRatio) found.ratio++;
      else return toast(`比例最多 ${CONFIG.maxRatio}`);
    } else {
      if (dish.items.length >= CONFIG.maxItemsPerDish) return toast(`一道菜最多 ${CONFIG.maxItemsPerDish} 種食材`);
      dish.items.push({ cardId, ratio: 1 });
    }
    save(); renderDishes(); renderLive();
    const el = document.querySelector(`.dish[data-d="${d}"]`);
    if (el) { el.classList.add('pop'); setTimeout(() => el.classList.remove('pop'), 300); }
  }

  function renderTabs() {
    const tabs = document.getElementById('tabs');
    tabs.innerHTML = [{ id: 'all', name: '全部' }, ...CATEGORIES]
      .map(c => `<button class="tab cat-${c.id} ${trayFilter === c.id ? 'on' : ''}" data-c="${c.id}">${c.name}</button>`).join('');
    tabs.querySelectorAll('.tab').forEach(b => { b.onclick = () => { trayFilter = b.dataset.c; renderTabs(); renderTray(); }; });
  }

  function renderTray() {
    const tray = document.getElementById('tray');
    const list = CARDS.filter(c => trayFilter === 'all' || c.category === trayFilter);
    const live = isLive();
    tray.innerHTML = list.map(c => `<div class="card cat-${c.category}" data-id="${c.id}">
        <div class="emo">${foodIcon(c)}</div>
        <div class="cname">${esc(c.name)}</div>
        <div class="corigin">${esc(CAT_MAP[c.category].name)}</div>
        ${live ? `<div class="cland"><em>土地友善</em>${starsHTML(cardStars(c))}<small>${c.land} m²/kg${c.estimate ? '＊' : ''}</small></div>` : ''}
      </div>`).join('');
    tray.querySelectorAll('.card').forEach(el => el.addEventListener('pointerdown', e => startDrag(e, el)));
  }

  /* 拖曳（支援觸控）：移動超過 8px 才算拖曳，否則視為點一下 */
  function startDrag(e, el) {
    if (e.button !== undefined && e.button !== 0) return;
    const id = el.dataset.id;
    const sx = e.clientX, sy = e.clientY;
    let ghost = null, moved = false, over = null;
    let lx = sx, ly = sy, raf = 0;  // 手指最後的位置；拖到畫面上下邊緣時自動捲動
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
    const setOver = dish => {
      if (over === dish) return;
      if (over) over.classList.remove('over');
      over = dish;
      if (over) over.classList.add('over');
    };
    const move = ev => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) {
        moved = true;
        ghost = el.cloneNode(true);
        ghost.classList.add('ghost');
        document.body.appendChild(ghost);
      }
      if (moved) {
        lx = ev.clientX; ly = ev.clientY;
        ghost.style.left = lx + 'px';
        ghost.style.top = ly + 'px';
        hit();
        if (!raf) raf = setTimeout(autoScroll, 16);
      }
    };
    const hit = () => {
      const t = document.elementFromPoint(lx, ly);
      setOver(t && t.closest('.dish'));
    };
    // 靠近畫面最上面（或最下面）時，頁面跟著捲動，越靠邊捲越快
    const EDGE = 110;
    const autoScroll = () => {
      raf = 0;
      if (!moved || !ghost) return;
      const h = window.innerHeight;
      let dy = 0;
      if (ly < EDGE) dy = -Math.ceil((EDGE - ly) / EDGE * 20);
      else if (ly > h - EDGE) dy = Math.ceil((ly - (h - EDGE)) / EDGE * 20);
      if (dy) {
        const before = window.scrollY;
        window.scrollBy(0, dy);
        if (window.scrollY !== before) hit();
        raf = setTimeout(autoScroll, 16);
      }
    };
    const end = ev => {
      clearTimeout(raf); raf = 0;
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      if (moved) {
        ghost.remove();
        const target = over;
        setOver(null);
        if (target && ev.type === 'pointerup') addItem(+target.dataset.d, id);
      } else if (ev.type === 'pointerup') {
        showCardInfo(id);
      }
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  function nutrientTable(c) {
    return `<table class="ntable">
      <tr><th>土地友善星級</th><td>${starsHTML(cardStars(c))}</td></tr>
      <tr><th>土地使用量</th><td>${c.land} m²／公斤${c.estimate ? `<br><small class="muted">＊${esc(c.estimate)}</small>` : ''}</td></tr>
      <tr><th>熱量</th><td>${c.per100.kcal} 大卡／100 g</td></tr>
      ${NUTRIENTS.map(([k, l]) => `<tr><th>${l}</th><td>${c.per100[k]} g／100 g</td></tr>`).join('')}</table>
      <p class="source">${esc(DATA_SOURCE)}</p>`;
  }

  function showCardInfo(id) {
    const c = CARD_MAP[id];
    const live = isLive();
    const body = live
      ? nutrientTable(c)
      : `<ul class="guide-list">${GUIDE_QUESTIONS.map(q => `<li>${esc(q)}</li>`).join('')}</ul>`;
    modal(`<div class="card-info">
        <div class="big-emo">${foodIcon(c)}</div>
        <h2>${esc(c.name)}</h2>
        <p class="muted">食物類別：${esc(CAT_MAP[c.category].name)}${c.seasoning ? `（辛香料：會放在每道菜下方的辛香料格，一道菜最多 ${CONFIG.maxSpicesPerDish} 種）` : ''}</p>
        ${body}
        <p><b>放進哪一道菜？</b></p>
        <div class="put-btns">${S.draft.dishes.map((d, k) => `<button class="btn" data-put="${k}">${ROLES[k]}${d.name ? '：' + esc(d.name) : ''}</button>`).join('')}</div>
        <div class="row-btns"><button class="btn ghostbtn" data-close>關閉</button></div>
      </div>`, (m, close) => {
      m.querySelectorAll('[data-put]').forEach(b => { b.onclick = () => { addItem(+b.dataset.put, id); close(); }; });
    });
  }

  function showCatalog() {
    let sortKey = 'land';
    let filter = 'all';
    modal(`<h2>📖 卡牌圖鑑</h2>
      <div class="cat-controls">
        <label>排序：<select id="sortSel">
          <option value="land">土地使用量（低到高）</option>
          ${NUTRIENTS.map(([k, l]) => `<option value="${k}">${l}（高到低）</option>`).join('')}
        </select></label>
        <label>類別：<select id="filtSel"><option value="all">全部</option>${CATEGORIES.map(c => `<option value="${c.id}">${c.name}</option>`).join('')}</select></label>
      </div>
      <div class="table-scroll"><table class="catalog"><thead><tr><th>食材</th><th>食物類別</th><th>土地使用量<br><small>m²／公斤</small></th><th>土地友善<br>星級</th>${NUTRIENTS.map(([, l]) => `<th>${l}<br><small>g／100 g</small></th>`).join('')}</tr></thead><tbody id="catBody"></tbody></table></div>
      <p class="source">＊為類別平均估計值（資料庫沒有該品項，以最接近的食物類別估計；點卡牌可看採用哪一類）。白飯以生米數據換算（熟飯重量 ÷ ${RICE.cookedRatio} ＝ 生米重量）。<br>${esc(DATA_SOURCE)}</p>
      <div class="row-btns"><button class="btn" data-close>關閉</button></div>`, m => {
      const body = m.querySelector('#catBody');
      const draw = () => {
        const list = CARDS.filter(c => filter === 'all' || c.category === filter)
          .sort((a, b) => sortKey === 'land' ? a.land - b.land : b.per100[sortKey] - a.per100[sortKey]);
        body.innerHTML = list.map(c => `<tr><td>${foodIcon(c)} ${esc(c.name)}${c.estimate ? '＊' : ''}</td><td>${esc(CAT_MAP[c.category].name)}</td><td>${c.land}</td><td>${starsHTML(cardStars(c))}</td>${NUTRIENTS.map(([k]) => `<td>${c.per100[k]}</td>`).join('')}</tr>`).join('');
      };
      m.querySelector('#sortSel').onchange = e => { sortKey = e.target.value; draw(); };
      m.querySelector('#filtSel').onchange = e => { filter = e.target.value; draw(); };
      draw();
    });
  }

  /* ---------- 繳交 ---------- */
  function trySubmit() {
    const problems = [];
    S.draft.dishes.forEach((d, k) => {
      const tag = `${ROLES[k]}（第 ${k + 1} 道）`;
      if (!d.name.trim()) problems.push(`${tag}還沒有菜名`);
      if (!d.cooking) problems.push(`${tag}還沒選烹調方式`);
      if (!d.items.length) problems.push(`${tag}還沒有食材`);
      else if (d.items.every(it => CARD_MAP[it.cardId].seasoning)) problems.push(`${tag}不能只有辛香料`);
    });
    if (problems.length) {
      return modal(`<h2>還差一點點！</h2><ul>${problems.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
        <div class="row-btns"><button class="btn primary" data-close>好</button>
        ${CONFIG.testMode ? '<button class="btn" id="skipCheck">跳過，直接下一步（測試用）</button>' : ''}</div>`,
        (m, close) => {
          const b = m.querySelector('#skipCheck');
          if (b) b.onclick = () => { close(); submitAfterChecks(); };
        });
    }
    submitAfterChecks();
  }

  function submitAfterChecks() {
    if (!checkWords(S.draft.dishes.map(d => ['菜名', d.name]))) return;
    tasteCheck(() => {
      if (S.rounds.length >= 1) reflectionForm(finishSubmit);
      else finishSubmit(null);
    });
  }

  function tasteCheck(next) {
    const items = ['菜色顏色至少有 3 種', '烹調方式不要全部一樣', '有加蔥、薑、蒜等提味食材', '我們自己也想吃這份午餐'];
    modal(`<h2>😋 美味檢查表</h2><p class="muted">繳交前，想想看你們的菜單是不是也很好吃？</p>
      <div class="checks">${items.map((t, i) => `<label><input type="checkbox"> ${t}</label>`).join('')}</div>
      <div class="row-btns"><button class="btn" data-close>再改一下</button><button class="btn primary" id="ok">確定繳交</button></div>`,
      (m, close) => { m.querySelector('#ok').onclick = () => { close(); next(); }; });
  }

  function reflectionForm(next) {
    const prev = S.rounds[S.rounds.length - 1];
    const tops = topLand(prev.result);
    const R = S.reflection;
    modal(`<h2>📝 反思紀錄</h2>
      <label class="field"><b>1. 我的修改部分</b><span class="muted">這次菜單改了哪些部分？</span>
        <textarea id="rf1" rows="2">${esc(R.change)}</textarea></label>
      <label class="field"><b>2. 看到的證據及修改理由</b><span class="muted">「___ 食材的土地使用量最高，可以透過修改 ___ 來減少土地使用」</span>
        <div class="chips-in">${tops.map(t => `<button type="button" class="mini" data-top="${esc(t.card.name)}">${foodIcon(t.card)}${esc(t.card.name)}</button>`).join('')}</div>
        <textarea id="rf2" rows="2">${esc(R.evidence)}</textarea></label>
      <label class="field"><b>3. 我的心得</b><span class="muted">例如：我發現 ___ 食材需要的土地比我想的多</span>
        <textarea id="rf3" rows="2">${esc(R.thoughts)}</textarea></label>
      <div class="row-btns"><button class="btn" data-close>返回</button><button class="btn primary" id="ok">送出菜單</button></div>`,
      (m, close) => {
        const f1 = m.querySelector('#rf1'), f2 = m.querySelector('#rf2'), f3 = m.querySelector('#rf3');
        const keep = () => { R.change = f1.value; R.evidence = f2.value; R.thoughts = f3.value; save(); };
        [f1, f2, f3].forEach(f => { f.oninput = keep; });
        m.querySelectorAll('[data-top]').forEach(b => {
          b.onclick = () => { f2.value = `${b.dataset.top}食材的土地使用量最高，可以透過修改 ___ 來減少土地使用`; keep(); f2.focus(); };
        });
        m.querySelector('#ok').onclick = () => {
          keep();
          if (!CONFIG.testMode && [R.change, R.evidence, R.thoughts].some(v => v.trim().length < 2)) return toast('三個欄位都要填寫喔');
          if (!checkWords([['我的修改部分', R.change], ['看到的證據及修改理由', R.evidence], ['我的心得', R.thoughts]])) return;
          close();
          next(clone(R));
        };
      });
  }

  function finishSubmit(reflection) {
    const menu = clone(S.draft);
    const result = computeMenu(menu);
    S.rounds.push({ menu, result, reflection, time: new Date().toISOString() });
    S.reflection = { change: '', evidence: '', thoughts: '' };
    go('result');
    syncRounds();
  }

  /* 結果評分：土地友善星級、營養星級分成兩張卡 */
  function ratingCards(res) {
    const ls = starsFor(res.land);
    const ns = nutriStars(res);
    const landOk = ls >= CONFIG.passStars;
    return `<div class="ratings">
      <div class="rating land">
        <div class="rating-title">🌳 土地友善星級</div>
        <div class="big-stars">${starsHTML(ls, 'land')}</div>
        <div class="rating-detail">
          <div class="${landOk ? 'good' : 'bad'}">土地使用量 <b>${fmt(res.land, 2)}</b> m²</div>
          <small class="muted">${CONFIG.passStars} 顆星以上需在 ${passCut()} m² 以內</small>
        </div>
      </div>
      <div class="rating nutri">
        <div class="rating-title">💪 營養星級</div>
        <div class="big-stars">${starsHTML(ns, 'nutri')}</div>
        <div class="rating-detail">
          ${NUTRIENTS.map(([k, l]) => { const ok = nutrientOk(k, res[k]); return `<div class="${ok ? 'good' : 'bad'}">${ok ? '✓' : '✗'} ${l} <b>${fmt(res[k])}</b> g <small>（${nutrientNeed(k)}）</small></div>`; }).join('')}
          <small class="muted">四項營養素達標 ${nutriMet(res)}／4 項</small>
          <small class="muted">其中烹調油 ${fmt(res.oil || 0)} g（參考量 ${CONFIG.oilRef} g）</small>
        </div>
      </div>
    </div>`;
  }

  /* ---------- 結果 ---------- */
  function renderResult() {
    const idx = S.rounds.length - 1;
    const r = S.rounds[idx];
    const res = r.result;
    const st = starsFor(res.land);
    const def = deficits(res);
    const landOk = st >= CONFIG.passStars;
    const allOk = landOk && !def.length;
    const gap = landGap(res.land);

    let scenes = '';
    if (!landOk) {
      scenes += `<div class="scene worried"><img class="scene-img" src="${SCENE_IMG.worried}" alt="家園變小的動物">
        <p class="msg">這份菜單需要 <b>${fmt(res.land, 2)} m²</b> 的土地，再減少 <b>${fmt(res.land - passCut() + 0.005, 2)} m²</b>（${passCut()} m² 以內）就能拿到 ${CONFIG.passStars} 顆星，替動物們留下更多家園！</p></div>`;
    }
    if (def.length) {
      const icons = list => list.map(c => `${foodIcon(c)}${esc(c.name)}`).join('、');
      const low = def.filter(d => !d.over).slice(0, 2).map(d =>
        `菜單中<b>${d.label}</b>不足，而 <b>${icons(suggestFoods(d.key))}</b> 富含此營養素，再試試將這樣的食材融入在菜單中吧！`);
      const high = def.filter(d => d.over).map(d => {
        const fatty = topFat(res);
        return `菜單中<b>${d.label}</b>超過上限 ${CONFIG.nutrientMax[d.key]} g（其中烹調油 ${fmt(res.oil || 0)} g），可以把油炸、油煎改成清蒸、水煮或清炒${fatty.length ? `，或減少 <b>${icons(fatty)}</b> 的比例` : ''}。`;
      });
      scenes += `<div class="scene tired"><img class="kid-img" src="${SCENE_IMG.tired}" alt="營養不均衡、沒有精神的小學生">
        <p class="msg">${[...low, ...high].join('<br>')}</p></div>`;
    }
    if (allOk) {
      scenes += `<div class="scene happy"><img class="scene-img" src="${SCENE_IMG.happy}" alt="動物們溫暖的家">
        <p class="msg">太棒了！營養足夠，土地使用量也達標，動物們的家園保住了！${gap ? `再減少 <b>${fmt(gap.need + 0.005, 2)} m²</b> 就能多拿一顆星！` : '你們拿到滿分 5 顆星！'}</p></div>`;
    } else if (landOk && gap) {
      scenes += `<p class="msg small-msg">土地使用量已達標！再減少 <b>${fmt(gap.need + 0.005, 2)} m²</b> 就能多拿一顆星。</p>`;
    }

    const canPlate = S.rounds.length >= CONFIG.maxRounds;  // 一定要設計滿兩次（第一次過標準也要再改進一次）才能進入我的餐盤
    // 第一次做完：等老師開放第二次設計（讓各組進度平均）
    const waitRound2 = online() && S.rounds.length === 1 && CONFIG.maxRounds >= 2 && !S.round2Open;
    const canImprove = S.rounds.length < CONFIG.maxRounds && !waitRound2;
    app.innerHTML = `<div class="screen result">
      ${scoreBar()}
      <h2>${ROUND_NAMES[idx]}菜單結果</h2>
      ${ratingCards(res)}
      ${scenes}
      ${waitRound2 ? `<div class="round2-wait"><p class="note">✅ 第一次菜單設計完成！<br>請和組員討論上面的結果，想想可以怎麼改進，<b>等老師開放第二次設計</b>。</p><p class="t-status" id="r2Status">等待老師開放中…</p></div>` : ''}
      <div class="row-btns">
        ${canImprove ?`<button class="btn ${canPlate ? '' : 'primary'} big" id="improve">${S.rounds.length === 1 ? '改進我的菜單設計' : '繼續改進菜單'}</button>` : ''}
        ${canPlate ? '<button class="btn primary big" id="plate">🍱 我的餐盤</button>' : ''}
      </div>
    </div>`;
    bindScoreBar(app);
    const imp = app.querySelector('#improve');
    if (imp) imp.onclick = () => { S.draft = clone(r.menu); go('design'); };
    const pl = app.querySelector('#plate');
    if (pl) pl.onclick = () => go('plate');
    if (waitRound2) {
      // 每 8 秒問一次老師開放了沒；開放後出現「改進我的菜單設計」
      stopWait();
      const gen = waitGen;
      const ask = async () => {
        if (S.phase !== 'result' || gen !== waitGen) return;
        try {
          const st = await API.call('classStatus', { classCode: S.classCode });
          if (S.phase !== 'result' || gen !== waitGen) return;
          // 舊版後台沒有 round2 這個欄位：當作已開放，不讓學生卡住
          if (st.round2 === undefined || st.round2) {
            S.round2Open = true; save(); render();
            toast('老師開放第二次設計了！');
            return;
          }
          const s = document.getElementById('r2Status'); if (s) { s.className = 't-status'; s.textContent = '等待老師開放中…'; }
        } catch (e) {
          const s = document.getElementById('r2Status'); if (s) { s.className = 't-status err'; s.textContent = `${e.message}（會自動重試）`; }
        }
        waitTimer = setTimeout(ask, 8000);
      };
      ask();
    }
  }

  /* ---------- 我的餐盤 ---------- */
  function cellHTML(k) {
    const r = S.rounds[S.rounds.length - 1];
    const d = r.menu.dishes[k];
    const img = S.plate[k];
    const stickers = [...d.items, ...(d.spices || [])].map(it => `<span title="${esc(CARD_MAP[it.cardId].name)}">${foodIcon(CARD_MAP[it.cardId])}</span>`).join('');
    const picture = img
      ? `<img src="${img}" alt="${esc(d.name)}">`
      : `<div class="collage">${d.items.map(it => `<span>${foodIcon(CARD_MAP[it.cardId])}</span>`).join('')}</div>`;
    return `<div class="cell" data-k="${k}">
      <div class="pic">${picture}<div class="dish-label">${esc(d.name)}</div></div>
      <div class="stickers">${stickers}</div>
      <div class="cell-btns">
        <label class="btn small">${img ? '更換圖片' : '上傳圖片'}<input type="file" accept="image/*" data-up="${k}" hidden></label>
        ${img ? `<button class="btn small ghostbtn" data-del="${k}">移除</button>` : ''}
      </div>
    </div>`;
  }

  function renderPlate() {
    const r = S.rounds[S.rounds.length - 1];
    const res = r.result;
    app.innerHTML = `<div class="screen plate-screen">
      <h2>🍱 我的餐盤</h2>
      <p class="muted">上網找一張接近你們菜色的圖片，截圖後上傳。沒有上傳的格子會用食材插圖代替。</p>
      <div class="tray-plate">
        ${[0, 1, 2, 3].map(cellHTML).join('')}
        <div class="cell rice"><div class="pic"><div class="collage rice-emo">${foodIcon(RICE)}</div><div class="dish-label">${RICE.name} ${CONFIG.rice} g</div></div></div>
      </div>
      ${ratingCards(res)}
      <div class="row-btns">
        <button class="btn" id="back">回到結果</button>
        <button class="btn primary big" id="finish">完成任務</button>
      </div>
    </div>`;
    app.querySelectorAll('[data-up]').forEach(inp => {
      inp.onchange = () => { if (inp.files[0]) loadImage(inp.files[0], +inp.dataset.up); };
    });
    app.querySelectorAll('[data-del]').forEach(b => {
      b.onclick = () => { S.plate[+b.dataset.del] = null; save(); renderPlate(); };
    });
    app.querySelector('#back').onclick = () => go('result');
    app.querySelector('#finish').onclick = async e => {
      if (!online()) return go('done');
      // 連線上課：把作品送到後台，互評時別組才看得到
      const btn = e.currentTarget;
      btn.disabled = true; btn.textContent = '送出作品中…（人多時要等一下，請不要關掉）';
      try {
        const images = await Promise.all(S.plate.map(shrinkForUpload));
        await API.call('submitWork', { classCode: S.classCode, deviceId: API.deviceId(), menu: r.menu, images });
        S.submitted = true;
        go('done');
      } catch (err) {
        toast(err.message);
        btn.disabled = false; btn.textContent = '完成任務';
      }
    };
  }

  /* 把每次的菜單與反思送到後台，老師後台才看得到進度（失敗不打擾學生，下次再補送） */
  let syncing = false;
  async function syncRounds() {
    if (!online() || syncing || !S.rounds.length || S.syncedRounds === S.rounds.length) return;
    syncing = true;
    const n = S.rounds.length;
    try {
      const rounds = S.rounds.map(r => ({ menu: r.menu, reflection: r.reflection || null, time: r.time }));
      await API.call('saveRounds', { classCode: S.classCode, deviceId: API.deviceId(), rounds });
      S.syncedRounds = n; save();
    } catch (e) { /* 下次送出菜單或重新打開時再補送 */ }
    syncing = false;
    if (S.syncedRounds !== S.rounds.length) setTimeout(syncRounds, 15000);
  }

  /* 連線上課（有後台、已加入組別） */
  function online() { return API.enabled() && !!S.classCode && !!S.groupNo; }

  /* 上傳前把餐盤圖片縮小（試算表一格放不下太大的圖） */
  function shrinkForUpload(src) {
    return new Promise(resolve => {
      if (!src) return resolve('');
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 240;
        canvas.getContext('2d').drawImage(img, 0, 0, 240, 240);
        let q = 0.75, out = canvas.toDataURL('image/jpeg', q);
        while (out.length > 45000 && q > 0.3) { q -= 0.1; out = canvas.toDataURL('image/jpeg', q); }
        resolve(out.length > 45000 ? '' : out);
      };
      img.onerror = () => resolve('');
      img.src = src;
    });
  }

  /* 圖片裁成正方形並壓縮，存在瀏覽器 */
  function loadImage(file, k) {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 480;
        const s = Math.min(img.width, img.height);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        canvas.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
        S.plate[k] = canvas.toDataURL('image/jpeg', 0.8);
        save(); renderPlate();
      };
      img.onerror = () => toast('這個檔案無法讀取，請換一張圖片');
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  /* ---------- 成果卡（互評時看到的別組菜單，唯讀） ---------- */
  function resultCardHTML(round, plate, title) {
    const res = round.result;
    const cells = round.menu.dishes.map((d, k) => {
      const img = plate && plate[k];
      const all = [...d.items, ...(d.spices || [])];
      const picture = img ? `<img src="${img}" alt="${esc(d.name)}">`
        : `<div class="collage">${d.items.map(it => `<span>${foodIcon(CARD_MAP[it.cardId])}</span>`).join('')}</div>`;
      return `<div class="cell">
        <div class="pic">${picture}<div class="dish-label">${esc(d.name || '（未命名）')}</div></div>
        <div class="stickers">${all.map(it => `<span title="${esc(CARD_MAP[it.cardId].name)}">${foodIcon(CARD_MAP[it.cardId])}</span>`).join('')}</div>
        <div class="muted small cell-cook">${esc(COOK_MAP[d.cooking]?.name || '')}</div>
      </div>`;
    }).join('');
    return `<div class="review-card">
      <h3>${esc(title)}</h3>
      <div class="tray-plate">
        ${cells}
        <div class="cell rice"><div class="pic"><div class="collage rice-emo">${foodIcon(RICE)}</div><div class="dish-label">${RICE.name}</div></div></div>
      </div>
      <div class="review-stars">${starTag(starsFor(res.land), 'land')}${starTag(nutriStars(res), 'nutri')}</div>
    </div>`;
  }

  /* ---------- 互評 ----------
     連線上課：老師按「開始互評」後，系統分派排在後面的 3 組作品給這一組評。
     單機（測試）：沒有別組，暫時評自己的菜單，用來試用評價系統。 */
  function reviewTargets() {
    if (online()) {
      return (S.reviewTasks || []).map(t => ({
        id: t.groupNo,
        title: `第 ${t.groupNo} 組的菜單`,
        round: t.work && t.work.menu && Array.isArray(t.work.menu.dishes) ? { menu: t.work.menu, result: computeMenu(t.work.menu) } : null,
        plate: t.work ? t.work.images : null
      }));
    }
    const last = S.rounds[S.rounds.length - 1];
    return [{ id: 'self', title: '測試：評自己的菜單', round: last, plate: S.plate }];
  }
  const reviewedIds = () => new Set(S.reviews.map(r => r.target));
  function reviewsFinished() {
    if (!online()) return S.reviews.length > 0;
    if (!S.reviewTasks) return false;
    const ids = reviewedIds();
    return S.reviewTasks.every(t => ids.has(t.groupNo));
  }

  function renderReview() {
    const targets = reviewTargets();
    const ids = reviewedIds();
    const todo = targets.filter(t => !ids.has(t.id));
    if (!todo.length) return go('done');
    const t = todo[0];
    const n = targets.length - todo.length + 1;
    const draft = (S.reviewDrafts && S.reviewDrafts[t.id]) || { text: '', stars: 0 }; // 被老師退回的回饋：放回原本的內容
    app.innerHTML = `<div class="screen review">
      <h2>⭐ 互評評星（${n}／${targets.length}）</h2>
      ${!online() && CONFIG.testMode ? '<p class="note">測試模式：目前沒有別組的菜單，先用自己的菜單試用評價系統。</p>' : ''}
      ${t.round ? resultCardHTML(t.round, t.plate, t.title) : `<div class="review-card"><h3>${esc(t.title)}</h3><p class="muted">讀不到這組的菜單，請告訴老師。</p></div>`}
      <div class="review-form">
        <label class="field"><b>具體問題與建議</b><span class="muted">（必填，至少 ${CONFIG.reviewMinChars} 個字）引導句：${esc(REVIEW_GUIDE)}</span>
          <textarea id="rvText" rows="3">${esc(draft.text)}</textarea></label>
        <div class="review-tools"><span class="muted small" id="rvCount">0 字</span></div>
        <div class="star-pick"><b>和小組成員討論後，給這份菜單幾顆星？</b> <span class="muted">（必選）</span>
          <div class="star-row">${[1, 2, 3, 4, 5].map(i => `<button type="button" class="star-btn" data-s="${i}" aria-label="${i} 顆星">★</button>`).join('')}<span class="star-num" id="rvStarNum"></span></div>
        </div>
        <div class="row-btns"><button class="btn primary big" id="rvSend">送出評價</button></div>
      </div>
    </div>`;
    const ta = app.querySelector('#rvText');
    const cnt = app.querySelector('#rvCount');
    let stars = draft.stars || 0;
    const starBtns = app.querySelectorAll('.star-btn');
    const starNum = app.querySelector('#rvStarNum');
    const paintStars = () => {
      starBtns.forEach(b => b.classList.toggle('on', +b.dataset.s <= stars));
      starNum.textContent = stars ? `${stars} 顆星` : '';
    };
    starBtns.forEach(b => { b.onclick = () => { stars = +b.dataset.s; paintStars(); }; });
    paintStars();
    const send = app.querySelector('#rvSend');
    const chars = s => s.replace(/\s/g, '').length;
    ta.oninput = () => { cnt.textContent = `${chars(ta.value)} 字`; };
    ta.oninput(); // 放回原本內容時，字數也要顯示
    send.onclick = async () => {
      const text = ta.value.trim();
      if (chars(text) < CONFIG.reviewMinChars) return toast(`建議至少要寫 ${CONFIG.reviewMinChars} 個字喔`);
      if (!checkWords([['具體問題與建議', text]])) return;
      if (!stars) return toast('請和組員討論後，選擇 1～5 顆星');
      if (online()) {
        send.disabled = true; send.textContent = '送出中…';
        try {
          await API.call('submitReview', { classCode: S.classCode, deviceId: API.deviceId(), target: t.id, text, stars });
        } catch (err) {
          toast(err.message);
          send.disabled = false; send.textContent = '送出評價';
          return;
        }
      }
      S.reviews.push({ target: t.id, text, stars, time: new Date().toISOString() });
      if (S.reviewDrafts) delete S.reviewDrafts[t.id];
      // 測試模式：評自己＝自己收到的建議
      if (t.id === 'self') S.received = [{ text, stars }];
      save();
      if (todo.length <= 1) { toast('評價都送出了！'); go('done'); } else { toast('已送出，換下一組'); render(); }
    };
  }

  /* 向後台拿這一組要評的作品 */
  async function loadReviewTasks(btn) {
    if (btn) { btn.disabled = true; btn.textContent = '讀取別組作品中…'; }
    try {
      const r = await API.call('reviewTasks', { classCode: S.classCode, deviceId: API.deviceId() });
      if (!r.open) { toast('老師還沒開放互評'); return render(); }
      S.reviewLate = !!r.late;
      S.reviewTasks = r.targets || [];
      // 之前在這台或別台平板評過的，算已完成
      const ids = reviewedIds();
      (r.done || []).forEach(g => { if (!ids.has(g)) S.reviews.push({ target: g, text: '', stars: 0 }); });
      save();
      if (S.reviewLate || reviewsFinished()) return render();
      go('review'); showRules('開始評分');
    } catch (err) {
      toast(err.message);
      if (btn) { btn.disabled = false; btn.textContent = '🗳️ 開始互評'; }
    }
  }

  /* ---------- 任務完成 ---------- */
  const receivedHTML = list => list.length
    ? list.map(r => `<div class="received-item">${esc(r.text).replace(/\n/g, '<br>')}</div>`).join('')
    : '<p class="muted">還沒有收到建議。</p>';

  function renderDone() {
    const on = online();
    const reviewed = reviewsFinished();
    let body;
    if (!on) {
      const received = S.received || [];
      body = reviewed ? `<div class="received">
          <h3>💌 別組給我們的建議</h3>
          ${receivedHTML(received)}
          ${CONFIG.testMode ? '<p class="muted small">（測試模式：這是你剛剛評自己的內容）</p>' : ''}
        </div>`
        : CONFIG.testMode ? '<div class="row-btns"><button class="btn primary big" id="vote">🗳️ 我要評分（測試）</button></div>'
        : '<p class="note">互評評星會在老師開放後進行。</p>';
    } else if (!S.submitted) {
      body = '<p class="note">作品還沒送出。請回到我的餐盤，按「完成任務」送出作品。</p>';
    } else if (S.reviewLate) {
      body = '<p class="note">✅ 作品已送出，老師看得到你們的菜單。<br>互評在你們送出前就開始了，這次不用參加互評。</p>';
    } else if (reviewed) {
      body = `<div class="received">
          <h3>💌 別組給我們的建議</h3>
          <div id="recvList"><p class="muted">讀取中…</p></div>
          <p class="t-status" id="recvStatus"></p>
        </div>`;
    } else {
      body = `<div id="reviewBox"><p class="note">✅ 作品已送出！等老師開放互評…</p></div>
        <p class="t-status" id="doneStatus"></p>`;
    }
    app.innerHTML = `<div class="screen center"><div class="panel done">
      <img class="scene-img done-img" src="${SCENE_IMG.happy}" alt="動物們溫暖的家">
      <div class="bubble">${esc(ENDING_LINE)}</div>
      <h2>🎉 任務完成！</h2>
      <p class="muted">${S.groupNo ? `第 ${esc(S.groupNo)} 組・` : ''}組員：${esc(S.names.filter(Boolean).join('、'))}</p>
      ${body}
      <div class="row-btns">
        ${!on && reviewed && CONFIG.testMode ? '<button class="btn" id="revote">再試一次互評</button>' : ''}
        ${on && !S.submitted ? '<button class="btn primary big" id="back">回到我的餐盤</button>' : ''}
      </div>
    </div></div>`;
    const back = app.querySelector('#back');
    if (back) back.onclick = () => go('plate'); // 只有作品還沒送出時才有這個按鈕，避免重複交
    const v = app.querySelector('#vote');
    // 按「我要評分」：進入互評並先跳出評分守則
    if (v) v.onclick = () => { go('review'); showRules('開始評分'); };
    const rv = app.querySelector('#revote');
    if (rv) rv.onclick = () => { S.reviews = []; S.received = []; go('review'); showRules('開始評分'); };

    if (!on || !S.submitted) return;
    const gen = waitGen;
    const alive = () => S.phase === 'done' && gen === waitGen;
    const setStatus = (id, msg, err) => { const st = document.getElementById(id); if (st) { st.className = 't-status' + (err ? ' err' : ''); st.textContent = msg; } };

    // 還沒評：老師按「開始互評」後出現按鈕
    const waiting = !reviewed && !S.reviewLate;
    let started = false;
    const showStart = () => {
      if (started) return;
      started = true;
      setStatus('doneStatus', '');
      const box = document.getElementById('reviewBox');
      box.innerHTML = `<p class="note">老師開放互評了！請和組員一起看別組的菜單，寫下建議。</p>
        <div class="row-btns"><button class="btn primary big" id="startRv">🗳️ 開始互評</button></div>`;
      box.querySelector('#startRv').onclick = e => loadReviewTasks(e.currentTarget);
    };
    if (waiting && S.reviewTasks) showStart();

    // 打開這頁時問一次後台（有沒有被退回）；還在等互評時每 8 秒再問，互評開始就停
    const watch = async () => {
      if (!alive()) return;
      try {
        const r = await API.call('myStatus', { classCode: S.classCode, deviceId: API.deviceId() });
        if (!alive()) return;
        if (handleStatus(r)) return;
        if (waiting && r.stage === 'review') showStart();
        if (waiting) setStatus('doneStatus', '');
      } catch (e) {
        if (waiting) setStatus('doneStatus', `${e.message}（會自動重試）`, true);
      }
      if (alive() && waiting && !started) watchTimer = setTimeout(watch, 8000);
    };
    watch();

    if (reviewed && !S.reviewLate) {
      // 自己評完了：每 10 秒看看別組給的建議，收齊就停
      const poll = async () => {
        if (!alive()) return;
        let again = true;
        try {
          const r = await API.call('received', { classCode: S.classCode, deviceId: API.deviceId() });
          if (!alive()) return;
          // 後台說這組還沒評完（老師退回了回饋）：直接帶回互評畫面重寫
          if (r.locked && await syncMissingReviews()) return;
          const items = r.items || [];
          document.getElementById('recvList').innerHTML = receivedHTML(items);
          const exp = r.expected || 0;
          // 後台還不給看（locked）或還不知道要收幾則：繼續等，不要顯示「都收到了」
          again = !!r.locked || !exp || items.length < exp;
          setStatus('recvStatus', !again ? `${exp} 組的建議都收到了！` : exp ? `已收到 ${items.length}／${exp} 組的建議，別組還在評，會自動更新…` : '會自動更新…');
        } catch (e) {
          setStatus('recvStatus', `${e.message}（會自動重試）`, true);
        }
        if (again && alive()) waitTimer = setTimeout(poll, 10000);
      };
      poll();
    }
  }

  /* ---------- 老師按「退回重做」 ----------
     學生重新整理網頁時問一次後台；看到新的退回要求就照做 */
  function handleStatus(r) {
    const ret = r && r.ret;
    if (!ret || !ret.id || ret.id === S.retHandled) return false;
    S.retHandled = ret.id;
    if (ret.kind === 'round') {
      const n = Number(ret.round);
      if (!(n >= 1 && S.rounds.length >= n)) { save(); return false; }
      const back = S.rounds[n - 1];
      S.draft = clone(back.menu);
      S.reflection = back.reflection ? clone(back.reflection) : { change: '', evidence: '', thoughts: '' };
      S.rounds = S.rounds.slice(0, n - 1);
      S.submitted = false;
      go('design');
      modal(`<div class="story-done">
          <h2>↩ 老師讓你們修改${ROUND_NAMES[n - 1]}菜單</h2>
          <p>剛剛的菜單已經放回設計畫面，可以繼續修改。<br>改好後再按一次「送出菜單」。</p>
          <div class="row-btns"><button class="btn primary big" data-close>好的</button></div>
        </div>`);
      syncRounds();
      return true;
    }
    if (ret.kind === 'review') {
      const target = Number(ret.target);
      if (!S.reviews.some(x => x.target === target)) { save(); return false; }
      const old = S.reviews.find(x => x.target === target) || {};
      S.reviewDrafts = S.reviewDrafts || {};
      S.reviewDrafts[target] = { text: old.text || ret.text || '', stars: (old.text ? old.stars : ret.stars) || 0 };
      S.reviews = S.reviews.filter(x => x.target !== target);
      // 有分派資料就直接回互評畫面重寫；沒有就回任務完成頁，按「開始互評」重新讀取
      go(S.reviewTasks && S.reviewTasks.some(t => t.groupNo === target) ? 'review' : 'done');
      modal(`<div class="story-done">
          <h2>↩ 老師讓你們重寫回饋</h2>
          <p>請重新寫給<b>第 ${esc(target)} 組</b>的建議，寫好再按「送出評價」。</p>
          <div class="row-btns"><button class="btn primary big" data-close>好的</button></div>
        </div>`);
      return true;
    }
    if (!S.submitted) { save(); return false; }
    S.submitted = false;
    go('result');
    modal(`<div class="story-done">
        <h2>↩ 老師讓你們回去修改</h2>
        <p>${S.rounds.length < CONFIG.maxRounds ? "可以繼續改進菜單，或更換餐盤圖片。" : "可以更換餐盤圖片。"}<br>改好後，到「我的餐盤」再按一次「完成任務」。</p>
        <div class="row-btns"><button class="btn primary big" data-close>好的</button></div>
      </div>`);
    return true;
  }

  /* 打開（或重新整理）網頁時問一次後台：老師有沒有按退回重做。
     為了不讓後台太忙，平時不一直問；老師退回後請學生重新整理網頁。 */
  /* 以後台實際收到的回饋為準：平板以為評完了、後台卻少了幾則（例如老師連續退回好幾則），
     就把少的那幾則放回待寫清單，回到互評畫面，原本寫的內容會放回輸入框 */
  async function syncMissingReviews() {
    let r;
    try { r = await API.call('reviewTasks', { classCode: S.classCode, deviceId: API.deviceId() }); }
    catch (e) { return false; }
    if (S.phase !== 'done') return false;  // 已經被別的流程帶走了
    if (!r.open || r.late) return false;
    if (r.targets && r.targets.length) S.reviewTasks = r.targets;
    const done = new Set((r.done || []).map(Number));
    const missing = (S.reviewTasks || []).map(t => Number(t.groupNo)).filter(g => !done.has(g));
    if (!missing.length) return false;
    S.reviewDrafts = S.reviewDrafts || {};
    missing.forEach(g => {
      const old = S.reviews.find(x => Number(x.target) === g);
      if (old && old.text && !S.reviewDrafts[g]) S.reviewDrafts[g] = { text: old.text, stars: old.stars || 0 };
    });
    S.reviews = S.reviews.filter(x => !missing.includes(Number(x.target)));
    go('review');
    modal(`<div class="story-done">
        <h2>↩ 老師讓你們重寫回饋</h2>
        <p>請重新寫給<b>${missing.map(g => `第 ${esc(g)} 組`).join('、')}</b>的建議，寫好再按「送出評價」。</p>
        <div class="row-btns"><button class="btn primary big" data-close>好的</button></div>
      </div>`);
    return true;
  }

  async function checkReturnOnce() {
    if (!online() || ['login', 'wait', 'done'].includes(S.phase)) return;
    try { handleStatus(await API.call('myStatus', { classCode: S.classCode, deviceId: API.deviceId() })); }
    catch (e) { /* 連不上就算了，下次重新整理再問 */ }
  }

  /* ---------- 重新開始 ---------- */
  document.getElementById('resetBtn').onclick = () => {
    modal(`<h2>確定要重新開始嗎？</h2><p>這台平板上的菜單、反思和圖片都會清除。</p>
      <div class="row-btns"><button class="btn" data-close>取消</button><button class="btn danger" id="yes">清除並重新開始</button></div>`,
      (m, close) => {
        m.querySelector('#yes').onclick = () => {
          try { localStorage.removeItem(KEY); } catch (e) { /* 忽略 */ }
          // 保留課堂代碼；同一台平板重新進入會拿回原本的組別
          const code = S.classCode;
          S = newState(); if (code) S.classCode = code;
          save(); close();
          const c = document.querySelector('.coach');
          if (c) { c.remove(); topNav.classList.remove('lit'); }
          render();
        };
      });
  };

  render();
  syncRounds(); // 之前還沒送到後台的菜單紀錄，打開時補送
  checkReturnOnce(); // 老師退回重做後，學生重新整理網頁就會回去修改
})();
