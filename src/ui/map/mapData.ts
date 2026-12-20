import type { RegionId } from '../../engine';

/**
 * Harita çizim verisi. Türkiye ve dünya kıyıları kabaca (boylam, enlem) noktalarıdır
 * ve çizimde düz bir izdüşümle 400×230'luk kâğıda aktarılır; İstanbul haritası ise
 * elle çizilmiş bir krokidir. Amaç coğrafi doğruluk değil, defter kenarına çizilmiş
 * bir kroki hissi.
 */
export const MAP_W = 400;
export const MAP_H = 230;

type LL = [number, number];
type Projection = (p: LL) => [number, number];

const trProj: Projection = ([lon, lat]) => [(lon - 25.3) * 19.2, (42.6 - lat) * 31 + 8];
const worldProj: Projection = ([lon, lat]) => [(lon + 12) * 3.5, (60 - lat) * 4.1];

const toPath = (pts: LL[], proj: Projection, close = true) =>
  pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${proj(p).map((v) => v.toFixed(1)).join(' ')}`).join('') + (close ? 'Z' : '');

// ---- Türkiye ----
const ANADOLU: LL[] = [
  [29.05, 41.02], [29.6, 41.18], [31.4, 41.2], [32.3, 41.75], [33.3, 42.0], [35.1, 42.03], [36.3, 41.3], [37.5, 41.05],
  [38.4, 40.95], [40.5, 41.0], [41.5, 41.5], [42.6, 41.55], [43.5, 41.1], [43.7, 40.2], [44.8, 39.7], [44.4, 39.0],
  [44.3, 38.0], [44.8, 37.2], [43.2, 37.3], [42.3, 37.1], [40.8, 37.1], [39.2, 36.7], [38.0, 36.85], [36.7, 36.8],
  [36.4, 36.2], [36.15, 35.85], [35.8, 36.3], [36.2, 36.75], [35.5, 36.6], [34.6, 36.8], [33.9, 36.25], [32.8, 36.05],
  [32.0, 36.5], [30.7, 36.88], [30.5, 36.3], [29.6, 36.18], [29.1, 36.65], [28.3, 36.75], [27.4, 37.0], [27.25, 37.5],
  [27.2, 37.95], [26.3, 38.3], [26.9, 38.45], [26.8, 38.9], [26.7, 39.3], [26.1, 39.5], [26.2, 40.0], [26.7, 40.4],
  [27.5, 40.33], [28.0, 40.4], [29.1, 40.42], [29.9, 40.75], [29.3, 40.82],
];
const TRAKYA: LL[] = [
  [28.95, 41.0], [28.2, 41.02], [27.5, 40.95], [26.8, 40.6], [26.3, 40.1], [26.15, 40.55], [26.05, 40.75], [26.35, 41.25],
  [26.2, 41.72], [27.0, 42.08], [28.0, 42.0], [28.5, 41.5], [29.0, 41.25],
];

// ---- Dünya (Avrupa – Orta Doğu – Güney Asya) ----
const AVRASYA: LL[] = [
  [-9, 43], [-2, 43.5], [-1.5, 46.5], [-4.5, 48.5], [2, 51], [4, 53], [8.5, 54], [8.5, 57], [10.5, 57.5], [10, 54.5],
  [14, 54], [19, 54.5], [21, 57], [24, 60.5], [106, 60.5], [106, 2], [100.5, 2], [98.6, 8], [98.4, 15.5], [96, 16.5], [94.4, 16],
  [92, 21], [91.5, 22.6], [89, 21.7], [87, 21.3], [85, 19.5], [80.2, 15], [80, 10.5], [77.5, 8], [75, 12], [73, 17],
  [72.7, 21], [70.5, 20.8], [69, 22.3], [67, 24.8], [62, 25.2], [57.5, 25.5], [56.5, 27], [52, 27.8], [50.5, 30],
  [48, 30], [50, 26.5], [51.5, 24.5], [54, 24.2], [56.3, 26], [56.6, 24.5], [59.8, 22.5], [57.7, 19], [55, 17],
  [52, 16], [45, 12.8], [43.3, 12.9], [42.5, 16.5], [39, 21], [37, 25], [35, 28], [34.9, 29.5], [34.3, 27.9],
  [32.6, 30], [32.3, 31.3], [34.3, 31.3], [35, 33], [35.9, 35], [36.2, 36.6], [33.6, 36.1], [30.6, 36.8], [28.3, 36.7],
  [26.3, 38.3], [26.2, 40], [29.0, 40.9], [31.4, 41.2], [35.1, 42], [38.4, 40.95], [41.5, 41.6], [39.7, 43.5],
  [37, 45], [38.5, 47], [35, 46], [33, 46], [30.7, 46.5], [28.6, 44], [28, 42], [28.8, 41.2], [26, 40.8], [24, 40.8],
  [22.9, 40.5], [23.5, 38], [22.5, 36.5], [21.3, 37.5], [19.5, 40.5], [19.5, 42], [15, 44], [13.5, 45.6], [12.3, 45.3],
  [13.6, 43.5], [16, 41.9], [18.5, 40.2], [16.8, 39.4], [16.2, 38], [15.7, 38], [16, 40], [12.5, 41.7], [10.3, 43.5],
  [8.8, 44.4], [6, 43], [3.2, 43.2], [3.2, 41.8], [0.3, 40], [-0.3, 38.3], [-2, 36.8], [-5.3, 36.1], [-9, 37], [-9.5, 39],
];
const AFRIKA: LL[] = [
  [-13, 4], [-13, 28], [-9.8, 31.5], [-6, 35.8], [-2, 35.2], [3, 36.8], [10, 37.2], [10.2, 34], [15, 32.3], [20, 31],
  [20, 32.8], [25, 31.7], [29.5, 31], [32.3, 31.3], [32.6, 30], [33.5, 27.5], [35.5, 24], [37.3, 21], [37.5, 18.5],
  [39.5, 15.5], [43.2, 12.3], [43.3, 11.4], [51, 11.8], [49, 8], [46.5, 4],
];
const BRITANYA: LL[] = [[-5.5, 50], [1.4, 51.2], [0, 53.5], [-2, 56], [-3, 58.5], [-6, 57], [-4.5, 54], [-5, 52]];
const HAZAR: LL[] = [[47.5, 45], [50, 46.8], [53, 46.5], [52.5, 42], [53.8, 39], [54, 37], [50, 37], [49, 40], [47.5, 43]];
const SRI_LANKA: LL[] = [[80, 9.6], [81.8, 7.5], [81, 6], [79.8, 7]];

const SEA_ROUTE_BD: LL[] = [
  [91, 21.5], [86, 12], [80, 5.5], [65, 10], [52, 12.8], [44.6, 11.9], [42.8, 13.8], [38.4, 20], [34.6, 26.4], [32.5, 30],
  [32.3, 31.8], [29.5, 34], [27.2, 36], [25.6, 38.5], [26.4, 40.3], [28.9, 40.95],
];
const SEA_ROUTE_EG: LL[] = [[32.3, 31.8], [29.5, 34], [27.2, 36], [25.6, 38.5], [26.4, 40.3], [28.9, 40.95]];
const ROAD_BERLIN: LL[] = [[28.9, 41.05], [26.5, 41.7], [23.3, 42.7], [20.5, 44.8], [19, 47.5], [16.4, 48.2], [14.4, 50.1], [13.4, 52.5]];
const ROAD_DENIZLI: LL[] = [[29.1, 37.78], [28.4, 38.5], [27.9, 39.65], [29.1, 40.2], [29.9, 40.78], [29.0, 41.0]];

export const TURKIYE_PATHS = { land: [toPath(ANADOLU, trProj), toPath(TRAKYA, trProj)] };
export const WORLD_PATHS = {
  land: [toPath(AVRASYA, worldProj), toPath(AFRIKA, worldProj), toPath(BRITANYA, worldProj), toPath(SRI_LANKA, worldProj)],
  lakes: [toPath(HAZAR, worldProj)],
};

/** İstanbul krokisi: su (Marmara + Boğaz + Haliç) tek parça */
export const ISTANBUL_WATER =
  'M-4 234 L-4 182 C40 176 80 187 118 178 C150 171 186 168 212 158 C219 152 216 146 210 140 C200 131 190 123 177 112 ' +
  'C190 115 205 121 217 129 C224 135 231 137 234 131 C241 110 240 80 248 55 C252 35 262 14 268 -4 L286 -4 ' +
  'C279 20 271 40 265 62 C259 90 254 115 254 138 C256 150 268 158 285 164 C320 176 360 186 404 196 L404 234 Z';

export interface Pin {
  id: string;
  x: number;
  y: number;
  /** Etiket pine göre nerede dursun */
  label: 'r' | 'l' | 't' | 'b';
}

/** Ana atölyenin (Merter) her haritadaki yeri */
export const HQ_PIN: Record<RegionId, Pin> = {
  istanbul: { id: 'merter', x: 138, y: 146, label: 'b' },
  turkiye: { id: 'merter', ...xy(trProj, [28.95, 41.0]), label: 't' },
  dunya: { id: 'merter', ...xy(worldProj, [28.95, 41.0]), label: 't' },
};

export const SITE_PINS: Record<string, Pin> = {
  gungoren: { id: 'gungoren', x: 96, y: 112, label: 't' },
  bakirkoy: { id: 'bakirkoy', x: 84, y: 164, label: 'l' },
  nisantasi: { id: 'nisantasi', x: 212, y: 92, label: 'l' },
  istinye: { id: 'istinye', x: 232, y: 40, label: 'l' },
  bagdat: { id: 'bagdat', x: 318, y: 156, label: 't' },
  denizli: { id: 'denizli', ...xy(trProj, [29.1, 37.78]), label: 'r' },
  misir: { id: 'misir', ...xy(worldProj, [32.3, 30.6]), label: 'l' },
  banglades: { id: 'banglades', ...xy(worldProj, [90.4, 24]), label: 't' },
  berlin: { id: 'berlin', ...xy(worldProj, [13.4, 52.5]), label: 't' },
};

/** Şube açıkken çizilen sevkiyat rotaları */
export const ROUTES: Record<string, string> = {
  denizli: toPath(ROAD_DENIZLI, trProj, false),
  misir: toPath(SEA_ROUTE_EG, worldProj, false),
  banglades: toPath(SEA_ROUTE_BD, worldProj, false),
  berlin: toPath(ROAD_BERLIN, worldProj, false),
  gungoren: 'M96 112 C108 122 122 134 138 146',
  bakirkoy: 'M84 164 C100 160 120 154 138 146',
  nisantasi: 'M138 146 C160 138 178 118 190 104 C198 98 205 95 212 92',
  istinye: 'M138 146 C170 130 196 96 214 70 C222 58 228 48 232 40',
  bagdat: 'M138 146 C170 150 200 146 228 118 C250 112 262 118 276 134 C290 148 304 154 318 156',
};

export const SEA_LABELS: Record<RegionId, { text: string; x: number; y: number; rotate?: number }[]> = {
  istanbul: [
    { text: 'MARMARA DENİZİ', x: 150, y: 212 },
    { text: 'BOĞAZ', x: 265, y: 44, rotate: -73 },
    { text: 'AVRUPA YAKASI', x: 70, y: 40 },
    { text: 'ANADOLU YAKASI', x: 296, y: 92 },
  ],
  turkiye: [
    { text: 'KARADENİZ', x: 215, y: 14 },
    { text: 'AKDENİZ', x: 150, y: 222 },
    { text: 'EGE', x: 10, y: 150 },
  ],
  dunya: [
    { text: 'AKDENİZ', x: 78, y: 102 },
    { text: 'HİNT OKYANUSU', x: 236, y: 212 },
    { text: 'AVRUPA', x: 44, y: 62 },
    { text: 'AFRİKA', x: 92, y: 160 },
    { text: 'ASYA', x: 300, y: 60 },
  ],
};

function xy(proj: Projection, p: LL): { x: number; y: number } {
  const [x, y] = proj(p);
  return { x: Math.round(x), y: Math.round(y) };
}
