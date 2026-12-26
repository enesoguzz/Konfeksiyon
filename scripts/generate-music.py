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
SEMI = {'C': -2, 'C#': -1, 'D': 0, 'Eb': 1, 'E': 2, 'F': 3, 'F#': 4, 'G': 5, 'Ab': 6, 'A': 7, 'Bb': 8, 'B': 9}
CENTS = {'Eb': 20, 'F#': -15, 'Bb': 10}
D4 = 293.66


def hz(name, cents=None):
    """'F#4' -> frekans. Oktav numarası Do'dan başlar (C4..B4)."""
    pc, octave = name[:-1], int(name[-1])
    semi = SEMI[pc] + 12 * (octave - 4) + (CENTS if cents is None else cents).get(pc, 0) / 100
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


# ---------------------------------------------------------------- ek çalgılar

def keman(notes):
    """Keman: yaylı, kaydırmalı, geniş titreşimli. notes: [(frekans, süre sn, şiddet)] tek yay."""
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
    freq = np.exp(lp(np.log(freq), 14, order=1))
    amp = lp(amp, 7, order=1)
    t = np.arange(N) / SR
    amp *= np.clip(t / 0.07, 0, 1) * np.clip((total + 0.2 - t) / 0.2, 0, 1)
    vib = 1 + 0.008 * np.sin(2 * np.pi * 5.6 * t + rng.uniform(0, 6.28)) * np.clip((t - 0.2) / 0.5, 0, 1)
    phase = 2 * np.pi * np.cumsum(freq * vib) / SR
    tone = sum(np.sin(k * phase + 0.3 * k) / k for k in range(1, 13))
    tone = lp(tone, 3600) + 0.35 * band(tone, 1900, 3100)
    bow = band(rng.normal(0, 1, N), 1500, 6000) * 0.03
    return (tone + bow) * amp * 0.3


def baglama(f, dur, vel=1.0):
    """Bağlama: madeni tel, yanında bir oktav pest tel; parlak ve tırnaklı."""
    sec = dur + 0.5
    x = np.zeros(n(sec))
    for mult, cents, delay, g in ((1, -3, 0.0, 1.0), (1, 3, 0.004, 1.0), (0.5, 0, 0.008, 0.55)):
        s = string(f * mult * 2 ** (cents / 1200), sec, 1.1, 0.12, pick=0.07, tone=4500 + 2500 * vel)
        d = n(delay)
        x[d:] += s[: len(x) - d] * g
    return hp(damp(x, dur + 0.12, 0.1), 140) * vel * 0.55


def bendir_dum(vel=1.0):
    """Bendir: geniş kasnak, derin ve hışırtılı."""
    t = tt(0.6)
    f = 78 + 40 * np.exp(-t / 0.05)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.2)
    buzz = band(rng.normal(0, 1, len(t)), 180, 900) * np.exp(-t / 0.07) * 0.35
    return (body + buzz) * vel


def bendir_tek(vel=1.0):
    t = tt(0.25)
    ring = np.sin(2 * np.pi * 310 * t) * np.exp(-t / 0.05) + 0.5 * np.sin(2 * np.pi * 540 * t) * np.exp(-t / 0.03)
    snap = band(rng.normal(0, 1, len(t)), 700, 3500) * np.exp(-t / 0.02)
    return (ring * 0.6 + snap * 0.6) * vel


