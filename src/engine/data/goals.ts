import type { GameState, GoalDef } from '../types';
import { siteDefById } from './sites';

const lvl = (n: number) => (s: GameState): [number, number] => [s.facilityLevel, n];
const openKind = (s: GameState, kind: 'factory' | 'store') => s.sites.filter((x) => siteDefById(x.defId).kind === kind).length;

/** Enflasyondan arındırılmış net servet: kasa + bankaya verilmemiş alacak - kredi */
export function realNetWorth(s: GameState): number {
  const recv = s.receivables.filter((r) => r.status === 'open' && !r.factored).reduce((a, r) => a + r.amount, 0);
  const debt = s.loans.reduce((a, l) => a + l.remaining, 0);
  return (s.cash + recv - debt) / s.market.priceLevel;
}

/** Son hedef için gereken servet (başlangıç fiyatlarıyla) */
export const WIN_NET_WORTH = 500_000_000;

/**
 * Hedefler: merdiven altından holdinge giden yol. Sırayla gösterilir ama
 * hepsi aynı anda takip edilir. Sonuncusu tamamlanınca oyun kazanılır
 * (oyuncu isterse oynamaya devam eder).
 */
export const GOALS: GoalDef[] = [
  { id: 'ilk_teslim', title: 'Siftah', text: 'İlk siparişini teslim et.', progress: (s) => [s.stats.ordersDelivered, 1] },
  { id: 'bes_teslim', title: 'Adın duyulsun', text: '5 sipariş teslim et.', progress: (s) => [s.stats.ordersDelivered, 5] },
  { id: 'atolye', title: 'Bodrumdan çık', text: 'Atölye seviyesine taşın.', progress: lvl(2) },
  { id: 'marka', title: 'Kendi etiketin', text: 'Kendi markanı kur.', progress: (s) => [s.brand ? 1 : 0, 1] },
  { id: 'magaza', title: 'Vitrin', text: 'İlk mağazanı aç.', progress: (s) => [openKind(s, 'store'), 1] },
  { id: 'buyuk_atolye', title: 'İki kat', text: 'Büyük Atölye seviyesine çık.', progress: lvl(3) },
  { id: 'sube', title: 'İkinci çatı', text: 'Haritada bir şube fabrikası aç.', progress: (s) => [openKind(s, 'factory'), 1] },
  { id: 'marka30', title: 'Tanınan marka', text: 'Marka itibarını %30\'a çıkar.', progress: (s) => [Math.round((s.brand?.awareness ?? 0) * 100), 30] },
  { id: 'fabrika', title: 'OSB\'de tabela', text: 'Fabrika seviyesine çık.', progress: lvl(4) },
  { id: 'ihracat', title: 'İlk konteyner', text: 'Bir ihracat siparişi teslim et.', progress: (s) => [s.stats.exportDelivered, 1] },
  {
    id: 'yurtdisi', title: 'Pasaport', text: 'Yurt dışında bir tesis ya da mağaza aç.',
    progress: (s) => [s.sites.filter((x) => siteDefById(x.defId).region === 'dunya').length, 1],
  },
  { id: 'entegre', title: 'Entegre tesis', text: 'Entegre Tesis seviyesine çık.', progress: lvl(5) },
  { id: 'zincir', title: 'Mağaza zinciri', text: '4 mağaza işlet.', progress: (s) => [openKind(s, 'store'), 4] },
  { id: 'marka70', title: 'Herkesin bildiği marka', text: 'Marka itibarını %70\'e çıkar.', progress: (s) => [Math.round((s.brand?.awareness ?? 0) * 100), 70] },
  {
    id: 'servet', title: 'Holding', text: 'Başlangıç fiyatlarıyla 500 milyon TL net servete ulaş (enflasyondan arındırılmış).', money: true,
    progress: (s) => [Math.max(0, Math.round(realNetWorth(s))), WIN_NET_WORTH],
  },
  { id: 'lise', title: 'Geriye bir şey bırak', text: 'Tekstil meslek lisesini kur.', progress: (s) => [s.investments.includes('lise') ? 1 : 0, 1] },
];

export const goalById = (id: string) => GOALS.find((g) => g.id === id);
