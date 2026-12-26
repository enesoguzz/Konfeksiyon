import { describe, expect, it } from 'vitest';
import {
  advanceDay,
  advanceDays,
  applyAction,
  newGame,
  readyForOrder,
  stageCapacity,
  type GameState,
} from '../index';
import { Rng } from '../rng';
import { botTurn } from './bot';

describe('rng', () => {
  it('aynı tohumla aynı diziyi üretir', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    expect([a.next(), a.next(), a.next()]).toEqual([b.next(), b.next(), b.next()]);
  });
});

describe('yeni oyun', () => {
  it('başlangıç durumu tutarlı', () => {
    const s = newGame({ seed: 1 });
    expect(s.day).toBe(1);
    expect(s.workers).toHaveLength(5);
    expect(s.machines.length).toBeGreaterThan(0);
    expect(s.orders.filter((o) => o.status === 'offered').length).toBeGreaterThan(0);
    const cap = stageCapacity(s);
    expect(cap.cutting).toBeGreaterThan(0);
    expect(cap.sewing).toBeGreaterThan(0);
    expect(cap.finishing).toBeGreaterThan(0);
  });

  it('deterministik: aynı tohum aynı 60 günü üretir', () => {
    const a = advanceDays(newGame({ seed: 7 }), 60);
    const b = advanceDays(newGame({ seed: 7 }), 60);
    expect(JSON.stringify(a)).toEqual(JSON.stringify(b));
  });

  it('advanceDay girdiyi değiştirmez (saf)', () => {
    const s = newGame({ seed: 3 });
    const snap = JSON.stringify(s);
    advanceDay(s);
    expect(JSON.stringify(s)).toBe(snap);
  });

  it('kayıt JSON gidiş-dönüşüne dayanır', () => {
    const s = advanceDays(newGame({ seed: 11 }), 30);
    const restored = JSON.parse(JSON.stringify(s)) as GameState;
    expect(JSON.stringify(advanceDay(restored))).toBe(JSON.stringify(advanceDay(s)));
  });
});

describe('üretim hattı', () => {
  it('stok için 100 tişört: kesim → dikim → ütü → depo', () => {
    let s = newGame({ seed: 5 });
    s.pendingEvents = [];
    const r = applyAction(s, { type: 'startLot', productId: 'tisort', quantity: 100 });
    expect(r.ok).toBe(true);
    s = r.state;
    expect(s.materials.penye).toBeCloseTo(400 - 120);
    for (let i = 0; i < 15; i++) s = advanceDay(s);
    const good = s.stock.good.tisort ?? 0;
    const bad = s.stock.defect.tisort ?? 0;
    expect(good + bad).toBe(100);
    expect(bad).toBeLessThan(25);
    expect(s.lots).toHaveLength(0);
  });

  it('malzeme yoksa parti başlamaz', () => {
    const s = newGame({ seed: 5 });
    const r = applyAction(s, { type: 'startLot', productId: 'sweat', quantity: 50 });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/Eksik malzeme/);
  });

  it('seviyesi yetmeyen ürün üretilemez', () => {
    const s = newGame({ seed: 5 });
    const r = applyAction(s, { type: 'startLot', productId: 'kaban', quantity: 10 });
    expect(r.ok).toBe(false);
  });
});

describe('sipariş → teslim → alacak', () => {
  it('kabul edilen sipariş üretilip teslim edilir, alacak oluşur', () => {
    let s = newGame({ seed: 9 });
    const offer = s.orders.find((o) => o.status === 'offered')!;
    s = applyAction(s, { type: 'acceptOrder', orderId: offer.id }).state;
    // Malzemeyi tamamla
    const qty = offer.quantity + 30;
    for (const id of ['penye', 'ucIplik', 'poplin', 'denim', 'iplik', 'fermuar', 'dugme', 'etiket', 'ambalaj']) {
      s = applyAction({ ...s, cash: 1e9 }, { type: 'buyMaterial', materialId: id, qty: qty * 3 }).state;
    }
    s.cash = 750_000;
    s = applyAction(s, { type: 'startLot', productId: offer.productId, quantity: qty, orderId: offer.id }).state;
    let days = 0;
    while (readyForOrder(s, offer.id) < Math.ceil(offer.quantity * 0.97) && days < 200) {
      s = advanceDay(s);
      s.pendingEvents = [];
      days++;
    }
    expect(days).toBeLessThan(200);
    const before = s.cash;
    const r = applyAction(s, { type: 'deliverOrder', orderId: offer.id });
    expect(r.ok).toBe(true);
    const o = r.state.orders.find((x) => x.id === offer.id)!;
    expect(o.status).toBe('delivered');
    if (offer.paymentTermDays === 0) expect(r.state.cash).toBeGreaterThan(before);
    else expect(r.state.receivables.some((x) => x.orderId === offer.id)).toBe(true);
  });
});