class Song:
    """Ölçü/sekizlik ızgarası üstünde parça kurmak için yardımcı."""

    def __init__(self, eighth, per_bar, bars, cents, tail=2.6):
        self.E, self.per_bar, self.bars, self.cents = eighth, per_bar, bars, cents
        self.BAR = eighth * per_bar
        self.mix = Mix(bars * self.BAR + tail)

    def at(self, bar, pos):
        return bar * self.BAR + pos * self.E

    def f(self, name, octave=0):
        return hz(name, self.cents) * 2 ** octave

    @staticmethod
    def human(v=1.0):
        return rng.uniform(-0.007, 0.007), v * rng.uniform(0.88, 1.0)

    def line(self, bar, phrase, voice, octave=0, gain=1.0, pan=0.5, wet=0.2, grace=False, trem=False, strong=4):
        """Mızraplı ezgi. phrase: 'G4:2 A4:1 -:1' (perde:sekizlik); ölçü sınırını aşabilir."""
        pos = 0.0
        for tok in phrase.split():
            name, d = tok.split(':')
            d = float(d)
            if name != '-':
                f = self.f(name, octave)
                dt, v = self.human(1.0 if pos % strong == 0 else 0.85)
                t0 = self.at(bar, pos) + dt
                if trem and d >= 3:
                    self.mix.add(kanun_tremolo(f, d * self.E * 0.9, v), t0, gain, pan, wet)
                else:
                    if grace and d >= 2 and rng.random() < 0.6:
                        self.mix.add(voice(f * 2 ** (1.6 / 12), 0.05, v * 0.6), t0 - 0.055, gain, pan, wet)
                    self.mix.add(voice(f, d * self.E, v), t0, gain, pan, wet)
            pos += d

    def lines(self, bar, phrases, voice, **kw):
        for i, ph in enumerate(phrases):
            self.line(bar + i, ph, voice, **kw)

    def breath(self, bar, phrases, voice=ney, octave=0, gain=1.0, pan=0.5, wet=0.45):
        """Nefesli/yaylı ezgi: bağlı çalar, sus ('-') nefes ya da yay değişimidir."""
        pos, cur, start = 0.0, [], 0.0

        def flush():
            if cur:
                self.mix.add(voice(list(cur)), self.at(bar, start), gain, pan, wet)
                cur.clear()

        for tok in ' '.join(phrases).split():
            name, d = tok.split(':')
            d = float(d)
            if name == '-':
                flush()
            else:
                if not cur:
                    start = pos
                cur.append((self.f(name, octave), d * self.E, rng.uniform(0.85, 1.0)))
            pos += d
        flush()

    def hits(self, bar, pattern, level=1.0, kit='darbuka', pan=0.56):
        """pattern: 'D0 t2 k3.5' (vuruş + sekizlik konumu). D düm, t tek, k ka, z zil."""
        for tok in pattern.split():
            kind, pos = tok[0], float(tok[1:])
            dt, v = self.human(level)
            t0 = self.at(bar, pos) + dt
            if kind == 'D':
                self.mix.add(dum(v) if kit == 'darbuka' else bendir_dum(v), t0, 0.62, pan, 0.14)
            elif kind == 't':
                self.mix.add(tek(v) if kit == 'darbuka' else bendir_tek(v), t0, 0.38, pan, 0.14)
            elif kind == 'k':
                self.mix.add(tek(v * 0.55, ka=True), t0, 0.3, pan + 0.04, 0.14)
            elif kind == 'z':
                self.mix.add(zil(v), t0, 0.5, 0.3, 0.2)

    def pluck(self, bar, pattern, voice=ud, gain=0.36, pan=0.45, wet=0.12, hold=1.6):
        """Eşlik/bas: 'D3@0 A2@4' (perde@konum)."""
        for tok in pattern.split():
            name, pos = tok.split('@')
            dt, v = self.human()
            self.mix.add(voice(self.f(name), hold * self.E, v), self.at(bar, float(pos)) + dt, gain, pan, wet)

    def drone(self, *names, level=1.0):
        for i, name in enumerate(names):
            self.mix.add(dem(self.f(name), self.bars * self.BAR + 2.4), 0, level * (1.0 if i == 0 else 0.45), 0.5, 0.3)


# ---------------------------------------------------------------- parça 2

