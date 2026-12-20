import { DAYS_PER_MONTH, MATERIALS, PRODUCTS, facilityByLevel } from './data/catalog';
import { clamp, earn, formatTL, log, spend, workerMonthlyCost } from './helpers';
import type { Rng } from './rng';
import { sitesMonthEnd } from './sites';
import type { GameState, Receivable } from './types';

/** Aylık bankacılık sabitleri */
export const LOAN_MONTHLY_RATE = 0.039;
export const FACTORING_MONTHLY_RATE = 0.035;

export function maxLoan(s: GameState): number {
  return Math.round(600_000 * s.facilityLevel * s.facilityLevel * s.market.priceLevel * (0.5 + s.reputation));
}

export function totalDebt(s: GameState): number {
  return s.loans.reduce((a, l) => a + l.remaining, 0);
}

export function monthlyPayroll(s: GameState): number {
  return s.workers.reduce((a, w) => a + workerMonthlyCost(w), 0);
}

/** Günlük sabit gider: elektrik, su, servis, yemek */
export function dailyOverhead(s: GameState): number {
  const perMachine = 80 * s.market.priceLevel;
  const perWorker = 180 * s.market.priceLevel; // yemek + servis
  return Math.round(s.machines.length * perMachine + s.workers.length * perWorker);
}

/** Ay sonu: kira, maaş, SGK, kredi faizi */
export function monthEnd(s: GameState): void {
  const rent = Math.round(facilityByLevel(s.facilityLevel).monthlyRent * s.market.priceLevel);
  spend(s, rent, 'rent');

  const payroll = Math.round(monthlyPayroll(s)) + s.unpaidWages;
  if (s.cash >= payroll) {
    spend(s, payroll, 'wages');
    if (s.unpaidWages > 0) log(s, 'good', '💸 Birikmiş maaşlar ödendi. Atölyede bir rahatlama, çaylar tazelendi.');
    s.unpaidWages = 0;
    log(s, 'money', `🧾 Ay sonu: kira ${formatTL(rent)}, maaş+SGK ${formatTL(payroll)} ödendi.`);
  } else {
    const paid = Math.max(0, Math.floor(s.cash));
    spend(s, paid, 'wages');
    s.unpaidWages = payroll - paid;
    for (const w of s.workers) w.morale = clamp(w.morale - 0.25, 0, 1);
    log(s, 'bad', `😠 Maaşlar eksik yattı (${formatTL(s.unpaidWages)} borç). Makinacılar çay ocağında toplantı yapıyor…`);
  }

  sitesMonthEnd(s);

  for (const loan of s.loans) {
    const interest = Math.round(loan.remaining * loan.monthlyRate);
    spend(s, interest, 'interest');
    if (interest > 0) log(s, 'money', `🏦 Kredi faizi: ${formatTL(interest)}`);
  }
  // Makineler aşınır
  for (const m of s.machines) m.condition = clamp(m.condition - 0.03, 0, 1);
}

/** Vadesi gelen alacakları tahsil etmeye çalış */
export function collectReceivables(s: GameState, rng: Rng): void {
  for (const r of s.receivables) {
    if (r.status !== 'open' || r.dueDay > s.day) continue;
    const c = s.clients.find((x) => x.id === r.clientId)!;
    if (c.bankrupt) {
      defaultReceivable(s, r, `${c.name} batık; ${r.instrument === 'cek' ? 'çek karşılıksız çıktı' : 'ödeme yok'}.`);
      continue;
    }
    const pPay = clamp(c.reliability * (0.75 + 0.25 * s.market.sectorIndex), 0.05, 0.99);
    if (rng.chance(pPay)) {
      r.status = 'paid';
      earn(s, r.amount, 'orderSales');
      c.relation = clamp(c.relation + 0.02, 0, 1);
      log(s, 'money', `✅ ${c.name} ödemesi geldi: ${formatTL(r.amount)}`);
    } else if (r.postponed >= 3 && rng.chance(0.2 * (1.5 - c.reliability))) {
      defaultReceivable(s, r, `${c.name} artık telefonlara çıkmıyor.`);
    } else {
      r.postponed += 1;
      r.dueDay = s.day + rng.int(7, 21);
      const excuses = [
        '"Abi bu hafta mal çıkmadı, haftaya kesin."',
        '"Muhasebeci izinde, döner dönmez gönderiyorum."',
        '"Çeki ciro ettik, o da bize ödemedi, zincir anlıyor musun…"',
        '"Bayramdan sonra hallederiz, söz."',
      ];
      log(s, 'bad', `⏳ ${c.name} ödemeyi erteledi: ${rng.pick(excuses)}`);
    }
  }
}

export function defaultReceivable(s: GameState, r: Receivable, why: string): void {
  r.status = 'defaulted';
  s.stats.badDebt += r.amount;
  log(s, 'bad', `💀 ${formatTL(r.amount)} alacak battı: ${why}`);
}

/** Çek kırdırma / faktoring: vadesi gelmemiş alacağı iskontoyla bugün tahsil et */
export function factoringQuote(s: GameState, r: Receivable): number {
  const months = Math.max(0, r.dueDay - s.day) / DAYS_PER_MONTH;
  const c = s.clients.find((x) => x.id === r.clientId);
  const riskPremium = c ? (1 - c.reliability) * 0.1 : 0.05;
  return Math.round(r.amount * (1 - months * FACTORING_MONTHLY_RATE - riskPremium));
}

/** Piyasalar: sektör endeksi rastgele yürür, kur ve fiyatlar enflasyonla artar */
export function marketDrift(s: GameState, rng: Rng): void {
  const m = s.market;
  m.sectorIndex = clamp(m.sectorIndex + (1 - m.sectorIndex) * 0.01 + rng.gaussian() * 0.008, 0.4, 1.6);
  const dailyInfl = Math.pow(1 + m.monthlyInflation, 1 / DAYS_PER_MONTH) - 1;
  m.priceLevel *= 1 + dailyInfl;
  // Kur, enflasyonun biraz altında (reel değerlenme) ama oynak
  m.usdTry *= 1 + dailyInfl * 0.8 + rng.gaussian() * 0.002;
  // Enflasyon yavaşça düşer (dezenflasyon programı… umarız)
  m.monthlyInflation = clamp(m.monthlyInflation + (0.015 - m.monthlyInflation) * 0.002 + rng.gaussian() * 0.0005, 0.005, 0.08);
  for (const id of MATERIALS.map((x) => x.id)) {
    const v = m.materialShock[id] ?? 1;
    m.materialShock[id] = 1 + (v - 1) * 0.97;
  }
  for (const id of PRODUCTS.map((x) => x.id)) {
    const v = m.productTrend[id] ?? 1;
    m.productTrend[id] = 1 + (v - 1) * 0.97;
  }
}

/** İflas kontrolü: 30 gün üst üste eksi kasa = konkordato */
export function checkBankruptcy(s: GameState): void {
  if (s.cash < 0) s.daysInRed += 1;
  else s.daysInRed = 0;
  if (s.daysInRed === 10) log(s, 'bad', '🚨 Banka müdürü aradı, sesi hiç iyi değildi. Kasa 10 gündür ekside.');
  if (s.daysInRed >= 30) {
    s.gameOver = { day: s.day, reason: 'Kasa 30 gün boyunca ekside kaldı. Konkordato ilan ettin; tabelada artık "Kiralık" yazıyor.' };
    log(s, 'bad', `🪦 ${s.gameOver.reason}`);
  }
}
