import { productById } from './data/catalog';
import { siteDefById } from './data/sites';
import { clamp, formatTLShort, spend } from './helpers';
import { TRAITS, siteMods, siteNote, sitePolicyOf, type IssueStyle, type SiteMods } from './managers';
import type { Rng } from './rng';
import { siteCostIndex } from './sites';
import type { GameState, PendingEvent, Site, SiteDef, WageTier } from './types';
import { newId } from './helpers';

/**
 * Şube sorunları: "sadece sorun önüne gelir".
 *
 * Her şubede ara sıra bir sorun çıkar. Müdür becerisine göre çoğunu kendi
 * huyuna uygun yoldan çözer ve şubenin defterine not düşer. Çözemediği (ya da
 * müdürsüz şubede çıkan) sorun oyuncuya seçimli olay olarak gelir.
 *
 * Ölçek kuralı: oyuncuya gelen sorun sayısı şube sayısıyla büyümez.
 * Aynı anda en fazla bir şube sorunu bekler ve iki sorun arasında en az
 * ASK_GAP gün geçer; fazlası müdürlerde (ya da usta başında) kalır.
 */

export const ASK_GAP = 3;
/** Şube başına günlük sorun olasılığının tabanı */
export const ISSUE_RATE = 0.028;

interface IssueChoice {
  id: string;
  label: (s: GameState, site: Site, def: SiteDef) => string;
  /** Hangi huydaki müdür bu yolu seçer */
  styles: IssueStyle[];
  apply: (s: GameState, rng: Rng, site: Site, def: SiteDef) => string;
}

export interface SiteIssueDef {
  id: string;
  /** 1: gündelik, 2: ciddi, 3: yalnızca patron karar verir */
  severity: 1 | 2 | 3;
  weight: (s: GameState, site: Site, def: SiteDef, mods: SiteMods) => number;
  build: (s: GameState, site: Site, def: SiteDef) => { title: string; text: string };
  choices: IssueChoice[];
}

/** Şubenin bir aylık taban gideri: sorunların bedeli şubenin büyüklüğüyle ölçeklenir */
const month = (s: GameState, def: SiteDef) => def.monthlyCost * siteCostIndex(s, def);
const cost = (s: GameState, def: SiteDef, share: number) => Math.round((month(s, def) * share) / 1000) * 1000;
const pay = (s: GameState, def: SiteDef, share: number): string => {
  const c = cost(s, def, share);
  spend(s, c, 'sites');
  return formatTLShort(c);
};
const place = (def: SiteDef) => (def.kind === 'factory' ? 'fabrikasında' : 'mağazasında');
const boss = (site: Site) => (site.manager ? `Müdür ${site.manager.name}` : 'Vekâlet eden usta başı');
const halt = (s: GameState, site: Site, days: number) => {
  site.haltedUntil = Math.max(site.haltedUntil ?? 0, s.day + days);
};
const calm = (site: Site, d: number) => {
  site.huzur = clamp(site.huzur + d, 0, 1);
};
const UP: Record<WageTier, WageTier> = { low: 'mid', mid: 'high', high: 'high' };

