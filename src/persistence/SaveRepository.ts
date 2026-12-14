import type { GameState } from '../engine';

/**
 * Kayıt katmanının sözleşmesi. Oyun sadece bu arayüzü bilir.
 * Bugün: cihazda (AsyncStorage). Yarın: Supabase / Firebase / kendi API'n —
 * aynı arayüzü uygulayan yeni bir sınıf yazıp App'e vermen yeterli.
 */
export interface SaveMeta {
  slot: string;
  companyName: string;
  day: number;
  cash: number;
  facilityLevel: number;
  savedAt: string; // ISO
}

export interface SaveRepository {
  load(slot: string): Promise<GameState | null>;
  save(slot: string, state: GameState): Promise<void>;
  list(): Promise<SaveMeta[]>;
  remove(slot: string): Promise<void>;
}

export function metaOf(slot: string, s: GameState): SaveMeta {
  return {
    slot,
    companyName: s.companyName,
    day: s.day,
    cash: Math.round(s.cash),
    facilityLevel: s.facilityLevel,
    savedAt: new Date().toISOString(),
  };
}
