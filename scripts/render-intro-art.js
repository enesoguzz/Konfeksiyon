/**
 * Açılış sahnesinin dokularını ve nesnelerini üretir (telifsiz, harici görsel yok).
 * Her parça filtreli bir SVG olarak yazılır, Chromium ile PNG/JPEG'e basılır.
 *
 * Çalıştır:  node scripts/render-intro-art.js   (playwright kurulu olmalı)
 * Çıktı:     assets/intro/*
 */
const path = require('path');
const { chromium } = require('playwright');

const OUT = path.join(__dirname, '..', 'assets', 'intro');

// Tohumlu rastgele: her çalıştırmada aynı görsel
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const between = (a, b) => a + rnd() * (b - a);

const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

/** Gri gürültü katmanı (çarpma karışımıyla doku verir); kenarları dikişsiz. */
const noiseFilter = (id, w, h, freq, octaves, lo, hi) => `
  <filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}">
    <feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="${octaves}" seed="${Math.floor(between(1, 90))}" stitchTiles="stitch"/>
    <feColorMatrix type="matrix" values="${hi - lo} 0 0 0 ${lo}  ${hi - lo} 0 0 0 ${lo}  ${hi - lo} 0 0 0 ${lo}  0 0 0 0 1"/>
  </filter>`;

/** Saydam koyu benek: karışım kipine gerek duymadan her rengin üstünde doku verir. */
const speck = (id, freq, gain, cut, seedN) => `
  <filter id="${id}" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="3" seed="${seedN}"/>
    <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${gain} 0 0 0 ${cut}"/>
  </filter>`;

function pavers() {
  const S = 896, PW = 224, PH = 112, G = 5;
  let stones = '';
  for (let r = 0; r < S / PH; r++) {
    for (let c = -1; c < S / PW; c++) {
      if (r % 2 && c === S / PW - 1) continue; // sağ kenarı sarmadan gelen taş doldurur
      const x = c * PW + (r % 2 ? PW / 2 : 0);
      const l = between(47, 60);
      const hue = rnd() < 0.15 ? between(20, 40) : between(215, 235);
      const sat = between(3, 9);
      const draw = (xx) => `
        <rect x="${xx + G / 2}" y="${r * PH + G / 2}" width="${PW - G}" height="${PH - G}" rx="7" fill="hsl(${hue} ${sat}% ${l}%)"/>
        <rect x="${xx + G / 2 + 3}" y="${r * PH + G / 2 + 1}" width="${PW - G - 6}" height="3" rx="1.5" fill="#fff" opacity=".16"/>
        <rect x="${xx + G / 2 + 3}" y="${r * PH + PH - G / 2 - 5}" width="${PW - G - 6}" height="4" rx="2" fill="#000" opacity=".22"/>`;
      stones += draw(x);
      if (x < 0) stones += draw(x + S); // sarma: karo yan yana dikişsiz dizilsin
    }
  }
  return svg(S, S, `
    <defs>${noiseFilter('fine', S, S, 0.9, 3, 0.45, 1.25)}</defs>
    <rect width="${S}" height="${S}" fill="#3b3d45"/>
    ${stones}
    <rect width="${S}" height="${S}" filter="url(#fine)" style="mix-blend-mode:multiply" opacity=".55"/>`);
}

/** Sıva/duvar dokusu: saydam, her rengin üstüne biner. */
function grain() {
  const S = 512;
  return svg(S, S, `
    <defs>
      <filter id="g" filterUnits="userSpaceOnUse" x="0" y="0" width="${S}" height="${S}">
        <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="4" seed="11" stitchTiles="stitch" result="a"/>
        <feColorMatrix in="a" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.6 0 0 0 -0.26" result="dark"/>
        <feTurbulence type="fractalNoise" baseFrequency="0.0117 0.0039" numOctaves="3" seed="5" stitchTiles="stitch" result="b"/>
        <feColorMatrix in="b" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.7 0 0 0 -0.33" result="streak"/>
        <feTurbulence type="fractalNoise" baseFrequency="0.6" numOctaves="3" seed="23" stitchTiles="stitch" result="c"/>
        <feColorMatrix in="c" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0.5 0 0 -0.24" result="light"/>
        <feMerge><feMergeNode in="dark"/><feMergeNode in="light"/></feMerge>
      </filter>
    </defs>
    <rect width="${S}" height="${S}" filter="url(#g)"/>`);
}

