import {
  FACILITY_LEVELS,
  INVESTMENTS,
  MACHINES,
  PRODUCTS,
  SITES,
  STAGES,
  advanceDay,
  applyAction,
  estimatedDailyOutput,
  facilityByLevel,
  factoringBlocker,
  freeStock,
  maxLoan,
  monthlyPayroll,
  offerEstimate,
  orderCutQuantity,
  productMarketPrice,
  readyForOrder,
  seasonFactor,
  siteBlocker,
  siteSetupCost,
  siteUnitCost,
  stageCapacity,
  totalDebt,
  upgradeRequirements,
  wageRatio,
  type FactorySiteDef,
  type GameState,
  type StageId,
} from '../index';

/** Botun seçimli olaylardaki tercihi (yoksa ilk seçenek): temkinli ama cimri olmayan bir patron */
const PREFERRED: Record<string, string> = {
  kumas_firsati: 'gec',
  acil_is: 'red',
  toplu_zam: 'prim',
  fiyat_pazarligi: 'pesin',
  rakip_kapaniyor: 'karisma',
  cirak: 'alma',
  taklit: 'duyur',
  fenomen: 'yok',
  early_pay_discount: 'wait',
  relative_job: 'refuse',
};

export interface BotStyle {
  /** Her alacağı hemen kırdırmayı dener (denge testi: çek kırdırma açığı) */
  factorEverything?: boolean;
  /** Şube, marka, mağaza ve yatırımları kullanır */
  expand?: boolean;
}

/**
 * "Makul oyuncu" botu: denge testi ve duman testi için.
 * Yetişecek ve kâr bırakacak işleri alır, darboğaza göre adam ve makine alır,
 * ayrılanın yerini doldurur; `expand` ile marka, mağaza, şube ve yatırım da yapar.
 */
