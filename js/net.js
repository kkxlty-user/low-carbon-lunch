/* 與 Google 試算表後台連線（網址設定在 data.js 的 CONFIG.backendUrl） */
const API = {
  enabled() { return !!(CONFIG.backendUrl || '').trim(); },

  async call(action, data = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 90000); // 很多組同時送出時要排隊；多等一點，避免後台其實存好了卻顯示失敗
    let res;
    try {
      // 不設定 Content-Type，瀏覽器會用 text/plain 送出，Google Apps Script 才收得到
      res = await fetch(CONFIG.backendUrl.trim(), {
        method: 'POST',
        body: JSON.stringify(Object.assign({ action }, data)),
        signal: ctrl.signal
      });
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? '連線逾時，請再試一次' : '連不上後台，請檢查網路');
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new Error(`連不上後台（${res.status}）`);
    let j;
    try { j = await res.json(); } catch (e) { throw new Error('後台回應格式不對，請檢查後台網址'); }
    if (!j.ok) throw new Error(j.error || '後台發生錯誤');
    return j;
  },

  deviceId() {
    const K = 'lclunch_device';
    let id = localStorage.getItem(K);
    if (!id) {
      id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      localStorage.setItem(K, id);
    }
    return id;
  }
};
