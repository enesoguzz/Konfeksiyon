import { BASE_MIN_WAGE } from './data/catalog';
import { FIRST_NAMES, LAST_NAMES } from './data/names';
import { siteDefById } from './data/sites';
import { clamp, newId } from './helpers';
import type { Rng } from './rng';
import type { GameState, Manager, ManagerTrait, QualityTier, Site, SiteDef, SitePolicy, WageTier } from './types';
import { expectedWage } from './workers';

/**
 * Şube yönetimi: müdürler, şube düzeni (ücret / mesai / kalite) ve şablon.
 *
 * Ölçek kuralı: oyuncu şubeleri tek tek yönetmez. Bir düzen kurar (şablon),
 * her şubeye huyu belli bir müdür atar; gündelik işi müdür çözer.
 * Buradaki çarpanlar şube bazındadır; ileride bölge katmanı bunları toplayabilir.
 */

export type IssueStyle = 'cheap' | 'careful' | 'hard' | 'soft';

export interface TraitDef {
  name: string;
  /** Kısa tanım (arayüz) */
  note: string;
  output: number;
  /** İşçilik ve sabit gider çarpanı */
  cost: number;
  defect: number;
  /** Huzur hedefine eklenir */
  huzur: number;
  /** Mağazada: satışın markaya katkısı */
  prestige: number;
  /** Sana sormadan çözdüğü işlerde hangi yolu seçer */
  style: IssueStyle;
}

export const TRAITS: Record<ManagerTrait, TraitDef> = {
  hesapci: {
    name: 'Hesapçı', note: 'Gideri kısar, kaliteyi de kısar. Sorunu en ucuz yoldan kapatır.',
    output: 1, cost: 0.92, defect: 1.35, huzur: -0.05, prestige: 0.92, style: 'cheap',
  },
  titiz: {
    name: 'Titiz', note: 'Defo yarıya iner, iş biraz ağır yürür. Sorunu masrafına bakmadan düzeltir.',
    output: 0.94, cost: 1.02, defect: 0.5, huzur: 0, prestige: 1.15, style: 'careful',
  },
  siki: {
    name: 'Disiplinci', note: 'Kadroyu yorar: üretim artar, huzur düşer. Sorunda geri adım atmaz.',
    output: 1.14, cost: 1, defect: 1.1, huzur: -0.15, prestige: 1, style: 'hard',
  },
  babacan: {
    name: 'Babacan', note: 'Kadro onu sever, kasa pek sevmez. Sorunu gönül alarak çözer.',
    output: 1, cost: 1.06, defect: 1, huzur: 0.15, prestige: 1.05, style: 'soft',
  },
};

export const WAGE_TIERS: Record<WageTier, { name: string; labor: number; monthly: number; huzur: number }> = {
  low: { name: 'Asgari', labor: 0.9, monthly: 0.95, huzur: 0.45 },
  mid: { name: 'Piyasa', labor: 1, monthly: 1, huzur: 0.65 },
  high: { name: 'Yüksek', labor: 1.12, monthly: 1.08, huzur: 0.84 },
};

export const QUALITY_TIERS: Record<QualityTier, { name: string; output: number; defect: number; labor: number; prestige: number }> = {
  fast: { name: 'Hızlı', output: 1.08, defect: 1.6, labor: 1, prestige: 0.85 },
  normal: { name: 'Dengeli', output: 1, defect: 1, labor: 1, prestige: 1 },
  strict: { name: 'Sıkı kontrol', output: 0.93, defect: 0.5, labor: 1.03, prestige: 1.15 },
};

export const OVERTIME = { output: 1.2, labor: 1.08, huzur: -0.12 };
/** Müdürsüz şube: usta başı vekâleten idare eder */
export const NO_MANAGER = { output: 0.82, defect: 1.3 };
/** Sahaya inmek: süre, sonraki ziyarete kadar bekleme, etkisi */
export const VISIT = { days: 10, cooldown: 20, output: 1.15, huzur: 0.12 };

export const DEFAULT_POLICY: SitePolicy = { wage: 'mid', overtime: false, quality: 'normal' };

export function policyLabel(p: SitePolicy): string {
  return `ücret ${WAGE_TIERS[p.wage].name.toLowerCase()}, mesai ${p.overtime ? 'açık' : 'kapalı'}, kalite ${QUALITY_TIERS[p.quality].name.toLowerCase()}`;
}

/** Şubenin geçerli düzeni: kendi düzeni yoksa şablon */
export function sitePolicyOf(s: GameState, site: Site): SitePolicy {
  return site.policy ?? s.sitePolicy;
}

/**
 * Merter'deki atölyede kurduğun düzenin özeti: ustalara piyasanın neresinde
 * maaş veriyorsun, mesai açık mı, kadron ne kadar usta. Şablon buradan alınır.
 */
export function hqPolicy(s: GameState): SitePolicy {
  const n = Math.max(1, s.workers.length);
  const ratio = s.workers.reduce((a, w) => a + w.wage / expectedWage(s, w.skill), 0) / n;
  const skill = s.workers.reduce((a, w) => a + w.skill, 0) / n;
  const wage: WageTier = s.workers.length === 0 ? 'mid' : ratio < 0.97 ? 'low' : ratio > 1.08 ? 'high' : 'mid';
  const quality: QualityTier = s.workers.length === 0 ? 'normal' : skill >= 0.66 || s.investments.includes('kalite') ? 'strict' : skill < 0.45 ? 'fast' : 'normal';
  return { wage, overtime: s.overtime, quality };
}