def carsi_havasi():
    """Çarşı Havası: 9/8 aksak (2+2+2+3), oynak. La kararlı Hüseyni; kalabalık çarşı, pazarlık, koşturmaca."""
    s = Song(0.2, 9, 40, {'B': -40, 'F#': -20})
    aksak = 'D0 k1 t2 k3 D4 k5 t6 t7 k8'
    dolgu = 'D0 k1 t2 k3 D4 t5 t6 k6.5 t7 k7.5 t8 k8.5'
    ziller = 'z0 z2 z4 z6 z7'
    A = ['E4:2 E4:1 F#4:1 G4:2 F#4:1 E4:2',
         'D4:2 E4:1 D4:1 C4:2 B3:1 C4:1 D4:1',
         'E4:1 F#4:1 G4:1 F#4:1 E4:1 D4:1 C4:1 D4:1 E4:1',
         'D4:1 C4:1 B3:2 A3:2 A3:3']
    B = ['A4:2 G4:1 A4:1 B4:2 A4:1 G4:2',
         'F#4:1 G4:1 A4:2 G4:1 F#4:1 E4:3',
         'G4:2 F#4:1 E4:1 D4:1 E4:1 F#4:1 E4:1 D4:1',
         'C4:1 D4:1 E4:1 D4:1 C4:1 B3:1 A3:3']
    s.drone('A2', 'E3', level=0.8)

    def backing(bar, k, level=1.0, zils=False, low='A2', high='E3'):
        s.hits(bar, dolgu if k == 3 else aksak, level)
        if zils:
            s.hits(bar, ziller, 0.9)
        s.pluck(bar, f'{low}@0 {high}@4 {low}@6', hold=1.8)

    # Giriş: önce darbuka, sonra bas
    for b in range(4):
        s.hits(b, dolgu if b == 3 else aksak, 0.85 + 0.05 * b)
        if b >= 2:
            s.pluck(b, 'A2@0 E3@4 A2@6', hold=1.8)
            s.hits(b, ziller, 0.7)
    sections = [  # (ezgi, öndeki çalgı)
        (A, 'ud'), (A, 'ud+kanun'), (B, 'keman'), (B, 'keman+kanun'),
        (A, 'ud+kanun'), (A, 'hep'), (B, 'keman+kanun'), (B, 'hep'), (A, 'hep')]
    for si, (mel, who) in enumerate(sections):
        b0 = 4 + si * 4
        for k in range(4):
            backing(b0 + k, k, 1.0, zils=who != 'ud')
        if who in ('ud', 'ud+kanun', 'hep'):
            s.lines(b0, mel, ud, gain=1.2, pan=0.4, wet=0.16, grace=True, strong=2)
        if who in ('ud+kanun', 'keman+kanun', 'hep'):
            s.lines(b0, mel, kanun, octave=1, gain=0.42, pan=0.68, wet=0.28, strong=2)
        if who in ('keman', 'keman+kanun', 'hep'):
            for k in range(0, 4, 2):
                s.breath(b0 + k, mel[k:k + 2], keman, gain=1.3 if who != 'hep' else 0.8, pan=0.55, wet=0.3)
    return s.mix.render()


# ---------------------------------------------------------------- parça 3

