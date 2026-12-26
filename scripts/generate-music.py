"""Oyun müziklerini sentezler (özgün beste, telifsiz, harici kayıt yok).

Çalıştır:  pip install numpy scipy && python3 scripts/generate-music.py
           (mp3'e çevirmek için ffmpeg gerekir; yoksa yalnızca wav yazar)
Çıktı:     assets/music/*.mp3  (44.1 kHz, stereo)

Yaklaşım: telli çalgılar (ud, kanun) Karplus-Strong tel modeliyle, ney nefesli
toplamalı sentezle, darbuka ve zil modal sentezle yapılır. Perdeler 12 eşit
aralığa oturtulmaz: Hicaz'ın ikinci perdesi biraz dik, üçüncüsü biraz pest
basılır. Usûl düyek (8/8: düm tek . tek düm . tek .).

Yeni parça eklemek için TRACKS sözlüğüne bir besteci işlevi ekle, sonra
src/ui/sound.ts içindeki MUSIC listesine dosyayı yaz.
"""
import os
import shutil
import subprocess
import sys
import wave

import numpy as np
from scipy.signal import butter, fftconvolve, lfilter, sosfilt

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'music')
rng = np.random.default_rng(1453)


# ---------------------------------------------------------------- yardımcılar

def n(sec):
    return int(SR * sec)


def tt(sec):
    return np.arange(n(sec)) / SR


def lp(x, f, order=2):
    return sosfilt(butter(order, f, btype='low', fs=SR, output='sos'), x)


def hp(x, f, order=2):
    return sosfilt(butter(order, f, btype='high', fs=SR, output='sos'), x)


def band(x, lo, hi, order=2):
    return sosfilt(butter(order, [lo, hi], btype='band', fs=SR, output='sos'), x)


# Perdeler: Re (D4) karar. Yarım ses sayısı + makam düzeltmesi (cent).
SEMI = {'C': -2, 'C#': -1, 'D': 0, 'Eb': 1, 'E': 2, 'F': 3, 'F#': 4, 'G': 5, 'A': 7, 'Bb': 8, 'B': 9}
CENTS = {'Eb': 20, 'F#': -15, 'Bb': 10}
D4 = 293.66


def hz(name):
    """'F#4' -> frekans. Oktav numarası Do'dan başlar (C4..B4)."""
    pc, octave = name[:-1], int(name[-1])
    semi = SEMI[pc] + 12 * (octave - 4) + CENTS.get(pc, 0) / 100
    return D4 * 2 ** (semi / 12)


class Mix:
    """Stereo ana kanal + yankı gönderimi."""

    def __init__(self, sec):
        self.dry = np.zeros((2, n(sec)))
        self.send = np.zeros((2, n(sec)))

    def add(self, x, at, gain=1.0, pan=0.5, wet=0.2):
        i = int(at * SR)
        if i < 0:
            x, i = x[-i:], 0
        m = min(len(x), self.dry.shape[1] - i)
        if m <= 0:
            return
        l, r = np.cos(pan * np.pi / 2), np.sin(pan * np.pi / 2)
        seg = x[:m] * gain
        self.dry[0, i:i + m] += seg * l
        self.dry[1, i:i + m] += seg * r
        self.send[0, i:i + m] += seg * l * wet
        self.send[1, i:i + m] += seg * r * wet

    def render(self, rms_db=-17.0):
        t = tt(2.2)
        out = self.dry.copy()
        for ch in range(2):
            ir = rng.normal(0, 1, len(t)) * np.exp(-t / 0.28)
            ir = hp(lp(ir, 4800), 220)
            ir[: n(0.022)] = 0
            ir /= np.sqrt(np.sum(ir ** 2))
            out[ch] += fftconvolve(self.send[ch], ir)[: out.shape[1]]
        out = hp(out, 35)
        rms = np.sqrt(np.mean(out ** 2)) + 1e-12
        out *= 10 ** (rms_db / 20) / rms
        return np.tanh(out * 1.1) / np.tanh(1.1) * 0.89


# ---------------------------------------------------------------- çalgılar

