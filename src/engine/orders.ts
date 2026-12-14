import { PRODUCTS, productById } from './data/catalog';
import { CLIENT_PREFIX, CLIENT_SUFFIX } from './data/names';
import {
  clamp,
  earn,
  formatTL,
  log,
  newId,
  productMarketPrice,
  round,
} from './helpers';
import { estimatedDailyOutput, readyForOrder } from './production';
import type { Rng } from './rng';
import type { Client, GameState, Order, Receivable } from './types';

/** Siparişin en az bu oranı hazırsa teslim edilebilir; eksik kısım ödenmez */
export const MIN_DELIVERY_RATIO = 0.9;
/** %3'e kadar eksik teslim sektörde normal kabul edilir */
export const FULL_DELIVERY_RATIO = 0.97;

export function makeClient(s: GameState, rng: Rng, segment?: Client['segment']): Client {
  const seg =
    segment ??
    rng.weighted<Client['segment']>([
      { item: 'wholesaler', weight: 5 },
      { item: 'brand', weight: s.facilityLevel >= 2 ? 2 + s.reputation * 3 : 0.5 },
      { item: 'export', weight: s.facilityLevel >= 4 ? 1 + s.reputation * 3 : 0 },
    ])!;
  let name = '';
  for (let i = 0; i < 10; i++) {
    name = `${rng.pick(CLIENT_PREFIX)} ${rng.pick(CLIENT_SUFFIX[seg])}`;
    if (!s.clients.some((c) => c.name === name)) break;
  }
  const baseRel = seg === 'export' ? 0.93 : seg === 'brand' ? 0.88 : 0.8;
  return {
    id: newId(s, 'c'),
    name,
    segment: seg,
    reliability: clamp(baseRel + rng.gaussian() * 0.08, 0.4, 0.99),
    relation: 0.5,
    bankrupt: false,
  };
}

function pickClient(s: GameState, rng: Rng): Client {
  const active = s.clients.filter((c) => !c.bankrupt);
  if (active.length < 4 + s.facilityLevel * 2 || rng.chance(0.15)) {
    const c = makeClient(s, rng);
    s.clients.push(c);
    return c;
  }
  return rng.weighted(active.map((c) => ({ item: c, weight: 0.5 + c.relation })))!;
}

/** Yeni sipariş teklifi üretir (oyuncu kabul/ret eder) */
export function generateOffer(s: GameState, rng: Rng): Order | undefined {
  const client = pickClient(s, rng);
  const products = PRODUCTS.filter((p) => p.minLevel <= s.facilityLevel);
  const product = rng.pick(products);

  // Fason: atölye seviyesinde çok yaygın, büyüdükçe azalır
  const isFason = client.segment !== 'export' && rng.chance(clamp(0.7 - s.facilityLevel * 0.13, 0.1, 0.7));

  const daily = Math.max(20, estimatedDailyOutput(s, product.id));
  const scale = [0, 1, 3, 8, 20, 50][s.facilityLevel] ?? 50;
  const quantity = round(clamp(rng.range(300, 1000) * scale * rng.range(0.7, 1.3), 100, 50_000), 50);

  // Teslim süresi: üretim süresinin üzerine 3–12 gün pay (bazen sıkışık "dün lazımdı" işleri)
  const rush = rng.chance(0.2);
  const leadDays = Math.ceil((quantity / daily) * (rush ? 1.1 : 1.6)) + (rush ? rng.int(2, 4) : rng.int(7, 18));

  const market = productMarketPrice(s, product.id);
  const segMul = client.segment === 'export' ? 1.25 : client.segment === 'brand' ? 1.1 : 1;
  const relMul = 0.95 + client.relation * 0.1;
  let unitPrice = market * segMul * relMul * rng.range(0.88, 1.08) * (rush ? 1.12 : 1);
  if (isFason) unitPrice *= 0.22; // sadece işçilik bedeli (fason dikim fiyatı)

  const paymentTermDays =
    client.segment === 'export'
      ? rng.pick([0, 30, 45])
      : client.segment === 'brand'
        ? rng.pick([30, 60, 90])
        : rng.pick([0, 30, 60, 90, 120]);
  if (paymentTermDays === 0) unitPrice *= 0.95; // peşin iskontosu

  const order: Order = {
    id: newId(s, 'o'),
    clientId: client.id,
    productId: product.id,
    quantity,
    unitPrice: Math.round(unitPrice * 100) / 100,
    dueDay: s.day + leadDays,
    offerExpiresDay: s.day + rng.int(2, 5),
    paymentTermDays,
    isFason,
    status: 'offered',
    latePenaltyRate: rng.pick([0.005, 0.01, 0.02]),
  };
  s.orders.push(order);
  return order;
}