const lamella = () => svg(16, 36, `
  <defs><linearGradient id="l" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#000" stop-opacity=".28"/><stop offset=".12" stop-color="#fff" stop-opacity=".42"/>
    <stop offset=".45" stop-color="#fff" stop-opacity=".06"/><stop offset=".8" stop-color="#000" stop-opacity=".2"/>
    <stop offset="1" stop-color="#000" stop-opacity=".55"/></linearGradient></defs>
  <rect width="16" height="36" fill="url(#l)"/>`);

const shade = () => svg(16, 256, `
  <defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b0d18" stop-opacity=".62"/><stop offset=".35" stop-color="#0b0d18" stop-opacity=".2"/><stop offset="1" stop-color="#0b0d18" stop-opacity="0"/></linearGradient></defs>
  <rect width="16" height="256" fill="url(#s)"/>`);

const vignette = () => svg(512, 512, `
  <defs><radialGradient id="v" cx=".5" cy=".46" r=".75"><stop offset=".45" stop-color="#05060c" stop-opacity="0"/><stop offset="1" stop-color="#05060c" stop-opacity=".62"/></radialGradient></defs>
  <rect width="512" height="512" fill="url(#v)"/>`);

const sky = () => svg(16, 512, `
  <defs><linearGradient id="k" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f8fcb"/><stop offset=".55" stop-color="#9cc8e6"/><stop offset=".85" stop-color="#e4e3d6"/><stop offset="1" stop-color="#f4dfc0"/></linearGradient></defs>
  <rect width="16" height="512" fill="url(#k)"/>`);

const cloud = () => svg(640, 240, `
  <defs><filter id="b" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="16"/></filter></defs>
  <g filter="url(#b)" fill="#fff"><ellipse cx="210" cy="140" rx="150" ry="42" opacity=".9"/><ellipse cx="330" cy="105" rx="120" ry="48"/><ellipse cx="430" cy="140" rx="130" ry="36" opacity=".85"/>
  <ellipse cx="320" cy="158" rx="210" ry="22" fill="#c9d6e6" opacity=".7"/></g>`);

const sun = () => svg(400, 400, `
  <defs><radialGradient id="u"><stop offset="0" stop-color="#fffdf2"/><stop offset=".16" stop-color="#fff6c8"/><stop offset=".22" stop-color="#ffe9a0" stop-opacity=".55"/><stop offset="1" stop-color="#ffe9a0" stop-opacity="0"/></radialGradient></defs>
  <circle cx="200" cy="200" r="200" fill="url(#u)"/>`);

const glow = () => svg(640, 320, `
  <defs><radialGradient id="w"><stop offset="0" stop-color="#ffd35a" stop-opacity=".75"/><stop offset=".5" stop-color="#ffc21a" stop-opacity=".28"/><stop offset="1" stop-color="#ffc21a" stop-opacity="0"/></radialGradient></defs>
  <ellipse cx="320" cy="160" rx="320" ry="160" fill="url(#w)"/>`);

function manhole() {
  let studs = '';
  for (let r = 34; r <= 96; r += 20) for (let a = 0; a < 360; a += 1500 / r) {
    const x = 160 + r * Math.cos((a * Math.PI) / 180), y = 160 + r * Math.sin((a * Math.PI) / 180);
    studs += `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" rx="2" fill="#6d6f76"/><rect x="${x - 5}" y="${y + 2}" width="10" height="3" fill="#000" opacity=".35"/>`;
  }
  return svg(320, 320, `
    <defs>${speck('n', 0.8, 1.3, -0.45, 6)}
      <radialGradient id="m" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#63656c"/><stop offset="1" stop-color="#33353b"/></radialGradient>
      <filter id="b"><feGaussianBlur stdDeviation="7"/></filter><clipPath id="c"><circle cx="160" cy="160" r="132"/></clipPath></defs>
    <circle cx="160" cy="160" r="146" fill="#1d1e24" opacity=".55" filter="url(#b)"/>
    <circle cx="160" cy="160" r="132" fill="#26272d"/>
    <circle cx="160" cy="160" r="120" fill="url(#m)"/>
    <circle cx="160" cy="160" r="120" fill="none" stroke="#85878e" stroke-width="2" opacity=".6"/>
    ${studs}
    <circle cx="160" cy="160" r="16" fill="#3a3c42"/><rect x="118" y="152" width="20" height="16" rx="6" fill="#15161a"/><rect x="182" y="152" width="20" height="16" rx="6" fill="#15161a"/>
    <rect width="320" height="320" filter="url(#n)" clip-path="url(#c)"/>`);
}