def string(f, sec, tau, soft, pick=0.18, tone=6000):
    """Tek tel (Karplus-Strong). tau: sönüm (sn), soft: 0 parlak .. 0.5 tok."""
    period = SR / f
    N = int(period - soft)
    g = np.exp(-1 / (f * tau))
    a = np.zeros(N + 2)
    a[0], a[N], a[N + 1] = 1, -g * (1 - soft), -g * soft
    L = n(sec) + 64
    exc = np.zeros(L)
    burst = lp(rng.uniform(-1, 1, N), min(tone, SR * 0.45))
    exc[:N] = burst
    k = max(1, int(N * pick))  # mızrabın tele vurduğu yer
    exc[k:k + N] -= burst * 0.9
    y = lfilter([1], a, exc)
    # Tam perdeye oturt (tamsayı gecikmenin hatasını düzelt)
    ratio = f / (SR / (N + soft))
    return np.interp(np.arange(n(sec)) * ratio, np.arange(L), y, right=0)


def damp(x, hold, rel=0.07):
    """Parmak kalkınca tel susar."""
    i = n(hold)
    if i >= len(x):
        return x
    x = x.copy()
    x[i:] *= np.exp(-np.arange(len(x) - i) / (SR * rel))
    return x


def ud(f, dur, vel=1.0):
    """Ud: çift tel, tok ve kısa; gövde boğumu."""
    sec = dur + 0.35
    tau = 0.9 if f > 200 else 1.6
    x = np.zeros(n(sec))
    for cents, delay in ((-2.5, 0.0), (2.5, 0.006)):
        s = string(f * 2 ** (cents / 1200), sec, tau, 0.5, pick=0.14, tone=2600 + 1800 * vel)
        d = n(delay)
        x[d:] += s[: len(x) - d]
    x = x + 0.5 * band(x, 90, 240) + 0.25 * band(x, 380, 520)
    thump = band(rng.normal(0, 1, n(0.02)), 150, 900) * np.exp(-tt(0.02) * 260)
    x[: len(thump)] += thump * 0.25
    return damp(lp(x, 4200), dur + 0.05) * vel


def kanun(f, dur, vel=1.0):
    """Kanun: üçlü tel, parlak, uzun çınlar."""
    sec = dur + 0.9
    x = np.zeros(n(sec))
    for cents, delay in ((-3, 0.0), (0, 0.003), (3.5, 0.007)):
        s = string(f * 2 ** (cents / 1200), sec, 1.5, 0.2, pick=0.09, tone=9000)
        d = n(delay)
        x[d:] += s[: len(x) - d]
    return hp(damp(x, dur + 0.5, 0.25), 180) * vel * 0.6


def kanun_tremolo(f, dur, vel=1.0, rate=0.085):
    """Uzun seste mızrap tremolosu."""
    x = np.zeros(n(dur + 1.0))
    k = int(dur / rate)
    for j in range(k):
        v = vel * (0.55 + 0.45 * np.sin(np.pi * j / max(1, k - 1))) * (1.0 if j % 2 == 0 else 0.8)
        s = kanun(f, rate * 1.2 if j < k - 1 else 0.4, v)
        i = n(j * rate + rng.uniform(-0.004, 0.004) * (j > 0))
        m = min(len(s), len(x) - i)
        x[i:i + m] += s[:m]
    return x


def ney(notes):
    """Ney: nefesli, bağlı çalınır. notes: [(frekans, süre sn, şiddet)] tek nefes."""
    total = sum(d for _, d, _ in notes)
    N = n(total + 0.25)
    freq = np.zeros(N)
    amp = np.zeros(N)
    i = 0
    for f, d, v in notes:
        m = n(d)
        freq[i:i + m] = f
        amp[i:i + m] = v
        i += m
    freq[i:] = notes[-1][0]
    # Perde geçişleri kayarak, nefes yumuşak
    freq = np.exp(lp(np.log(freq), 22, order=1))
    amp = lp(amp, 9, order=1)
    t = np.arange(N) / SR
    amp *= np.clip(t / 0.09, 0, 1) * np.clip((total + 0.2 - t) / 0.22, 0, 1)
    scoop = 1 - 0.035 * np.exp(-t / 0.05)  # sese alttan girme
    vib = 1 + 0.006 * np.sin(2 * np.pi * 5.1 * t) * np.clip((t - 0.3) / 0.6, 0, 1)
    phase = 2 * np.pi * np.cumsum(freq * scoop * vib) / SR
    tone = np.sin(phase) + 0.42 * np.sin(2 * phase + 0.4) + 0.2 * np.sin(3 * phase) + 0.07 * np.sin(4 * phase)
    breath = band(rng.normal(0, 1, N), 900, 5200) * 0.11 + band(rng.normal(0, 1, N), 2500, 9000) * 0.04
    flutter = 1 + 0.06 * lp(rng.normal(0, 1, N), 14) * 8
    return (tone * flutter + breath * (0.7 + 0.6 * amp)) * amp * 0.5


