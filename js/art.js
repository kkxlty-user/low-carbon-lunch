/* 暫用插圖（之後換成繪本風格的正式素材） */

function taiwanSVG(mood) {
  const sick = mood === 'sick';
  const img = sick ? CONFIG.taiwanSickImg : CONFIG.taiwanHappyImg;
  if (img) {
    return `<img class="taiwan taiwan-img ${sick ? 'is-sick' : 'is-happy'}" src="${img}" alt="${sick ? '生病的台灣舉著 SOS 牌子' : '康復的台灣'}">`;
  }
  const body = sick ? '#b9c48a' : '#8cc66a';
  const face = sick
    ? `<path d="M48 74 q6 -4 12 0" stroke="#4a3b1f" stroke-width="3" fill="none"/>
       <path d="M68 74 q6 -4 12 0" stroke="#4a3b1f" stroke-width="3" fill="none"/>
       <rect x="44" y="88" width="40" height="22" rx="8" fill="#f4f4f0" stroke="#bbb"/>
       <path d="M44 94 L34 90 M84 94 L94 90" stroke="#bbb" stroke-width="2"/>`
    : `<circle cx="54" cy="74" r="4.5" fill="#4a3b1f"/><circle cx="74" cy="74" r="4.5" fill="#4a3b1f"/>
       <path d="M52 92 q12 12 24 0" stroke="#4a3b1f" stroke-width="3.5" fill="none" stroke-linecap="round"/>
       <circle cx="44" cy="86" r="5" fill="#f5a3a3" opacity=".6"/><circle cx="84" cy="86" r="5" fill="#f5a3a3" opacity=".6"/>`;
  const smog = sick
    ? `<g class="smog"><circle cx="20" cy="40" r="16"/><circle cx="108" cy="30" r="18"/><circle cx="112" cy="120" r="14"/><circle cx="16" cy="130" r="15"/><circle cx="64" cy="12" r="12"/></g>`
    : `<g class="sun"><circle cx="112" cy="24" r="12" fill="#ffd54a"/></g><path class="leaf" d="M14 120 q10 -20 24 -8 q-10 14 -24 8z" fill="#6ba368"/>`;
  return `<svg class="taiwan ${sick ? 'is-sick' : 'is-happy'}" viewBox="0 0 128 180" role="img" aria-label="台灣">
    ${smog}
    <path class="tw-body" d="M70 8 C92 20 100 52 96 92 C92 128 78 156 62 174 C50 160 38 132 34 100 C30 60 46 22 70 8 Z" fill="${body}" stroke="#5b6b3a" stroke-width="2"/>
    ${face}
  </svg>`;
}

function tiredKidSVG() {
  return `<svg class="kid" viewBox="0 0 120 150" role="img" aria-label="面色憔悴的小學生">
    <rect x="34" y="88" width="52" height="56" rx="14" fill="#9cb8d8"/>
    <circle cx="60" cy="58" r="34" fill="#f1dcc2" stroke="#c9a77f" stroke-width="2"/>
    <path d="M28 52 q32 -40 64 0 q-10 -12 -32 -12 q-22 0 -32 12z" fill="#5a4630"/>
    <path d="M44 60 q6 4 12 0 M64 60 q6 4 12 0" stroke="#4a3b1f" stroke-width="3" fill="none"/>
    <path d="M42 68 q6 4 12 0 M66 68 q6 4 12 0" stroke="#b7a2c9" stroke-width="3" fill="none" opacity=".8"/>
    <path d="M52 82 q8 -5 16 0" stroke="#4a3b1f" stroke-width="3" fill="none"/>
    <path d="M92 40 q4 8 0 12 q-4 -4 0 -12z" fill="#8ec5f0"/>
  </svg>`;
}

/* kind：'land'（土地友善，綠色）或 'nutri'（營養，橘色） */
function starsHTML(n, kind = 'land') {
  let s = '';
  for (let i = 1; i <= 5; i++) s += `<span class="star ${i <= n ? 'on' : ''}">★</span>`;
  return `<span class="stars ${kind}" aria-label="${n} 顆星">${s}</span>`;
}

const STAR_LABEL = { land: '🌳 土地友善', nutri: '💪 營養' };

/* 帶標籤的星星：🌳 土地友善 ★★★☆☆ */
function starTag(n, kind) {
  return `<span class="star-tag ${kind}"><em>${STAR_LABEL[kind]}</em>${starsHTML(n, kind)}</span>`;
}
