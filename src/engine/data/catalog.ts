import type {
  FacilityLevelDef,
  MachineDef,
  MaterialDef,
  ProductDef,
  StageId,
} from '../types';

/**
 * Oyun kataloğu. Fiyatlar 2026 sonu Türkiye için kabaca gerçekçi TL taban
 * değerleridir; oyun içinde kur, enflasyon ve olaylarla oynar.
 * Dengeleme (balance) için tek bakılacak yer burasıdır.
 */

export const MATERIALS: MaterialDef[] = [
  { id: 'penye', name: 'Penye (Süprem) Kumaş', unit: 'metre', basePrice: 120, usdExposure: 0.6, kind: 'fabric' },
  { id: 'ucIplik', name: 'Üç İplik Kumaş', unit: 'metre', basePrice: 190, usdExposure: 0.6, kind: 'fabric' },
  { id: 'poplin', name: 'Poplin Gömleklik', unit: 'metre', basePrice: 150, usdExposure: 0.6, kind: 'fabric' },
  { id: 'denim', name: 'Denim', unit: 'metre', basePrice: 230, usdExposure: 0.7, kind: 'fabric' },
  { id: 'kase', name: 'Kaşe Kumaş', unit: 'metre', basePrice: 390, usdExposure: 0.7, kind: 'fabric' },
  { id: 'havluluk', name: 'Havlu Dokuma (bukle)', unit: 'kg', basePrice: 260, usdExposure: 0.6, kind: 'fabric', siteOnly: true },
  { id: 'iplik', name: 'Dikiş İpliği (bobin)', unit: 'adet', basePrice: 65, usdExposure: 0.5, kind: 'trim' },
  { id: 'fermuar', name: 'Fermuar', unit: 'adet', basePrice: 14, usdExposure: 0.4, kind: 'trim' },
  { id: 'dugme', name: 'Düğme (takım)', unit: 'adet', basePrice: 9, usdExposure: 0.4, kind: 'trim' },
  { id: 'etiket', name: 'Etiket', unit: 'adet', basePrice: 3, usdExposure: 0.2, kind: 'trim' },
  { id: 'ambalaj', name: 'Poşet + Koli Payı', unit: 'adet', basePrice: 5, usdExposure: 0.3, kind: 'trim' },
];

