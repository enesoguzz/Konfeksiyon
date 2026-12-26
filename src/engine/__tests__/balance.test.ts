import { SAVE_VERSION } from '../index';
import { describe, expect, it } from 'vitest';
import {
  GOALS,
  advanceDay,
  applyAction,
  factoringBlocker,
  factoringLimit,
  freeStock,
  newGame,
  offerEstimate,
  orderCutQuantity,
  reservedStock,
  seasonFactor,
  taxableProfit,
  upgradeRequirements,
  type GameState,
  type Order,
} from '../index';
import { generateOffer } from '../orders';
import { Rng } from '../rng';
import { migrate } from '../../persistence/migrations';
import { botTurn } from './bot';

/** Olaysız gün ilerlet (testte rastgele olay karışmasın) */
function quiet(s: GameState, days: number): GameState {
  for (let i = 0; i < days; i++) {
    s = advanceDay({ ...s, eventCooldowns: Object.fromEntries(['client_bankrupt', 'power_outage', 'fabric_defect', 'sector_crisis'].map((k) => [k, s.day])) });
    s.pendingEvents = [];
  }
  return s;
}

const cheque = (s: GameState, amount: number, dueIn = 60) => ({
  id: `rx${s.receivables.length}`, clientId: s.clients[0].id, amount, dueDay: s.day + dueIn, instrument: 'cek' as const, status: 'open' as const, postponed: 0,
});

describe('çek kırdırma: limit ve rücu', () => {
  it('limit dolunca banka çek almaz', () => {
    let s = newGame({ seed: 2 });
    s.clients[0].reliability = 0.9;
    const limit = factoringLimit(s);
    s.receivables.push(cheque(s, Math.round(limit * 0.7)), cheque(s, Math.round(limit * 0.7)));
    const a = applyAction(s, { type: 'factorReceivable', receivableId: 'rx0' });
    expect(a.ok).toBe(true);
    s = a.state;
    expect(factoringBlocker(s, s.receivables[1])).toMatch(/limit/i);
    expect(applyAction(s, { type: 'factorReceivable', receivableId: 'rx1' }).ok).toBe(false);
  });

  it('güveni düşük müşterinin çeki kırdırılamaz', () => {
    const s = newGame({ seed: 2 });
    s.clients[0].reliability = 0.5;
    s.receivables.push(cheque(s, 50_000));
    expect(applyAction(s, { type: 'factorReceivable', receivableId: 'rx0' }).ok).toBe(false);
  });

  it('kırdırılan çekin sahibi batarsa banka parayı geri alır', () => {
    let s = newGame({ seed: 2 });
    s.clients[0].reliability = 0.9;
    s.receivables.push(cheque(s, 200_000, 5));
    s = applyAction(s, { type: 'factorReceivable', receivableId: 'rx0' }).state;
    const cashAfterFactoring = s.cash;
    s.clients[0].bankrupt = true;
    s = quiet(s, 6);
    expect(s.receivables[0].status).toBe('defaulted');
    expect(s.stats.ledger.chargeback).toBe(-200_000);
    expect(s.cash).toBeLessThan(cashAfterFactoring - 190_000);
  });
});

describe('büyüme şartları ve itibar', () => {
  it('ilk hafta krediyle Atölye\'ye geçilemez', () => {
    const s = { ...newGame({ seed: 3 }), cash: 50_000_000, reputation: 0.9 };
    const r = applyAction(s, { type: 'upgradeFacility' });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/sipariş teslim/);
    expect(upgradeRequirements(1).delivered).toBeGreaterThan(0);
  });

  it('iki yıl oynayan botun itibarı %100\'e yapışmaz', () => {
    for (const seed of [1, 2, 3]) {
      let s = newGame({ seed });
      let max = 0;
      for (let d = 0; d < 720 && !s.gameOver; d++) {
        s = botTurn(s);
        max = Math.max(max, s.reputation);
      }
      expect(max).toBeLessThan(0.97);
    }
  });
});

