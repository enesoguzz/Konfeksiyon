import { DAYS_PER_MONTH, PRODUCTS } from './data/catalog';
import { ONLINE_CHANNEL, STORE_COST_SHARE } from './data/sites';
import { clamp, earn, formatTL, log, productMarketPrice, seasonFactor } from './helpers';
import { freeStock } from './orders';
import { siteMods } from './managers';
import type { Rng } from './rng';
import { siteCostIndex, openSites } from './sites';
import type { GameState, PriceTier } from './types';

export interface BrandChannel {
  id: string;
  name: string;
  /** Marka itibarı tam iken günlük talep (adet) */
  traffic: number;
  priceMul: number;
  prestige: number;
  /** Cirodan düşen pay */
  costShare: number;
}

/** Markanın satış kanalları: internet mağazası + haritada açılan mağazalar */
export function brandChannels(s: GameState): BrandChannel[] {
  if (!s.brand) return [];
  const today = s.day;
  const stores = openSites(s, 'store').map(({ site, def }) => ({
    id: def.id,
    name: def.short,
    // Müdür ve düzen mağazanın müşterisini de, markaya katkısını da değiştirir
    traffic: (site.haltedUntil ?? 0) >= today ? 0 : def.traffic * siteMods(s, site).output,
    // Yurt dışı mağazada fiyat dövizle; kur arttıkça TL karşılığı büyür
    priceMul: def.priceMul * (def.fx ? siteCostIndex(s, def) / s.market.priceLevel : 1),
    prestige: def.prestige * siteMods(s, site).prestige,
    costShare: STORE_COST_SHARE,
  }));
  return [{ id: 'online', name: 'İnternet mağazası', ...ONLINE_CHANNEL }, ...stores];
}

/** İtibar arttıkça etikete daha çok para verilir: toptan fiyatın 1,6 – 2,8 katı */
export function brandMarkup(awareness: number, investments: string[] = []): number {
  return 1.6 + 1.2 * awareness + (investments.includes('modelhane') ? 0.15 : 0) + (investments.includes('arge') ? 0.2 : 0);
}

/** Fiyat politikası: etiket fiyatı, talep ve markaya katkı çarpanları */
export const PRICE_TIERS: Record<PriceTier, { name: string; price: number; demand: number; prestige: number; note: string }> = {
  low: { name: 'Uygun', price: 0.85, demand: 1.35, prestige: 0.6, note: 'Çok satar, marka ucuzcuya çıkar.' },
  mid: { name: 'Orta', price: 1, demand: 1, prestige: 1, note: 'Dengeli.' },
  high: { name: 'Pahalı', price: 1.2, demand: 0.62, prestige: 1.6, note: 'Az satar, satılan her parça markayı parlatır.' },
};

/** Bir kanalın bugünkü beklenen talebi (adet, tüm ürünler) */
export function channelDemand(s: GameState, ch: BrandChannel): number {
  const a = s.brand?.awareness ?? 0;
  return ch.traffic * (0.12 + 0.88 * a) * s.market.sectorIndex;
}

/**
 * Markanın günlük perakende satışı. Depodaki sağlam ürünler kanallarda satılır.
 * Satılan her ürün markayı biraz daha tanıtır (lüks semtte daha çok);
 * satış olmazsa itibar yavaşça söner.
 */
export function brandDailySales(s: GameState, rng: Rng): void {
  const b = s.brand;
  if (!b) return;
  const tier = PRICE_TIERS[b.priceTier] ?? PRICE_TIERS.mid;
  b.retailMarkup = brandMarkup(b.awareness, s.investments) * tier.price;

  // Rafa konan ve siparişe ayrılmamış mal satılır
  const stocked = PRODUCTS.filter((p) => !b.offShelf[p.id] && freeStock(s, p.id) > 0);
  const weight = (p: (typeof PRODUCTS)[number]) => seasonFactor(p.id, s.day) * (s.market.productTrend[p.id] ?? 1);
  const totalWeight = stocked.reduce((a, p) => a + weight(p), 0);
  // Raf çeşitliliği: tek ürünle dükkân dolmaz
  const variety = Math.min(1, 0.4 + 0.15 * stocked.length);

  let revenue = 0;
  let units = 0;
  let gain = 0;
  if (totalWeight > 0) {
    for (const ch of brandChannels(s)) {
      const demand = channelDemand(s, ch) * variety * tier.demand * rng.range(0.7, 1.3);
      for (const p of stocked) {
        const have = freeStock(s, p.id);
        // Mevsimi geçmiş mal rafta bekler: talep mevsim çarpanıyla da küçülür
        const sold = Math.min(have, Math.floor(((demand * weight(p)) / totalWeight) * Math.min(1, weight(p) + 0.2)));
        if (sold <= 0) continue;
        s.stock.good[p.id] = (s.stock.good[p.id] ?? 0) - sold;
        revenue += sold * productMarketPrice(s, p.id) * b.retailMarkup * ch.priceMul * (1 - ch.costShare);
        units += sold;
        gain += sold * ch.prestige * tier.prestige;
      }
    }
  }

  const net = Math.round(revenue);
  if (net > 0) {
    earn(s, net, 'brandSales');
    b.unitsSold += units;
    b.revenue += net;
    if (rng.chance(0.12)) log(s, 'money', `${b.name} bugün ${units} adet sattı, kasaya net ${formatTL(net)} girdi.`);
  }
  b.recentRevenue = b.recentRevenue * (1 - 1 / DAYS_PER_MONTH) + net;
  // Satış itibarı büyütür, zaman eritir
  b.awareness = clamp(b.awareness + gain * 0.000012 * (1 - b.awareness) - (s.investments.includes('arge') ? 0.001 : 0.002) * b.awareness, 0.01, 1);
}

export function campaignEffect(s: GameState, budget: number): number {
  const scale = 2_000_000 * s.market.priceLevel;
  return (budget / (budget + scale)) * 0.3;
}