def galatada_aksam():
    """Galata'da Akşam: Sol Nihavend, ağır. Kemanla hüzünlü bir akşamüstü; ud kırık akorla eşlik eder."""
    s = Song(0.42, 8, 22, {})
    kirik = {
        'Gm': 'G2@0 D3@1 G3@2 Bb3@3 D4@4 Bb3@5 G3@6 D3@7',
        'Cm': 'C3@0 G3@1 C4@2 Eb4@3 G4@4 Eb4@5 C4@6 G3@7',
        'D': 'D3@0 A3@1 D4@2 F#4@3 A4@4 F#4@5 D4@6 A3@7',
    }
    A = ['D5:3 C5:1 Bb4:2 A4:1 Bb4:1',
         'C5:3 Bb4:1 A4:2 G4:2',
         'A4:2 Bb4:1 A4:1 F#4:2 A4:2',
         'G4:6 -:2',
         'G4:1 A4:1 Bb4:1 C5:1 D5:3 Eb5:1',
         'D5:1 C5:1 Eb5:2 D5:1 C5:1 Bb4:2',
         'A4:1 Bb4:1 C5:1 Bb4:1 A4:1 G4:1 F#4:2',
         'G4:6 -:2']
    B = ['G5:3 F#5:1 G5:2 D5:2',
         'Eb5:2 D5:1 C5:1 Eb5:2 D5:1 C5:1',
         'D5:3 C5:1 Bb4:1 A4:1 F#4:1 A4:1',
         'Bb4:2 A4:2 G4:3 -:1',
         'C5:1 D5:1 Eb5:2 G5:2 Eb5:1 D5:1',
         'D5:2 Bb4:1 C5:1 D5:3 -:1',
         'Eb5:1 D5:1 C5:1 Bb4:1 A4:2 F#4:1 A4:1',
         'G4:7 -:1']
    chords = (['Gm', 'D'] + ['Gm', 'Cm', 'D', 'Gm', 'Gm', 'Cm', 'D', 'Gm']
              + ['Gm', 'Cm', 'D', 'Gm', 'Cm', 'Gm', 'D', 'Gm'] + ['Gm', 'Cm', 'D', 'Gm'])
    s.drone('G2', 'D3', level=0.8)
    for b, ch in enumerate(chords):
        s.pluck(b, kirik[ch], gain=0.62, pan=0.38, wet=0.22, hold=2.6)
        if b >= 2:
            s.hits(b, 'D0 t4 t6' if b % 4 != 1 else 'D0 t3 t4 t6', 0.7, kit='bendir')
    for k in range(0, 8, 2):
        s.breath(2 + k, A[k:k + 2], keman, gain=0.95, pan=0.56, wet=0.4)
        s.breath(10 + k, B[k:k + 2], ney, gain=0.62, wet=0.5)
    s.line(13, '-:5 D4:1 G4:1 Bb4:1', kanun, 0, 0.5, 0.68, 0.4)
    s.line(15, '-:5 D5:1 Bb4:1 G4:1', kanun, 0, 0.5, 0.68, 0.4)
    for k in range(0, 4, 2):
        s.breath(18 + k, A[4 + k:6 + k], keman, gain=0.9, pan=0.56, wet=0.4)
        s.breath(18 + k, A[4 + k:6 + k], ney, octave=1, gain=0.3, wet=0.5)
    s.lines(18, A[4:], kanun, gain=0.4, pan=0.68, wet=0.35, trem=True)
    return s.mix.render()


# ---------------------------------------------------------------- parça 4

def mesai_turkusu():
    """Mesai Türküsü: Sol Rast, yürük. Bağlamayla neşeli bir iş havası; işler tıkırında."""
    s = Song(0.24, 8, 38, {'B': -25, 'F#': -25})
    usul = 'D0 t2 t3 D4 k5 t6 k7'
    dolgu = 'D0 t2 t3 D4 t5 t6 k6.5 t7 k7.5'
    tezene = 'G3@0 D4@2 G3@3 D4@4 G3@6 D4@7'  # bağlamada alt tellerle ritim
    A = ['G4:1 A4:1 B4:2 B4:1 C5:1 D5:2',
         'D5:1 E5:1 D5:1 C5:1 B4:2 A4:2',
         'C5:1 B4:1 A4:1 B4:1 C5:1 D5:1 C5:1 B4:1',
         'A4:1 B4:1 A4:1 G4:1 G4:4']
    B = ['D5:2 D5:1 E5:1 F#5:2 E5:1 D5:1',
         'G5:2 F#5:1 E5:1 D5:4',
         'E5:1 D5:1 C5:1 B4:1 C5:1 D5:1 E5:1 D5:1',
         'C5:1 B4:1 A4:1 B4:1 G4:4']
    s.drone('G2', 'D3', level=0.7)
    for b in range(2):
        s.pluck(b, tezene, baglama, gain=0.6, pan=0.42, wet=0.15, hold=0.9)
        s.hits(b, usul if b == 0 else dolgu, 0.8)
    sections = [(A, 'saz'), (A, 'saz+zil'), (B, 'kanun'), (B, 'saz+kanun'),
                (A, 'saz+keman'), (A, 'hep'), (B, 'ney'), (B, 'hep'), (A, 'hep')]
    for si, (mel, who) in enumerate(sections):
        b0 = 2 + si * 4
        for k in range(4):
            s.hits(b0 + k, dolgu if k == 3 else usul, 1.0)
            if who != 'saz':
                s.hits(b0 + k, 'z0 z4 z6', 0.45)
            s.pluck(b0 + k, 'G2@0 D3@4 G2@6', hold=1.8)
            if who in ('kanun', 'ney'):
                s.pluck(b0 + k, tezene, baglama, gain=0.45, pan=0.42, wet=0.15, hold=0.9)
        if who in ('saz', 'saz+zil', 'saz+kanun', 'saz+keman', 'hep'):
            s.lines(b0, mel, baglama, octave=-1 if mel is B else 0, gain=1.15, pan=0.42, wet=0.16, grace=True)
        if who in ('kanun', 'saz+kanun', 'hep'):
            s.lines(b0, mel, kanun, gain=0.75 if who == 'kanun' else 0.45, pan=0.68, wet=0.28, trem=True)
        if who in ('saz+keman', 'hep'):
            for k in range(0, 4, 2):
                s.breath(b0 + k, mel[k:k + 2], keman, gain=0.5, pan=0.56, wet=0.3)
        if who == 'ney':
            for k in range(0, 4, 2):
                s.breath(b0 + k, mel[k:k + 2], ney, gain=0.62, wet=0.4)
    return s.mix.render()


