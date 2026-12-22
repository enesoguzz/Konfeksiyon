import { describe, expect, it } from 'vitest';
import {
  ASK_GAP, advanceDay, applyAction, hqPolicy, isSiteIssue, newGame, siteMods, siteMonthlyCost, siteDefById, siteOutput, sitePolicyOf,
  type Action, type FactorySiteDef, type GameState, type Manager, type ManagerTrait,
} from '../index';
import { migrate } from '../../persistence/migrations';

function rich(level = 4): GameState {
  const s = newGame({ seed: 21 });
  s.pendingEvents = [];
  s.cash = 5_000_000_000;
  s.reputation = 0.9;
  s.facilityLevel = level;
  return s;
}
function must(s: GameState, a: Action): GameState {
  const r = applyAction(s, a);
  expect(r.ok, r.message).toBe(true);
  return r.state;
}
const manager = (trait: ManagerTrait, skill = 0.6): Manager => ({ id: `t-${trait}`, name: 'Deneme Müdür', trait, skill, wageMul: 5, hiredDay: 1 });
function withManager(s: GameState, siteId: string, m: Manager | undefined): GameState {
  const c = structuredClone(s);
  c.sites.find((x) => x.defId === siteId)!.manager = m;
  return c;
}
const gungoren = siteDefById('gungoren') as FactorySiteDef;

describe('şablon', () => {
  it('ilk şubede Merter\'deki düzen şablon olur', () => {
    let s = rich(2);
    s = must(s, { type: 'setOvertime', on: true });
    const hq = hqPolicy(s);
    expect(hq.overtime).toBe(true);
    s = must(s, { type: 'openSite', siteId: 'gungoren' });
    expect(s.sitePolicySet).toBe(true);
    expect(s.sitePolicy).toEqual(hq);
    expect(sitePolicyOf(s, s.sites[0])).toEqual(hq);
  });

  it('şablon değişince kendi düzeni olmayan bütün şubeler değişir', () => {
    let s = must(rich(4), { type: 'openSite', siteId: 'gungoren' });
    s = must(s, { type: 'openSite', siteId: 'misir' });
    s = must(s, { type: 'setSitePolicy', siteId: 'misir', policy: { wage: 'low', overtime: true, quality: 'fast' } });
    s = must(s, { type: 'setTemplate', policy: { wage: 'high', overtime: false, quality: 'strict' } });
    expect(sitePolicyOf(s, s.sites[0]).wage).toBe('high');
    expect(sitePolicyOf(s, s.sites[1]).wage).toBe('low');
    s = must(s, { type: 'setSitePolicy', siteId: 'misir' });
    expect(sitePolicyOf(s, s.sites[1]).quality).toBe('strict');
  });

  it('yüksek ücret huzuru, düşük ücret maliyeti iyileştirir', () => {
    let s = must(rich(2), { type: 'openSite', siteId: 'gungoren' });
    const hi = must(s, { type: 'setTemplate', policy: { wage: 'high', overtime: false, quality: 'normal' } });
    const lo = must(s, { type: 'setTemplate', policy: { wage: 'low', overtime: true, quality: 'normal' } });
    expect(siteMods(hi, hi.sites[0]).huzurTarget).toBeGreaterThan(siteMods(lo, lo.sites[0]).huzurTarget + 0.3);
    expect(siteMods(hi, hi.sites[0]).labor).toBeGreaterThan(siteMods(lo, lo.sites[0]).labor);
  });
});

describe('müdürler', () => {
  it('şube açılınca aday havuzu dolar, atanan müdür maaş alır', () => {
    let s = must(rich(2), { type: 'openSite', siteId: 'gungoren' });
    expect(s.managerPool.length).toBe(3);
    const before = siteMonthlyCost(s, gungoren);
    const pick = s.managerPool[0];
    s = must(s, { type: 'assignManager', siteId: 'gungoren', candidateId: pick.id });
    expect(s.sites[0].manager?.name).toBe(pick.name);
    expect(s.managerPool.length).toBe(3);
    expect(s.managerPool.some((m) => m.id === pick.id)).toBe(false);
    expect(siteMonthlyCost(s, gungoren)).toBeGreaterThan(before * 0.9);
  });

  it('müdürsüz şube düşük verimle çalışır', () => {
    let s = must(rich(2), { type: 'openSite', siteId: 'gungoren' });
    s = must(s, { type: 'setSiteProduction', siteId: 'gungoren', productId: 'tisort', rate: 1 });
    const none = siteOutput(s, s.sites[0], gungoren, 'tisort');
    const m = withManager(s, 'gungoren', manager('babacan'));
    expect(siteOutput(m, m.sites[0], gungoren, 'tisort')).toBeGreaterThan(none * 1.15);
  });

  it('huylar fark yaratır: sıkı müdür çok üretir, titiz az defo verir, hesapçı ucuza çalışır', () => {
    let s = must(rich(2), { type: 'openSite', siteId: 'gungoren' });
    const mods = (t: ManagerTrait) => {
      const c = withManager(s, 'gungoren', manager(t));
      return siteMods(c, c.sites[0]);
    };
    expect(mods('siki').output).toBeGreaterThan(mods('babacan').output);
    expect(mods('titiz').defect).toBeLessThan(mods('hesapci').defect * 0.5);
    expect(mods('hesapci').labor).toBeLessThan(mods('babacan').labor);
    expect(mods('babacan').huzurTarget).toBeGreaterThan(mods('siki').huzurTarget);
  });

  it('sahaya inmek geçici artı sağlar, hemen tekrarlanamaz', () => {
    let s = must(rich(2), { type: 'openSite', siteId: 'gungoren' });
    const base = siteMods(s, s.sites[0]).output;
    s = must(s, { type: 'visitSite', siteId: 'gungoren' });
    expect(siteMods(s, s.sites[0]).output).toBeGreaterThan(base * 1.1);
    expect(applyAction(s, { type: 'visitSite', siteId: 'gungoren' }).ok).toBe(false);
    for (let i = 0; i < 12; i++) s = { ...advanceDay(s), pendingEvents: [] };
    expect(siteMods(s, s.sites[0]).output).toBeLessThan(base * 1.1);
  });
});

