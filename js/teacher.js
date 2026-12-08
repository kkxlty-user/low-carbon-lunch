/* 永續午餐營養師：老師後台 */
(function () {
  const PW_KEY = 'lclunch_teacher_pw';
  const CLASS_KEY = 'lclunch_teacher_class';
  const REFRESH_MS = 5000;

  const app = document.getElementById('app');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let pw = sessionStorage.getItem(PW_KEY) || '';
  let classCode = localStorage.getItem(CLASS_KEY) || '';
  // 用手機掃老師後台的 QR code：網址帶 ?c=課堂代碼，就接續同一堂課
  {
    const c = new URLSearchParams(location.search).get('c');
    if (c) {
      classCode = c.trim();
      localStorage.setItem(CLASS_KEY, classCode);
      history.replaceState(null, '', location.pathname);
    }
  }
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
        <hr style="border:0;border-top:2px dashed var(--line);margin:20px 0">
        <p>已經在別台電腦或手機開好課了？輸入那堂課的課堂代碼就能接著看：</p>
        <div class="row-btns" style="justify-content:flex-start">
          <input id="joinCode" class="t-field" inputmode="numeric" maxlength="4" placeholder="4 位數課堂代碼" style="max-width:220px;margin:0">
          <button class="btn" id="joinGo">接續這堂課</button>
        </div>
      </div>`;
      bindCommon();
      const jc = app.querySelector('#joinCode');
      const join = () => {
        const v = jc.value.trim();
        if (!/^\d{4}$/.test(v)) return toast('請輸入 4 位數的課堂代碼');
        classCode = v; localStorage.setItem(CLASS_KEY, v);
        renderMain();
      };
      app.querySelector('#joinGo').onclick = join;
      jc.onkeydown = e => { if (e.key === 'Enter') join(); };
      return;
    }
    const url = studentUrl(classCode);
    app.innerHTML = `<div class="panel">
        <div class="t-head">
          <h1>老師後台</h1>
          <div class="row-btns" style="margin:0">
            <button class="btn" id="phone">📱 用手機看後台</button>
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
        <div>
          <div class="panel t-stage" id="stage"></div>
          <div class="panel">
            <div class="t-stats">
              <div class="t-stat"><b id="groupCount">0</b><span>組</span></div>
              <div class="t-stat"><b id="peopleCount">0</b><span>人</span></div>
            </div>
            <div id="list"><p class="muted">載入中…</p></div>
            <p class="t-status" id="status"></p>
            <div class="row-btns" style="justify-content:flex-start"><button class="btn" id="exportAll">📄 匯出全班歷程（列印／PDF）</button></div>
          </div>
        </div>
      </div>`;
    bindCommon();
    app.querySelector('#exportAll').onclick = () => exportGroups(lastGroups.map(g => g.groupNo));
    app.querySelector('#big').onclick = () => {
      const full = document.createElement('div');
      full.className = 'qr-full';
      full.innerHTML = `<div class="qr">${qrSvg(url)}</div>
        <p class="t-code">課堂代碼 <b>${esc(classCode)}</b></p>
        <p class="muted">點一下畫面關閉</p>`;
      full.onclick = () => full.remove();
      document.body.appendChild(full);
    };
    app.querySelector('#phone').onclick = () => {
      const turl = location.href.split(/[?#]/)[0] + `?c=${encodeURIComponent(classCode)}`;
      const full = document.createElement('div');
      full.className = 'qr-full phone';
      full.innerHTML = `<h2 style="margin:0">用老師的手機掃描</h2>
        <div class="qr">${qrSvg(turl)}</div>
        <p>掃描後輸入老師密碼，就會看到這堂課（課堂代碼 <b>${esc(classCode)}</b>）的後台。</p>
        <p class="muted">⚠️ 這是老師後台的 QR code，請不要投影給學生看。<br>點一下畫面關閉</p>`;
      full.onclick = () => full.remove();
      document.body.appendChild(full);
    };
    app.querySelector('#copy').onclick = async () => {
      try { await navigator.clipboard.writeText(url); toast('網址已複製'); }
      catch (e) { toast('複製失敗，請手動選取網址'); }
    };
    seen = new Set();
    lastGroups = [];
    stage = ''; round2 = false;
    renderStage();
    refresh();
  }

  /* ---------- 課堂流程：播放情境 → 讓學生開始設計 ---------- */
  let stage = '';
  let round2 = false;  // 已開放第二次設計
  function renderStage() {
    const box = app.querySelector('#stage');
    if (!box) return;
    if (!stage) { box.innerHTML = '<p class="muted">載入中…</p>'; return; }
    if (stage === 'intro') {
      box.innerHTML = `<div class="row-btns" style="justify-content:flex-start;margin:0">
          <button class="btn primary big" id="play">▶ 播放情境（投影）</button>
          <button class="btn big" id="startDesign">開始設計菜單 ➜</button>
        </div>`;
      box.querySelector('#startDesign').onclick = e => startDesign(e.currentTarget);
    } else if (stage === 'design') {
      box.innerHTML = `<h2>🍱 學生正在設計菜單</h2>
        <p class="muted">已送出作品 <b id="subCount">${subCountText()}</b>。各組按「完成任務」就會送出作品，之後再按「開始互評」。</p>
        <div class="r2-box">${round2
            ? '<p>✅ 已開放第二次設計。<span class="muted">完成第一次的組別可以開始改進菜單。</span></p>'
            : `<p>第一次菜單完成 <b id="r1Count">${r1CountText()}</b>。完成的組別正在等老師開放第二次設計。</p>
               <div class="row-btns" style="justify-content:flex-start;margin:6px 0 0"><button class="btn primary" id="openR2">▶ 開放第二次設計</button></div>`}</div>
        <div class="row-btns" style="justify-content:flex-start">
          <button class="btn" id="play">▶ 再播一次情境</button>
          <button class="btn ${round2 ? "primary" : ""} big" id="startReview">開始互評 ➜</button>
        </div>`;
      box.querySelector('#startReview').onclick = e => startReview(e.currentTarget);
      const o2 = box.querySelector('#openR2');
      if (o2) o2.onclick = e => openRound2(e.currentTarget);
    } else {
      box.innerHTML = `<h2>🗳️ 互評中</h2>
        <p class="muted">每組評排在後面的 3 組（最後一組接回第一組）。自己評完，才看得到別組給的建議。互評完成 <b id="subCount">${subCountText()}</b>。</p>
        <div class="row-btns" style="justify-content:flex-start">
          <button class="btn" id="play">▶ 再播一次情境</button>
        </div>`;
    }
    box.querySelector('#play').onclick = playStory;
  }

  let lastGroups = [];
  function subCountText() {
    if (stage === 'review') {
      const inR = lastGroups.filter(g => g.inReview);
      return `${inR.filter(g => g.reviewDone >= g.reviewTotal).length}／${inR.length} 組`;
    }
    return `${lastGroups.filter(g => g.submitted).length}／${lastGroups.length} 組`;
  }

  function r1CountText() {
    return `${lastGroups.filter(g => g.rounds >= 1).length}／${lastGroups.length} 組`;
  }
  async function openRound2(btn) {
    const notYet = lastGroups.filter(g => !(g.rounds >= 1)).map(g => `第 ${g.groupNo} 組`);
    if (!confirm(notYet.length ? `還有 ${notYet.length} 組正在做第一次（${notYet.join('、')}），他們做完後可以直接進入第二次。
確定要開放第二次設計嗎？` : '確定要開放第二次設計嗎？')) return;
    btn.disabled = true;
    try {
      await API.call('openRound2', { pw, classCode });
      round2 = true;
      renderStage();
      toast('已開放第二次設計，平板幾秒內會自動出現「改進我的菜單設計」');
    } catch (err) {
      handleErr(err);
      btn.disabled = false;
    }
  }

  async function startReview(btn) {
    const sub = lastGroups.filter(g => g.submitted);
    if (sub.length < 2) return toast('至少要有 2 組送出作品，才能開始互評');
    const missing = lastGroups.filter(g => !g.submitted).map(g => `第 ${g.groupNo} 組`);
    const msg = missing.length
      ? `還有 ${missing.length} 組沒送出作品（${missing.join('、')}），這些組別不會參加互評。\n確定要開始互評嗎？`
      : `${sub.length} 組都送出作品了。確定要開始互評嗎？\n開始後就不能再加入新的作品。`;
    if (!confirm(msg)) return;
    btn.disabled = true;
    try {
      const r = await API.call('startReview', { pw, classCode });
      stage = r.stage;
      renderStage();
      toast(`互評開始！共 ${r.order.length} 組參加`);
    } catch (err) {
      handleErr(err);
      btn.disabled = false;
    }
  }

  async function startDesign(btn) {
    if (btn) btn.disabled = true;
    try {
      const r = await API.call('setStage', { pw, classCode, stage: 'design' });
      stage = r.stage;
      renderStage();
      toast('學生平板已進入菜單設計');
      return true;
    } catch (err) {
      handleErr(err);
      if (btn) btn.disabled = false;
      return false;
    }
  }

  // 全螢幕播放情境（方向鍵或空白鍵換頁，Esc 關閉）
  function playStory() {
    const wrap = document.createElement('div');
    wrap.className = 'story';
    wrap.style.zIndex = 500;
    const close = () => {
      document.removeEventListener('keydown', onKey);
      wrap.remove();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
    const lastBtnText = () => stage === 'intro' ? '開始設計菜單 ➜' : '結束';
    const finish = async btn => {
      if (stage === 'intro') { if (!(await startDesign(btn))) return; }
      close();
    };
    let onKey = () => {};

    if (CONFIG.introVideo) {
      wrap.innerHTML = `<div class="story-pic"><video src="${esc(CONFIG.introVideo)}" controls autoplay playsinline style="width:100%;height:100%;background:#000"></video>
          <button class="story-skip" id="x">✕ 關閉</button></div>
        <div class="story-bar"><p class="story-text"></p><button class="pill" id="next">${esc(lastBtnText())}</button></div>`;
      wrap.querySelector('#next').onclick = e => finish(e.currentTarget);
    } else {
      let i = 0;
      const last = STORY.length - 1;
      wrap.innerHTML = `<div class="story-pic">
          ${STORY.map((p, k) => `<img alt="" src="${esc(p.img)}"${k ? ' hidden' : ''}>`).join('')}
          <button class="story-skip" id="x">✕ 關閉</button>
        </div>
        <div class="story-bar">
          <button class="pill" id="prev">上一頁</button>
          <p class="story-text" id="line"></p>
          <button class="pill" id="next">下一頁</button>
        </div>`;
      const imgs = wrap.querySelectorAll('.story-pic img');
      const line = wrap.querySelector('#line');
      const prev = wrap.querySelector('#prev');
      const next = wrap.querySelector('#next');
      const show = () => {
        const p = STORY[i];
        imgs.forEach((im, k) => { im.hidden = k !== i; });
        line.innerHTML = (p.speaker ? `<b>${esc(p.speaker)}：</b>` : '') + esc(p.text);
        prev.style.visibility = i === 0 ? 'hidden' : 'visible';
        next.textContent = i === last ? lastBtnText() : '下一頁';
      };
      const goPrev = () => { if (i > 0) { i--; show(); } };
      const goNext = () => { if (i < last) { i++; show(); } else finish(next); };
      prev.onclick = goPrev;
      next.onclick = goNext;
      onKey = e => {
        if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); if (i < last) goNext(); }
        else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); goPrev(); }
      };
      show();
    }
    const baseKey = onKey;
    onKey = e => { if (e.key === 'Escape' && !document.fullscreenElement) close(); else baseKey(e); };
    document.addEventListener('keydown', onKey);
    wrap.querySelector('#x').onclick = close;
    document.body.appendChild(wrap);
    if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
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
      if (r.stage && r.stage !== stage) { stage = r.stage; renderStage(); }
      if (r.round2 !== undefined && !!r.round2 !== round2) { round2 = !!r.round2; renderStage(); }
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
    lastGroups = groups;
    const r1 = app.querySelector('#r1Count');
    if (r1) r1.textContent = r1CountText();
    const sc = app.querySelector('#subCount');
    if (sc) sc.textContent = subCountText();
    const people = groups.reduce((n, g) => n + String(g.names).split('、').filter(s => s.trim()).length, 0);
    app.querySelector('#groupCount').textContent = groups.length;
    app.querySelector('#peopleCount').textContent = people;
    const list = app.querySelector('#list');
    if (!groups.length) {
      list.innerHTML = '<p class="muted">還沒有組別進來。請學生用平板掃描左邊的 QR code。</p>';
      return;
    }
    const first = seen.size === 0;
    const showProg = stage === 'design' || stage === 'review';
    const prog = g => {
      if (stage === 'review') {
        if (!g.inReview) return '<span class="muted">未參加互評</span>';
        if (g.reviewTotal && g.reviewDone >= g.reviewTotal) return '✅ 互評完成';
        return `🗳️ 互評 ${g.reviewDone}／${g.reviewTotal}`;
      }
      if (g.returned) return '↩ 已退回修改';
      if (g.submitted) return '✅ 已送出作品';
      return g.rounds ? `✏️ 已設計 ${g.rounds} 次` : '<span class="muted">設計中</span>';
    };
    list.innerHTML = `<table class="t-table">
      <thead><tr><th>組別</th><th>組員</th>${showProg ? '<th>進度</th>' : ''}${stage === 'review' ? '<th>收到星星</th>' : ''}<th></th></tr></thead>
      <tbody>${groups.map(g => {
        const isNew = !first && !seen.has(g.groupNo);
        return `<tr class="click ${isNew ? 'new' : ''}" data-g="${esc(g.groupNo)}" title="查看第 ${esc(g.groupNo)} 組的菜單、反思與回饋"><td class="no">第 ${esc(g.groupNo)} 組</td><td>${esc(g.names)}</td>${showProg ? `<td class="prog">${prog(g)}</td>` : ''}${stage === 'review' ? `<td class="prog">${g.inReview ? (g.starCount ? `<span class="star-total">★ ${g.starTotal || 0}</span> 顆<span class="muted small">（${g.starCount} 則）</span>` : '<span class="muted">還沒有</span>') : ''}</td>` : ''}<td class="view">查看 ›</td></tr>`;
      }).join('')}</tbody>
    </table>
    <p class="muted small">點一下組別，可以查看每一次的菜單、反思和互評回饋。</p>`;
    list.querySelectorAll('tr[data-g]').forEach(tr => { tr.onclick = () => showGroup(+tr.dataset.g); });
    groups.forEach(g => seen.add(g.groupNo));
  }


  /* ---------- 點組別：查看這一組的菜單、反思、互評 ---------- */
  const ROLES = ['主菜', '副菜', '副菜', '青菜'];
  const ROUND_NAMES = ['第一次', '第二次', '第三次', '第四次', '第五次'];
  const f1 = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d);
  const multi = s => esc(s).replace(/\n/g, '<br>');

  function menuHTML(menu) {
    if (!menu || !Array.isArray(menu.dishes)) return '<p class="muted">沒有菜單資料。</p>';
    const res = computeMenu(menu);
    const dishes = menu.dishes.map((d, k) => `<div class="md-dish">
        <div class="role">${ROLES[k] || ''}</div>
        <b>${esc(d.name || '（未命名）')}</b><span class="muted">（${esc(COOK_MAP[d.cooking]?.name || '未選烹調方式')}）</span>
        <div>${(d.items || []).map(it => { const c = CARD_MAP[it.cardId]; return c ? `${foodIcon(c)}${esc(c.name)} ${f1(gramsOf(d, it), 0)} g` : ''; }).join('、') || '<span class="muted">沒有食材</span>'}</div>
        ${(d.spices || []).length ? `<div class="muted small">辛香料：${d.spices.map(s => { const c = CARD_MAP[s.cardId]; return c ? `${foodIcon(c)}${esc(c.name)}` : ''; }).join('、')}</div>` : ''}
      </div>`).join('');
    return `<div class="md-grid">${dishes}</div>
      <div class="d-score">
        <div>${starTag(starsFor(res.land), 'land')} 土地使用量 <b>${f1(res.land, 2)}</b> m²</div>
        <div>${starTag(nutriStars(res), 'nutri')} ${NUTRIENTS.map(([k, l]) => `<span class="${nutrientOk(k, res[k]) ? 'good' : 'bad'}">${nutrientOk(k, res[k]) ? '✓' : '✗'}${l} ${f1(res[k])} g</span>`).join('　')}</div>
      </div>`;
  }

  function roundHTML(r, i) {
    const ref = r.reflection;
    return `${r.time ? `<p class="muted small">送出時間 ${esc(timeOf(r.time))}</p>` : ''}
      ${menuHTML(r.menu)}
      <div class="md-ref">
        <h3>📝 反思</h3>
        ${i === 0 ? '<p class="muted">第一次設計不用寫反思。</p>'
          : ref ? `<p><b>我的修改部分：</b>${multi(ref.change)}</p><p><b>看到的證據及修改理由：</b>${multi(ref.evidence)}</p><p><b>我的心得：</b>${multi(ref.thoughts)}</p>`
          : '<p class="muted">沒有反思。</p>'}
      </div>`;
  }

  function plateHTML(work) {
    if (!work) return '<p class="muted">還沒按「完成任務」送出作品。</p>';
    const m = work.menu && Array.isArray(work.menu.dishes) ? work.menu : null;
    const cells = m ? m.dishes.map((d, k) => {
      const img = work.images && work.images[k];
      return `<div class="cell"><div class="pic">${img ? `<img src="${img}" alt="">` : `<div class="collage">${(d.items || []).map(it => `<span>${CARD_MAP[it.cardId] ? foodIcon(CARD_MAP[it.cardId]) : ''}</span>`).join('')}</div>`}
        <div class="dish-label">${esc(d.name || '（未命名）')}</div></div></div>`;
    }).join('') : '';
    return `${work.time ? `<p class="muted small">送出時間 ${esc(timeOf(work.time))}</p>` : ''}
      <div class="tray-plate">${cells}<div class="cell rice"><div class="pic"><div class="collage rice-emo">${foodIcon(RICE)}</div><div class="dish-label">${RICE.name}</div></div></div></div>
      ${menuHTML(m)}`;
  }

  // 評星：小星星（四捨五入到整顆顯示）
  function starsSm(n) {
    const k = Math.round(n);
    return `<span class="stars-sm">${'★'.repeat(k)}<i>${'★'.repeat(5 - k)}</i></span>`;
  }
  function starTotalOf(list) {
    return list.reduce((a, r) => a + (Number(r.stars) || 0), 0);
  }

  function reviewsHTML(list, who, emptyMsg, canReturn) {
    return list.length ? list.map(r => `<div class="received-item">${canReturn ? `<button class="btn small" style="float:right" data-rr="${esc(r.groupNo)}">↩ 退回重寫</button>` : ''}<b>${who(r.groupNo)}</b>${r.stars ? `　${starsSm(r.stars)} ${r.stars} 顆星` : ''}<br>${multi(r.text)}</div>`).join('')
      : `<p class="muted">${emptyMsg}</p>`;
  }

  /* ---------- 匯出歷程：開新分頁，排成可以列印或存成 PDF 的樣子 ---------- */
  function groupRecordHTML(d) {
    const rounds = Array.isArray(d.rounds) ? d.rounds : [];
    const total = starTotalOf(d.received);
    const last = rounds.length ? rounds[rounds.length - 1] : null;
    const res = last && last.menu && Array.isArray(last.menu.dishes) ? computeMenu(last.menu) : null;
    return `<section class="x-group">
      <h2>第 ${esc(d.groupNo)} 組　<small>${esc(d.names)}</small></h2>
      <p class="x-sum">設計 ${rounds.length} 次・${d.work ? (d.work.returned ? '最終作品已退回修改' : '已送出最終作品') : '還沒送出最終作品'}
        ${res ? `・最後一次：${starTag(starsFor(res.land), 'land')} ${starTag(nutriStars(res), 'nutri')}` : ''}
        ・收到回饋 ${d.received.length} 則${total ? `，共 <span class="star-total">★ ${total}</span> 顆星` : ''}</p>
      ${rounds.map((r, i) => `<div class="x-part"><h3>${ROUND_NAMES[i] || `第 ${i + 1} 次`}菜單</h3>${roundHTML(r, i)}</div>`).join('') || '<p class="muted">還沒有送出菜單。</p>'}
      ${d.work ? `<div class="x-part"><h3>🍱 最終作品</h3>${plateHTML(d.work)}</div>` : ''}
      <div class="x-part"><h3>給別組的回饋</h3>${reviewsHTML(d.given, g => `給第 ${g} 組`, '沒有評別組。')}</div>
      <div class="x-part"><h3>收到的回饋</h3>${reviewsHTML(d.received, g => `第 ${g} 組給的`, '沒有收到回饋。')}</div>
    </section>`;
  }

  async function exportGroups(nos, preloaded) {
    if (!nos.length) return toast('還沒有組別可以匯出');
    // 先開分頁（要在按下按鈕的當下開，瀏覽器才不會擋）
    const w = window.open('', '_blank');
    if (!w) return toast('瀏覽器擋住了新分頁，請允許這個網站開啟彈出式視窗');
    const base = location.href.split(/[?#]/)[0].replace(/[^/]*$/, '');
    const title = `永續午餐營養師 學習歷程｜課堂 ${classCode}${nos.length === 1 ? `・第 ${nos[0]} 組` : ''}`;
    w.document.write(`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><base href="${esc(base)}">
      <title>${esc(title)}</title><link rel="stylesheet" href="css/style.css">
      <style>
        body { background: #fff; }
        .x-wrap { max-width: 900px; margin: 0 auto; padding: 16px; }
        .x-bar { position: sticky; top: 0; background: #fffbea; border: 2px solid var(--line); border-radius: 14px; padding: 10px 14px; margin-bottom: 14px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; z-index: 5; }
        .x-group { border-top: 4px solid var(--line); padding-top: 10px; margin-top: 24px; }
        .x-group h2 small { font-weight: 400; color: var(--muted); font-size: 18px; }
        .x-part { break-inside: auto; }
        .x-part h3 { margin: 16px 0 6px; border-left: 6px solid var(--primary); padding-left: 8px; }
        .md-dish, .received-item, .d-score, .md-ref, .tray-plate { break-inside: avoid; }
        .x-group .tray-plate { max-width: 560px; }
        .stars-sm { font-size: 15px; }
        @media print {
          .x-bar { display: none; }
          .x-group { break-before: page; border-top: 0; margin-top: 0; }
          .x-group:first-of-type { break-before: auto; }
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      </style></head><body><div class="x-wrap">
      <div class="x-bar"><b>${esc(title)}</b><span id="xprog" class="muted">讀取中…</span>
        <button class="btn primary" id="xprint" disabled>🖨️ 列印／存成 PDF</button>
        <span class="muted small">列印視窗的「目的地」選「另存為 PDF」就能存檔。每一組會從新的一頁開始。</span></div>
      <div id="xbody"></div></div></body></html>`);
    w.document.close();
    const prog = w.document.getElementById('xprog');
    const body = w.document.getElementById('xbody');
    const btn = w.document.getElementById('xprint');
    btn.onclick = () => w.print();

    const out = new Array(nos.length);
    let done = 0, failed = 0, next = 0;
    // 一次問 3 組，避免後台太忙
    const worker = async () => {
      while (next < nos.length) {
        const k = next++;
        try {
          out[k] = preloaded && preloaded.groupNo === nos[k] ? preloaded
            : await API.call('groupDetail', { pw, classCode, groupNo: nos[k] });
        } catch (err) { out[k] = { error: err.message, groupNo: nos[k] }; failed++; }
        done++;
        if (!w.closed) prog.textContent = `讀取中…（${done}／${nos.length} 組）`;
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    if (w.closed) return;
    body.innerHTML = out.map(d => d.error
      ? `<section class="x-group"><h2>第 ${esc(d.groupNo)} 組</h2><p class="t-status err">讀取失敗：${esc(d.error)}</p></section>`
      : groupRecordHTML(d)).join('');
    prog.textContent = `共 ${nos.length} 組${failed ? `，${failed} 組讀取失敗（可以關掉這頁再匯出一次）` : ''}・匯出時間 ${new Date().toLocaleString('zh-TW')}`;
    btn.disabled = false;
  }

  const detailCache = {};  // 看過的組別資料，下次打開先顯示
  async function showGroup(no) {
    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.innerHTML = `<div class="modal t-detail" role="dialog"><p class="muted">讀取第 ${esc(no)} 組的資料中…<span id="sec"></span></p><p class="muted small">有照片的組別資料比較大，通常要等幾秒，請稍候。</p></div>`;
    document.body.appendChild(wrap);
    const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-close]')) close(); });
    const box = wrap.querySelector('.modal');
    // 讀取中顯示秒數，比較不會緊張
    const t0 = Date.now();
    const tick = setInterval(() => {
      const s = box.querySelector('#sec');
      if (s) s.textContent = `（${Math.round((Date.now() - t0) / 1000)} 秒）`; else clearInterval(tick);
    }, 1000);
    let cur = null;
    // 看過的組別：先顯示上次讀到的內容，同時在背景更新
    if (detailCache[no]) paint(detailCache[no], true);
    try {
      const fresh = await API.call('groupDetail', { pw, classCode, groupNo: no });
      detailCache[no] = fresh;
      if (wrap.isConnected) paint(fresh, false);
    } catch (err) {
      if (/密碼/.test(err.message)) { close(); handleErr(err); }
      else if (detailCache[no]) { const n = box.querySelector('#stale'); if (n) n.textContent = `更新失敗（${err.message}），目前顯示的是上次讀到的內容。`; }
      else box.innerHTML = `<p class="t-status err">${esc(err.message)}</p><div class="row-btns"><button class="btn" data-close>關閉</button></div>`;
    } finally { clearInterval(tick); }

    function paint(d, stale) {
    const rounds = Array.isArray(d.rounds) ? d.rounds : [];
    const pending = d.targets.filter(t => !d.given.some(g => g.groupNo === t));
    const NR = Math.max(CONFIG.maxRounds, rounds.length);  // 菜單分頁數（目前 2 次）
    const tabs = [
      ...Array.from({ length: NR }, (_, i) => i).map(i => ({ label: `${ROUND_NAMES[i]}菜單`, off: !rounds[i], html: () => roundHTML(rounds[i], i) })),
      { label: '🍱 最終作品', off: !d.work, html: () => plateHTML(d.work) },
      { label: `給別組的回饋（${d.given.length}）`, html: () => reviewsHTML(d.given, g => `給第 ${g} 組`, '還沒有評別組。', true)
          + (pending.length ? `<p class="muted small">還沒評：${pending.map(g => `第 ${g} 組`).join('、')}</p>` : '') },
      { label: `收到的回饋（${d.received.length}）`, html: () => reviewsHTML(d.received, g => `第 ${g} 組給的`, '還沒有收到回饋。') }
    ];
    if (cur === null || cur >= tabs.length) cur = rounds.length ? rounds.length - 1 : NR;
    const draw = () => {
      // 退回按鈕跟著分頁變：最近一次菜單 → 退回這次菜單；最終作品 → 退回作品
      const later = rounds.slice(cur + 1).map((_, k) => ROUND_NAMES[cur + 1 + k]).join("、");  // 退回較早的一次，之後的也會刪掉
      const rt = cur < NR && cur < rounds.length ? { kind: 'round', round: cur + 1, label: `↩ 退回${ROUND_NAMES[cur]}菜單`,
            msg: `確定要退回第 ${d.groupNo} 組的${ROUND_NAMES[cur]}菜單嗎？\n這次的菜單會刪掉${later ? `，之後的${later}菜單也會一起刪掉` : ""}，平板會回到設計畫面，可以修改後重新送出。${d.work ? '\n已送出的最終作品也會一起退回。' : ''}` }
        : cur === NR && d.work && !d.work.returned ? { kind: 'work', round: 0, label: '↩ 退回最終作品',
            msg: `確定要退回第 ${d.groupNo} 組的最終作品嗎？\n平板會回到結果頁，可以繼續修改，改好後再按一次「完成任務」。` }
        : null;
      box.innerHTML = `<div class="t-head"><h2>第 ${esc(d.groupNo)} 組</h2><div class="row-btns" style="margin:0">${rt ? `<button class="btn" id="ret"${stale ? ' disabled' : ''}>${esc(rt.label)}</button>` : ''}<button class="btn" id="exp1">📄 匯出這組</button><button class="btn" data-close>✕ 關閉</button></div></div>
        ${stale ? '<p class="note" id="stale">先顯示上次讀到的內容，正在更新最新資料…</p>' : ''}
        <p class="restore-code">🔑 接回進度代碼：<b>${esc(d.restoreCode || '—')}</b> <span class="muted small">（平板資料不見時，學生在登入畫面按「接回原本的進度」，輸入第 ${esc(d.groupNo)} 組和這個代碼）</span></p>
        ${d.work && d.work.returned ? '<p class="note">↩ 最終作品已退回，等這組改好後重新按「完成任務」。</p>' : ''}
        <p class="muted">組員：${esc(d.names)}・已設計 ${rounds.length} 次・${d.work ? (d.work.returned ? '已退回修改' : '已送出作品') : '還沒送出作品'}${d.received.length ? `・收到 <span class="star-total">★ ${starTotalOf(d.received)}</span> 顆星（${d.received.length} 則）` : ''}</p>
        <div class="tabs">${tabs.map((t, i) => `<button class="tab ${i === cur ? 'on' : ''}" data-t="${i}" ${t.off ? 'disabled' : ''}>${esc(t.label)}</button>`).join('')}</div>
        <div class="d-body">${tabs[cur].off ? '<p class="muted">還沒有這一次的資料。</p>' : tabs[cur].html()}</div>
        <p class="muted small">退回重做：切到要退回的菜單或最終作品分頁，按右上角退回（退回第一次菜單時，第二次也會一起刪掉）；互評回饋在「給別組的回饋」分頁，每則旁邊都可以退回。</p>`;
      box.querySelectorAll('[data-t]').forEach(b => { b.onclick = () => { cur = +b.dataset.t; draw(); }; });
      box.querySelectorAll('[data-rr]').forEach(b => {
        b.onclick = async () => {
          const target = +b.dataset.rr;
          if (!confirm(`確定要退回第 ${d.groupNo} 組給第 ${target} 組的回饋嗎？\n這則回饋會刪掉，平板會回到互評畫面重寫。`)) return;
          b.disabled = true;
          try {
            await API.call('returnGroup', { pw, classCode, groupNo: d.groupNo, kind: 'review', target });
            alert(`已退回。
請第 ${d.groupNo} 組學生把網頁重新整理一次，平板就會回去重寫。`);
            close();
            delete detailCache[d.groupNo];
            showGroup(d.groupNo);
          } catch (err) { toast(err.message); b.disabled = false; }
        };
      });
      if (stale) box.querySelectorAll('[data-rr]').forEach(b => { b.disabled = true; }); // 舊資料先不給退回
      box.querySelector('#exp1').onclick = () => exportGroups([d.groupNo], d);
      const ret = box.querySelector('#ret');
      if (ret) ret.onclick = async () => {
        if (!confirm(rt.msg)) return;
        ret.disabled = true;
        try {
          await API.call('returnGroup', { pw, classCode, groupNo: d.groupNo, kind: rt.kind, round: rt.round });
          alert(`已退回第 ${d.groupNo} 組。
請這組學生把網頁重新整理一次，平板就會回去修改。`);
          close();
          delete detailCache[d.groupNo];
          showGroup(d.groupNo);
        } catch (err) { toast(err.message); ret.disabled = false; }
      };
    };
    draw();
    }
  }
  /* ---------- 開始 ---------- */
  if (!API.enabled()) renderNoBackend();
  else if (pw) renderMain();
  else renderLogin();
})();
