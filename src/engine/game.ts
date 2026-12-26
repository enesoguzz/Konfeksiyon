import { brandDailySales, campaignEffect } from './brand';
import {
  BASE_MIN_WAGE,
  DAYS_PER_MONTH,
  MATERIALS,
  PRODUCTS,
  facilityByLevel,
  FACILITY_LEVELS,
  machineDefById,
  materialById,
  productById,
} from './data/catalog';
import { INVESTMENTS } from './data/investments';
import { DEFAULT_MOTTO, DEFAULT_PROFILE, MOTTO_MAX, NAME_MAX, OWNER_MAX, SIGN_COLORS, WALL_PAINTS } from './data/profile';
import { BRAND_LAUNCH_COST, BRAND_MIN_LEVEL, SITES, siteDefById } from './data/sites';
import { checkGoals, upgradeRequirements } from './goals';
import { rollRandomEvent, resolveEvent, scheduledEvents } from './events';
import {
  LOAN_MONTHLY_RATE,
  checkBankruptcy,
  collectReceivables,
  dailyOverhead,
  factoringBlocker,
  factoringQuote,
  marketDrift,
  maxLoan,
  monthEnd,
  totalDebt,
} from './finance';
import { clamp, earn, formatTL, log, materialPrice, newId, productMarketPrice, spend } from './helpers';
import {
  DEFAULT_POLICY, MANAGER_POOL_SIZE, VISIT, hqPolicy, makeManager, managerPay, policyLabel, refreshManagerPool, siteNote, sitePolicyOf, visitWait,
} from './managers';
import { rollSiteIssues } from './siteIssues';
import { checkOverdueOrders, dailyOffers, deliverOrder, expireOffers, freeStock, generateOffer, makeClient, notifyOrders, orderCutQuantity } from './orders';
import { createLot, lotMaterialNeeds, missingMaterials, runProductionDay } from './production';
import { Rng } from './rng';
import { OUTSOURCE_MIN_LEVEL, OUTSOURCE_SITE, outsourceDays, outsourceUnitCost, runSitesDay, siteBlocker, siteSetupCost } from './sites';
import type { Action, ActionResult, GameState } from './types';
import { dailyWorkerDrift, expectedWage, makeWorker, maybeQuit, refreshCandidates } from './workers';

export const SAVE_VERSION = 5;
export const DEFAULT_COMPANY_NAME = 'Kardeşler Konfeksiyon';

export interface NewGameOptions {
  seed?: number;
  companyName?: string;
}

/**
 * Yeni oyun: merdiven altı atölye, 2 düz makine, 1 overlok, 1 kesim masası,
 * 1 ütü; 5 çalışan ve biraz kumaş. Kasada 750 bin TL (yarısı enişteden borç). Yer: Merter, arka sokak.
 */
export function newGame(opts: NewGameOptions = {}): GameState {
  const seed = opts.seed ?? Math.floor(Math.random() * 2 ** 31);
  const s: GameState = {
    version: SAVE_VERSION,
    seed,
    rngState: seed,
    day: 1,
    companyName: opts.companyName?.trim() || DEFAULT_COMPANY_NAME,
    profile: { ...DEFAULT_PROFILE },
    cash: 750_000,
    reputation: 0.3,
    facilityLevel: 1,
    materials: Object.fromEntries(MATERIALS.map((m) => [m.id, 0])),
    stock: { good: {}, defect: {} },
    workers: [],
    candidates: [],
    machines: [],
    clients: [],
    orders: [],
    lots: [],
    receivables: [],
    loans: [],
    market: {
      sectorIndex: 1,
      usdTry: 43,
      priceLevel: 1,
      monthlyInflation: 0.025,
      materialShock: {},
      productTrend: {},
    },
    sites: [],
    shipments: [],
    sitePolicy: { ...DEFAULT_POLICY },
    sitePolicySet: false,
    managerPool: [],
    siteIssueDay: 0,
    particiGlut: 0,
    pendingEvents: [],
    eventCooldowns: {},
    unpaidWages: 0,
    daysInRed: 0,
    goalsDone: [],
    investments: [],
    overtime: false,
    taxMark: 0,
    tutorial: { dismissed: false },
    alertSeq: 0,
    log: [],
    stats: { totalRevenue: 0, totalExpenses: 0, unitsProduced: 0, ordersDelivered: 0, ordersLate: 0, badDebt: 0, exportDelivered: 0, taxPaid: 0, ledger: {} },
    nextId: 0,
  };
  const rng = new Rng(seed);

  for (const defId of ['kesimMasasi', 'duzMakine', 'duzMakine', 'overlok', 'utuMasasi']) {
    s.machines.push({ id: newId(s, 'm'), defId, condition: 0.8 });
  }
  const starters: [Parameters<typeof makeWorker>[2], number][] = [
    ['cutting', 0.55],
    ['sewing', 0.6],
    ['sewing', 0.5],
    ['sewing', 0.4],
    ['finishing', 0.5],
  ];
  for (const [role, skill] of starters) {
    const w = makeWorker(s, rng, role, skill);
    delete (w as { quip?: string }).quip;
    w.morale = 0.75;
    s.workers.push(w);
  }
  s.materials.penye = 400;
  s.materials.iplik = 80;
  s.materials.etiket = 500;
  s.materials.ambalaj = 500;

  for (let i = 0; i < 3; i++) s.clients.push(makeClient(s, rng, 'wholesaler'));
  refreshCandidates(s, rng);
  // İlk gün masada iki teklif olsun
  generateOffer(s, rng);
  generateOffer(s, rng);

  log(s, 'info', `🧵 ${s.companyName} Merter'de arka sokakta kapılarını açtı. Bodrum katta 5 makine, 5 çalışan ve bol umut var.`);
  s.rngState = rng.state;
  return s;
}

