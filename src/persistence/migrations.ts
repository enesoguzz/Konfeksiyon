import { DEFAULT_PROFILE, SAVE_VERSION, type GameState } from '../engine';

/**
 * Kayıt sürümü değiştikçe eski kayıtları yeni şemaya taşır.
 * Yeni alan eklediğinde SAVE_VERSION'ı artır ve buraya bir adım ekle.
 */
type Migration = (raw: Record<string, unknown>) => Record<string, unknown>;

const MIGRATIONS: Record<number, Migration> = {
  // 1 → 2: harita şubeleri, sevkiyatlar ve marka istatistikleri
  1: (raw) => ({
    ...raw,
    sites: [],
    shipments: [],
    particiGlut: 0,
    brand: raw.brand ? { unitsSold: 0, revenue: 0, recentRevenue: 0, ...(raw.brand as object) } : undefined,
    version: 2,
  }),
  // 2 → 3: hedefler, yatırımlar, vergi, rüculu çek kırdırma, raf ve fiyat politikası
  2: (raw) => {
    const stats = (raw.stats ?? {}) as Record<string, unknown>;
    const net = Number(stats.totalRevenue ?? 0) - Number(stats.totalExpenses ?? 0);
    return {
      ...raw,
      goalsDone: [],
      investments: [],
      overtime: false,
      // Eski kârdan geriye dönük vergi alınmaz
      taxMark: net,
      // Eski oyuncu rehberi görmesin
      tutorial: { dismissed: true },
      alertSeq: 0,
      stats: { exportDelivered: 0, taxPaid: 0, ...stats },
      brand: raw.brand ? { offShelf: {}, priceTier: 'mid', ...(raw.brand as object) } : undefined,
      version: 3,
    };
  },
  // 3 → 4: şube müdürleri, şube düzeni ve şablon
  3: (raw) => ({
    ...raw,
    sites: ((raw.sites ?? []) as Record<string, unknown>[]).map((x) => ({ huzur: 0.65, notes: [], ...x })),
    sitePolicy: { wage: 'mid', overtime: false, quality: 'normal' },
    sitePolicySet: ((raw.sites ?? []) as unknown[]).length > 0,
    managerPool: [],
    siteIssueDay: 0,
    version: 4,
  }),
  // 4 → 5: profil (patron adı, atölye boyası, levha)
  4: (raw) => ({ ...raw, profile: { ...DEFAULT_PROFILE }, version: 5 }),
};

export function migrate(raw: unknown): GameState {
  if (!raw || typeof raw !== 'object') throw new Error('Bozuk kayıt');
  let obj = raw as Record<string, unknown>;
  let v = Number(obj.version ?? 1);
  while (v < SAVE_VERSION) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`Kayıt sürümü ${v} için geçiş yok`);
    obj = step(obj);
    v = Number(obj.version);
  }
  if (v > SAVE_VERSION) throw new Error('Kayıt, uygulamanın daha yeni bir sürümünden');
  return obj as unknown as GameState;
}