describe('finans', () => {
  it('çek kırdırma alacağı nakde çevirir (iskontolu)', () => {
    const s = newGame({ seed: 2 });
    s.receivables.push({ id: 'rx', clientId: s.clients[0].id, amount: 100_000, dueDay: 91, instrument: 'cek', status: 'open', postponed: 0 });
    const r = applyAction(s, { type: 'factorReceivable', receivableId: 'rx' });
    expect(r.ok).toBe(true);
    const gained = r.state.cash - s.cash;
    expect(gained).toBeGreaterThan(70_000);
    expect(gained).toBeLessThan(100_000);
  });

  it('30 gün eksi kasa oyunu bitirir', () => {
    let s = newGame({ seed: 4 });
    s.cash = -10_000_000;
    s = advanceDays(s, 40);
    expect(s.gameOver).toBeDefined();
  });

  it('kredi limitini aşamazsın', () => {
    const s = newGame({ seed: 4 });
    expect(applyAction(s, { type: 'takeLoan', amount: 1e12 }).ok).toBe(false);
    expect(applyAction(s, { type: 'takeLoan', amount: 100_000 }).ok).toBe(true);
  });
});

describe('olaylar', () => {
  it('seçimli olaylar çözülebilir', () => {
    let s = newGame({ seed: 12 });
    let found = false;
    for (let i = 0; i < 400 && !found; i++) {
      s = advanceDay(s);
      const ev = s.pendingEvents[0];
      if (ev) {
        const r = applyAction(s, { type: 'resolveEvent', instanceId: ev.instanceId, choiceId: ev.choices[0].id });
        expect(r.ok).toBe(true);
        expect(r.state.pendingEvents.find((p) => p.instanceId === ev.instanceId)).toBeUndefined();
        found = true;
      }
    }
    expect(found).toBe(true);
  });
});

describe('duman testi: bot 2 yıl oynar', () => {
  it.each([1, 2, 3, 4, 5])('tohum %i ile çökmeden ilerler', (seed) => {
    let s = newGame({ seed });
    for (let d = 0; d < 720 && !s.gameOver; d++) s = botTurn(s);
    expect(Number.isFinite(s.cash)).toBe(true);
    expect(s.workers.every((w) => w.morale >= 0 && w.morale <= 1)).toBe(true);
    for (const v of Object.values(s.stock.good)) expect(v).toBeGreaterThanOrEqual(0);
  });
});

describe('profil', () => {
  it('firma adı, patron adı ve atölye görünüşü değişir', () => {
    const s = newGame({ seed: 5 });
    const r = applyAction(s, { type: 'setProfile', companyName: '  Oğuz Tekstil ', ownerName: 'Enes', wall: 'kiremit', sign: 'beyaz', motto: 'işini seven dikişini şaşmaz' });
    expect(r.ok).toBe(true);
    expect(r.state.companyName).toBe('Oğuz Tekstil');
    expect(r.state.profile).toEqual({ ownerName: 'Enes', wall: 'kiremit', sign: 'beyaz', motto: 'İŞİNİ SEVEN DİKİŞİNİ ŞAŞMAZ' });
    // Verilmeyen alanlar yerinde kalır
    expect(applyAction(r.state, { type: 'setProfile', wall: 'hardal' }).state.profile.ownerName).toBe('Enes');
  });

  it('boş firma adını ve bilinmeyen boyayı kabul etmez', () => {
    const s = newGame({ seed: 5 });
    expect(applyAction(s, { type: 'setProfile', companyName: '   ' }).ok).toBe(false);
    expect(applyAction(s, { type: 'setProfile', wall: 'mor' }).ok).toBe(false);
  });
});