def dum(vel=1.0):
    t = tt(0.45)
    f = 62 + 70 * np.exp(-t / 0.035)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.13)
    skin = band(rng.normal(0, 1, len(t)), 200, 1400) * np.exp(-t / 0.012) * 0.5
    return (body + skin) * vel


def tek(vel=1.0, ka=False):
    t = tt(0.16)
    base = 1150 if ka else 880
    ring = sum(a * np.sin(2 * np.pi * f * t + p) * np.exp(-t / d)
               for f, d, a, p in ((base, 0.035, 1.0, 0), (base * 2.14, 0.022, 0.6, 1), (base * 3.4, 0.014, 0.4, 2)))
    snap = band(rng.normal(0, 1, len(t)), 2200, 9000) * np.exp(-t / 0.008)
    return (ring * 0.6 + snap * 0.9) * vel * (0.7 if ka else 1.0)


def zil(vel=1.0):
    t = tt(0.22)
    x = sum(np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) * np.exp(-t / d)
            for f, d in ((4100, 0.05), (5350, 0.045), (6900, 0.035), (8300, 0.03), (10400, 0.02)))
    x += hp(rng.normal(0, 1, len(t)), 6000) * np.exp(-t / 0.02) * 1.5
    return x * vel * 0.2


def dem(f, sec):
    """Dem sesi: alttan tutan yumuşak karar perdesi."""
    t = tt(sec)
    x = np.zeros_like(t)
    for mult, a in ((1, 1.0), (2, 0.5), (3, 0.22), (4, 0.1)):
        for det in (-0.7, 0.6):
            x += a * np.sin(2 * np.pi * (f * mult + det) * t + rng.uniform(0, 6.28))
    x *= 0.85 + 0.15 * np.sin(2 * np.pi * 0.11 * t)
    edge = np.clip(t / 2.5, 0, 1) * np.clip((sec - t) / 2.5, 0, 1)
    return lp(x, 700) * edge * 0.07


# ---------------------------------------------------------------- parça 1