export const SITE_ISSUES: SiteIssueDef[] = [
  {
    id: 'site_zam',
    severity: 2,
    weight: (_s, site) => Math.max(0, 0.62 - site.huzur) * 6,
    build: (_s, site, def) => ({
      title: `${def.short}: kadro zam istiyor`,
      text: `${def.short} ${place(def)} çay molası uzadıkça uzadı. Kadro "bu parayla ay sonu gelmiyor" diyor. ${boss(site)} topu sana attı.`,
    }),
    choices: [
      {
        id: 'zam',
        label: (s, site) => (sitePolicyOf(s, site).wage === 'high' ? 'Ek zam yap' : 'Bu şubede ücreti bir kademe yükselt'),
        styles: ['soft'],
        apply: (s, _rng, site, def) => {
          const p = sitePolicyOf(s, site);
          calm(site, 0.2);
          if (p.wage === 'high') return `Ek zam yapıldı (${pay(s, def, 0.4)}). Kadro işinin başına döndü.`;
          site.policy = { ...p, wage: UP[p.wage] };
          return `${def.short} artık kendi ücret düzeninde çalışıyor, işçilik biraz pahalandı. Kadro işinin başına döndü.`;
        },
      },
      {
        id: 'prim',
        label: (s, _site, def) => `Bir defalık prim dağıt (${formatTLShort(cost(s, def, 0.3))})`,
        styles: ['careful'],
        apply: (s, _rng, site, def) => {
          calm(site, 0.12);
          return `Prim dağıtıldı (${pay(s, def, 0.3)}). Şimdilik sesler kesildi; düzen aynı kaldıkça konu yine açılır.`;
        },
      },
      {
        id: 'diren',
        label: () => 'Zam yok, işine gelen çalışır',
        styles: ['hard', 'cheap'],
        apply: (s, rng, site, def) => {
          if (rng.chance(0.45)) {
            const days = rng.int(3, 6);
            halt(s, site, days);
            calm(site, -0.08);
            return `Kadro iş bıraktı. ${def.short} ${days} gün kapalı kalacak.`;
          }
          calm(site, -0.05);
          return 'Homurdana homurdana işe döndüler. Bu sefer geçti.';
        },
      },
    ],
  },
  {
    id: 'site_kalite',
    severity: 2,
    weight: (_s, site, def, mods) => (def.kind === 'factory' && site.productId && site.rate > 0 ? 0.25 + Math.max(0, mods.defect - 0.8) * 1.5 : 0),
    build: (_s, site, def) => ({
      title: `${def.short}: parti kaliteden döndü`,
      text: `${def.short} hattından çıkan ${site.productId ? productById(site.productId).name.toLowerCase() : 'mal'} partisinde dikiş kaçıkları var. Kalite kontrol koliyi açtı, yüzünü buruşturdu.`,
    }),
    choices: [
      {
        id: 'ayikla',
        label: (s, _site, def) => `Partiyi elden geçir (${formatTLShort(cost(s, def, 0.25))})`,
        styles: ['careful', 'soft'],
        apply: (s, _rng, _site, def) => `Parti tek tek elden geçti (${pay(s, def, 0.25)}). Mal temiz çıktı.`,
      },
      {
        id: 'gonder',
        label: () => 'Böyle gitsin, kimse fark etmez',
        styles: ['cheap', 'hard'],
        apply: (s) => {
          s.reputation = clamp(s.reputation - 0.02, 0, 1);
          if (s.brand) s.brand.awareness = clamp(s.brand.awareness * 0.97, 0.01, 1);
          return 'Mal öyle gitti. Fark ettiler; piyasada adın biraz yıprandı.';
        },
      },
      {
        id: 'siki',
        label: () => 'Bu şubede sıkı kontrole geç',
        styles: [],
        apply: (s, _rng, site, def) => {
          site.policy = { ...sitePolicyOf(s, site), quality: 'strict' };
          return `${def.short} artık sıkı kontrolle çalışıyor: defo azalır, iş biraz ağırlaşır. Bu parti de ayıklandı (${pay(s, def, 0.1)}).`;
        },
      },
    ],
  },
  {
    id: 'site_denetim',
    severity: 2,
    weight: (s, site) => {
      const p = sitePolicyOf(s, site);
      return 0.3 + (p.wage === 'low' ? 0.5 : 0) + (p.overtime ? 0.4 : 0) + (site.manager?.trait === 'hesapci' ? 0.3 : 0);
    },
    build: (_s, _site, def) => ({
      title: `${def.short}: denetim geldi`,
      text: `${def.short} ${place(def)} müfettiş dosyaları istedi: mesai çizelgesi, yangın tüpleri, sigorta girişleri. Birkaç eksik var.`,
    }),
    choices: [
      {
        id: 'duzelt',
        label: (s, _site, def) => `Eksikleri gider (${formatTLShort(cost(s, def, 0.45))})`,
        styles: ['careful', 'soft'],
        apply: (s, _rng, site, def) => {
          calm(site, 0.06);
          return `Eksikler giderildi (${pay(s, def, 0.45)}). Dosya temiz kapandı, kadro da memnun.`;
        },
      },
      {
        id: 'ceza',
        label: (s, _site, def) => `Cezayı öde, geç (${formatTLShort(cost(s, def, 0.25))})`,
        styles: ['hard'],
        apply: (s, _rng, _site, def) => `Ceza ödendi (${pay(s, def, 0.25)}). Eksikler yerinde duruyor.`,
      },
      {
        id: 'idare',
        label: () => 'Müfettişi çayla idare et',
        styles: ['cheap'],
        apply: (s, rng, site, def) => {
          if (rng.chance(0.55)) return `Çaylar içildi, dosya kapandı (${pay(s, def, 0.04)}).`;
          halt(s, site, 2);
          return `Müfettiş çayı içti, tutanağı da tuttu: ${pay(s, def, 0.8)} ceza ve iki gün mühür.`;
        },
      },
    ],
  },
  {
    id: 'site_mudur_teklif',
    severity: 3,
    weight: (s, site) => (site.manager && s.day - site.manager.hiredDay >= 120 ? 0.35 + site.manager.skill * 0.4 : 0),
    build: (_s, site, def) => ({
      title: `${def.short}: müdüre teklif gelmiş`,
      text: `${site.manager!.name} kapını çaldı. Rakip firma daha yüksek maaşla istemiş. "Seni yarı yolda bırakmam ama çoluk çocuk var" diyor.`,
    }),
    choices: [
      {
        id: 'zam',
        label: () => 'Maaşını dörtte bir artır',
        styles: [],
        apply: (_s, _rng, site) => {
          const m = site.manager;
          if (!m) return 'Müdür çoktan gitmiş.';
          m.wageMul = Math.round(m.wageMul * 12.5) / 10;
          return `${m.name} kaldı. Maaşı arttı, keyfi de.`;
        },
      },
      {
        id: 'ikna',
        label: () => 'Zam yok, gönlünü al',
        styles: [],
        apply: (s, rng, site, def) => {
          const m = site.manager;
          if (!m) return 'Müdür çoktan gitmiş.';
          if (rng.chance(0.3 + 0.4 * site.huzur + (m.trait === 'babacan' ? 0.15 : 0))) return `${m.name} "burası benim evim" dedi, kaldı.`;
          site.manager = undefined;
          siteNote(s, site, `${m.name} rakibe geçti.`);
          return `${m.name} helalleşip gitti. ${def.short} müdürsüz kaldı; haritadan yenisini ata.`;
        },
      },
      {
        id: 'gitsin',
        label: () => 'Yolu açık olsun',
        styles: [],
        apply: (s, _rng, site, def) => {
          const m = site.manager;
          if (!m) return 'Müdür çoktan gitmiş.';
          site.manager = undefined;
          siteNote(s, site, `${m.name} rakibe geçti.`);
          return `${m.name} gitti. ${def.short} müdürsüz kaldı; haritadan yenisini ata.`;
        },
      },
    ],
  },
  {
    id: 'site_gumruk',
    severity: 2,
    weight: (s, _site, def) => (def.kind === 'factory' && def.shipDays >= 10 && s.shipments.some((x) => x.from === def.id) ? 0.5 : 0),
    build: (_s, _site, def) => ({
      title: `${def.short}: konteyner gümrükte takıldı`,
      text: `${def.short} malı limanda bekliyor. Müşavir "evrakta bir harf eksik" diyor, ardiye sayacı da çalışıyor.`,
    }),
    choices: [
      {
        id: 'ode',
        label: (s, _site, def) => `Müşaviri ve ardiyeyi öde (${formatTLShort(cost(s, def, 0.2))})`,
        styles: ['careful', 'soft', 'hard'],
        apply: (s, _rng, _site, def) => `Evrak düzeldi, konteyner yola çıktı (${pay(s, def, 0.2)}).`,
      },
      {
        id: 'bekle',
        label: () => 'Bekle, kendi çözülür',
        styles: ['cheap'],
        apply: (s, rng, _site, def) => {
          const days = rng.int(6, 12);
          for (const sh of s.shipments) if (sh.from === def.id) sh.arriveDay += days;
          return `Çözüldü ama ${days} gün sonra. Yoldaki bütün ${def.short} malı o kadar gecikecek.`;
        },
      },
    ],
  },
  {
    id: 'site_ariza',
    severity: 1,
    weight: (_s, site, def) => (def.kind === 'factory' && site.rate > 0 ? 0.5 : 0),
    build: (_s, _site, def) => ({
      title: `${def.short}: kompresör arızası`,
      text: `${def.short} fabrikasında kompresör yattı, hava gelmeyince hattın yarısı durdu.`,
    }),
    choices: [
      {
        id: 'yenisi',
        label: (s, _site, def) => `Yenisini al (${formatTLShort(cost(s, def, 0.4))})`,
        styles: ['careful', 'hard'],
        apply: (s, _rng, _site, def) => `Yeni kompresör öğleden sonra takıldı (${pay(s, def, 0.4)}). Hat durmadı.`,
      },
      {
        id: 'tamir',
        label: (s, _site, def) => `Sanayide tamir ettir (${formatTLShort(cost(s, def, 0.1))}, 2 gün duruş)`,
        styles: ['cheap', 'soft'],
        apply: (s, _rng, site, def) => {
          halt(s, site, 2);
          return `Kompresör sanayiye gitti (${pay(s, def, 0.1)}). Hat iki gün durdu.`;
        },
      },
    ],
  },
  {
    id: 'site_vitrin',
    severity: 1,
    weight: (s, _site, def) => (def.kind === 'store' && s.brand ? 0.5 : 0),
    build: (_s, _site, def) => ({
      title: `${def.short}: vitrin eskidi`,
      text: `${def.short} mağazasının vitrini geçen sezondan kalma. Karşı dükkân yenisini yaptırdı, gözler oraya kayıyor.`,
    }),
    choices: [
      {
        id: 'yap',
        label: (s, _site, def) => `Vitrini yenile (${formatTLShort(cost(s, def, 0.3))})`,
        styles: ['careful', 'soft', 'hard'],
        apply: (s, _rng, _site, def) => {
          if (s.brand) s.brand.awareness = clamp(s.brand.awareness + 0.012 * (1 - s.brand.awareness), 0.01, 1);
          return `Vitrin yenilendi (${pay(s, def, 0.3)}). Önünde duranlar arttı.`;
        },
      },
      {
        id: 'gec',
        label: () => 'Bu sezon böyle idare etsin',
        styles: ['cheap'],
        apply: (s) => {
          if (s.brand) s.brand.awareness = clamp(s.brand.awareness * 0.99, 0.01, 1);
          return 'Vitrin olduğu gibi kaldı. Masraf çıkmadı, ilgi de biraz azaldı.';
        },
      },
    ],
  },
  {
    id: 'site_sayim',
    severity: 1,
    weight: (s, site, def) => (def.kind === 'store' ? 0.35 + (sitePolicyOf(s, site).wage === 'low' ? 0.4 : 0) : 0),
    build: (_s, _site, def) => ({
      title: `${def.short}: sayımda açık çıktı`,
      text: `${def.short} mağazasında ay sonu sayımı tutmadı. Raftaki mal kasadaki fişten az.`,
    }),
    choices: [
      {
        id: 'kamera',
        label: (s, _site, def) => `Kamera ve alarm taktır (${formatTLShort(cost(s, def, 0.2))})`,
        styles: ['careful', 'hard'],
        apply: (s, _rng, site, def) => {
          calm(site, -0.04);
          return `Kamera takıldı (${pay(s, def, 0.2)}). Açık kapandı, kadro biraz alındı.`;
        },
      },
      {
        id: 'gecistir',
        label: () => 'Zarar yaz, üstünde durma',
        styles: ['cheap', 'soft'],
        apply: (s, _rng, _site, def) => `Açık zarar yazıldı (${pay(s, def, 0.08)}).`,
      },
    ],
  },
];

