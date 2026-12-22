import { STAGES_TOTAL_MINUTES, facilityByLevel, productById } from './data/catalog';
import { siteDefById } from './data/sites';
import { START_USD_TRY, formatTL, log, productMaterialCost, spend } from './helpers';
import { driftSites, managerPay, managersMonthEnd, siteMods } from './managers';
import type { Rng } from './rng';
import type { FactorySiteDef, GameState, Site, SiteDef } from './types';

/** Fason verilen işlerin sevkiyat kaynağı (haritada bir yer değildir) */
export const OUTSOURCE_SITE = 'fasoncu';
/** Fason vermek için gereken seviye ve dakika başı fason dikim bedeli (TL taban) */
export const OUTSOURCE_MIN_LEVEL = 5;
export const OUTSOURCE_RATE = 5.2;

/** Fasoncuya verilen işin birim maliyeti: kumaş senden, dikim fasoncudan */
export function outsourceUnitCost(s: GameState, productId: string): number {
  return productMaterialCost(s, productId) + STAGES_TOTAL_MINUTES(productById(productId)) * OUTSOURCE_RATE * s.market.priceLevel;
}

/** Fasoncunun işi teslim süresi (gün) */
export function outsourceDays(productId: string, qty: number): number {
  return 4 + Math.ceil((qty * STAGES_TOTAL_MINUTES(productById(productId))) / 120_000);
}

/** Şubenin gider endeksi: yurt dışı kura, yurt içi enflasyona bağlı */
export function siteCostIndex(s: GameState, def: SiteDef): number {
  return def.fx ? s.market.usdTry / START_USD_TRY : s.market.priceLevel;
}

export function siteSetupCost(s: GameState, def: SiteDef): number {
  return Math.round(def.setupCost * siteCostIndex(s, def));
}

/** Aylık sabit gider. Şube açıksa düzeni ve müdür maaşı da içindedir. */
export function siteMonthlyCost(s: GameState, def: SiteDef): number {
  const site = s.sites.find((x) => x.defId === def.id);
  const base = def.monthlyCost * siteCostIndex(s, def);
  if (!site) return Math.round(base);
  return Math.round(base * siteMods(s, site).monthly + (site.manager ? managerPay(s, def, site.manager) : 0));
}

/** Şube fabrikasında bir ürünün depoya teslim birim maliyeti */
export function siteUnitCost(s: GameState, def: FactorySiteDef, productId: string): number {
  const idx = siteCostIndex(s, def);
  const minutes = STAGES_TOTAL_MINUTES(productById(productId));
  const site = s.sites.find((x) => x.defId === def.id);
  const labor = site ? siteMods(s, site).labor : 1;
  return productMaterialCost(s, productId) * def.materialFactor + (minutes * def.laborRate * labor + def.freightPerUnit) * idx;
}

/** Şubenin bugünkü düzeni ve müdürüyle günlük çıktısı (seçili kapasite oranında) */
export function siteOutput(s: GameState, site: Site, def: FactorySiteDef, productId: string): number {
  if ((site.haltedUntil ?? 0) >= s.day) return 0;
  return Math.floor(siteDailyCapacity(def, productId) * site.rate * siteMods(s, site).output);
}

/** Tam kapasitede günlük adet */
export function siteDailyCapacity(def: FactorySiteDef, productId: string): number {
  return Math.floor(def.dailyMinutes / STAGES_TOTAL_MINUTES(productById(productId)));
}

/** Şube açılabilir mi? Açılamıyorsa sebebini döner. */
export function siteBlocker(s: GameState, def: SiteDef): string | undefined {
  if (s.sites.some((x) => x.defId === def.id)) return 'Burası zaten açık.';
  if (s.facilityLevel < def.minLevel) return `Önce ana atölye "${facilityByLevel(def.minLevel).name}" olmalı.`;
  if (def.kind === 'factory') {
    if (s.reputation < def.minReputation) return `Piyasa itibarı en az %${Math.round(def.minReputation * 100)} olmalı.`;
  } else {
    if (!s.brand) return 'Mağaza için önce kendi markanı kurmalısın.';
    if (s.brand.awareness < def.minBrand) return `Marka itibarı en az %${Math.round(def.minBrand * 100)} olmalı.`;
  }
  return undefined;
}

