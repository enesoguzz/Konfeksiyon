import AsyncStorage from '@react-native-async-storage/async-storage';
import type { GameState } from '../engine';
import { migrate } from './migrations';
import { metaOf, type SaveMeta, type SaveRepository } from './SaveRepository';

const PREFIX = 'konfeksiyon:save:';
const META_PREFIX = 'konfeksiyon:meta:';

/** Cihaz üzerinde kayıt (iOS/Android/Web). İnternet gerekmez. */
export class AsyncStorageRepository implements SaveRepository {
  async load(slot: string): Promise<GameState | null> {
    const json = await AsyncStorage.getItem(PREFIX + slot);
    return json ? migrate(JSON.parse(json)) : null;
  }

  async save(slot: string, state: GameState): Promise<void> {
    await AsyncStorage.multiSet([
      [PREFIX + slot, JSON.stringify(state)],
      [META_PREFIX + slot, JSON.stringify(metaOf(slot, state))],
    ]);
  }

  async list(): Promise<SaveMeta[]> {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(META_PREFIX));
    const pairs = await AsyncStorage.multiGet(keys);
    return pairs.flatMap(([, v]) => (v ? [JSON.parse(v) as SaveMeta] : []));
  }

  async remove(slot: string): Promise<void> {
    await AsyncStorage.multiRemove([PREFIX + slot, META_PREFIX + slot]);
  }
}