export const PRODUCTS: ProductDef[] = [
  {
    id: 'tisort', name: 'Basic Tişört', emoji: '👕', minLevel: 1, basePrice: 330,
    bom: [
      { materialId: 'penye', qty: 1.2 },
      { materialId: 'iplik', qty: 0.05 },
      { materialId: 'etiket', qty: 1 },
      { materialId: 'ambalaj', qty: 1 },
    ],
    minutes: { cutting: 1.2, sewing: 5, finishing: 1.8 },
    season: { summer: 1.3, winter: 0.7 },
  },
  {
    id: 'sweat', name: 'Oversize Sweatshirt', emoji: '🧥', minLevel: 1, basePrice: 650,
    bom: [
      { materialId: 'ucIplik', qty: 1.6 },
      { materialId: 'iplik', qty: 0.08 },
      { materialId: 'etiket', qty: 1 },
      { materialId: 'ambalaj', qty: 1 },
    ],
    minutes: { cutting: 1.8, sewing: 9, finishing: 2.4 },
    season: { summer: 0.6, winter: 1.4 },
  },
  {
    id: 'gomlek', name: 'Klasik Gömlek', emoji: '👔', minLevel: 2, basePrice: 790,
    bom: [
      { materialId: 'poplin', qty: 1.8 },
      { materialId: 'dugme', qty: 1 },
      { materialId: 'iplik', qty: 0.07 },
      { materialId: 'etiket', qty: 1 },
      { materialId: 'ambalaj', qty: 1 },
    ],
    minutes: { cutting: 2.4, sewing: 13, finishing: 3.5 },
    season: { summer: 1.0, winter: 1.0 },
  },
  {
    id: 'kot', name: 'Kot Pantolon', emoji: '👖', minLevel: 2, basePrice: 960,
    bom: [
      { materialId: 'denim', qty: 1.4 },
      { materialId: 'fermuar', qty: 1 },
      { materialId: 'dugme', qty: 1 },
      { materialId: 'iplik', qty: 0.1 },
      { materialId: 'etiket', qty: 1 },
      { materialId: 'ambalaj', qty: 1 },
    ],
    minutes: { cutting: 2.4, sewing: 15, finishing: 4.5 },
    season: { summer: 0.9, winter: 1.1 },
  },
  {
    id: 'esofman', name: 'Eşofman Takımı', emoji: '🏃', minLevel: 3, basePrice: 1220,
    bom: [
      { materialId: 'ucIplik', qty: 2.6 },
      { materialId: 'fermuar', qty: 1 },
      { materialId: 'iplik', qty: 0.12 },
      { materialId: 'etiket', qty: 2 },
      { materialId: 'ambalaj', qty: 1 },
    ],
    minutes: { cutting: 3.5, sewing: 18, finishing: 3.5 },
    season: { summer: 0.8, winter: 1.2 },
  },
  {
    id: 'kaban', name: 'Yün Kaban', emoji: '🧥', minLevel: 4, basePrice: 2950,
    bom: [
      { materialId: 'kase', qty: 2.2 },
      { materialId: 'dugme', qty: 1 },
      { materialId: 'iplik', qty: 0.15 },
      { materialId: 'etiket', qty: 2 },
      { materialId: 'ambalaj', qty: 1 },
    ],
    minutes: { cutting: 5, sewing: 34, finishing: 7 },
    season: { summer: 0.3, winter: 1.7 },
  },
  // Ev tekstili: ana atölyede dikilmez, haritadaki Denizli fabrikasında üretilir (minLevel 9 = atölyeye kapalı)
  {
    id: 'havlu', name: 'Banyo Havlusu', emoji: '', minLevel: 9, basePrice: 310, category: 'home',
    bom: [
      { materialId: 'havluluk', qty: 0.55 },
      { materialId: 'iplik', qty: 0.02 },
      { materialId: 'etiket', qty: 1 },
      { materialId: 'ambalaj', qty: 1 },
    ],
    minutes: { cutting: 0.6, sewing: 2.2, finishing: 1.2 },
    season: { summer: 1.2, winter: 0.9 },
  },
  {
    id: 'bornoz', name: 'Bornoz', emoji: '', minLevel: 9, basePrice: 1150, category: 'home',
    bom: [
      { materialId: 'havluluk', qty: 1.6 },
      { materialId: 'iplik', qty: 0.08 },
      { materialId: 'etiket', qty: 1 },
      { materialId: 'ambalaj', qty: 1 },
    ],
    minutes: { cutting: 2.5, sewing: 11, finishing: 3 },
    season: { summer: 0.8, winter: 1.3 },
  },
];

export const MACHINES: MachineDef[] = [
  { id: 'kesimMasasi', name: 'Kesim Masası + Dik Bıçak', stage: 'cutting', price: 45_000, seats: 1, speed: 1, minLevel: 1 },
  { id: 'otomatikKesim', name: 'Otomatik Kesim (CAD/CAM)', stage: 'cutting', price: 1_400_000, seats: 2, speed: 2.2, minLevel: 4 },
  { id: 'duzMakine', name: 'Düz Dikiş Makinesi', stage: 'sewing', price: 32_000, seats: 1, speed: 1, minLevel: 1 },
  { id: 'overlok', name: 'Overlok', stage: 'sewing', price: 48_000, seats: 1, speed: 1.15, minLevel: 1 },
  { id: 'elektronikDuz', name: 'Elektronik Düz Makine', stage: 'sewing', price: 85_000, seats: 1, speed: 1.35, minLevel: 2 },
  { id: 'utuMasasi', name: 'Ütü Masası', stage: 'finishing', price: 25_000, seats: 1, speed: 1, minLevel: 1 },
  { id: 'buharliUtu', name: 'Buhar Kazanlı Ütü + Paket Hattı', stage: 'finishing', price: 160_000, seats: 2, speed: 1.3, minLevel: 3 },
];

