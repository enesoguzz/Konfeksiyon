import type { GameState } from '../engine';
import { migrate } from './migrations';
import { metaOf, type SaveMeta, type SaveRepository } from './SaveRepository';

/** Testler ve web önizleme için bellek içi kayıt */
export class MemoryRepository implements SaveRepository {
  private data = new Map<string, { json: string; meta: SaveMeta }>();

  async load(slot: string): Promise<GameState | null> {
    const d = this.data.get(slot);
    return d ? migrate(JSON.parse(d.json)) : null;
  }
  async save(slot: string, state: GameState): Promise<void> {
    this.data.set(slot, { json: JSON.stringify(state), meta: metaOf(slot, state) });
  }
  async list(): Promise<SaveMeta[]> {
    return [...this.data.values()].map((d) => d.meta);
  }
  async remove(slot: string): Promise<void> {
    this.data.delete(slot);
  }
}
