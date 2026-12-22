import { EVENTS, eventById, type EventDef } from './data/events';
import { log, monthIndex, newId } from './helpers';
import type { Rng } from './rng';
import { isSiteIssue, resolveSiteIssue } from './siteIssues';
import type { GameState } from './types';

/** Günde bir olay çıkma olasılığı */
export const DAILY_EVENT_CHANCE = 0.17;

function onCooldown(s: GameState, e: EventDef): boolean {
  const last = s.eventCooldowns[e.id];
  return last !== undefined && s.day - last < e.cooldown;
}

/** Olayı tetikle: seçimsizse uygula ve günlüğe yaz, seçimliyse oyuncuya sor */
export function fireEvent(s: GameState, rng: Rng, e: EventDef): boolean {
  const built = e.build(s, rng);
  if (!built) return false;
  s.eventCooldowns[e.id] = s.day;
  if (e.choices && e.choices.length > 0) {
    s.pendingEvents.push({
      instanceId: newId(s, 'ev'),
      eventId: e.id,
      title: built.title,
      text: built.text,
      choices: e.choices.map((c) => ({ id: c.id, label: c.label })),
      ctx: built.ctx,
      day: s.day,
    });
  } else {
    log(s, 'event', `📰 ${built.title}: ${built.text}`);
    e.apply?.(s, rng, built.ctx);
  }
  return true;
}

export function rollRandomEvent(s: GameState, rng: Rng): void {
  if (!rng.chance(DAILY_EVENT_CHANCE)) return;
  // Cevap bekleyen çok olay varsa oyuncuyu boğma
  if (s.pendingEvents.length >= 2) return;
  const candidates = EVENTS.filter((e) => !e.scheduled && !onCooldown(s, e))
    .map((e) => ({ item: e, weight: e.weight(s) }))
    .filter((x) => x.weight > 0);
  const picked = rng.weighted(candidates);
  if (picked) fireEvent(s, rng, picked);
}

/** Takvime bağlı olaylar: Ocak/Temmuz asgari ücret zammı, bayram ikramiyesi */
export function scheduledEvents(s: GameState, rng: Rng): void {
  const dom = ((s.day - 1) % 30) + 1;
  const m = monthIndex(s.day);
  if (dom === 1 && (m === 0 || m === 6)) {
    const e = eventById('min_wage_hike');
    if (e && !onCooldown(s, e)) fireEvent(s, rng, e);
  }
  // Basitleştirilmiş bayram takvimi: Nisan ve Haziran ortası
  if (dom === 12 && (m === 3 || m === 5) && s.workers.length > 0) {
    const e = eventById('bayram_bonus');
    if (e) {
      delete s.eventCooldowns[e.id];
      fireEvent(s, rng, e);
    }
  }
}

export function resolveEvent(
  s: GameState,
  rng: Rng,
  instanceId: string,
  choiceId: string,
): { ok: boolean; message: string } {
  const pending = s.pendingEvents.find((p) => p.instanceId === instanceId);
  if (!pending) return { ok: false, message: 'Olay bulunamadı.' };
  if (isSiteIssue(pending.eventId)) {
    const r = resolveSiteIssue(s, rng, pending, choiceId);
    if (!r.ok) return r;
    s.pendingEvents = s.pendingEvents.filter((p) => p.instanceId !== instanceId);
    log(s, 'event', `${pending.title} → ${r.label}: ${r.message}`);
    return r;
  }
  const def = eventById(pending.eventId);
  const choice = def?.choices?.find((c) => c.id === choiceId);
  if (!def || !choice) return { ok: false, message: 'Geçersiz seçim.' };
  const result = choice.apply(s, rng, pending.ctx);
  s.pendingEvents = s.pendingEvents.filter((p) => p.instanceId !== instanceId);
  log(s, 'event', `📰 ${pending.title} → ${choice.label}: ${result}`);
  return { ok: true, message: result };
}