/** Bir günü ilerlet. Saf fonksiyon: girdi durumu değiştirilmez. */
export function advanceDay(state: GameState): GameState {
  if (state.gameOver) return state;
  const s = structuredClone(state);
  const rng = new Rng(s.rngState);
  s.day += 1;

  marketDrift(s, rng);
  scheduledEvents(s, rng);
  rollRandomEvent(s, rng);

  const report = runProductionDay(s, rng);
  if (report.finishedGood + report.finishedDefect > 0 && rng.chance(0.25)) {
    log(s, 'info', `🧵 Bugün ${report.finishedGood} sağlam, ${report.finishedDefect} defolu ürün çıktı.`);
  }

  runSitesDay(s, rng);
  if (s.sites.length > 0) {
    rollSiteIssues(s, rng);
    if (s.managerPool.length < MANAGER_POOL_SIZE || s.day % 14 === 0) refreshManagerPool(s, rng);
  }
  s.particiGlut *= 0.9;
  // Piyasa unutkandır: iş teslim etmeyenin adı yavaş yavaş silinir
  if (!s.investments.includes('lise')) s.reputation = clamp(s.reputation - 0.0012 * Math.max(0, s.reputation - 0.2), 0, 1);
  notifyOrders(s);

  spend(s, dailyOverhead(s), 'overhead');
  brandDailySales(s, rng);
  collectReceivables(s, rng);
  checkOverdueOrders(s);
  expireOffers(s);
  dailyOffers(s, rng);

  dailyWorkerDrift(s);
  for (const w of maybeQuit(s, rng)) {
    log(s, 'bad', `🚪 ${w.name} istifa etti. Giderken "burada değerimi bilmediniz" dedi.`);
  }
  if (s.day % 7 === 0) refreshCandidates(s, rng);
  if (s.day % DAYS_PER_MONTH === 0) monthEnd(s);

  checkBankruptcy(s);
  checkGoals(s);
  s.rngState = rng.state;
  return s;
}

/** Eksik malzemeyi satın al; para yetmezse hiçbir şey almaz ve gereken tutarı döner */
function buyMissing(s: GameState, productId: string, quantity: number, isFason: boolean): { ok: boolean; cost: number } {
  const missing = missingMaterials(s, productId, quantity, isFason);
  const lines = missing.map((m) => {
    // Kumaş top top, aksesuar koli koli gelir: yukarı yuvarla
    const qty = Math.ceil(m.missing);
    return { ...m, qty, cost: Math.round(materialPrice(s, m.materialId) * qty) };
  });
  const cost = lines.reduce((a, l) => a + l.cost, 0);
  if (cost > s.cash) return { ok: false, cost };
  for (const l of lines) {
    spend(s, l.cost, 'materials');
    s.materials[l.materialId] = (s.materials[l.materialId] ?? 0) + l.qty;
  }
  if (cost > 0) log(s, 'money', `Eksik malzeme alındı (${lines.map((l) => `${l.qty} ${materialById(l.materialId).unit} ${l.name}`).join(', ')}): ${formatTL(cost)}`);
  return { ok: true, cost };
}

/** Bir partinin bugünkü malzeme maliyeti (hepsini satın alsan) */
export function lotMaterialCost(s: GameState, productId: string, quantity: number, isFason: boolean): number {
  return Math.round(lotMaterialNeeds(productId, quantity, isFason).reduce((a, n) => a + n.qty * materialPrice(s, n.materialId), 0));
}

/** Bir parti için eksik malzemeyi bugün almanın tutarı */
export function missingMaterialCost(s: GameState, productId: string, quantity: number, isFason: boolean): number {
  return missingMaterials(s, productId, quantity, isFason).reduce((a, m) => a + Math.round(materialPrice(s, m.materialId) * Math.ceil(m.missing)), 0);
}

export function advanceDays(state: GameState, n: number): GameState {
  let s = state;
  for (let i = 0; i < n && !s.gameOver; i++) s = advanceDay(s);
  return s;
}

