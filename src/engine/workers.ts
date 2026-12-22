import { BASE_MIN_WAGE, WORK_MINUTES_PER_DAY, machineDefById } from './data/catalog';
import { CANDIDATE_QUIPS, FIRST_NAMES, LAST_NAMES } from './data/names';
import { clamp, newId, round } from './helpers';
import type { Rng } from './rng';
import type { GameState, StageId, Worker } from './types';
import { STAGES } from './types';

export interface Candidate extends Worker {
  quip?: string;
}

export function makeWorker(s: GameState, rng: Rng, role?: StageId, skill?: number): Candidate {
  const r = role ?? rng.weighted<StageId>([
    { item: 'cutting', weight: 1 },
    { item: 'sewing', weight: 3 },
    { item: 'finishing', weight: 1.3 },
  ])!;
  const sk = skill ?? clamp(0.45 + (s.investments.includes('lise') ? 0.15 : 0) + rng.gaussian() * 0.18, 0.1, 0.98);
  // Beceri arttıkça maaş beklentisi asgarinin %0–60 üstü
  const minWage = BASE_MIN_WAGE * s.market.priceLevel;
  const wage = round(minWage * (1 + sk * 0.45 + rng.range(-0.05, 0.08)), 500);
  return {
    id: newId(s, 'w'),
    name: `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`,
    role: r,
    skill: Math.round(sk * 100) / 100,
    morale: 0.7,
    wage: Math.max(round(minWage, 500), wage),
    insured: true,
    hiredDay: s.day,
    quip: rng.pick(CANDIDATE_QUIPS),
  };
}

export function refreshCandidates(s: GameState, rng: Rng): void {
  const n = 3 + rng.int(0, 2);
  s.candidates = Array.from({ length: n }, () => makeWorker(s, rng));
}

/** Aşama başına kullanılabilir makine koltuğu ve ortalama hız */
export function stageSeats(s: GameState): Record<StageId, { seats: number; speedSum: number }> {
  const out = {
    cutting: { seats: 0, speedSum: 0 },
    sewing: { seats: 0, speedSum: 0 },
    finishing: { seats: 0, speedSum: 0 },
  } as Record<StageId, { seats: number; speedSum: number }>;
  for (const m of s.machines) {
    if (m.brokenUntilDay !== undefined && m.brokenUntilDay > s.day) continue;
    const def = machineDefById(m.defId);
    out[def.stage].seats += def.seats;
    // Bakımsız makine yavaşlar
    out[def.stage].speedSum += def.seats * def.speed * (0.7 + 0.3 * m.condition);
  }
  return out;
}

/**
 * Bir işçinin günlük efektif dakikası.
 * Beceri ve moral verimi etkiler; usta bir makinacı acemiden ~2 kat hızlıdır.
 */
export function workerEffectiveMinutes(w: Worker): number {
  const skillF = 0.55 + w.skill * 0.9; // 0.55 .. 1.45
  const moraleF = 0.75 + w.morale * 0.35; // 0.75 .. 1.10
  return WORK_MINUTES_PER_DAY * skillF * moraleF;
}

/** Aşama başına günlük kapasite (standart dakika) */
export function stageCapacity(s: GameState): Record<StageId, number> {
  const seats = stageSeats(s);
  const cap = { cutting: 0, sewing: 0, finishing: 0 } as Record<StageId, number>;
  for (const stage of STAGES) {
    const workers = s.workers
      .filter((w) => w.role === stage)
      .sort((a, b) => b.skill - a.skill);
    const seated = workers.slice(0, seats[stage].seats);
    const avgSpeed = seats[stage].seats > 0 ? seats[stage].speedSum / seats[stage].seats : 0;
    cap[stage] = seated.reduce((sum, w) => sum + workerEffectiveMinutes(w), 0) * avgSpeed * (s.overtime ? 1.25 : 1) * (s.investments.includes('erp') ? 1.06 : 1);
  }
  return cap;
}

/** Makinacıların ortalama becerisi; defo oranını belirler */
export function avgSkill(s: GameState, stage: StageId): number {
  const ws = s.workers.filter((w) => w.role === stage);
  if (ws.length === 0) return 0;
  return ws.reduce((a, w) => a + w.skill, 0) / ws.length;
}

export function avgMorale(s: GameState): number {
  if (s.workers.length === 0) return 1;
  return s.workers.reduce((a, w) => a + w.morale, 0) / s.workers.length;
}

/** Bu beceride bir işçinin bugün piyasada beklediği maaş */
export function expectedWage(s: GameState, skill: number): number {
  return BASE_MIN_WAGE * s.market.priceLevel * (1 + skill * 0.45);
}

/** İşçinin moralinin zamanla oturacağı seviye: maaşı piyasanın neresinde, mesai var mı, ortam nasıl */
export function moraleTarget(s: GameState, w: Worker): number {
  if (s.unpaidWages > 0) return 0.25;
  // Maaşı piyasanın %10 altında kalan usta mutsuz olur, üstünde olan memnun
  const pay = clamp((w.wage / expectedWage(s, w.skill) - 1) * 1.5, -0.3, 0.2);
  return clamp(0.7 + pay - (s.overtime ? 0.18 : 0) + (s.investments.includes('kres') ? 0.1 : 0), 0.15, 0.95);
}

/** Günlük küçük gelişmeler: iş başında beceri artar, moral yavaşça hedefine döner */
export function dailyWorkerDrift(s: GameState): void {
  for (const w of s.workers) {
    w.skill = Math.min(0.98, w.skill + 0.0006 * (1 - w.skill));
    const target = moraleTarget(s, w);
    w.morale = clamp(w.morale + (target - w.morale) * 0.03, 0, 1);
  }
}

/** Morali çok düşük işçiler istifa edebilir */
export function maybeQuit(s: GameState, rng: Rng): Worker[] {
  const quitters: Worker[] = [];
  s.workers = s.workers.filter((w) => {
    const p = w.morale < 0.3 ? (0.3 - w.morale) * 0.15 : 0;
    if (p > 0 && rng.chance(p)) {
      quitters.push(w);
      return false;
    }
    return true;
  });
  return quitters;
}
