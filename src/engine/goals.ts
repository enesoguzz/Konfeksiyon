import { GOALS } from './data/goals';
import { alert } from './helpers';
import type { GameState, GoalDef } from './types';

/** Tamamlanan hedefleri işaretle; hepsi bittiyse oyun kazanılır (oynamaya devam edilebilir) */
export function checkGoals(s: GameState): void {
  for (const g of GOALS) {
    if (s.goalsDone.includes(g.id)) continue;
    const [cur, target] = g.progress(s);
    if (cur < target) continue;
    s.goalsDone.push(g.id);
        alert(s, 'good', `Hedef tamam: ${g.title}. ${g.text}`);
  }
  if (!s.won && s.goalsDone.length >= GOALS.length) {
    s.won = { day: s.day, seen: false };
    alert(s, 'good', 'Merter\'de bir bodrum kattan başlayan iş, adını taşıyan bir okula vardı. Bütün hedefler tamam.');
  }
}

/** Sıradaki (ilk tamamlanmamış) hedef */
export function nextGoal(s: GameState): GoalDef | undefined {
  return GOALS.find((g) => !s.goalsDone.includes(g.id));
}

/** Bir üst seviyeye taşınma şartları: itibar ve teslim edilmiş sipariş sayısı */
export function upgradeRequirements(fromLevel: number): { reputation: number; delivered: number } {
  return {
    reputation: [0, 0.33, 0.42, 0.52, 0.62][fromLevel] ?? 0.62,
    delivered: [0, 5, 25, 70, 150][fromLevel] ?? 150,
  };
}