describe('sadece sorun önüne gelir', () => {
  function run(siteIds: string[], skill: number, days: number) {
    let s = rich(4);
    s = must(s, { type: 'launchBrand', name: 'Deneme' });
    s.brand!.awareness = 0.9;
    for (const id of siteIds) {
      s = must(s, { type: 'openSite', siteId: id });
      s = withManager(s, id, manager('babacan', skill));
      if (siteDefById(id).kind === 'factory') s = must(s, { type: 'setSiteProduction', siteId: id, productId: (siteDefById(id) as FactorySiteDef).products[0], rate: 0.2 });
    }
    let asked = 0;
    const askDays: number[] = [];
    for (let i = 0; i < days; i++) {
      s = advanceDay(s);
      for (const e of s.pendingEvents) {
        if (!isSiteIssue(e.eventId)) continue;
        asked += 1;
        askDays.push(s.day);
        s = must(s, { type: 'resolveEvent', instanceId: e.instanceId, choiceId: e.choices[0].id });
      }
      s = { ...s, pendingEvents: [], cash: 5_000_000_000 };
    }
    const notes = s.sites.reduce((a, x) => a + x.notes.length, 0);
    return { asked, askDays, notes, s };
  }
  const ALL = ['gungoren', 'denizli', 'misir', 'banglades', 'bakirkoy', 'bagdat', 'nisantasi', 'istinye', 'berlin'];

  it('dokuz şubede bile sana gelen sorun seyrek kalır', () => {
    const r = run(ALL, 0.6, 360);
    expect(r.asked).toBeGreaterThan(3);
    // Yılda en fazla 360 / ASK_GAP; pratikte ayda birkaç tane
    expect(r.asked).toBeLessThan(60);
    for (let i = 1; i < r.askDays.length; i++) expect(r.askDays[i] - r.askDays[i - 1]).toBeGreaterThanOrEqual(ASK_GAP);
    expect(r.notes).toBeGreaterThan(0);
  });

  it('becerikli müdür daha az sorunu sana getirir', () => {
    const good = run(ALL, 0.95, 720).asked;
    const bad = run(ALL, 0.2, 720).asked;
    expect(good).toBeLessThan(bad);
  });

  it('seçim şubeyi etkiler: zam şubeye kendi ücret düzenini verir', () => {
    let s = must(rich(2), { type: 'openSite', siteId: 'gungoren' });
    s.pendingEvents.push({ instanceId: 'x1', eventId: 'site_zam', title: 'Giyimkent: kadro zam istiyor', text: '', choices: [{ id: 'zam', label: 'Zam' }], ctx: { siteId: 'gungoren' }, day: s.day });
    s = must(s, { type: 'resolveEvent', instanceId: 'x1', choiceId: 'zam' });
    expect(s.sites[0].policy?.wage).toBe('high');
    expect(s.sites[0].notes.length).toBeGreaterThan(0);
    expect(s.pendingEvents.length).toBe(0);
  });
});

describe('kayıt geçişi', () => {
  it('sürüm 3 kaydındaki şubeler müdürsüz ve varsayılan düzenle açılır', () => {
    const s = must(rich(2), { type: 'openSite', siteId: 'gungoren' }) as unknown as Record<string, unknown>;
    const { sitePolicy: _a, sitePolicySet: _b, managerPool: _c, siteIssueDay: _d, ...old } = s;
    const sites = (s.sites as Record<string, unknown>[]).map(({ huzur: _h, notes: _n, ...x }) => x);
    const m = migrate({ ...old, sites, version: 3 });
    expect(m.sites[0].huzur).toBe(0.65);
    expect(m.sitePolicy.wage).toBe('mid');
    const next = advanceDay(m);
    expect(next.managerPool.length).toBe(3);
  });
});