describe('siparişler', () => {
  it('teklif tahmini üretim süresini ve kârı verir', () => {
    const s = newGame({ seed: 9 });
    const o = s.orders.find((x) => x.status === 'offered')!;
    const est = offerEstimate(s, o);
    expect(est.productionDays).toBeGreaterThan(0);
    expect(est.daily).toBeGreaterThan(0);
    expect(Number.isFinite(est.profit)).toBe(true);
  });

  it('tek eylemle eksik malzeme alınır ve iş kesime girer', () => {
    let s = newGame({ seed: 9 });
    const o = s.orders.find((x) => x.status === 'offered')!;
    s = applyAction(s, { type: 'acceptOrder', orderId: o.id }).state;
    const need = orderCutQuantity(s, s.orders.find((x) => x.id === o.id)!);
    expect(need).toBeGreaterThanOrEqual(o.quantity);
    const r = applyAction({ ...s, cash: 5_000_000 }, { type: 'buyForOrder', orderId: o.id });
    expect(r.ok).toBe(true);
    expect(r.state.lots.find((l) => l.orderId === o.id)?.quantity).toBe(need);
    // Hat doluyken ikinci kez kesim istemez
    expect(orderCutQuantity(r.state, r.state.orders.find((x) => x.id === o.id)!)).toBe(0);
  });

  it('sipariş hazır olunca uyarı verilir', () => {
    let s = newGame({ seed: 9 });
    const o = s.orders.find((x) => x.status === 'offered')!;
    s = applyAction(s, { type: 'acceptOrder', orderId: o.id }).state;
    s = applyAction({ ...s, cash: 5_000_000 }, { type: 'buyForOrder', orderId: o.id }).state;
    const seq = s.alertSeq;
    for (let d = 0; d < 120 && !s.orders.find((x) => x.id === o.id)!.readyNotified; d++) s = quiet(s, 1);
    expect(s.orders.find((x) => x.id === o.id)!.readyNotified).toBe(true);
    expect(s.alertSeq).toBeGreaterThan(seq);
    expect(s.lastAlert).toMatch(/hazır/);
  });

  it('temmuzda kaban, ocakta tişört nadiren sorulur', () => {
    const count = (day: number, productId: string) => {
      const s = { ...newGame({ seed: 5 }), facilityLevel: 4, day };
      const rng = new Rng(77);
      let n = 0;
      for (let i = 0; i < 400; i++) if ((generateOffer(s, rng) as Order).productId === productId) n++;
      return n;
    };
    // Gün 121 = 1 Temmuz, gün 301 = 1 Ocak
    expect(count(121, 'kaban')).toBeLessThan(count(301, 'kaban') / 4);
    expect(count(301, 'tisort')).toBeLessThan(count(121, 'tisort') / 2);
    expect(seasonFactor('kaban', 136)).toBeLessThan(0.4);
  });

  it('Denizli açıkken havlu ve bornoz siparişi gelir', () => {
    const s = { ...newGame({ seed: 5 }), facilityLevel: 3, reputation: 0.7, cash: 1e9 };
    const opened = applyAction(s, { type: 'openSite', siteId: 'denizli' }).state;
    const rng = new Rng(11);
    const ids = new Set<string>();
    for (let i = 0; i < 300; i++) ids.add((generateOffer(opened, rng) as Order).productId);
    expect(ids.has('havlu') || ids.has('bornoz')).toBe(true);
    const rng2 = new Rng(11);
    const closed = new Set<string>();
    for (let i = 0; i < 300; i++) closed.add((generateOffer(s, rng2) as Order).productId);
    expect(closed.has('havlu')).toBe(false);
  });
});

describe('mağazalar siparişe ayrılan mala dokunmaz', () => {
  it('ayrılmış stok mağazada ve particide satılmaz', () => {
    let s = { ...newGame({ seed: 6 }), facilityLevel: 2, cash: 5_000_000 };
    s = applyAction(s, { type: 'launchBrand', name: 'Deneme' }).state;
    s.orders = [{ id: 'ox', clientId: s.clients[0].id, productId: 'tisort', quantity: 500, unitPrice: 300, dueDay: s.day + 60, offerExpiresDay: s.day, paymentTermDays: 0, isFason: false, status: 'accepted', latePenaltyRate: 0.01 }];
    s.stock.good.tisort = 500;
    expect(reservedStock(s, 'tisort')).toBe(500);
    expect(freeStock(s, 'tisort')).toBe(0);
    expect(applyAction(s, { type: 'sellStock', productId: 'tisort', qty: 500, quality: 'good' }).ok).toBe(false);
    s = quiet(s, 20);
    expect(s.stock.good.tisort).toBe(500);
  });

  it('raftan indirilen ürün satılmaz', () => {
    let s = { ...newGame({ seed: 6 }), facilityLevel: 2, cash: 5_000_000 };
    s = applyAction(s, { type: 'launchBrand', name: 'Deneme' }).state;
    s.orders = [];
    s.stock.good.tisort = 500;
    s = applyAction(s, { type: 'setShelf', productId: 'tisort', on: false }).state;
    s = quiet(s, 15);
    expect(s.stock.good.tisort).toBe(500);
    s = applyAction(s, { type: 'setShelf', productId: 'tisort', on: true }).state;
    s = quiet(s, 15);
    expect(s.stock.good.tisort).toBeLessThan(500);
  });
});

describe('hedefler, vergi, kayıt', () => {
  it('ilk teslim ilk hedefi tamamlar', () => {
    let s = newGame({ seed: 9 });
    s.stats.ordersDelivered = 1;
    s = quiet(s, 1);
    expect(s.goalsDone).toContain('ilk_teslim');
    expect(GOALS.length).toBeGreaterThan(10);
  });

  it('üç ayda bir kârdan vergi kesilir, zarar varsa kesilmez', () => {
    let s = newGame({ seed: 4 });
    s.orders = [];
    s.stats.totalRevenue += 2_000_000;
    s.cash += 2_000_000;
    expect(taxableProfit(s)).toBe(2_000_000);
    s = quiet(s, 89);
    expect(s.day).toBe(90);
    expect(s.stats.taxPaid).toBeGreaterThan(0);
    expect(taxableProfit(s)).toBe(0);
    const paid = s.stats.taxPaid;
    s = quiet(s, 90);
    expect(s.stats.taxPaid).toBe(paid);
  });

  it('sürüm 2 kaydı yeni alanlarla açılır ve oynanır', () => {
    const fresh = newGame({ seed: 8 }) as unknown as Record<string, unknown>;
    const { goalsDone, investments, overtime, taxMark, tutorial, alertSeq, ...old } = fresh;
    void [goalsDone, investments, overtime, taxMark, tutorial, alertSeq];
    const migrated = migrate({ ...old, version: 2, stats: { totalRevenue: 500, totalExpenses: 100, unitsProduced: 0, ordersDelivered: 0, ordersLate: 0, badDebt: 0, ledger: {} } });
    expect(migrated.version).toBe(SAVE_VERSION);
    expect(migrated.goalsDone).toEqual([]);
    expect(migrated.taxMark).toBe(400);
    expect(migrated.tutorial.dismissed).toBe(true);
    expect(() => quiet(migrated, 5)).not.toThrow();
  });
});