export function openSites<K extends SiteDef['kind']>(s: GameState, kind: K): { site: Site; def: Extract<SiteDef, { kind: K }> }[] {
  return s.sites
    .map((site) => ({ site, def: siteDefById(site.defId) }))
    .filter((x) => x.def.kind === kind) as { site: Site; def: Extract<SiteDef, { kind: K }> }[];
}

/** Yoldaki malın ürün bazında toplamı */
export function inTransit(s: GameState, productId?: string): number {
  return s.shipments.filter((x) => !productId || x.productId === productId).reduce((a, x) => a + x.qty, 0);
}

/** Günlük: varan sevkiyatlar depoya girer, şube fabrikaları üretir */
export function runSitesDay(s: GameState, rng: Rng): void {
  const arrived = s.shipments.filter((x) => x.arriveDay <= s.day);
  if (arrived.length > 0) {
    for (const sh of arrived) s.stock.good[sh.productId] = (s.stock.good[sh.productId] ?? 0) + sh.qty;
    s.shipments = s.shipments.filter((x) => x.arriveDay > s.day);
    for (const sh of arrived) {
      if (sh.from === OUTSOURCE_SITE) {
        log(s, 'good', `Fasoncudan mal geldi: ${sh.qty} adet ${productById(sh.productId).name} depoya girdi.`);
        continue;
      }
      const def = siteDefById(sh.from);
      // Uzak yoldan gelen mal haberdir; yan sokaktan gelen her gün yazılmaz
      if (def.kind === 'factory' && def.shipDays >= 10) {
        log(s, 'good', `${def.short} konteyneri gümrükten çıktı: ${sh.qty} adet ${productById(sh.productId).name} depoya girdi.`);
      }
    }
  }

  driftSites(s);
  for (const { site, def } of openSites(s, 'factory')) {
    if (!site.productId || site.rate <= 0) continue;
    const unitCost = siteUnitCost(s, def, site.productId);
    const target = siteOutput(s, site, def, site.productId);
    if (target <= 0) continue;
    const affordable = Math.floor(Math.max(0, s.cash) / unitCost);
    const units = Math.min(target, affordable);
    if (units <= 0) {
      if (s.day % 7 === 0) log(s, 'bad', `${def.short}: kasada para olmadığı için hat duruyor, ustalar çay içiyor.`);
      continue;
    }
    spend(s, Math.round(units * unitCost), 'siteProduction');
    const defects = Math.min(units, Math.round(units * def.defectRate * siteMods(s, site).defect * rng.range(0.6, 1.4)));
    const good = units - defects;
    s.stock.defect[site.productId] = (s.stock.defect[site.productId] ?? 0) + defects;
    s.stats.unitsProduced += good;
    if (def.shipDays <= 0) {
      s.stock.good[site.productId] = (s.stock.good[site.productId] ?? 0) + good;
    } else {
      const days = Math.max(1, Math.round(def.shipDays * (s.investments.includes('lojistik') ? 0.6 : 1)));
      s.shipments.push({ from: def.id, productId: site.productId, qty: good, arriveDay: s.day + days });
    }
  }
}

/** Ay sonu: şubelerin kira ve kadro giderleri */
export function sitesMonthEnd(s: GameState): void {
  let total = 0;
  for (const site of s.sites) total += siteMonthlyCost(s, siteDefById(site.defId));
  if (total > 0) {
    spend(s, total, 'sites');
    log(s, 'money', `Şubelerin aylık gideri (kira, kadro, müdürler): ${formatTL(total)}`);
  }
  managersMonthEnd(s);
}
