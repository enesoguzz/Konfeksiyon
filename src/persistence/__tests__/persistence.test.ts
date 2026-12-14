import { describe, expect, it } from 'vitest';
import { advanceDays, newGame } from '../../engine';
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
});
