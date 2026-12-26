import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, advanceDays, newGame } from '../../engine';
import { migrate } from '../migrations';
import { MemoryRepository } from '../MemoryRepository';

describe('kayıt katmanı', () => {
  it('kaydet → yükle aynı oyunu döndürür', async () => {
    const repo = new MemoryRepository();
    const s = advanceDays(newGame({ seed: 21 }), 45);
    await repo.save('ana', s);
    const loaded = await repo.load('ana');
    expect(loaded).toEqual(s);
    const list = await repo.list();
    expect(list[0]).toMatchObject({ slot: 'ana', day: s.day });
    await repo.remove('ana');
    expect(await repo.load('ana')).toBeNull();
  });

  it('eski kayıt (sürüm 4) profil alanıyla yüklenir', async () => {
    const { profile: _p, ...old } = newGame({ seed: 3 });
    const loaded = migrate({ ...old, version: 4 });
    expect(loaded.version).toBe(5);
    expect(loaded.profile).toEqual(DEFAULT_PROFILE);
  });
});
