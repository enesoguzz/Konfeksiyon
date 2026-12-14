import {
  advanceDay,
  applyAction,
  estimatedDailyOutput,
  lotMaterialNeeds,
  readyForOrder,
  type GameState,
} from '../index';

/** Basit bir "makul oyuncu" botu: denge testi ve duman testi için. */
export function botTurn(state: GameState): GameState {
  let s = state;
  const act = (a: Parameters<typeof applyAction>[1]) => {
    const r = applyAction(s, a);
    if (r.ok) s = r.state;
    return r.ok;
  };
  for (const e of s.pendingEvents) act({ type: 'resolveEvent', instanceId: e.instanceId, choiceId: e.choices[0].id });

  // Sadece yetiştirebileceği siparişleri kabul et (iş yükü / günlük kapasite)
  for (const o of s.orders.filter((x) => x.status === 'offered')) {
    const backlog = s.orders
      .filter((x) => x.status === 'accepted')
      .reduce((a, x) => a + x.quantity / Math.max(1, estimatedDailyOutput(s, x.productId)), 0);
    const mine = o.quantity / Math.max(1, estimatedDailyOutput(s, o.productId));
    if (backlog + mine + 2 <= o.dueDay - s.day) act({ type: 'acceptOrder', orderId: o.id });
  }
  for (const o of s.orders.filter((x) => x.status === 'accepted')) {
    const hasLot = s.lots.some((l) => l.orderId === o.id);
    if (!hasLot) {
      const qty = Math.ceil(o.quantity * 1.06);
      for (const n of lotMaterialNeeds(o.productId, qty, o.isFason)) {
        const have = s.materials[n.materialId] ?? 0;
        if (have < n.qty) act({ type: 'buyMaterial', materialId: n.materialId, qty: Math.ceil(n.qty - have) });
      }
      act({ type: 'startLot', productId: o.productId, quantity: qty, orderId: o.id });
    }
    const ready = readyForOrder(s, o.id);
    const inProgress = s.lots.filter((l) => l.orderId === o.id).some((l) => l.queue.cutting + l.queue.sewing + l.queue.finishing > 0);
    if (ready >= Math.ceil(o.quantity * 0.97) || (!inProgress && ready >= Math.ceil(o.quantity * 0.9))) {
      act({ type: 'deliverOrder', orderId: o.id });
    } else if (hasLot && !inProgress) {
      // Defolar yüzünden eksik kaldı: tamamlama partisi
      const qty = Math.ceil((o.quantity - ready) * 1.15) + 2;
      for (const n of lotMaterialNeeds(o.productId, qty, o.isFason)) {
        const have = s.materials[n.materialId] ?? 0;
        if (have < n.qty) act({ type: 'buyMaterial', materialId: n.materialId, qty: Math.ceil(n.qty - have) });
      }
      act({ type: 'startLot', productId: o.productId, quantity: qty, orderId: o.id });
    }
  }
  for (const [pid, n] of Object.entries(s.stock.defect)) if (n > 0) act({ type: 'sellStock', productId: pid, qty: n, quality: 'defect' });
  // Nakit sıkışınca en yakın vadeli çeki kırdır, o da yetmezse kredi çek
  if (s.cash < 150_000) {
    const r = s.receivables.filter((x) => x.status === 'open').sort((a, b) => a.dueDay - b.dueDay)[0];
    if (r) act({ type: 'factorReceivable', receivableId: r.id });
    else act({ type: 'takeLoan', amount: 200_000 });
  }
  // Kasa iyiyse temkinli büyü: önce dikim darboğazı
  const sewers = s.workers.filter((w) => w.role === 'sewing').length;
  const seats = s.machines.filter((m) => ['duzMakine', 'overlok', 'elektronikDuz'].includes(m.defId)).length;
  if (s.cash > 900_000 && sewers <= seats) {
    const idx = s.candidates.findIndex((c) => c.role === 'sewing');
    if (idx >= 0) act({ type: 'hireWorker', candidateIndex: idx });
  }
  if (s.cash > 900_000 && sewers > seats) act({ type: 'buyMachine', machineDefId: 'duzMakine' });
  const nextCost = [0, 650_000, 2_600_000, 9_500_000, 32_000_000][s.facilityLevel] ?? Infinity;
  if (s.cash > nextCost * s.market.priceLevel * 2.2) act({ type: 'upgradeFacility' });
  return advanceDay(s);
}