export const FACILITY_LEVELS: FacilityLevelDef[] = [
  {
    level: 1, name: 'Merdiven Altı Atölye', upgradeCost: 0, monthlyRent: 25_000,
    maxWorkers: 6, maxMachines: 6,
    description: 'Merter\'de arka sokakta bir bodrum kat, tek pencere, bir de çaycı Hüseyin abi. Her şey buradan başlar.',
    unlocks: ['Tişört', 'Sweatshirt', 'Fason işler'],
  },
  {
    level: 2, name: 'Atölye', upgradeCost: 650_000, monthlyRent: 70_000,
    maxWorkers: 15, maxMachines: 16,
    description: 'Zemin kat, ikinci pencere ve artık bir de yemekhane köşesi var.',
    unlocks: ['Gömlek', 'Kot', 'Elektronik makineler', 'Kendi markan', 'Güngören Giyimkent'],
  },
  {
    level: 3, name: 'Büyük Atölye', upgradeCost: 2_600_000, monthlyRent: 170_000,
    maxWorkers: 35, maxMachines: 38,
    description: 'İki kat, yük asansörü, bir de "Kalite Kontrol" yazan kapı.',
    unlocks: ['Eşofman', 'Buhar kazanlı ütü', 'Fuar daveti', 'Denizli havlu fabrikası', 'Mısır'],
  },
  {
    level: 4, name: 'Fabrika', upgradeCost: 18_000_000, monthlyRent: 900_000,
    maxWorkers: 90, maxMachines: 100,
    description: 'OSB\'de bina, otopark, bir de patron odasında deri koltuk.',
    unlocks: ['Kaban', 'Otomatik kesim', 'İhracat', 'Bangladeş'],
  },
  {
    level: 5, name: 'Entegre Tesis', upgradeCost: 90_000_000, monthlyRent: 2_800_000,
    maxWorkers: 220, maxMachines: 240,
    description: 'Kendi showroom\'un, kendi lojistiğin. Artık sen fason veriyorsun.',
    unlocks: ['Fason verme', 'Lojistik merkezi', 'Ar-Ge merkezi', 'Meslek lisesi'],
  },
];

/** Bir işçinin günlük standart çalışma dakikası (9 saat). Dakikalar sektördeki SAM (standart dakika) değerlerine yakındır. */
export const WORK_MINUTES_PER_DAY = 540;
/** 2026 sonu için kabaca net asgari ücret (TL/ay) */
export const BASE_MIN_WAGE = 28_000;
/** İşveren SGK yükü (maaşın oranı) */
export const SGK_RATE = 0.235;
export const DAYS_PER_MONTH = 30;

export const STAGE_NAMES: Record<StageId, string> = {
  cutting: 'Kesim',
  sewing: 'Dikim',
  finishing: 'Ütü & Paket',
};

export const ROLE_NAMES: Record<StageId, string> = {
  cutting: 'Kesimci',
  sewing: 'Makinacı',
  finishing: 'Ütücü / Paketçi',
};

/** Bir ürünün tüm aşamalardaki toplam standart dakikası */
export const STAGES_TOTAL_MINUTES = (p: ProductDef) => p.minutes.cutting + p.minutes.sewing + p.minutes.finishing;

export const materialById = (id: string) => {
  const m = MATERIALS.find((x) => x.id === id);
  if (!m) throw new Error(`Bilinmeyen malzeme: ${id}`);
  return m;
};
export const productById = (id: string) => {
  const p = PRODUCTS.find((x) => x.id === id);
  if (!p) throw new Error(`Bilinmeyen ürün: ${id}`);
  return p;
};
export const machineDefById = (id: string) => {
  const m = MACHINES.find((x) => x.id === id);
  if (!m) throw new Error(`Bilinmeyen makine: ${id}`);
  return m;
};
export const facilityByLevel = (level: number) =>
  FACILITY_LEVELS[Math.min(Math.max(level, 1), FACILITY_LEVELS.length) - 1];
