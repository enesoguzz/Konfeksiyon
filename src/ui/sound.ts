import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

/**
 * Basit ses yöneticisi. Sesler scripts/generate-sounds.py ile sentezlendi (telifsiz).
 * Tarayıcılar ilk dokunuştan önce ses çalmaya izin vermez; bu yüzden ilk ses
 * "Kepengi aç" düğmesine basılınca başlar.
 */
const SOURCES = {
  shutter: require('../../assets/sounds/shutter.wav'),
  fluorescent: require('../../assets/sounds/fluorescent.wav'),
  machines: require('../../assets/sounds/machines.wav'),
  tea: require('../../assets/sounds/tea.wav'),
  cash: require('../../assets/sounds/cash.wav'),
} as const;

export type SoundName = keyof typeof SOURCES;

const players: Partial<Record<SoundName, AudioPlayer>> = {};
let muted = false;
let modeSet = false;
const listeners = new Set<(m: boolean) => void>();

function player(name: SoundName): AudioPlayer | undefined {
  try {
    if (!modeSet) {
      modeSet = true;
      setAudioModeAsync({ playsInSilentMode: false }).catch(() => {});
    }
    if (!players[name]) players[name] = createAudioPlayer(SOURCES[name]);
    return players[name];
  } catch {
    return undefined;
  }
}

export function play(name: SoundName, volume = 1): void {
  if (muted) return;
  const p = player(name);
  if (!p) return;
  try {
    p.volume = volume;
    p.seekTo(0).catch(() => {});
    p.play();
  } catch {
    /* ses çalınamadıysa oyun devam eder */
  }
}

/** Arka planda dönen makine uğultusu */
export function startAmbience(): void {
  if (muted) return;
  const p = player('machines');
  if (!p) return;
  try {
    p.loop = true;
    p.volume = 0.25;
    p.play();
  } catch {
    /* yoksay */
  }
}

export function stopAmbience(): void {
  try {
    players.machines?.pause();
  } catch {
    /* yoksay */
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(m: boolean): void {
  muted = m;
  if (m) stopAmbience();
  else startAmbience();
  listeners.forEach((l) => l(m));
}

export function onMutedChange(l: (m: boolean) => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
