"""Oyun seslerini sentezler (telifsiz, harici dosya yok).

Çalıştır:  python3 scripts/generate-sounds.py
Çıktı:     assets/sounds/*.wav  (22.05 kHz, mono, 16-bit)
"""
import os
import wave

import numpy as np

SR = 22050
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'sounds')
rng = np.random.default_rng(7)


def t(sec):
    return np.arange(int(SR * sec)) / SR


def lowpass(x, a):
    """Basit tek kutuplu alçak geçiren filtre (0<a<1, küçüldükçe daha boğuk)."""
    y = np.empty_like(x)
    acc = 0.0
    for i, v in enumerate(x):
        acc += a * (v - acc)
        y[i] = acc
    return y


def save(name, x, gain=0.8):
    x = x / (np.max(np.abs(x)) + 1e-9) * gain
    data = (x * 32767).astype(np.int16)
    with wave.open(os.path.join(OUT, name), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


def fade(x, a=0.01, b=0.05):
    n = len(x)
    env = np.ones(n)
    ia, ib = int(SR * a), int(SR * b)
    env[:ia] = np.linspace(0, 1, ia)
    env[n - ib:] = np.linspace(1, 0, ib)
    return x * env


def shutter():
    """Kepenk: metal lamellerin hızlı tıkırtısı + gürültülü sürtünme, sona doğru yavaşlar."""
    tt = t(2.0)
    x = lowpass(rng.normal(0, 0.25, len(tt)), 0.15)
    times = np.cumsum(np.linspace(0.018, 0.05, 60))
    for k, c in enumerate(times[times < 1.85]):
        i = int(c * SR)
        n = int(0.03 * SR)
        seg = np.arange(n) / SR
        click = np.sin(2 * np.pi * (900 + 300 * (k % 3)) * seg) * np.exp(-seg * 120)
        click += rng.normal(0, 0.3, n) * np.exp(-seg * 200)
        x[i:i + n] += click[: len(x[i:i + n])]
    x *= np.linspace(1, 0.6, len(x))
    end = int(1.85 * SR)
    seg = np.arange(len(x) - end) / SR
    x[end:] += np.sin(2 * np.pi * 140 * seg) * np.exp(-seg * 18) * 1.5  # dayanma "gong"u
    save('shutter.wav', fade(x, 0.02, 0.1))


def fluorescent():
    """Floresan: 3 kez tık-tık titreşim, sonra 100 Hz vızıltı."""
    tt = t(1.6)
    x = np.zeros(len(tt))
    for c in [0.05, 0.3, 0.42, 0.75]:
        i = int(c * SR)
        n = int(0.04 * SR)
        seg = np.arange(n) / SR
        x[i:i + n] += rng.normal(0, 1, n) * np.exp(-seg * 150)
    on = int(0.8 * SR)
    seg = np.arange(len(x) - on) / SR
    hum = np.sin(2 * np.pi * 100 * seg) * 0.25 + np.sin(2 * np.pi * 200 * seg) * 0.1
    x[on:] += hum * np.minimum(1, seg * 20)
    save('fluorescent.wav', fade(x, 0.005, 0.3), 0.5)


def machines():
    """Dikiş makinesi bandı (döngü): motor uğultusu + iğne tıkırtısı, birkaç makine üst üste."""
    dur = 4.0
    tt = t(dur)
    motor = np.sin(2 * np.pi * 50 * tt) * 0.3 + np.sin(2 * np.pi * 150 * tt) * 0.08
    x = motor + lowpass(rng.normal(0, 0.15, len(tt)), 0.05)
    # Döngüde dikiş olmaması için tıkırtı frekansları süreye tam bölünür
    for rate, start, length, amp in [(18, 0.0, 1.6, 0.6), (22, 1.2, 1.8, 0.45), (15, 2.4, 1.4, 0.5)]:
        for k in range(int(length * rate)):
            c = (start + k / rate) % dur
            i = int(c * SR)
            n = int(0.012 * SR)
            seg = np.arange(n) / SR
            click = np.sin(2 * np.pi * 2400 * seg) * np.exp(-seg * 500) * amp
            end = min(len(x), i + n)
            x[i:end] += click[: end - i]
    save('machines.wav', x, 0.35)


def tea():
    """İnce belli çay bardağında kaşık şıngırtısı: iki tık."""
    tt = t(0.9)
    x = np.zeros(len(tt))
    for c, f in [(0.02, 3100), (0.22, 3350)]:
        i = int(c * SR)
        seg = np.arange(len(x) - i) / SR
        ring = (np.sin(2 * np.pi * f * seg) + 0.5 * np.sin(2 * np.pi * f * 2.76 * seg)) * np.exp(-seg * 9)
        x[i:] += ring
    save('tea.wav', fade(x, 0.002, 0.2), 0.6)


def cash():
    """Kasa/para: iki kısa zil (teslim, tahsilat)."""
    tt = t(0.5)
    x = np.zeros(len(tt))
    for c, f in [(0.0, 1320), (0.09, 1760)]:
        i = int(c * SR)
        seg = np.arange(len(x) - i) / SR
        x[i:] += np.sin(2 * np.pi * f * seg) * np.exp(-seg * 12)
    save('cash.wav', fade(x, 0.002, 0.1), 0.5)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    shutter()
    fluorescent()
    machines()
    tea()
    cash()
    print('sesler yazıldı:', sorted(os.listdir(OUT)))