export const siteIssueById = (id: string) => SITE_ISSUES.find((x) => x.id === id);
export const isSiteIssue = (eventId: string) => eventId.startsWith('site_');

/** Müdürün bu sorunu sana getirmeden çözme olasılığı */
export function handleChance(skill: number, severity: number): number {
  if (severity >= 3) return 0;
  return clamp(0.3 + 0.65 * skill - 0.15 * (severity - 1), 0.1, 0.95);
}

/** Günlük: şubelerde sorun çıkar; çoğunu müdür çözer, çözemediği oyuncuya gelir */
export function rollSiteIssues(s: GameState, rng: Rng): void {
  for (const site of s.sites) {
    if ((site.haltedUntil ?? 0) >= s.day) continue;
    const p = ISSUE_RATE * (1.35 - site.huzur) * (site.manager ? 1 : 1.5);
    if (!rng.chance(p)) continue;
    const def = siteDefById(site.defId);
    const mods = siteMods(s, site);
    const issue = rng.weighted(SITE_ISSUES.map((x) => ({ item: x, weight: x.weight(s, site, def, mods) })).filter((x) => x.weight > 0));
    if (!issue) continue;

    const m = site.manager;
    const handled = !!m && rng.chance(handleChance(m.skill, issue.severity));
    const canAsk = s.pendingEvents.length < 2 && !s.pendingEvents.some((e) => isSiteIssue(e.eventId)) && s.day - s.siteIssueDay >= ASK_GAP;
    const built = issue.build(s, site, def);

    if (!handled && canAsk) {
      const ev: PendingEvent = {
        instanceId: newId(s, 'ev'),
        eventId: issue.id,
        title: built.title,
        text: built.text,
        choices: issue.choices.map((c) => ({ id: c.id, label: c.label(s, site, def) })),
        ctx: { siteId: def.id },
        day: s.day,
      };
      s.pendingEvents.push(ev);
      s.siteIssueDay = s.day;
      continue;
    }
    // Patronluk iş sırada bekleyemez; o gün sorulamadıysa konu açılmaz
    if (issue.severity >= 3) continue;
    // Müdür (yoksa usta başı, en ucuz yoldan) kendi bildiği gibi çözer
    const style: IssueStyle = m ? TRAITS[m.trait].style : 'cheap';
    const choice = issue.choices.find((c) => c.styles.includes(style)) ?? issue.choices[0];
    const result = choice.apply(s, rng, site, def);
    const who = m ? m.name.split(' ')[0] : 'Usta başı';
    siteNote(s, site, `${built.title.split(': ')[1]}. ${who} halletti: ${result}`);
  }
}

export function resolveSiteIssue(s: GameState, rng: Rng, pending: PendingEvent, choiceId: string): { ok: boolean; message: string; label: string } {
  const issue = siteIssueById(pending.eventId);
  const choice = issue?.choices.find((c) => c.id === choiceId);
  if (!issue || !choice) return { ok: false, message: 'Geçersiz seçim.', label: '' };
  const site = s.sites.find((x) => x.defId === pending.ctx.siteId);
  const label = pending.choices.find((c) => c.id === choiceId)?.label ?? '';
  if (!site) return { ok: true, message: 'Şube kapandı, konu da kapandı.', label };
  const message = choice.apply(s, rng, site, siteDefById(site.defId));
  siteNote(s, site, `${pending.title.split(': ')[1]}. Sen karar verdin: ${message}`);
  return { ok: true, message, label };
}
