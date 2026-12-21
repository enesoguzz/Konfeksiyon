import { materialById, productById } from './data/catalog';
import { clamp, newId } from './helpers';
import type { Rng } from './rng';
import type { GameState, Lot, StageId } from './types';
import { STAGES } from './types';
import { avgMorale, avgSkill, stageCapacity } from './workers';

/**
 * Üretim hattı: Hammadde → Kesim → Dikim → Ütü & Paket → Mamul.
 * Her gün aşamalar sondan başa işlenir; böylece bir parça aynı gün hem kesilip
 * hem dikilemez (gerçekte de kesilen pastal ertesi gün banda girer).
 */

/** Partinin ihtiyaç duyduğu malzemeler. Fason işte kumaşı müşteri getirir, biz sadece ipliği koyarız. */
export function lotMaterialNeeds(productId: string, quantity: number, isFason: boolean) {
  const p = productById(productId);
  return p.bom
    .filter((b) => !isFason || b.materialId === 'iplik')
    .map((b) => ({ materialId: b.materialId, qty: Math.ceil(b.qty * quantity * 100) / 100 }));
}

export function missingMaterials(s: GameState, productId: string, quantity: number, isFason: boolean) {
  return lotMaterialNeeds(productId, quantity, isFason)
    .map((n) => ({ ...n, have: s.materials[n.materialId] ?? 0 }))
    .filter((n) => n.have + 1e-9 < n.qty)
    .map((n) => ({ materialId: n.materialId, name: materialById(n.materialId).name, missing: n.qty - n.have }));
}

export function createLot(
  s: GameState,
  productId: string,
  quantity: number,
  isFason: boolean,
  orderId?: string,
): Lot {
  for (const n of lotMaterialNeeds(productId, quantity, isFason)) {
    s.materials[n.materialId] = Math.max(0, (s.materials[n.materialId] ?? 0) - n.qty);
  }
  const lot: Lot = {
    id: newId(s, 'lot'),
    productId,
    quantity,
    orderId,
    isFason,
    queue: { cutting: quantity, sewing: 0, finishing: 0 },
    progress: { cutting: 0, sewing: 0, finishing: 0 },
    done: 0,
    defects: 0,
    startedDay: s.day,
  };
  s.lots.push(lot);
  return lot;
}

export function lotIsFinished(l: Lot): boolean {
  return l.queue.cutting + l.queue.sewing + l.queue.finishing === 0;
}

/** Dikim kalitesine göre defo (2. kalite) oranı */
export function defectRate(s: GameState): number {
  const skill = avgSkill(s, 'sewing');
  const morale = avgMorale(s);
  const base = clamp(0.1 - 0.09 * skill + (1 - morale) * 0.04 + (s.overtime ? 0.015 : 0), 0.01, 0.25);
  return s.investments.includes('kalite') ? base * 0.6 : base;
}

/** Lotların öncelik sırası: siparişe bağlı ve teslimi yakın olanlar önce */
function prioritizedLots(s: GameState): Lot[] {
  const due = (l: Lot) => {
    if (!l.orderId) return Number.MAX_SAFE_INTEGER;
    return s.orders.find((o) => o.id === l.orderId)?.dueDay ?? Number.MAX_SAFE_INTEGER;
  };
  return [...s.lots].sort((a, b) => due(a) - due(b) || a.startedDay - b.startedDay);
}

export interface ProductionReport {
  produced: Record<StageId, number>;
  finishedGood: number;
  finishedDefect: number;
  idleMinutes: Record<StageId, number>;
}

export function runProductionDay(s: GameState, rng: Rng): ProductionReport {
  const report: ProductionReport = {
    produced: { cutting: 0, sewing: 0, finishing: 0 },
    finishedGood: 0,
    finishedDefect: 0,
    idleMinutes: { cutting: 0, sewing: 0, finishing: 0 },
  };
  if (s.productionHaltedUntil !== undefined && s.productionHaltedUntil >= s.day) {
    return report;
  }

  const cap = stageCapacity(s);
  const lots = prioritizedLots(s);
  const rate = defectRate(s);

  for (const stage of [...STAGES].reverse()) {
    let remaining = cap[stage];
    for (const lot of lots) {
      if (remaining <= 0) break;
      const waiting = lot.queue[stage];
      if (waiting <= 0) continue;
      const perUnit = productById(lot.productId).minutes[stage];
      const need = waiting * perUnit - lot.progress[stage];
      const use = Math.min(remaining, need);
      remaining -= use;
      lot.progress[stage] += use;
      const units = Math.min(waiting, Math.floor(lot.progress[stage] / perUnit + 1e-9));
      lot.progress[stage] -= units * perUnit;
      lot.queue[stage] -= units;
      report.produced[stage] += units;

      const nextIndex = STAGES.indexOf(stage) + 1;
      if (nextIndex < STAGES.length) {
        lot.queue[STAGES[nextIndex]] += units;
      } else {
        // Son aşama: kalite kontrol
        let defects = 0;
        for (let i = 0; i < units; i++) if (rng.chance(rate)) defects++;
        const good = units - defects;
        lot.done += good;
        lot.defects += defects;
        report.finishedGood += good;
        report.finishedDefect += defects;
        if (!lot.orderId) {
          s.stock.good[lot.productId] = (s.stock.good[lot.productId] ?? 0) + good;
        }
        if (!lot.isFason) {
          s.stock.defect[lot.productId] = (s.stock.defect[lot.productId] ?? 0) + defects;
        }
      }
      if (lotIsFinished(lot)) lot.progress = { cutting: 0, sewing: 0, finishing: 0 };
    }
    report.idleMinutes[stage] = Math.max(0, remaining);
  }

  s.stats.unitsProduced += report.finishedGood;
  // Stok için üretilen ve biten partiler listeden düşer
  s.lots = s.lots.filter((l) => l.orderId || !lotIsFinished(l));
  return report;
}

/** Bir sipariş için hazır sağlam ürün (partide biten + depodaki uygun stok) */
export function readyForOrder(s: GameState, orderId: string): number {
  const order = s.orders.find((o) => o.id === orderId);
  if (!order) return 0;
  const fromLots = s.lots
    .filter((l) => l.orderId === orderId)
    .reduce((a, l) => a + l.done, 0);
  const fromStock = order.isFason ? 0 : s.stock.good[order.productId] ?? 0;
  return fromLots + fromStock;
}

/** Tahmini günlük çıktı (darboğaz aşamasına göre) */
export function estimatedDailyOutput(s: GameState, productId: string): number {
  const p = productById(productId);
  const cap = stageCapacity(s);
  return Math.floor(Math.min(...STAGES.map((st) => cap[st] / p.minutes[st])));
}
