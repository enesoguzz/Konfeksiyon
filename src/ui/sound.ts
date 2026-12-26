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

/**
 * Oyun müzikleri: sırayla çalar, liste bitince başa döner.
 * Parçalar scripts/generate-music.py ile sentezlendi (özgün, telifsiz).
 * Yeni parça eklemek için dosyayı assets/music altına koyup buraya yazmak yeter.
 */
const MUSIC = [
  require('../../assets/music/bogazda-sabah.mp3'),
  require('../../assets/music/carsi-havasi.mp3'),
  require('../../assets/music/galatada-aksam.mp3'),
  require('../../assets/music/mesai-turkusu.mp3'),
  require('../../assets/music/gece-vardiyasi.mp3'),
];
const MUSIC_VOLUME = 0.55;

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

let musicPlayer: AudioPlayer | undefined;
let musicIndex = 0;

function startMusic(): void {
  try {
    if (!musicPlayer) {
      const p = createAudioPlayer(MUSIC[musicIndex]);
      p.volume = MUSIC_VOLUME;
      p.addListener('playbackStatusUpdate', (status) => {
        if (!status.didJustFinish) return;
        try {
          if (MUSIC.length > 1) {
            musicIndex = (musicIndex + 1) % MUSIC.length;
            p.replace(MUSIC[musicIndex]);
          } else {
            p.seekTo(0).catch(() => {});
          }
          if (!muted) p.play();
        } catch {
          /* yoksay */
        }
      });
      musicPlayer = p;
    }
    musicPlayer.play();
  } catch {
    /* müzik çalınamadıysa oyun devam eder */
  }
}

/** Arka plan: müzik listesi ve altında hafif makine uğultusu */
export function startAmbience(): void {
  if (muted) return;
  startMusic();
  const p = player('machines');
  if (!p) return;
  try {
    p.loop = true;
    p.volume = 0.3;
    p.play();
  } catch {
    /* yoksay */
  }
}

export function stopAmbience(): void {
  try {
    players.machines?.pause();
    musicPlayer?.pause();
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
