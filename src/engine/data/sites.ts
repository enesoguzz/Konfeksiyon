import type { FactorySiteDef, SiteDef, StoreSiteDef } from '../types';

/**
 * Harita: Merter'deki ana atölyenin dışında açılabilen yerler.
 * Fabrikalar kendi kadrosuyla çalışır, ürettiği mal sevkiyatla ana depoya gelir.
 * Mağazalar markanın ürünlerini depodan perakende satar.
 * Bedeller 2026 sonu için kabaca TL taban değerleridir (enflasyon / kurla büyür).
 */
export const SITES: SiteDef[] = [
  {
    id: 'gungoren', kind: 'factory', region: 'istanbul', name: 'Güngören Giyimkent', short: 'Giyimkent',
    description: 'Giyimkent\'te bir blok katı. Usta başı Merter\'den tanıdık, yemekhane ortak, yük asansörü hep dolu.',
    setupCost: 2_400_000, monthlyCost: 380_000, fx: false, minLevel: 2, minReputation: 0.35,
    dailyMinutes: 9_000, laborRate: 4.2, materialFactor: 1, freightPerUnit: 0, shipDays: 0, defectRate: 0.03,
    products: ['tisort', 'sweat', 'gomlek', 'kot'],
  },
  {
    id: 'denizli', kind: 'factory', region: 'turkiye', name: 'Denizli Havlu Fabrikası', short: 'Denizli',
    description: 'OSB\'de dokumasıyla konfeksiyonuyla bir havlu fabrikası. Buldan\'dan ustalar, horozlu tabela ve bitmeyen bornoz siparişleri.',
    setupCost: 8_500_000, monthlyCost: 620_000, fx: false, minLevel: 3, minReputation: 0.42,
    dailyMinutes: 14_000, laborRate: 3.4, materialFactor: 0.92, freightPerUnit: 3, shipDays: 2, defectRate: 0.02,
    products: ['havlu', 'bornoz'],
  },
  {
    id: 'misir', kind: 'factory', region: 'dunya', name: 'Mısır – Port Said Serbest Bölgesi', short: 'Mısır',
    description: 'Serbest bölgede büyük bir hangar. İşçilik ucuz, pamuk yanı başında; ABD\'ye gümrüksüz mal için Türk firmalarının gözdesi.',
    setupCost: 26_000_000, monthlyCost: 1_300_000, fx: true, minLevel: 3, minReputation: 0.5,
    dailyMinutes: 36_000, laborRate: 2.4, materialFactor: 0.92, freightPerUnit: 10, shipDays: 12, defectRate: 0.04,
    products: ['tisort', 'sweat', 'gomlek', 'kot', 'esofman'],
  },
  {
    id: 'banglades', kind: 'factory', region: 'dunya', name: 'Bangladeş – Gazipur', short: 'Bangladeş',
    description: 'Dakka\'nın kuzeyinde binlerce makinelik dev tesis. Maliyet dünyada en düşük, ama mal bir ayda geliyor ve kalite kontrol şart.',
    setupCost: 55_000_000, monthlyCost: 2_200_000, fx: true, minLevel: 4, minReputation: 0.55,
    dailyMinutes: 80_000, laborRate: 1.7, materialFactor: 0.86, freightPerUnit: 16, shipDays: 30, defectRate: 0.06,
    products: ['tisort', 'sweat', 'gomlek', 'kot', 'esofman'],
  },
  {
    id: 'bakirkoy', kind: 'store', region: 'istanbul', name: 'Bakırköy Çarşı Mağazası', short: 'Bakırköy',
    description: 'İstanbul Caddesi\'nde iki vitrinli bir dükkân. Yaya trafiği bol, müşteri pazarlıkçı.',
    setupCost: 550_000, monthlyCost: 95_000, fx: false, minLevel: 2, minBrand: 0,
    traffic: 110, priceMul: 1, prestige: 1,
  },
  {
    id: 'bagdat', kind: 'store', region: 'istanbul', name: 'Bağdat Caddesi Mağazası', short: 'Bağdat Cd.',
    description: 'Caddede çınarların altında bir köşe. Vitrin burada tabeladan çok iş yapar.',
    setupCost: 2_000_000, monthlyCost: 300_000, fx: false, minLevel: 2, minBrand: 0.12,
    traffic: 170, priceMul: 1.2, prestige: 1.6,
  },
  {
    id: 'nisantasi', kind: 'store', region: 'istanbul', name: 'Nişantaşı – Abdi İpekçi', short: 'Nişantaşı',
    description: 'Komşuların hepsi yabancı marka. Kira dudak uçuklatır ama burada görünen marka "marka" olur.',
    setupCost: 3_400_000, monthlyCost: 520_000, fx: false, minLevel: 2, minBrand: 0.25,
    traffic: 130, priceMul: 1.5, prestige: 2.6,
  },
  {
    id: 'istinye', kind: 'store', region: 'istanbul', name: 'İstinye AVM Mağazası', short: 'İstinye',
    description: 'Büyük AVM\'de zemin kat. Hafta sonu kasada kuyruk, ay sonunda ortak gider faturası.',
    setupCost: 4_800_000, monthlyCost: 700_000, fx: false, minLevel: 3, minBrand: 0.35,
    traffic: 320, priceMul: 1.3, prestige: 2,
  },
  {
    id: 'berlin', kind: 'store', region: 'dunya', name: 'Berlin – Kurfürstendamm', short: 'Berlin',
    description: 'Markanın yurt dışındaki ilk vitrini. Satış euro ile, kira da öyle.',
    setupCost: 14_000_000, monthlyCost: 1_500_000, fx: true, minLevel: 4, minBrand: 0.5,
    traffic: 260, priceMul: 2.1, prestige: 3,
  },
];

export const siteDefById = (id: string): SiteDef => {
  const d = SITES.find((x) => x.id === id);
  if (!d) throw new Error(`Bilinmeyen şube: ${id}`);
  return d;
};

export const FACTORY_SITES = SITES.filter((d): d is FactorySiteDef => d.kind === 'factory');
export const STORE_SITES = SITES.filter((d): d is StoreSiteDef => d.kind === 'store');

/** Markanın internet satış kanalı: marka kurulunca kendiliğinden açılır */
export const ONLINE_CHANNEL = { traffic: 60, priceMul: 1, prestige: 0.8, costShare: 0.32 };
/** Mağaza satışından düşen pay: personel primi, kart komisyonu, iade */
export const STORE_COST_SHARE = 0.15;
/** Marka kurma bedeli (tescil, logo, etiket, internet mağazası) */
export const BRAND_LAUNCH_COST = 350_000;
export const BRAND_MIN_LEVEL = 2;