function grate() {
  let bars = '';
  for (let x = 34; x < 300; x += 30) bars += `<rect x="${x}" y="30" width="14" height="140" rx="5" fill="#0c0d10"/><rect x="${x + 14}" y="32" width="5" height="136" fill="#7b7d84" opacity=".5"/>`;
  return svg(340, 200, `
    <defs>${speck('n', 0.8, 1.3, -0.45, 7)}<filter id="b"><feGaussianBlur stdDeviation="5"/></filter></defs>
    <rect x="6" y="6" width="328" height="188" rx="8" fill="#17181c" opacity=".6" filter="url(#b)"/>
    <rect x="14" y="14" width="312" height="172" rx="6" fill="#4a4c53"/><rect x="14" y="14" width="312" height="4" fill="#8f9198" opacity=".6"/>
    ${bars}
    <rect x="14" y="14" width="312" height="172" rx="6" filter="url(#n)"/>`);
}

function mat() {
  return svg(560, 280, `
    <defs>
      ${speck('coir', '0.9 0.25', 1.8, -0.55, 4)}
      <filter id="b"><feGaussianBlur stdDeviation="8"/></filter><clipPath id="c"><rect x="24" y="24" width="512" height="232" rx="10"/></clipPath></defs>
    <rect x="18" y="26" width="524" height="240" rx="12" fill="#0d0e12" opacity=".5" filter="url(#b)"/>
    <rect x="24" y="24" width="512" height="232" rx="10" fill="#7a4a2a"/>
    <rect x="44" y="44" width="472" height="192" rx="4" fill="none" stroke="#3d2412" stroke-width="12"/>
    <rect x="24" y="24" width="512" height="232" filter="url(#coir)" clip-path="url(#c)"/>`);
}

function scrap(color, shape) {
  const shapes = [
    'M20 52 L48 18 L104 26 L132 58 L96 92 L40 84 Z',
    'M16 40 L70 14 L138 34 L120 70 L60 96 L30 76 Z',
    'M30 22 L120 30 L134 74 L74 90 L22 70 Z',
  ];
  const d = shapes[shape];
  return svg(156, 112, `
    <defs><filter id="b"><feGaussianBlur stdDeviation="4"/></filter>
      <linearGradient id="f" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>
      ${speck('weave', '1.4 0.5', 1.2, -0.42, shape + 3)}
      <clipPath id="c"><path d="${d}"/></clipPath></defs>
    <path d="${d}" fill="#0b0c10" opacity=".45" filter="url(#b)" transform="translate(5 7)"/>
    <path d="${d}" fill="${color}"/>
    <path d="${d}" fill="url(#f)"/>
    <path d="M40 30 L96 80" stroke="#000" stroke-opacity=".18" stroke-width="5" clip-path="url(#c)"/>
    <path d="M44 28 L100 78" stroke="#fff" stroke-opacity=".22" stroke-width="2" clip-path="url(#c)"/>
    <rect width="156" height="112" filter="url(#weave)" clip-path="url(#c)"/>`);
}

function cone() {
  let wraps = '';
  for (let x = 62; x < 232; x += 5) wraps += `<path d="M${x} ${70 - (232 - x) * 0.13} L${x + 3} ${130 + (232 - x) * 0.13}" stroke="#5e1408" stroke-opacity=".35" stroke-width="1.4"/>`;
  return svg(360, 220, `
    <defs><filter id="b"><feGaussianBlur stdDeviation="7"/></filter>
      <linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7c2413"/><stop offset=".25" stop-color="#e3573a"/><stop offset=".45" stop-color="#c63f24"/><stop offset="1" stop-color="#5a170b"/></linearGradient>
      <linearGradient id="k" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9a988"/><stop offset=".3" stop-color="#efe3c8"/><stop offset="1" stop-color="#8d7d5f"/></linearGradient></defs>
    <path d="M40 118 L250 96 L262 140 L46 150 Z" fill="#0b0c10" opacity=".5" filter="url(#b)"/>
    <path d="M226 86 L262 92 L262 108 L226 114 Z" fill="url(#k)"/>
    <path d="M60 48 L232 78 L232 122 L60 152 Z" fill="url(#t)"/>
    ${wraps}
    <ellipse cx="60" cy="100" rx="11" ry="52" fill="url(#k)"/><ellipse cx="60" cy="100" rx="5" ry="26" fill="#3b3223"/>
    <path d="M232 104 q40 26 26 62 t44 40" stroke="#c63f24" stroke-width="2.4" fill="none"/>
    <path d="M233 106 q40 26 26 62 t44 40" stroke="#000" stroke-opacity=".3" stroke-width="2" fill="none" transform="translate(3 4)" filter="url(#b)"/>`);
}