# ---------------------------------------------------------------- parça 5

def gece_vardiyasi():
    """Gece Vardiyası: Re Uşşak, 10/8 aksak semai, çok sakin. Gece yarısı boş sokak, tek ışık atölyede."""
    s = Song(0.36, 10, 22, {'E': -45})
    semai = 'D0 t3 D5 D6 t8'
    A = ['A4:4 G4:1 A4:1 Bb4:2 A4:2',
         'G4:3 F4:1 G4:2 A4:2 G4:2',
         'F4:2 G4:1 F4:1 E4:2 F4:2 G4:2',
         'F4:2 E4:2 D4:5 -:1']
    B = ['D5:3 C5:1 D5:2 C5:2 Bb4:2',
         'C5:2 Bb4:1 A4:1 Bb4:2 A4:3 -:1',
         'G4:2 A4:1 Bb4:1 A4:2 G4:2 F4:2',
         'G4:2 F4:1 E4:1 D4:5 -:1']
    s.drone('D2', 'A2', level=0.9)
    s.lines(0, ['D4:2 A4:2 D5:3 A4:3', 'G4:2 F4:2 E4:2 D4:4'], kanun, gain=0.75, pan=0.66, wet=0.45, trem=True, strong=5)
    for b in range(2, 22):
        s.hits(b, semai, 0.5, kit='bendir')
        s.pluck(b, 'D3@0 A2@5', gain=0.4, hold=3.0, wet=0.2)
    for k in range(0, 4, 2):
        s.breath(2 + k, A[k:k + 2], ney, gain=0.7, wet=0.55)
        s.breath(6 + k, A[k:k + 2], ney, gain=0.7, wet=0.55)
        s.breath(14 + k, B[k:k + 2], ney, gain=0.5, wet=0.55)
        s.breath(18 + k, A[k:k + 2], ney, gain=0.7, wet=0.55)
    s.lines(6, A, ud, octave=-1, gain=0.7, pan=0.4, wet=0.25, grace=True, strong=5)
    s.lines(10, B, kanun, gain=1.3, pan=0.66, wet=0.45, trem=True, strong=5)
    s.lines(14, B, kanun, gain=0.8, pan=0.66, wet=0.45, trem=True, strong=5)
    s.lines(18, A, kanun, octave=1, gain=0.35, pan=0.66, wet=0.45, trem=True, strong=5)
    s.lines(18, A, ud, octave=-1, gain=0.65, pan=0.4, wet=0.25, strong=5)
    return s.mix.render()


TRACKS = {
    'bogazda-sabah': bogazda_sabah,
    'carsi-havasi': carsi_havasi,
    'galatada-aksam': galatada_aksam,
    'mesai-turkusu': mesai_turkusu,
    'gece-vardiyasi': gece_vardiyasi,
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
        rng = np.random.default_rng(1453)  # her parça sıradan bağımsız, hep aynı çıksın
        save(key, TRACKS[key]())