export function visiting(s: GameState, site: Site): boolean {
  return !!s.visit && s.visit.siteId === site.defId && s.visit.untilDay >= s.day;
}

/** Yeni bir ziyarete çıkılabilir mi? Çıkılamıyorsa kaç gün kaldığını döner. */
export function visitWait(s: GameState): number {
  return s.visit ? Math.max(0, s.visit.untilDay + VISIT.cooldown - s.day) : 0;
}

export interface SiteMods {
  /** Fabrikada günlük adet, mağazada müşteri çarpanı */
  output: number;
  /** Dakika başı işçilik çarpanı */
  labor: number;
  defect: number;
  /** Aylık sabit gider çarpanı */
  monthly: number;
  /** Mağaza satışının markaya katkı çarpanı */
  prestige: number;
  /** Huzurun zamanla yaklaştığı değer */
  huzurTarget: number;
}

/** Şubenin müdürü, düzeni ve huzurundan doğan çarpanlar */
export function siteMods(s: GameState, site: Site): SiteMods {
  const p = sitePolicyOf(s, site);
  const w = WAGE_TIERS[p.wage];
  const q = QUALITY_TIERS[p.quality];
  const t = site.manager ? TRAITS[site.manager.trait] : undefined;
  const visit = visiting(s, site);
  const huzur = site.huzur;
  return {
    output:
      (0.8 + 0.3 * huzur) * q.output * (p.overtime ? OVERTIME.output : 1) *
      (site.manager ? t!.output * (0.95 + 0.1 * site.manager.skill) : NO_MANAGER.output) *
      (visit ? VISIT.output : 1),
    labor: w.labor * q.labor * (p.overtime ? OVERTIME.labor : 1) * (t?.cost ?? 1),
    defect: q.defect * (t?.defect ?? NO_MANAGER.defect) * (1.3 - 0.45 * huzur),
    monthly: w.monthly * (t?.cost ?? 1),
    prestige: q.prestige * (t?.prestige ?? 1),
    huzurTarget: clamp(w.huzur + (p.overtime ? OVERTIME.huzur : 0) + (t?.huzur ?? -0.05) + (visit ? VISIT.huzur : 0), 0.1, 0.98),
  };
}

/** Şubenin büyüklüğü: büyük tesisin müdürü de pahalıdır */
function sizeFactor(def: SiteDef): number {
  return clamp(def.monthlyCost / 400_000, 0.6, 4);
}

/** Müdürün aylık maliyeti */
export function managerPay(s: GameState, def: SiteDef, m: Manager): number {
  return Math.round((m.wageMul * BASE_MIN_WAGE * s.market.priceLevel * sizeFactor(def)) / 1000) * 1000;
}

const QUIPS: Record<ManagerTrait, string[]> = {
  hesapci: ['"Çay ocağının faturasını da ben keserim."', '"Yirmi yıl muhasebede çalıştım, ipliği metreyle sayarım."', '"Fazla ışık yanmasın yeter."'],
  titiz: ['"Benim elimden geçen mal iade gelmez."', '"Dikiş payına cetvelle bakarım."', '"Acele işe müşteri karışır."'],
  siki: ['"Benim hattımda kimse telefona bakmaz."', '"Hedef tutmadan paydos yok."', '"Makine susarsa ben konuşurum."'],
  babacan: ['"Kadro benim ailemdir."', '"Önce çay içelim, sonra konuşuruz."', '"Düğünü olana avans veririm, haberin olsun."'],
};

export function makeManager(s: GameState, rng: Rng): Manager {
  const trait = rng.pick(Object.keys(TRAITS) as ManagerTrait[]);
  const skill = Math.round(clamp(0.55 + rng.gaussian() * 0.18, 0.2, 0.95) * 100) / 100;
  return {
    id: newId(s, 'md'),
    name: `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`,
    trait,
    skill,
    wageMul: Math.round((2.5 + 6 * skill + rng.range(-0.4, 0.6)) * 10) / 10,
    hiredDay: s.day,
    quip: rng.pick(QUIPS[trait]),
  };
}

export const MANAGER_POOL_SIZE = 3;

export function refreshManagerPool(s: GameState, rng: Rng): void {
  s.managerPool = Array.from({ length: MANAGER_POOL_SIZE }, () => makeManager(s, rng));
}

export function siteNote(s: GameState, site: Site, text: string): void {
  site.notes.unshift({ day: s.day, text });
  if (site.notes.length > 4) site.notes.length = 4;
}

/** Günlük: huzur hedefe doğru kayar; biten ziyaret kapanır */
export function driftSites(s: GameState): void {
  for (const site of s.sites) {
    const target = siteMods(s, site).huzurTarget;
    site.huzur = clamp(site.huzur + (target - site.huzur) * 0.04, 0, 1);
  }
}

/** Ay sonu: müdür tecrübe kazanır */
export function managersMonthEnd(s: GameState): void {
  for (const site of s.sites) {
    if (site.manager) site.manager.skill = Math.min(0.95, Math.round((site.manager.skill + 0.006) * 1000) / 1000);
  }
}

/** Oyuncunun bakması gereken şubeler: müdürsüz, duran ya da huzuru bozuk */
export function siteAttention(s: GameState, site: Site): string | undefined {
  if (!site.manager) return 'Müdür yok';
  if ((site.haltedUntil ?? 0) >= s.day) return 'Duruyor';
  if (site.huzur < 0.4) return 'Huzursuz';
  return undefined;
}

export const siteDefOf = (site: Site): SiteDef => siteDefById(site.defId);
