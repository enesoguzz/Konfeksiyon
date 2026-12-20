import { SAVE_VERSION, type GameState } from '../engine';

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
