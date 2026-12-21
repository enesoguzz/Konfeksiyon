import { DAYS_PER_MONTH, SGK_RATE, materialById, productById } from './data/catalog';

export const START_USD_TRY = 43;
import type { GameState, LogKind, Worker } from './types';

export const MAX_LOG = 250;

export function newId(s: GameState, prefix: string): string {
  s.nextId += 1;
  return `${prefix}${s.nextId}`;
}

export function log(s: GameState, kind: LogKind, text: string): void {
  s.log.unshift({ day: s.day, kind, text });
  if (s.log.length > MAX_LOG) s.log.length = MAX_LOG;
}

/** Oyuncunun görmesi gereken gelişme: deftere yazılır ve hızlı ilerlemeyi durdurur */
export function alert(s: GameState, kind: LogKind, text: string): void {
  log(s, kind, text);
  s.alertSeq += 1;
  s.lastAlert = text;
}

/** İtibar kazancı: tepeye yaklaştıkça zorlaşır (herkes %100 olamaz) */
export function gainReputation(s: GameState, amount: number): void {
  const boost = s.investments.includes('kalite') ? 1.3 : 1;
  s.reputation = clamp(s.reputation + amount * boost * (1 - s.reputation), 0, 1);
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function round(v: number, step = 1): number {
  return Math.round(v / step) * step;
}

export type ExpenseCategory =
  | 'materials' | 'wages' | 'rent' | 'overhead' | 'interest' | 'machines'
  | 'facility' | 'marketing' | 'fines' | 'other' | 'sites' | 'siteProduction'
  | 'chargeback' | 'tax' | 'investments' | 'outsourcing';
export type IncomeCategory = 'orderSales' | 'stockSales' | 'brandSales' | 'assetSales';

/** Para çıkışı. Gelir-gider tablosuna (ledger) kategoriyle yazılır. */
export function spend(s: GameState, amount: number, cat: ExpenseCategory = 'other'): void {
  s.cash -= amount;
  s.stats.totalExpenses += amount;
  s.stats.ledger[cat] = (s.stats.ledger[cat] ?? 0) - amount;
}

/** Para girişi. Gelir-gider tablosuna kategoriyle yazılır. */
export function earn(s: GameState, amount: number, cat: IncomeCategory): void {
  s.cash += amount;
  s.stats.totalRevenue += amount;
  s.stats.ledger[cat] = (s.stats.ledger[cat] ?? 0) + amount;
}

/** Oyun 1 Mart'ta başlar: gün 1 => ay index 2 (Mart). */
export function monthIndex(day: number): number {
  return (Math.floor((day - 1) / DAYS_PER_MONTH) + 2) % 12;
}

export const MONTH_NAMES = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
];

export function dateLabel(day: number): string {
  const year = 1 + Math.floor((day - 1 + 2 * DAYS_PER_MONTH) / (12 * DAYS_PER_MONTH));
  const dom = ((day - 1) % DAYS_PER_MONTH) + 1;
  return `${dom} ${MONTH_NAMES[monthIndex(day)]}, ${year}. yıl`;
}

export function isSummer(day: number): boolean {
  const m = monthIndex(day);
  return m >= 3 && m <= 8; // Nisan–Eylül
}

/** Yaz ağırlığı 0..1: Ocak ortası 0, Temmuz ortası 1 (yumuşak geçiş) */
export function summerness(day: number): number {
  // Gün 1 = 1 Mart. Temmuz ortası = gün 136.
  return 0.5 + 0.5 * Math.cos(((day - 136) / 360) * 2 * Math.PI);
}

/** Ürünün o günkü mevsim çarpanı (yaz ve kış değerleri arasında) */
export function seasonFactor(productId: string, day: number): number {
  const p = productById(productId);
  const w = summerness(day);
  return p.season.winter + (p.season.summer - p.season.winter) * w;
}

/** Malzemenin bugünkü birim fiyatı */
export function materialPrice(s: GameState, materialId: string): number {
  const def = materialById(materialId);
  const shock = s.market.materialShock[materialId] ?? 1;
  // Kura bağlı kısım kurla, kalan kısım yurt içi enflasyonla büyür.
  const price =
    def.basePrice *
    (def.usdExposure * (s.market.usdTry / START_USD_TRY) +
      (1 - def.usdExposure) * s.market.priceLevel) *
    shock;
  return Math.max(0.5, Math.round(price * 100) / 100);
}

/** Ürünün bugünkü piyasa toptan fiyatı (talep, mevsim, trend, sektör dahil) */
export function productMarketPrice(s: GameState, productId: string): number {
  const p = productById(productId);
  const season = seasonFactor(productId, s.day);
  const trend = s.market.productTrend[productId] ?? 1;
  // Mevsim dışı mal ucuzlar: temmuzda kaban, ocakta tişört para etmez
  const demandFactor = 0.62 + 0.38 * season * trend * s.market.sectorIndex;
  return Math.round(p.basePrice * s.market.priceLevel * demandFactor);
}

/** Ürünün birim malzeme maliyeti (bugünkü fiyatlarla) */
export function productMaterialCost(s: GameState, productId: string): number {
  const p = productById(productId);
  return p.bom.reduce((sum, b) => sum + b.qty * materialPrice(s, b.materialId), 0);
}

/** Bir işçinin işverene aylık toplam maliyeti */
export function workerMonthlyCost(w: Worker): number {
  return w.wage * (w.insured ? 1 + SGK_RATE : 1);
}

export function formatTL(v: number): string {
  const sign = v < 0 ? '-' : '';
  const abs = Math.abs(Math.round(v));
  return `${sign}₺${abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

/** Kısa para gösterimi: ₺462,5 B · ₺1,25 Mn */
export function formatTLShort(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}₺${(abs / 1e9).toFixed(2).replace('.', ',')} Mr`;
  if (abs >= 1e6) return `${sign}₺${(abs / 1e6).toFixed(2).replace('.', ',')} Mn`;
  if (abs >= 1e4) return `${sign}₺${(abs / 1e3).toFixed(1).replace('.', ',')} B`;
  return formatTL(v);
}