function hopscotch() {
  const q = 150;
  const boxes = [[75, 900], [75, 750], [75, 600], [0, 450], [150, 450], [75, 300]]
    .map(([x, y]) => `<rect x="${x + 30}" y="${y + 20}" width="${q}" height="${q}"/>`).join('');
  return svg(360, 1080, `
    <defs><filter id="chalk" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="9" result="wob"/>
      <feDisplacementMap in="SourceGraphic" in2="wob" scale="9" result="d"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="2" result="dust"/>
      <feColorMatrix in="dust" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  2.6 0 0 0 -0.75" result="mask"/>
      <feComposite in="d" in2="mask" operator="in"/></filter></defs>
    <g filter="url(#chalk)" fill="none" stroke="#f4f1e8" stroke-width="9" stroke-linecap="round" opacity=".8">
      ${boxes}<path d="M105 320 a75 75 0 0 1 150 0"/>
    </g>`);
}

function shoe(mirror = false) {
  const W = 510, H = 1380; // 170×460 birim, 3 kat; ayakkabı 30 birim içeriden başlar, paça göze doğru genişler
  const upper = 'M52 10 C80 10 92 44 90 92 C89 128 86 152 82 176 L24 176 C18 150 14 124 14 92 C14 44 26 10 52 10 Z';
  const sole = 'M52 5 C85 5 97 43 95 92 C94 130 91 154 86 180 L20 180 C13 152 9 126 9 92 C9 43 21 5 52 5 Z';
  const cuff = 'M8 152 C30 141 80 141 100 152 L134 460 L-26 460 Z';
  return svg(W, H, `<g transform="${mirror ? 'translate(510 0) scale(-3 3)' : 'scale(3)'} translate(30 0)">
    <defs>
      <filter id="b4"><feGaussianBlur stdDeviation="4"/></filter><filter id="b2"><feGaussianBlur stdDeviation="2"/></filter><filter id="b1"><feGaussianBlur stdDeviation=".9"/></filter>
      <linearGradient id="lea" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8a5a35"/><stop offset=".35" stop-color="#7a4a28"/><stop offset="1" stop-color="#3f2413"/></linearGradient>
      <linearGradient id="len" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></linearGradient>
      <linearGradient id="fab" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#343d5c"/><stop offset=".45" stop-color="#272e48"/><stop offset="1" stop-color="#141829"/></linearGradient>
      ${speck('grainL', 1.6, 1.0, -0.38, 3)}${speck('weave', '2.2 0.7', 1.3, -0.42, 8)}
      <clipPath id="cu"><path d="${upper}"/></clipPath><clipPath id="cc"><path d="${cuff}"/></clipPath>
    </defs>
    <!-- yere düşen gölge -->
    <path d="${sole}" fill="#07080c" opacity=".5" filter="url(#b4)" transform="translate(0 10)"/>
    <path d="${sole}" fill="#1c120b"/>
    <path d="${upper}" fill="url(#lea)"/>
    <path d="${upper}" fill="url(#len)"/>
    <g clip-path="url(#cu)">
      <!-- burun parlaması -->
      <ellipse cx="44" cy="40" rx="16" ry="22" fill="#f2c79a" opacity=".5" filter="url(#b4)"/>
      <path d="M33 30 C38 22 48 19 57 21" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none" opacity=".55" filter="url(#b1)"/>
      <!-- burun dikişi -->
      <path d="M14 74 C34 60 70 60 90 74" stroke="#2a170b" stroke-width="2.2" fill="none" opacity=".8"/>
      <path d="M14 77.5 C34 63.5 70 63.5 90 77.5" stroke="#c99664" stroke-width=".8" stroke-dasharray="2.2 2" fill="none" opacity=".8"/>
      <!-- bağcık yatağı ve dil -->
      <path d="M36 80 L68 80 L71 176 L33 176 Z" fill="#2c190d"/>
      <path d="M36 80 L68 80 L71 176 L33 176 Z" fill="#000" opacity=".25" filter="url(#b2)"/>
      <path d="M30 86 C33 110 31 150 29 176 M74 86 C71 110 73 150 75 176" stroke="#2a170b" stroke-width="1.6" fill="none" opacity=".7"/>
      <rect x="0" y="0" width="110" height="180" filter="url(#grainL)"/>
    </g>
    <!-- bağcıklar -->
    <g stroke-linecap="round">
      <g stroke="#120c07" stroke-width="5" opacity=".45" transform="translate(1 2)"><path d="M37 88 L67 96 M37 102 L67 110 M37 116 L67 124 M67 88 L37 96 M67 102 L37 110 M67 116 L37 124"/></g>
      <g stroke="#d9cfb8" stroke-width="3.2"><path d="M37 88 L67 96 M37 102 L67 110 M37 116 L67 124"/></g>
      <g stroke="#efe7d3" stroke-width="3.2"><path d="M67 88 L37 96 M67 102 L37 110 M67 116 L37 124"/></g>
      <path d="M52 128 q-15 8 -17 22 M52 128 q14 7 19 19" stroke="#e6dcc6" stroke-width="2.6" fill="none"/>
    </g>
    <!-- paçanın ayakkabıya gölgesi -->
    <path d="M8 150 C30 139 80 139 100 150 L100 164 C80 152 30 152 8 164 Z" fill="#000" opacity=".6" filter="url(#b2)" transform="translate(0 -8)"/>
    <!-- paça -->
    <path d="${cuff}" fill="url(#fab)"/>
    <g clip-path="url(#cc)">
      <path d="M50 146 C52 250 50 360 51 460" stroke="#5a6690" stroke-width="2" opacity=".55" filter="url(#b1)" fill="none"/>
      <path d="M56 146 C58 250 56 360 57 460" stroke="#000" stroke-width="4" opacity=".3" filter="url(#b2)" fill="none"/>
      <path d="M8 160 C30 150 80 150 100 160" stroke="#0e1120" stroke-width="1.4" fill="none" opacity=".8"/>
      <rect x="-30" y="140" width="170" height="320" filter="url(#weave)"/>
      <rect x="-30" y="300" width="170" height="160" fill="#000" opacity=".18"/>
    </g>
  </g>`);
}