def bogazda_sabah():
    """Boğaz'da Sabah: Hicaz, düyek, ağır değil ama acelesiz.

    Kanun girişi, udla zemin (iki kez, ikincide kanun eşlik eder), neyle
    tiz perdelerde meyan, sonra karara dönüş. 32 ölçü, yaklaşık 80 sn.
    """
    E = 0.3125                  # sekizlik (96 vuruş/dk)
    BAR = 8 * E
    bars = 32
    mix = Mix(bars * BAR + 2.6)

    def at(bar, eighth):
        return bar * BAR + eighth * E

    def human(v=1.0):
        return rng.uniform(-0.007, 0.007), v * rng.uniform(0.88, 1.0)

    def line(bar, phrase, voice, octave=0, gain=1.0, pan=0.5, wet=0.2, grace=False, trem=False):
        """phrase: 'G4:2 A4:1 -:1' (perde:sekizlik)."""
        pos = 0.0
        for tok in phrase.split():
            name, d = tok.split(':')
            d = float(d)
            if name != '-':
                f = hz(name) * 2 ** octave
                dt, v = human(1.0 if pos % 4 == 0 else 0.85)
                t0 = at(bar, pos) + dt
                if trem and d >= 3:
                    mix.add(kanun_tremolo(f, d * E * 0.9, v), t0, gain, pan, wet)
                else:
                    if grace and d >= 2 and rng.random() < 0.6:
                        # Çarpma: üst perdeden kısa vuruş
                        mix.add(voice(f * 2 ** (1.6 / 12), 0.05, v * 0.6), t0 - 0.055, gain, pan, wet)
                    mix.add(voice(f, d * E, v), t0, gain, pan, wet)
            pos += d

    def breath(bar, phrases, octave=0, gain=1.0):
        """Ney: her dize tek nefes; sus ('-') nefes arası."""
        pos, cur, start = 0.0, [], 0.0
        for tok in ' '.join(phrases).split():
            name, d = tok.split(':')
            d = float(d)
            if name == '-':
                if cur:
                    mix.add(ney(cur), at(bar, start), gain, 0.5, 0.45)
                    cur = []
            else:
                if not cur:
                    start = pos
                cur.append((hz(name) * 2 ** octave, d * E, rng.uniform(0.85, 1.0)))
            pos += d
        if cur:
            mix.add(ney(cur), at(bar, start), gain, 0.5, 0.45)

    def drums(bar, level=1.0, fill=False, zils=False):
        for pos, hit in ((0, 'D'), (1, 't'), (3, 't'), (4, 'D'), (6, 't')):
            dt, v = human(level)
            mix.add(dum(v) if hit == 'D' else tek(v), at(bar, pos) + dt, 0.62 if hit == 'D' else 0.38, 0.56, 0.12)
        for pos in (2.5, 5.5, 7.5) if fill else (2.5, 7.5):
            dt, v = human(level * 0.5)
            mix.add(tek(v, ka=True), at(bar, pos) + dt, 0.3, 0.6, 0.12)
        if fill:
            for j, pos in enumerate((6.5, 7, 7.25, 7.5, 7.75)):
                mix.add(tek(level * (0.5 + 0.1 * j), ka=j % 2 == 1), at(bar, pos), 0.34, 0.58, 0.12)
        if zils:
            for pos in range(8):
                dt, v = human(1.0 if pos % 2 == 0 else 0.6)
                mix.add(zil(v), at(bar, pos) + dt, 0.5, 0.3, 0.2)

    def bass(bar, a='D3', b='A2', level=1.0):
        for pos, name in ((0, a), (4, b), (6, a)):
            dt, v = human(level * (1.0 if pos != 6 else 0.6))
            mix.add(ud(hz(name), 1.6 * E, v), at(bar, pos) + dt, 0.36, 0.45, 0.12)

    # Dem baştan sona
    mix.add(dem(hz('D2'), bars * BAR + 2.4), 0, 1.0, 0.5, 0.3)
    mix.add(dem(hz('A2'), bars * BAR + 2.4), 0, 0.45, 0.5, 0.3)

    # Zemin: güçlü perde (Sol) çevresinde dolaşıp karara (Re) iner
    zemin = [
        'G4:2 A4:1 G4:1 F#4:2 G4:2',
        'A4:1 Bb4:1 A4:1 G4:1 F#4:1 Eb4:1 F#4:2',
        'G4:2 F#4:1 Eb4:1 D4:2 Eb4:1 F#4:1',
        'G4:1 F#4:1 Eb4:1 F#4:1 Eb4:2 D4:2',
        'A4:2 Bb4:1 A4:1 C5:2 Bb4:1 A4:1',
        'Bb4:1 A4:1 G4:1 A4:1 Bb4:1 A4:1 G4:2',
        'F#4:1 G4:1 A4:1 G4:1 F#4:1 Eb4:1 F#4:1 G4:1',
        'F#4:1 Eb4:1 D4:1 C4:1 D4:4',
    ]
    # Meyan: tiz Re çevresi, sonra yine karara iniş
    meyan = [
        'D5:3 C5:1 D5:2 Eb5:2',
        'D5:1 C5:1 Bb4:1 C5:1 D5:3 -:1',
        'Eb5:1 D5:1 C5:1 Bb4:1 A4:2 Bb4:1 C5:1',
        'Bb4:1 A4:1 G4:1 A4:1 A4:3 -:1',
        'D5:2 F#5:1 Eb5:1 D5:2 C5:1 Bb4:1',
        'C5:1 Bb4:1 A4:1 G4:1 A4:2 Bb4:1 -:1',
        'A4:1 G4:1 F#4:1 Eb4:1 F#4:1 G4:1 A4:1 G4:1',
        'F#4:1 Eb4:1 D4:5 -:1',
    ]
    giris = [
        'D4:1 A4:1 D5:1 Eb5:1 D5:4',
        'C5:1 Bb4:1 A4:1 G4:1 A4:4',
        'G4:1 A4:1 Bb4:1 A4:1 G4:1 F#4:1 Eb4:1 F#4:1',
        'G4:1 F#4:1 Eb4:1 D4:1 D4:4',
    ]

    # Giriş (0-3): kanun, darbuka üçüncü ölçüde usulca girer
    for i, ph in enumerate(giris):
        line(i, ph, kanun, 0, 0.8, 0.66, 0.35, trem=True)
        if i >= 2:
            drums(i, 0.6, fill=i == 3)
            bass(i, level=0.7)

    # Zemin 1 (4-11): ud
    for i, ph in enumerate(zemin):
        b = 4 + i
        line(b, ph, ud, 0, 1.25, 0.4, 0.18, grace=True)
        bass(b, 'D3', 'A2' if i not in (4, 5) else 'D3')
        drums(b, 0.85, fill=i in (3, 7))

    # Zemin 2 (12-19): ud + bir oktav üstten kanun, ziller
    for i, ph in enumerate(zemin):
        b = 12 + i
        line(b, ph, ud, 0, 1.15, 0.4, 0.18, grace=True)
        line(b, ph, kanun, 1, 0.42, 0.68, 0.3, trem=True)
        bass(b, 'D3', 'A2' if i not in (4, 5) else 'D3')
        drums(b, 1.0, fill=i in (3, 7), zils=True)

    # Meyan (20-27): ney; ud seyrek eşlik, kanun dize sonlarında cevap verir
    for i in range(0, 8, 2):
        breath(20 + i, meyan[i:i + 2], 0, 0.68)
    for i in range(8):
        b = 20 + i
        bass(b, 'D3', 'A2', 0.8)
        drums(b, 0.7, fill=i == 7)
    line(21, '-:5 D5:1 Eb5:1 D5:1', kanun, 0, 0.5, 0.68, 0.35)
    line(23, '-:5 A4:1 Bb4:1 A4:1', kanun, 0, 0.5, 0.68, 0.35)
    line(25, '-:6 G4:1 A4:1', kanun, 0, 0.5, 0.68, 0.35)
    line(27, '-:3 D4:1 A4:1 D5:3', kanun, 0, 0.55, 0.68, 0.35, trem=True)

    # Dönüş (28-31): hep birlikte, karar
    for i, ph in enumerate(zemin[4:]):
        b = 28 + i
        line(b, ph, ud, 0, 1.15, 0.4, 0.18, grace=True)
        line(b, ph, kanun, 1, 0.42, 0.68, 0.3, trem=True)
        bass(b, 'D3', 'A2' if i >= 2 else 'D3')
        drums(b, 1.0, fill=i == 2, zils=i < 3)
    breath(28, ['A4:2 Bb4:1 A4:1 C5:2 Bb4:1 A4:1', 'Bb4:1 A4:1 G4:1 A4:1 Bb4:1 A4:1 G4:1 -:1'], 1, 0.5)
    breath(30, ['F#4:1 G4:1 A4:1 G4:1 F#4:1 Eb4:1 F#4:1 G4:1', 'F#4:1 Eb4:1 D4:1 C4:1 D4:4'], 1, 0.5)

    return mix.render()


TRACKS = {
    'bogazda-sabah': bogazda_sabah,
}


# ---------------------------------------------------------------- çıktı

def save(name, x):
    os.makedirs(OUT, exist_ok=True)
    wav = os.path.join(OUT, name + '.wav')
    pcm = (np.clip(x, -1, 1).T * 32767).astype(np.int16)
    with wave.open(wav, 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    if not shutil.which('ffmpeg'):
        print('ffmpeg yok, wav bırakıldı:', wav)
        return
    mp3 = os.path.join(OUT, name + '.mp3')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-codec:a', 'libmp3lame',
                    '-b:a', '128k', mp3], check=True)
    os.remove(wav)
    print(f'{mp3}: {x.shape[1] / SR:.1f} sn, {os.path.getsize(mp3) / 1024:.0f} KB')


if __name__ == '__main__':
    wanted = sys.argv[1:] or list(TRACKS)
    for key in wanted:
        save(key, TRACKS[key]())