export function botTurn(state: GameState, style: BotStyle = {}): GameState {
  let s = state;
  const act = (a: Parameters<typeof applyAction>[1]) => {
    const r = applyAction(s, a);
    if (r.ok) s = r.state;
    return r.ok;
  };
  for (const e of s.pendingEvents) {
    const pick = PREFERRED[e.eventId];
    act({ type: 'resolveEvent', instanceId: e.instanceId, choiceId: e.choices.some((c) => c.id === pick) ? pick : e.choices[0].id });
  }

  for (const o of s.orders.filter((x) => x.status === 'offered')) {
    const est = offerEstimate(s, o);
    const c = s.clients.find((x) => x.id === o.clientId)!;
    // Vadeli işte ödeme güveni düşük müşteriden uzak dur
    if (o.paymentTermDays > 0 && c.reliability < 0.7) continue;
    if (est.fits === 'yes' && est.profit > 0) act({ type: 'acceptOrder', orderId: o.id });
  }
  for (const o of s.orders.filter((x) => x.status === 'accepted')) {
    const siteOnly = PRODUCTS.find((p) => p.id === o.productId)!.minLevel > s.facilityLevel;
    const inProgress = s.lots.filter((l) => l.orderId === o.id).some((l) => l.queue.cutting + l.queue.sewing + l.queue.finishing > 0);
    if (!siteOnly && !inProgress && orderCutQuantity(s, o) > 0) act({ type: 'buyForOrder', orderId: o.id });
    const ready = readyForOrder(s, o.id);
    const busy = s.lots.filter((l) => l.orderId === o.id).some((l) => l.queue.cutting + l.queue.sewing + l.queue.finishing > 0);
    if (ready >= Math.ceil(o.quantity * 0.97) || (!busy && !siteOnly && ready >= Math.ceil(o.quantity * 0.9))) {
      act({ type: 'deliverOrder', orderId: o.id });
    }
  }
  for (const [pid, n] of Object.entries(s.stock.defect)) if (n > 0) act({ type: 'sellStock', productId: pid, qty: n, quality: 'defect' });

  const reserve = monthlyPayroll(s) * 0.8 + 100_000 * s.market.priceLevel;
  const open = () => s.receivables.filter((x) => x.status === 'open' && !factoringBlocker(s, x)).sort((a, b) => a.dueDay - b.dueDay);
  if (style.factorEverything) {
    for (const r of open()) act({ type: 'factorReceivable', receivableId: r.id });
  }
  if (s.cash < reserve) {
    const r = open()[0];
    if (r) act({ type: 'factorReceivable', receivableId: r.id });
    else {
      const room = maxLoan(s) - totalDebt(s);
      if (room > 50_000) act({ type: 'takeLoan', amount: Math.min(room, Math.round(reserve)) });
    }
  }
  for (const l of s.loans) if (s.cash > reserve * 4 + l.remaining) act({ type: 'repayLoan', loanId: l.id, amount: l.remaining });

  // Büyüme: darboğaz aşamasına adam ya da makine
  const facility = facilityByLevel(s.facilityLevel);
  const spare = () => s.cash - reserve * 2;
  const cap = stageCapacity(s);
  const ref = PRODUCTS.find((p) => p.minLevel <= s.facilityLevel)!;
  const bottleneck = [...STAGES].sort((a, b) => cap[a] / ref.minutes[a] - cap[b] / ref.minutes[b])[0] as StageId;
  const seatsOf = (st: StageId) => s.machines.reduce((a, m) => a + (MACHINES.find((d) => d.id === m.defId)!.stage === st ? MACHINES.find((d) => d.id === m.defId)!.seats : 0), 0);
  const workersOf = (st: StageId) => s.workers.filter((w) => w.role === st).length;
  const busyLine = s.lots.length > 0 || s.orders.some((o) => o.status === 'accepted');
  if ((busyLine || s.workers.length < 5) && spare() > 250_000 * s.market.priceLevel) {
    if (workersOf(bottleneck) >= seatsOf(bottleneck)) {
      if (s.machines.length < facility.maxMachines) {
        const best = MACHINES.filter((d) => d.stage === bottleneck && d.minLevel <= s.facilityLevel && d.price * s.market.priceLevel < spare()).sort((a, b) => b.speed * b.seats - a.speed * a.seats)[0];
        if (best) act({ type: 'buyMachine', machineDefId: best.id });
      }
    } else if (s.workers.length < facility.maxWorkers) {
      const idx = s.candidates.findIndex((c) => c.role === bottleneck);
      if (idx >= 0) act({ type: 'hireWorker', candidateIndex: idx });
    }
  }
  // Maaşı piyasanın altında kalan iyi ustaya zam
  for (const w of s.workers) if (w.morale < 0.5 && wageRatio(s, w) < 0.95 && spare() > 0) act({ type: 'raiseWage', workerId: w.id });

  const next = FACILITY_LEVELS.find((f) => f.level === s.facilityLevel + 1);
  if (next) {
    const req = upgradeRequirements(s.facilityLevel);
    if (spare() > next.upgradeCost * s.market.priceLevel * 1.5 && s.stats.ordersDelivered >= req.delivered && s.reputation >= req.reputation) act({ type: 'upgradeFacility' });
  }

  if (style.expand) {
    if (!s.brand && s.facilityLevel >= 2 && spare() > 1_200_000 * s.market.priceLevel) act({ type: 'launchBrand', name: 'Deneme' });
    for (const d of SITES) {
      if (s.sites.some((x) => x.defId === d.id) || siteBlocker(s, d)) continue;
      if (spare() > siteSetupCost(s, d) * 2) act({ type: 'openSite', siteId: d.id });
    }
    for (const inv of INVESTMENTS) {
      if (!s.investments.includes(inv.id) && s.facilityLevel >= inv.minLevel && spare() > inv.cost * s.market.priceLevel * 2.5) act({ type: 'invest', investmentId: inv.id });
    }
    // Müdürsüz şubeye en becerikli adayı ata
    for (const site of s.sites) {
      if (site.manager || s.managerPool.length === 0) continue;
      const best = [...s.managerPool].sort((x, y) => y.skill - x.skill)[0];
      act({ type: 'assignManager', siteId: site.defId, candidateId: best.id });
    }
    // Şube fabrikaları: en çok kâr bırakan ürünü diksin, depo şişerse yavaşlasın
    for (const site of s.sites) {
      const d = SITES.find((x) => x.id === site.defId)!;
      if (d.kind !== 'factory') continue;
      const f = d as FactorySiteDef;
      const best = [...f.products].sort(
        (a, b) => productMarketPrice(s, b) * seasonFactor(b, s.day + 30) - siteUnitCost(s, f, b) - (productMarketPrice(s, a) * seasonFactor(a, s.day + 30) - siteUnitCost(s, f, a)),
      )[0];
      const glut = freeStock(s, best) > 40_000 * s.facilityLevel;
      const want = { productId: best, rate: glut ? 0.15 : 1 };
      if (site.productId !== want.productId || site.rate !== want.rate) act({ type: 'setSiteProduction', siteId: site.defId, ...want });
    }
    // Hat boşsa mevsimin malından stoğa üret (marka varsa)
    if (s.brand && s.lots.length === 0 && spare() > 0) {
      const p = PRODUCTS.filter((x) => x.minLevel <= s.facilityLevel).sort((a, b) => seasonFactor(b.id, s.day + 20) - seasonFactor(a.id, s.day + 20))[0];
      const q = Math.max(50, estimatedDailyOutput(s, p.id) * 3);
      if (freeStock(s, p.id) < q * 6) act({ type: 'startLot', productId: p.id, quantity: q, autoBuy: true });
    }
    // Depo şiştiyse fazlasını particiye
    for (const p of PRODUCTS) {
      const free = freeStock(s, p.id);
      const keep = s.brand ? 30_000 * s.facilityLevel : 0;
      if (free > keep + 500) act({ type: 'sellStock', productId: p.id, qty: Math.min(free - keep, 3000 * s.facilityLevel), quality: 'good' });
    }
  }
  return advanceDay(s);
}