const fail = (state: GameState, message: string): ActionResult => ({ state, ok: false, message });

/**
 * Oyuncu eylemleri. Redux-tarzı reducer: her zaman yeni durum döner.
 * UI veya ileride bir sunucu aynı fonksiyonu çağırabilir.
 */
export function applyAction(state: GameState, action: Action): ActionResult {
  if (state.gameOver) return fail(state, 'Oyun bitti.');
  const s = structuredClone(state);
  const rng = new Rng(s.rngState);
  const done = (message?: string): ActionResult => {
    // Teslim, taşınma, açılış gibi eylemler hedefi o an tamamlayabilir
    checkGoals(s);
    s.rngState = rng.state;
    return { state: s, ok: true, message };
  };
  const facility = facilityByLevel(s.facilityLevel);

  switch (action.type) {
    case 'buyMaterial': {
      if (action.qty <= 0) return fail(state, 'Miktar geçersiz.');
      const def = materialById(action.materialId);
      const cost = Math.round(materialPrice(s, def.id) * action.qty);
      if (s.cash < cost) return fail(state, `Kasada yeterli para yok (${formatTL(cost)} lazım).`);
      spend(s, cost, 'materials');
      s.materials[def.id] = (s.materials[def.id] ?? 0) + action.qty;
      log(s, 'money', `🧶 ${action.qty} ${def.unit} ${def.name} alındı: ${formatTL(cost)}`);
      return done();
    }

    case 'buyForOrder': {
      const o = s.orders.find((x) => x.id === action.orderId);
      if (!o || o.status !== 'accepted') return fail(state, 'Sipariş aktif değil.');
      const p = productById(o.productId);
      if (p.minLevel > s.facilityLevel) return fail(state, `${p.name} ana atölyede dikilmiyor; haritadaki fabrikadan gelen stokla teslim edilir.`);
      const qty = orderCutQuantity(s, o);
      if (qty <= 0) return fail(state, 'Bu sipariş için kesilecek adet kalmadı.');
      const b = buyMissing(s, p.id, qty, o.isFason);
      if (!b.ok) return fail(state, `Malzeme için ${formatTL(b.cost)} lazım, kasa yetmiyor.`);
      createLot(s, p.id, qty, o.isFason, o.id);
      log(s, 'info', `✂️ ${qty} adet ${p.name} kesime girdi${o.isFason ? ' (fason, kumaş müşteriden)' : ''}.`);
      return done(b.cost > 0 ? `Malzeme alındı (${formatTL(b.cost)}), ${qty} adet kesime girdi.` : `${qty} adet kesime girdi.`);
    }

    case 'raiseWage': {
      const w = s.workers.find((x) => x.id === action.workerId);
      if (!w) return fail(state, 'İşçi bulunamadı.');
      w.wage = Math.round((w.wage * 1.1) / 500) * 500;
      w.morale = clamp(w.morale + 0.15, 0, 1);
      // Zam duyulur: diğerleri de bekler
      const envy = Math.min(0.015, 0.12 / s.workers.length);
      for (const o of s.workers) if (o.id !== w.id) o.morale = clamp(o.morale - envy, 0, 1);
      log(s, 'info', `${w.name} %10 zam aldı (${formatTL(w.wage)}/ay). Çay ocağında haber çabuk yayıldı.`);
      return done(`${w.name.split(' ')[0]} zam aldı.`);
    }

    case 'trainWorker': {
      const w = s.workers.find((x) => x.id === action.workerId);
      if (!w) return fail(state, 'İşçi bulunamadı.');
      if (w.skill >= 0.9) return fail(state, `${w.name} zaten usta, kursa gönderecek bir şey kalmadı.`);
      const cost = trainingCost(s);
      if (s.cash < cost) return fail(state, `Kurs ücreti ${formatTL(cost)}, kasa yetmiyor.`);
      spend(s, cost, 'wages');
      w.skill = Math.min(0.98, Math.round((w.skill + 0.07 + 0.05 * (1 - w.skill)) * 100) / 100);
      w.morale = clamp(w.morale + 0.05, 0, 1);
      log(s, 'money', `${w.name} usta yanında kursa gitti (${formatTL(cost)}). Becerisi arttı; maaş beklentisi de.`);
      return done(`${w.name.split(' ')[0]} kurstan döndü.`);
    }

    case 'giveBonus': {
      if (s.workers.length === 0) return fail(state, 'Prim verecek kimse yok.');
      const cost = bonusCost(s);
      if (s.cash < cost) return fail(state, `Prim için ${formatTL(cost)} lazım.`);
      spend(s, cost, 'wages');
      for (const w of s.workers) w.morale = clamp(w.morale + 0.18, 0, 1);
      log(s, 'money', `Herkese prim dağıtıldı: ${formatTL(cost)}. Atölyede bir neşe, radyonun sesi açıldı.`);
      return done('Prim dağıtıldı.');
    }

    case 'setOvertime': {
      s.overtime = action.on;
      log(s, 'info', action.on ? 'Fazla mesai başladı: akşam yedide paydos yok, yemek şirketine ek sipariş verildi.' : 'Fazla mesai bitti, herkes akşam yemeğine evinde.');
      return done(action.on ? 'Mesai açıldı: kapasite %25 arttı.' : 'Mesai kapandı.');
    }

    case 'setShelf': {
      if (!s.brand) return fail(state, 'Önce bir marka kurmalısın.');
      if (action.on) delete s.brand.offShelf[action.productId];
      else s.brand.offShelf[action.productId] = true;
      return done();
    }

    case 'setPriceTier': {
      if (!s.brand) return fail(state, 'Önce bir marka kurmalısın.');
      s.brand.priceTier = action.tier;
      return done();
    }

    case 'invest': {
      const def = INVESTMENTS.find((d) => d.id === action.investmentId);
      if (!def) return fail(state, 'Böyle bir yatırım yok.');
      if (s.investments.includes(def.id)) return fail(state, 'Bu yatırım zaten yapıldı.');
      if (s.facilityLevel < def.minLevel) return fail(state, `Önce "${facilityByLevel(def.minLevel).name}" olmalısın.`);
      const cost = Math.round(def.cost * s.market.priceLevel);
      if (s.cash < cost) return fail(state, `${def.name} için ${formatTL(cost)} lazım.`);
      spend(s, cost, 'investments');
      s.investments.push(def.id);
      log(s, 'good', `${def.name} kuruldu (${formatTL(cost)}). ${def.effect}`);
      return done(`${def.name} hazır.`);
    }

    case 'outsource': {
      if (s.facilityLevel < OUTSOURCE_MIN_LEVEL) return fail(state, `Fason vermek için "${facilityByLevel(OUTSOURCE_MIN_LEVEL).name}" olmalısın.`);
      const p = productById(action.productId);
      if (p.category === 'home') return fail(state, 'Ev tekstili fasona verilmiyor; Denizli\'deki fabrikada üretilir.');
      if (!Number.isInteger(action.qty) || action.qty <= 0) return fail(state, 'Adet geçersiz.');
      const cost = Math.round(outsourceUnitCost(s, p.id) * action.qty);
      if (s.cash < cost) return fail(state, `Kumaş ve fason dikim için ${formatTL(cost)} lazım.`);
      spend(s, cost, 'outsourcing');
      const good = Math.round(action.qty * (1 - 0.05 * rng.range(0.6, 1.6)));
      const days = outsourceDays(p.id, action.qty);
      s.stock.defect[p.id] = (s.stock.defect[p.id] ?? 0) + (action.qty - good);
      s.shipments.push({ from: OUTSOURCE_SITE, productId: p.id, qty: good, arriveDay: s.day + days });
      log(s, 'money', `${action.qty} adet ${p.name} fasona verildi: ${formatTL(cost)}. Fasoncu "${days} güne hazır abi" dedi.`);
      return done(`Fasona verildi, ${days} gün sonra depoda.`);
    }

    case 'dismissTutorial': {
      s.tutorial.dismissed = true;
      return done();
    }

    case 'setProfile': {
      if (action.companyName !== undefined) {
        const name = action.companyName.trim().slice(0, NAME_MAX);
        if (!name) return fail(state, 'Tabela boş kalmasın.');
        s.companyName = name;
      }
      if (action.ownerName !== undefined) s.profile.ownerName = action.ownerName.trim().slice(0, OWNER_MAX);
      if (action.wall !== undefined) {
        if (!WALL_PAINTS.some((w) => w.id === action.wall)) return fail(state, 'Böyle bir boya yok.');
        s.profile.wall = action.wall;
      }
      if (action.sign !== undefined) {
        if (!SIGN_COLORS.some((c) => c.id === action.sign)) return fail(state, 'Böyle bir levha yok.');
        s.profile.sign = action.sign;
      }
      if (action.motto !== undefined) s.profile.motto = action.motto.trim().slice(0, MOTTO_MAX).toLocaleUpperCase('tr-TR') || DEFAULT_MOTTO;
      return done();
    }

    case 'ackWin': {
      if (s.won) s.won.seen = true;
      return done();
    }

    case 'hireWorker': {
      const c = s.candidates[action.candidateIndex];
      if (!c) return fail(state, 'Aday bulunamadı.');
      if (s.workers.length >= facility.maxWorkers) return fail(state, `${facility.name} en fazla ${facility.maxWorkers} kişi alır.`);
      s.candidates.splice(action.candidateIndex, 1);
      const { quip: _q, ...worker } = c as typeof c & { quip?: string };
      worker.hiredDay = s.day;
      s.workers.push(worker);
      log(s, 'good', `🤝 ${worker.name} işe başladı (${formatTL(worker.wage)}/ay).`);
      return done();
    }

    case 'fireWorker': {
      const w = s.workers.find((x) => x.id === action.workerId);
      if (!w) return fail(state, 'İşçi bulunamadı.');
      // Kıdem tazminatı: 1 yıldan fazla çalıştıysa her yıl için bir maaş
      const years = Math.floor((s.day - w.hiredDay) / 360);
      const severance = w.insured ? years * w.wage : 0;
      spend(s, severance, 'wages');
      s.workers = s.workers.filter((x) => x.id !== w.id);
      for (const o of s.workers) o.morale = clamp(o.morale - 0.03, 0, 1);
      log(s, 'info', `👋 ${w.name} ile yollar ayrıldı.${severance > 0 ? ` Tazminat: ${formatTL(severance)}` : ''}`);
      return done();
    }

    case 'setInsured': {
      const w = s.workers.find((x) => x.id === action.workerId);
      if (!w) return fail(state, 'İşçi bulunamadı.');
      w.insured = action.insured;
      return done();
    }

    case 'buyMachine': {
      const def = machineDefById(action.machineDefId);
      if (def.minLevel > s.facilityLevel) return fail(state, `Bu makine için ${facilityByLevel(def.minLevel).name} seviyesi gerekli.`);
      if (s.machines.length >= facility.maxMachines) return fail(state, 'Atölyede makine koyacak yer kalmadı.');
      const price = Math.round(def.price * (0.5 + 0.5 * (s.market.usdTry / 43)));
      if (s.cash < price) return fail(state, `Yeterli para yok (${formatTL(price)}).`);
      spend(s, price, 'machines');
      s.machines.push({ id: newId(s, 'm'), defId: def.id, condition: 1 });
      log(s, 'money', `⚙️ Yeni ${def.name} alındı: ${formatTL(price)}`);
      return done();
    }

    case 'sellMachine': {
      const m = s.machines.find((x) => x.id === action.machineId);
      if (!m) return fail(state, 'Makine bulunamadı.');
      const def = machineDefById(m.defId);
      const price = Math.round(def.price * 0.4 * m.condition);
      earn(s, price, 'assetSales');
      s.machines = s.machines.filter((x) => x.id !== m.id);
      log(s, 'money', `🔧 ${def.name} ikinci el satıldı: ${formatTL(price)}`);
      return done();
    }

    case 'repairMachine': {
      const m = s.machines.find((x) => x.id === action.machineId);
      if (!m) return fail(state, 'Makine bulunamadı.');
      const def = machineDefById(m.defId);
      const cost = Math.round(def.price * 0.15 * (1 - m.condition) * s.market.priceLevel + 1500);
      if (s.cash < cost) return fail(state, 'Servis parası yok.');
      spend(s, cost, 'machines');
      m.condition = 1;
      m.brokenUntilDay = undefined;
      log(s, 'money', `🔧 ${def.name} bakımdan geçti: ${formatTL(cost)}`);
      return done();
    }

    case 'acceptOrder': {
      const o = s.orders.find((x) => x.id === action.orderId);
      if (!o || o.status !== 'offered') return fail(state, 'Teklif artık geçerli değil.');
      o.status = 'accepted';
      const c = s.clients.find((x) => x.id === o.clientId)!;
      log(s, 'good', `✍️ ${c.name} siparişi kabul edildi: ${o.quantity} ${productById(o.productId).name}, teslim ${o.dueDay - s.day} gün içinde.`);
      return done();
    }

    case 'declineOrder': {
      const o = s.orders.find((x) => x.id === action.orderId);
      if (!o || o.status !== 'offered') return fail(state, 'Teklif artık geçerli değil.');
      o.status = 'cancelled';
      return done();
    }

    case 'startLot': {
      const p = productById(action.productId);
      if (p.minLevel > s.facilityLevel) return fail(state, `${p.name} için ${facilityByLevel(p.minLevel).name} gerekli.`);
      if (!Number.isInteger(action.quantity) || action.quantity <= 0) return fail(state, 'Adet geçersiz.');
      let isFason = false;
      if (action.orderId) {
        const o = s.orders.find((x) => x.id === action.orderId);
        if (!o || o.status !== 'accepted') return fail(state, 'Sipariş aktif değil.');
        if (o.productId !== p.id) return fail(state, 'Ürün siparişle uyuşmuyor.');
        isFason = o.isFason;
      }
      if (action.autoBuy) {
        const b = buyMissing(s, p.id, action.quantity, isFason);
        if (!b.ok) return fail(state, `Malzeme için ${formatTL(b.cost)} lazım, kasa yetmiyor.`);
      }
      const missing = missingMaterials(s, p.id, action.quantity, isFason);
      if (missing.length > 0) {
        return fail(state, `Eksik malzeme: ${missing.map((m) => `${m.name} (${Math.ceil(m.missing)})`).join(', ')}`);
      }
      createLot(s, p.id, action.quantity, isFason, action.orderId);
      log(s, 'info', `✂️ ${action.quantity} adet ${p.name} kesime girdi${isFason ? ' (fason, kumaş müşteriden)' : ''}.`);
      return done();
    }

    case 'deliverOrder': {
      const r = deliverOrder(s, action.orderId);
      return r.ok ? done(r.message) : fail(state, r.message);
    }

    case 'sellStock': {
      const pool = action.quality === 'good' ? s.stock.good : s.stock.defect;
      const have = pool[action.productId] ?? 0;
      // Siparişe ayrılmış sağlam mal particiye gitmez
      const sellable = action.quality === 'good' ? freeStock(s, action.productId) : have;
      const qty = Math.min(sellable, Math.floor(action.qty));
      if (qty <= 0) return fail(state, have > 0 ? 'Bu mal siparişe ayrılmış.' : 'Satacak stok yok.');
      // Partici (stok alıcısı) çok mal görünce fiyatı kırar
      const base = productMarketPrice(s, action.productId) * (action.quality === 'good' ? 0.72 : 0.3);
      // Son günlerde döktüğün mal da hesaba girer: piyasa doydukça fiyat düşer
      const bulkDiscount = clamp(1 - (s.particiGlut + qty) / particiCapacity(s), 0.3, 1);
      s.particiGlut += qty;
      const amount = Math.round(qty * base * bulkDiscount);
      pool[action.productId] = have - qty;
      earn(s, amount, 'stockSales');
      log(s, 'money', `🏷️ ${qty} adet ${action.quality === 'good' ? '' : 'defolu '}${productById(action.productId).name} partiye satıldı: ${formatTL(amount)}`);
      return done();
    }

    case 'takeLoan': {
      const limit = maxLoan(s) - totalDebt(s);
      if (action.amount <= 0 || action.amount > limit) return fail(state, `Banka en fazla ${formatTL(Math.max(0, limit))} verir.`);
      s.loans.push({ id: newId(s, 'l'), principal: action.amount, remaining: action.amount, monthlyRate: LOAN_MONTHLY_RATE, takenDay: s.day });
      s.cash += action.amount; // kredi gelir değildir
      log(s, 'money', `🏦 ${formatTL(action.amount)} KOBİ kredisi çekildi (aylık %${(LOAN_MONTHLY_RATE * 100).toFixed(1)}).`);
      return done();
    }

    case 'repayLoan': {
      const l = s.loans.find((x) => x.id === action.loanId);
      if (!l) return fail(state, 'Kredi bulunamadı.');
      const amt = Math.min(action.amount, l.remaining, Math.max(0, s.cash));
      if (amt <= 0) return fail(state, 'Ödeyecek para yok.');
      s.cash -= amt;
      l.remaining -= amt;
      if (l.remaining <= 0.5) s.loans = s.loans.filter((x) => x.id !== l.id);
      log(s, 'money', `🏦 Krediye ${formatTL(amt)} ödendi.`);
      return done();
    }

    case 'upgradeFacility': {
      const next = FACILITY_LEVELS.find((f) => f.level === s.facilityLevel + 1);
      if (!next) return fail(state, 'Zaten en büyük tesistesin.');
      const cost = Math.round(next.upgradeCost * s.market.priceLevel);
      if (s.cash < cost) return fail(state, `${next.name} için ${formatTL(cost)} lazım.`);
      const req = upgradeRequirements(s.facilityLevel);
      if (s.stats.ordersDelivered < req.delivered) {
        return fail(state, `Mal sahibi referans istiyor: en az ${req.delivered} sipariş teslim etmiş olmalısın (şu an ${s.stats.ordersDelivered}).`);
      }
      if (s.reputation + 1e-9 < req.reputation) return fail(state, `Piyasada henüz yeterince tanınmıyorsun (itibar en az %${Math.round(req.reputation * 100)} olmalı).`);
      spend(s, cost, 'facility');
      s.facilityLevel = next.level;
      log(s, 'good', `🏭 Tebrikler! Artık bir "${next.name}"sın. ${next.description}`);
      return done();
    }

    case 'launchBrand': {
      if (s.brand) return fail(state, 'Zaten bir markan var.');
      if (s.facilityLevel < BRAND_MIN_LEVEL) return fail(state, `Marka için en az ${facilityByLevel(BRAND_MIN_LEVEL).name} seviyesi gerekli.`);
      const cost = Math.round(BRAND_LAUNCH_COST * s.market.priceLevel);
      if (s.cash < cost) return fail(state, `Marka tescili, logo, etiket ve internet mağazası için ${formatTL(cost)} lazım.`);
      const name = action.name.trim();
      if (name.length < 2) return fail(state, 'Marka adı çok kısa.');
      spend(s, cost, 'marketing');
      s.brand = { name, awareness: 0.03, retailMarkup: 1.6, launchedDay: s.day, unitsSold: 0, revenue: 0, recentRevenue: 0, offShelf: {}, priceTier: 'mid' };
      log(s, 'good', `✨ "${name}" markası doğdu! Ajans logoya 14 revizyon yaptı, sonunda ilk taslak seçildi.`);
      return done();
    }

    case 'runCampaign': {
      if (!s.brand) return fail(state, 'Önce bir marka kurmalısın.');
      if (action.budget <= 0 || s.cash < action.budget) return fail(state, 'Bütçe geçersiz.');
      spend(s, action.budget, 'marketing');
      const gain = campaignEffect(s, action.budget) * (1 - s.brand.awareness);
      s.brand.awareness = clamp(s.brand.awareness + gain, 0, 1);
      log(s, 'money', `📣 Reklam kampanyası (${formatTL(action.budget)}): marka itibarı +%${(gain * 100).toFixed(1)}. Bir fenomen ürünü "hediye" aldı.`);
      return done();
    }

    case 'openSite': {
      const def = SITES.find((d) => d.id === action.siteId);
      if (!def) return fail(state, 'Böyle bir yer yok.');
      const blocker = siteBlocker(s, def);
      if (blocker) return fail(state, blocker);
      const cost = siteSetupCost(s, def);
      if (s.cash < cost) return fail(state, `${def.name} için ${formatTL(cost)} lazım.`);
      spend(s, cost, 'facility');
      // İlk şube: Merter'de kurduğun düzen şablon olur
      if (!s.sitePolicySet) {
        s.sitePolicy = hqPolicy(s);
        s.sitePolicySet = true;
        log(s, 'info', `Merter'deki düzenin şube şablonu oldu: ${policyLabel(s.sitePolicy)}. Yeni şubeler bu düzenle açılır; haritadan değiştirebilirsin.`);
      }
      s.sites.push({ defId: def.id, openedDay: s.day, rate: def.kind === 'factory' ? 0.5 : 1, huzur: 0.65, notes: [] });
      if (s.managerPool.length < MANAGER_POOL_SIZE) refreshManagerPool(s, rng);
      log(
        s,
        'good',
        def.kind === 'factory'
          ? `${def.name} açıldı. Haritadan bir müdür ata ve ne dikileceğini seç; mal ${def.shipDays > 0 ? `${def.shipDays} günde` : 'aynı gün'} depoya gelir.`
          : `${def.name} açıldı. Vitrine ilk ${s.brand?.name ?? ''} tabelası asıldı, esnaf hayırlı olsuna geldi.`,
      );
      return done(`${def.short} açıldı.`);
    }

    case 'closeSite': {
      const site = s.sites.find((x) => x.defId === action.siteId);
      if (!site) return fail(state, 'Burası açık değil.');
      const def = siteDefById(site.defId);
      // Çıkış masrafı: bir aylık gider (kira ihbarı, tazminatlar)
      const exit = Math.round(def.monthlyCost * (def.fx ? s.market.usdTry / 43 : s.market.priceLevel));
      spend(s, exit, 'sites');
      s.sites = s.sites.filter((x) => x.defId !== def.id);
      if (s.visit?.siteId === def.id) s.visit = undefined;
      log(s, 'info', `${def.name} kapatıldı. Çıkış masrafı: ${formatTL(exit)}. Yoldaki mallar yine de depoya gelecek.`);
      return done(`${def.short} kapatıldı.`);
    }

    case 'setSiteProduction': {
      const site = s.sites.find((x) => x.defId === action.siteId);
      if (!site) return fail(state, 'Burası açık değil.');
      const def = siteDefById(site.defId);
      if (def.kind !== 'factory') return fail(state, 'Burası üretim yeri değil.');
      if (action.productId !== undefined && !def.products.includes(action.productId)) return fail(state, 'Bu tesis o ürünü dikmiyor.');
      site.productId = action.productId;
      site.rate = clamp(action.rate, 0, 1);
      return done();
    }

    case 'assignManager': {
      const site = s.sites.find((x) => x.defId === action.siteId);
      if (!site) return fail(state, 'Burası açık değil.');
      const m = s.managerPool.find((x) => x.id === action.candidateId);
      if (!m) return fail(state, 'Aday başka işe girmiş.');
      const def = siteDefById(site.defId);
      const old = site.manager;
      // Görevden alınan müdüre bir maaş tazminat
      if (old) spend(s, managerPay(s, def, old), 'sites');
      s.managerPool = s.managerPool.filter((x) => x.id !== m.id);
      s.managerPool.push(makeManager(s, rng));
      const { quip: _q, ...manager } = m;
      site.manager = { ...manager, hiredDay: s.day };
      siteNote(s, site, `${m.name} müdür oldu.${old ? ` ${old.name} tazminatını alıp ayrıldı.` : ''}`);
      log(s, 'good', `${def.short} şubesinin yeni müdürü ${m.name} (${formatTL(managerPay(s, def, m))}/ay).`);
      return done(`${m.name.split(' ')[0]} işe başladı.`);
    }

    case 'dismissManager': {
      const site = s.sites.find((x) => x.defId === action.siteId);
      if (!site?.manager) return fail(state, 'Bu şubede müdür yok.');
      const def = siteDefById(site.defId);
      const old = site.manager;
      const severance = managerPay(s, def, old);
      spend(s, severance, 'sites');
      site.manager = undefined;
      siteNote(s, site, `${old.name} görevden alındı.`);
      log(s, 'info', `${def.short} müdürü ${old.name} ile yollar ayrıldı. Tazminat: ${formatTL(severance)}. Yenisi gelene kadar usta başı idare edecek.`);
      return done(`${def.short} müdürsüz kaldı.`);
    }

    case 'setTemplate': {
      s.sitePolicy = { ...action.policy };
      s.sitePolicySet = true;
      return done();
    }

    case 'templateFromHq': {
      s.sitePolicy = hqPolicy(s);
      s.sitePolicySet = true;
      return done(`Şablon Merter'den alındı: ${policyLabel(s.sitePolicy)}.`);
    }

    case 'setSitePolicy': {
      const site = s.sites.find((x) => x.defId === action.siteId);
      if (!site) return fail(state, 'Burası açık değil.');
      site.policy = action.policy ? { ...action.policy } : undefined;
      return done(action.policy ? undefined : `Şube şablona döndü: ${policyLabel(sitePolicyOf(s, site))}.`);
    }

    case 'visitSite': {
      const site = s.sites.find((x) => x.defId === action.siteId);
      if (!site) return fail(state, 'Burası açık değil.');
      const wait = visitWait(s);
      if (wait > 0) return fail(state, `Daha yeni sahadaydın; Merter'deki işler ${wait} gün daha seni bekliyor.`);
      const def = siteDefById(site.defId);
      s.visit = { siteId: def.id, untilDay: s.day + VISIT.days };
      siteNote(s, site, `Patron ${VISIT.days} günlüğüne sahaya indi.`);
      log(s, 'info', `${def.short} şubesine indin. ${VISIT.days} gün boyunca işin başındasın; kadro toparlandı, hat hızlandı.`);
      return done(`${VISIT.days} gün ${def.short} şubesindesin.`);
    }

    case 'resolveEvent': {
      const r = resolveEvent(s, rng, action.instanceId, action.choiceId);
      return r.ok ? done(r.message) : fail(state, r.message);
    }

    case 'factorReceivable': {
      const r = s.receivables.find((x) => x.id === action.receivableId);
      if (!r) return fail(state, 'Alacak açık değil.');
      const blocker = factoringBlocker(s, r);
      if (blocker) return fail(state, blocker);
      const amount = factoringQuote(s, r);
      // Rüculu kırdırma: para bugün gelir ama çek vadesinde ödenmezse banka geri alır
      r.factored = { day: s.day, paid: amount };
      earn(s, amount, 'orderSales');
      log(s, 'money', `🧾 Çek kırdırıldı: ${formatTL(r.amount)} yerine ${formatTL(amount)} alındı. Vadesinde ödenmezse banka geri ister.`);
      return done(`Kasaya ${formatTL(amount)} girdi. Çek ödenmezse banka geri alır.`);
    }
  }
}