export function orderValue(o: Order): number {
  return o.quantity * o.unitPrice;
}

/** Günlük teklif akışı: itibar, sektör ve seviye arttıkça daha çok iş gelir */
export function dailyOffers(s: GameState, rng: Rng): void {
  const open = s.orders.filter((o) => o.status === 'offered').length;
  if (open >= 8) return;
  const p = clamp(0.36 * s.market.sectorIndex * (0.6 + s.reputation) * (1 + 0.15 * s.facilityLevel), 0.05, 0.9);
  if (rng.chance(p)) {
    const o = generateOffer(s, rng);
    if (o) {
      const c = s.clients.find((x) => x.id === o.clientId)!;
      log(s, 'info', `📨 ${c.name}: ${o.quantity} adet ${productById(o.productId).name}${o.isFason ? ' (fason)' : ''} teklifi geldi.`);
    }
  }
}

export function expireOffers(s: GameState): void {
  for (const o of s.orders) {
    if (o.status === 'offered' && o.offerExpiresDay < s.day) o.status = 'expired';
  }
  // Eski kapanmış siparişleri temizle (son 40 tanesi kalsın)
  const closed = s.orders.filter((o) => o.status !== 'offered' && o.status !== 'accepted');
  if (closed.length > 40) {
    const drop = new Set(closed.slice(0, closed.length - 40).map((o) => o.id));
    s.orders = s.orders.filter((o) => !drop.has(o.id));
  }
}

/**
 * Siparişi teslim et. %3 eksik teslim toleransı vardır.
 * Gecikme cezası günlük oranla kesilir, en fazla %30.
 */
