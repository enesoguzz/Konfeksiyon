import { PRODUCTS } from './data/catalog';
import { clamp, earn, formatTL, isSummer, log, productMarketPrice } from './helpers';
import type { Rng } from './rng';
import type { GameState } from './types';

/** Mağaza + e-ticaret komisyonu, kira, iade payı */
export const RETAIL_COST_SHARE = 0.32;

/**
 * Kendi markan varsa depodaki sağlam ürünler perakende kanalda satılır.
 * Satış adedi bilinirlik, sektör ve mevsime bağlıdır.
 */
export function brandDailySales(s: GameState, rng: Rng): void {
  const b = s.brand;
  if (!b) return;
  let revenue = 0;
  let units = 0;
  for (const p of PRODUCTS) {
    const have = s.stock.good[p.id] ?? 0;
    if (have <= 0) continue;
    const season = isSummer(s.day) ? p.season.summer : p.season.winter;
    const trend = s.market.productTrend[p.id] ?? 1;
    const demand = b.awareness * 120 * s.facilityLevel * s.market.sectorIndex * season * trend * rng.range(0.6, 1.4);
    const sold = Math.min(have, Math.floor(demand));
    if (sold <= 0) continue;
    s.stock.good[p.id] = have - sold;
    const price = productMarketPrice(s, p.id) * b.retailMarkup;
    revenue += sold * price * (1 - RETAIL_COST_SHARE);
    units += sold;
  }
  if (revenue > 0) {
    earn(s, Math.round(revenue), 'brandSales');
    // Satılan her ürün biraz reklamdır
    b.awareness = clamp(b.awareness + units * 0.000004, 0, 1);
    if (rng.chance(0.15)) log(s, 'money', `🛍️ ${b.name} bugün ${units} adet sattı, net ${formatTL(revenue)}.`);
  }
  b.awareness = clamp(b.awareness - 0.0015, 0.01, 1);
}

export function campaignEffect(s: GameState, budget: number): number {
  const scale = 2_000_000 * s.market.priceLevel;
  return (budget / (budget + scale)) * 0.3;
}
