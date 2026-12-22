import { describe, expect, it } from 'vitest';
import { advanceDay, advanceDays, applyAction, newGame, siteDefById, type Action, type GameState } from '../index';
import { migrate } from '../../persistence/migrations';

/** Olaysız, zengin ve itibarlı bir oyun: şube mantığını yalıtarak denemek için */
function rich(level = 4): GameState {
  const s = newGame({ seed: 21 });
  s.pendingEvents = [];
  s.cash = 500_000_000;
  s.reputation = 0.9;
  s.facilityLevel = level;
  return s;
}
function must(s: GameState, a: Action): GameState {
  const r = applyAction(s, a);
  expect(r.ok, r.message).toBe(true);
  return r.state;
}
function quiet(s: GameState, days: number): GameState {
  for (let i = 0; i < days; i++) {
    s = advanceDay(s);
    s = { ...s, pendingEvents: [] };
  }
  return s;
}

describe('harita: fabrikalar', () => {
  it('şartlar tutmadan açılmaz', () => {
    const s = newGame({ seed: 1 });
    s.cash = 100_000_000;
    expect(applyAction(s, { type: 'openSite', siteId: 'gungoren' }).ok).toBe(false);
    expect(applyAction(s, { type: 'openSite', siteId: 'bakirkoy' }).ok).toBe(false); // marka yok
  });

  it('Güngören aynı gün depoya üretir ve parasını kasadan alır', () => {
    let s = must(rich(2), { type: 'openSite', siteId: 'gungoren' });
    s = must(s, { type: 'setSiteProduction', siteId: 'gungoren', productId: 'tisort', rate: 1 });
    const before = s.stock.good.tisort ?? 0;
    s = quiet(s, 1);
    // Müdür atanmadığı için usta başı vekâleten idare ediyor: verim düşük
    expect((s.stock.good.tisort ?? 0) - before).toBeGreaterThan(700);
    expect(s.stats.ledger.siteProduction).toBeLessThan(0);
  });

  it('Bangladeş malı 30 gün yolda kalır', () => {
    let s = must(rich(4), { type: 'openSite', siteId: 'banglades' });
    s = must(s, { type: 'setSiteProduction', siteId: 'banglades', productId: 'kot', rate: 0.25 });
    s = quiet(s, 5);
    expect(s.stock.good.kot ?? 0).toBe(0);
    expect(s.shipments.length).toBe(5);
    s = quiet(s, 26);
    expect(s.stock.good.kot ?? 0).toBeGreaterThan(400);
  });

  it('Denizli sadece havlu ve bornoz üretir', () => {
    let s = must(rich(3), { type: 'openSite', siteId: 'denizli' });
    expect(applyAction(s, { type: 'setSiteProduction', siteId: 'denizli', productId: 'tisort', rate: 1 }).ok).toBe(false);
    s = must(s, { type: 'setSiteProduction', siteId: 'denizli', productId: 'havlu', rate: 1 });
    s = quiet(s, 4);
    expect(s.stock.good.havlu ?? 0).toBeGreaterThan(0);
  });

  it('ay sonunda şube gideri kesilir, kapatınca kesilmez', () => {
    let s = must(rich(2), { type: 'openSite', siteId: 'gungoren' });
    s = quiet(s, 30);
    expect(s.stats.ledger.sites).toBeLessThanOrEqual(-siteDefById('gungoren').monthlyCost);
    s = must(s, { type: 'closeSite', siteId: 'gungoren' });
    const after = s.stats.ledger.sites;
    s = quiet(s, 30);
    expect(s.stats.ledger.sites).toBe(after);
  });
});

describe('marka', () => {
  function branded(): GameState {
    let s = must(rich(2), { type: 'launchBrand', name: 'Deneme' });
    s.stock.good.tisort = 200_000;
    s.stock.good.sweat = 200_000;
    return s;
  }

  it('Atölye seviyesinde kurulur, internetten satar', () => {
    let s = branded();
    s = quiet(s, 10);
    expect(s.brand!.unitsSold).toBeGreaterThan(0);
    expect(s.stats.ledger.brandSales).toBeGreaterThan(0);
  });

  it('mağaza açınca satış ve itibar daha hızlı büyür', () => {
    const base = quiet(branded(), 90);
    let withStore = must(branded(), { type: 'openSite', siteId: 'bakirkoy' });
    withStore = quiet(withStore, 90);
    expect(withStore.brand!.unitsSold).toBeGreaterThan(base.brand!.unitsSold * 1.5);
    expect(withStore.brand!.awareness).toBeGreaterThan(base.brand!.awareness);
  });

  it('itibar arttıkça fiyat çarpanı ve aylık gelir artar', () => {
    let s = must(branded(), { type: 'openSite', siteId: 'bakirkoy' });
    s = quiet(s, 30);
    const early = { rev: s.brand!.recentRevenue, markup: s.brand!.retailMarkup, a: s.brand!.awareness };
    s = quiet(s, 150);
    expect(s.brand!.awareness).toBeGreaterThan(early.a);
    expect(s.brand!.retailMarkup).toBeGreaterThan(early.markup);
    expect(s.brand!.recentRevenue).toBeGreaterThan(early.rev);
  });

  it('satacak mal yoksa itibar söner', () => {
    let s = must(rich(2), { type: 'launchBrand', name: 'Deneme' });
    s.brand!.awareness = 0.5;
    s.stock.good = {};
    s = quiet(s, 60);
    expect(s.brand!.awareness).toBeLessThan(0.5);
  });

  it('lüks semt mağazası marka itibarı ister', () => {
    const s = branded();
    expect(applyAction(s, { type: 'openSite', siteId: 'nisantasi' }).ok).toBe(false);
    s.brand!.awareness = 0.3;
    expect(applyAction(s, { type: 'openSite', siteId: 'nisantasi' }).ok).toBe(true);
  });
});

describe('kayıt geçişi', () => {
  it('sürüm 1 kaydı harita alanlarıyla açılır', () => {
    const s = advanceDays(newGame({ seed: 4 }), 5) as unknown as Record<string, unknown>;
    const { sites: _a, shipments: _b, particiGlut: _c, ...old } = s;
    const m = migrate({ ...old, version: 1 });
    expect(m.sites).toEqual([]);
    expect(m.shipments).toEqual([]);
    expect(advanceDay(m).day).toBe(7);
  });
});