export function deliverOrder(s: GameState, orderId: string): { ok: boolean; message: string } {
  const order = s.orders.find((o) => o.id === orderId);
  if (!order || order.status !== 'accepted') return { ok: false, message: 'Sipariş teslime uygun değil.' };
  const client = s.clients.find((c) => c.id === order.clientId)!;
  const ready = readyForOrder(s, orderId);
  const minQty = Math.ceil(order.quantity * MIN_DELIVERY_RATIO);
  if (ready < minQty) {
    return { ok: false, message: `Hazır ${ready} adet var, en az ${minQty} adet lazım.` };
  }
  const qty = Math.min(ready, order.quantity);
  const short = qty < Math.ceil(order.quantity * FULL_DELIVERY_RATIO);

  // Önce partiden, sonra depodan düş
  let need = qty;
  for (const l of s.lots.filter((x) => x.orderId === orderId)) {
    const take = Math.min(l.done, need);
    l.done -= take;
    need -= take;
  }
  if (need > 0) s.stock.good[order.productId] = (s.stock.good[order.productId] ?? 0) - need;
  // Partide fazla kalan sağlam ürün depoya geçer (fason hariç)
  for (const l of s.lots.filter((x) => x.orderId === orderId)) {
    if (!order.isFason && l.done > 0) s.stock.good[l.productId] = (s.stock.good[l.productId] ?? 0) + l.done;
    l.done = 0;
  }
  // Teslimle birlikte siparişe bağlı yarım partiler stok üretimine döner (fasonda kumaş müşterinindir, iade edilir)
  if (order.isFason) s.lots = s.lots.filter((l) => l.orderId !== orderId);
  for (const l of s.lots.filter((x) => x.orderId === orderId)) l.orderId = undefined;
  s.lots = s.lots.filter((l) => !(l.orderId === undefined && l.queue.cutting + l.queue.sewing + l.queue.finishing === 0));

  const daysLate = Math.max(0, s.day - order.dueDay);
  const penalty = clamp(daysLate * order.latePenaltyRate, 0, 0.3);
  const amount = Math.round(qty * order.unitPrice * (1 - penalty));

  order.status = 'delivered';
  order.deliveredDay = s.day;
  order.deliveredQty = qty;
  s.stats.ordersDelivered += 1;

  if (short) {
    s.reputation = clamp(s.reputation - 0.01, 0, 1);
    client.relation = clamp(client.relation - 0.05, 0, 1);
    log(s, 'bad', `📉 ${client.name} siparişine ${order.quantity - qty} adet eksik teslim yapıldı. "Kalanı da gelir mi?" diye soruyorlar.`);
  }
  if (daysLate > 0) {
    s.stats.ordersLate += 1;
    s.reputation = clamp(s.reputation - 0.01 * Math.min(daysLate, 10), 0, 1);
    client.relation = clamp(client.relation - 0.05, 0, 1);
    log(s, 'bad', `⏰ ${client.name} siparişi ${daysLate} gün gecikti, %${Math.round(penalty * 100)} ceza kesildi. "Abi kargoya verdik" artık işlemiyor.`);
  } else {
    s.reputation = clamp(s.reputation + 0.015, 0, 1);
    client.relation = clamp(client.relation + 0.06, 0, 1);
  }

  if (order.paymentTermDays === 0) {
    earn(s, amount, 'orderSales');
    log(s, 'money', `💵 ${client.name} peşin ödedi: ${formatTL(amount)}`);
  } else {
    const r: Receivable = {
      id: newId(s, 'r'),
      clientId: client.id,
      orderId: order.id,
      amount,
      dueDay: s.day + order.paymentTermDays,
      instrument: client.segment === 'export' ? 'havale' : client.segment === 'brand' ? 'havale' : 'cek',
      status: 'open',
      postponed: 0,
    };
    s.receivables.push(r);
    log(
      s,
      'money',
      `📦 ${client.name} teslim alındı. ${formatTL(amount)} ${r.instrument === 'cek' ? `${order.paymentTermDays} gün vadeli çek` : `${order.paymentTermDays} gün vadeli havale`} olarak alacaklara yazıldı.`,
    );
  }
  return { ok: true, message: `${qty} adet teslim edildi.` };
}

/** Teslim tarihi çok geçen siparişler iptal olur */
export function checkOverdueOrders(s: GameState): void {
  for (const o of s.orders) {
    if (o.status !== 'accepted') continue;
    const late = s.day - o.dueDay;
    if (late === 1) {
      const c = s.clients.find((x) => x.id === o.clientId)!;
      log(s, 'bad', `📞 ${c.name} arıyor: "Kardeşim mal nerede? Mağazaya söz verdik!"`);
    }
    if (late > 20) {
      o.status = 'cancelled';
      const c = s.clients.find((x) => x.id === o.clientId)!;
      c.relation = clamp(c.relation - 0.3, 0, 1);
      s.reputation = clamp(s.reputation - 0.06, 0, 1);
      if (o.isFason) {
        // Fason partide kumaş müşterinindir; iptalde yarı mamul geri gider
        s.lots = s.lots.filter((l) => l.orderId !== o.id);
      } else {
        for (const l of s.lots.filter((x) => x.orderId === o.id)) {
          s.stock.good[l.productId] = (s.stock.good[l.productId] ?? 0) + l.done;
          l.done = 0;
          l.orderId = undefined;
        }
      }
      log(s, 'bad', `❌ ${c.name} siparişi iptal etti. Sektörde adın "teslim etmeyen atölye"ye çıktı.`);
    }
  }
}