const JOBS = [
  ['pavers.jpg', pavers()], ['grain.png', grain()], ['lamella.png', lamella()], ['shade.png', shade()], ['vignette.png', vignette()],
  ['sky.png', sky()], ['cloud.png', cloud()], ['sun.png', sun()], ['glow.png', glow()],
  ['manhole.png', manhole()], ['grate.png', grate()], ['mat.png', mat()], ['cone.png', cone()], ['hopscotch.png', hopscotch()], ['shoe.png', shoe()], ['shoe-right.png', shoe(true)],
  ['scrap-red.png', scrap('#c8452e', 0)], ['scrap-yellow.png', scrap('#e0ab2a', 1)], ['scrap-blue.png', scrap('#3a63b0', 2)],
  ['scrap-pink.png', scrap('#d0668d', 1)], ['scrap-green.png', scrap('#2f8a6e', 0)], ['scrap-white.png', scrap('#e9e6dd', 2)],
];

(async () => {
  const browser = await chromium.launch();
  const only = process.argv.slice(2);
  for (const [name, markup] of JOBS) {
    if (only.length && !only.some((o) => name.startsWith(o))) continue;
    const [, w, h] = markup.match(/width="(\d+)" height="(\d+)"/).map(Number);
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await page.setContent(`<body style="margin:0;background:transparent">${markup}</body>`);
    const jpeg = name.endsWith('.jpg');
    await page.screenshot({ path: path.join(OUT, name), omitBackground: !jpeg, type: jpeg ? 'jpeg' : 'png', ...(jpeg ? { quality: 82 } : {}), clip: { x: 0, y: 0, width: w, height: h } });
    await page.close();
  }
  await browser.close();
  console.log('görseller yazıldı:', OUT);
})();
