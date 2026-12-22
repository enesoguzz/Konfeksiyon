import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  advanceDays,
  applyAction,
  newGame,
  type Action,
  type GameState,
} from '../engine';
import type { SaveRepository } from '../persistence';
import { play } from './sound';

const SLOT = 'ana';

interface GameApi {
  state: GameState | null;
  loading: boolean;
  /** Son eylemin hata/sonuç mesajı (toast için) */
  toast: { text: string; ok: boolean } | null;
  dispatch: (a: Action) => boolean;
  nextDay: (n?: number) => void;
  /** Kurulum ekranına dön (yeni oyun başlayana kadar eski kayıt silinmez) */
  restart: () => void;
  /** Firma adıyla yeni oyun başlat */
  startNew: (companyName: string) => void;
  clearToast: () => void;
}

const Ctx = createContext<GameApi | null>(null);

export function GameProvider({ repo, children }: { repo: SaveRepository; children: React.ReactNode }) {
  const [state, setState] = useState<GameState | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<GameApi['toast']>(null);
  const stateRef = useRef<GameState | null>(null);
  stateRef.current = state;

  // Açılışta kayıt yükle, yoksa yeni oyun
  useEffect(() => {
    let alive = true;
    repo
      .load(SLOT)
      .catch(() => null)
      .then((saved) => {
        if (!alive) return;
        // Kayıt yoksa kurulum ekranı firma adını sorar
        setState(saved ?? null);
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [repo]);

  // Otomatik kayıt (kısa gecikmeyle, art arda değişiklikleri birleştirir)
  useEffect(() => {
    if (!state) return;
    const t = setTimeout(() => {
      repo.save(SLOT, state).catch((e) => console.warn('Kayıt hatası', e));
    }, 400);
    return () => clearTimeout(t);
  }, [state, repo]);

  const dispatch = useCallback((a: Action) => {
    const cur = stateRef.current;
    if (!cur) return false;
    const r = applyAction(cur, a);
    if (r.ok) {
      setState(r.state);
      if (r.state.cash > cur.cash && a.type !== 'takeLoan') play('cash', 0.6);
    }
    if (r.message || !r.ok) setToast({ text: r.message ?? 'Olmadı.', ok: r.ok });
    return r.ok;
  }, []);

  const nextDay = useCallback((n = 1) => {
    const cur = stateRef.current;
    if (!cur) return;
    // Cevap bekleyen olay varsa gün ilerlemez
    if (cur.pendingEvents.length > 0) {
      setToast({ text: 'Önce masadaki meseleyi çöz.', ok: false });
      return;
    }
    let s = cur;
    for (let i = 0; i < n; i++) {
      s = advanceDays(s, 1);
      // Karar bekleyen olay ya da dikkat isteyen gelişme (sipariş hazır, çek döndü, hedef) hızlı ilerlemeyi keser
      if (s.pendingEvents.length > 0 || s.gameOver || s.alertSeq !== cur.alertSeq) break;
    }
    setState(s);
    if (s.alertSeq !== cur.alertSeq && s.lastAlert) {
      const entry = s.log.find((l) => l.text === s.lastAlert);
      setToast({ text: s.lastAlert, ok: entry?.kind !== 'bad' });
      if (entry?.kind === 'good') play('cash', 0.4);
    }
  }, []);

  const restart = useCallback(() => {
    setState(null);
    setToast(null);
  }, []);

  const startNew = useCallback((companyName: string) => {
    setState(newGame({ companyName }));
    setToast(null);
  }, []);

  const api = useMemo<GameApi>(
    () => ({ state, loading, toast, dispatch, nextDay, restart, startNew, clearToast: () => setToast(null) }),
    [state, loading, toast, dispatch, nextDay, restart, startNew],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useGame(): GameApi {
  const c = useContext(Ctx);
  if (!c) throw new Error('useGame, GameProvider içinde kullanılmalı');
  return c;
}

/** Yüklendikten sonra state'i non-null döndürür */
export function useGameState(): GameState {
  const { state } = useGame();
  if (!state) throw new Error('Oyun henüz yüklenmedi');
  return state;
}