/** Particinin fiyat kırmadan kaldırabildiği mal (adet): tesis büyüdükçe daha büyük alıcılara ulaşırsın */
export function particiCapacity(s: GameState): number {
  return 8000 * ([0, 1, 1.5, 2, 3, 4][s.facilityLevel] ?? 4) * (s.investments.includes('lojistik') ? 2 : 1);
}

/** Bir işçiyi kursa göndermenin bedeli */
export function trainingCost(s: GameState): number {
  return Math.round(18_000 * s.market.priceLevel);
}

/** Herkese prim: kişi başı yarım asgari ücretin üçte biri */
export function bonusCost(s: GameState): number {
  return Math.round(s.workers.length * 6_000 * s.market.priceLevel);
}

/** İşçinin maaşı piyasanın neresinde? (1 = tam piyasa) */
export function wageRatio(s: GameState, w: { wage: number; skill: number }): number {
  return w.wage / expectedWage(s, w.skill);
}

/** UI için özet göstergeler */
export function summary(s: GameState) {
  const openReceivables = s.receivables.filter((r) => r.status === 'open' && !r.factored).reduce((a, r) => a + r.amount, 0);
  return {
    cash: s.cash,
    debt: totalDebt(s),
    openReceivables,
    netWorthApprox: s.cash + openReceivables - totalDebt(s),
    facility: facilityByLevel(s.facilityLevel),
    minWage: Math.round(BASE_MIN_WAGE * s.market.priceLevel),
    productPrices: Object.fromEntries(PRODUCTS.map((p) => [p.id, productMarketPrice(s, p.id)])),
  };
}
