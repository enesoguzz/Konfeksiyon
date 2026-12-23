"""Oyun seslerini fiziksel modellemeyle sentezler (telifsiz, harici dosya yok).

Çalıştır:  pip install numpy scipy && python3 scripts/generate-sounds.py [ses adı…]
Çıktı:     assets/sounds/*.wav  (44.1 kHz, mono, 16-bit)

Yaklaşım: metal/cam sesleri "modal sentez" (gerçek nesnenin uyumsuz rezonans
frekansları) ile, makine sesi ise iğne darbelerinin dizisi + motor uğultusu +
pedal ile hızlanıp yavaşlama ile yapılır. Hepsine küçük bir oda yankısı eklenir,
seviyeler tepe değerine değil ortalama yüksekliğe (RMS) göre eşitlenir.
"""
import os
import wave

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'sounds')
rng = np.random.default_rng(42)


# ---------------------------------------------------------------- yardımcılar

def n(sec):
    return int(SR * sec)


def tt(sec):
    return np.arange(n(sec)) / SR


def band(x, lo, hi, order=2):
    sos = butter(order, [lo, hi], btype='band', fs=SR, output='sos')
    return sosfilt(sos, x)


def lp(x, f, order=2):
    return sosfilt(butter(order, f, btype='low', fs=SR, output='sos'), x)


def hp(x, f, order=2):
    return sosfilt(butter(order, f, btype='high', fs=SR, output='sos'), x)


def modes(freqs, decays, amps, sec, jitter=0.0):
    """Modal rezonatör: metal, cam, porselen. decays saniye (e-katlanma)."""
    t = tt(sec)
    out = np.zeros_like(t)
    for f, d, a in zip(freqs, decays, amps):
        f2 = f * (1 + rng.uniform(-jitter, jitter))
        out += a * np.sin(2 * np.pi * f2 * t + rng.uniform(0, 6.28)) * np.exp(-t / d)
    return out


def place(dst, src, at, gain=1.0):
    i = int(at * SR)
    if i >= len(dst):
        return
    m = min(len(src), len(dst) - i)
    dst[i:i + m] += src[:m] * gain


ROOM_IR = None


def room(x, wet=0.18, size=0.35):
    """Küçük beton atölye yankısı."""
    global ROOM_IR
    if ROOM_IR is None:
        t = tt(size)
        ir = rng.normal(0, 1, len(t)) * np.exp(-t / (size / 5))
        ir = lp(ir, 3500)
        ir[: n(0.012)] = 0  # ilk yansıma gecikmesi
        ROOM_IR = ir / np.sqrt(np.sum(ir ** 2))
    w = fftconvolve(x, ROOM_IR)[: len(x)]
    return x * (1 - wet) + w * wet


def finish(x, rms_db, fade_in=0.003, fade_out=0.08):
    """RMS'e göre seviye + yumuşak sınırlayıcı + kenar yumuşatma."""
    a, b = n(fade_in), n(fade_out)
    if a:
        x[:a] *= np.linspace(0, 1, a)
    if b:
        x[-b:] *= np.linspace(1, 0, b)
    rms = np.sqrt(np.mean(x ** 2)) + 1e-12
    x = x * (10 ** (rms_db / 20) / rms)
    return np.tanh(x * 1.2) / np.tanh(1.2)


def save(name, x):
    x = np.clip(x, -1, 1)
    with wave.open(os.path.join(OUT, name), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32000).astype(np.int16).tobytes())


# ---------------------------------------------------------------- sesler

def shutter():
    """Kepenk elle kaldırılıyor: kilit, iki-üç hamle, lamellerin tıkırtısı, sonda dayanma."""
    total = 2.3
    x = np.zeros(n(total))

    def slat_hit(level):
        # Galvaniz lamel: uyumsuz metal modları
        m = modes([390, 1010, 1830, 2950, 4300], [0.05, 0.04, 0.03, 0.02, 0.015], [1, 0.8, 0.6, 0.35, 0.2], 0.12, 0.04)
        click = band(rng.normal(0, 1, n(0.01)), 1500, 6000) * np.exp(-tt(0.01) * 400)
        out = m * 0.5
        out[: len(click)] += click
        return out * level

    # Kilit/sürgü "klak"
    lock = modes([620, 1700, 3100], [0.03, 0.02, 0.015], [1, 0.6, 0.4], 0.1) + band(rng.normal(0, 1, n(0.1)), 800, 5000) * np.exp(-tt(0.1) * 80)
    place(x, lock, 0.02, 0.9)

    # Hamleler: her hamlede hızlanıp yavaşlayan lamel tıkırtısı
    for start, dur, peak in [(0.18, 0.75, 22), (1.0, 0.7, 18), (1.72, 0.35, 10)]:
        tcur = start
        while tcur < start + dur:
            ph = (tcur - start) / dur
            rate = 4 + peak * np.sin(np.pi * ph)
            place(x, slat_hit(rng.uniform(0.35, 0.8) * (0.6 + 0.4 * np.sin(np.pi * ph))), tcur)
            tcur += 1 / rate * rng.uniform(0.85, 1.15)
        # Makaraya sarılırken sürtünme
        s = band(rng.normal(0, 1, n(dur)), 300, 2500) * np.sin(np.pi * np.linspace(0, 1, n(dur))) ** 2
        place(x, s, start, 0.12)

    # Yukarıda dayanma: tok "bom" + metal titreşim
    t = tt(0.6)
    thud = np.sin(2 * np.pi * 95 * t) * np.exp(-t / 0.08) + 0.4 * np.sin(2 * np.pi * 61 * t) * np.exp(-t / 0.12)
    ring = modes([310, 760, 1420, 2280], [0.25, 0.18, 0.12, 0.08], [0.7, 0.5, 0.35, 0.2], 0.6, 0.02)
    place(x, thud + ring * 0.6, 2.08, 1.0)
    save('shutter.wav', finish(room(x, 0.22), -17, fade_out=0.05))


def fluorescent():
    """Eski tip floresan: starter tıkırdar, tüp birkaç kez yanıp söner, balast vızıldar."""
    total = 2.2
    t = tt(total)
    x = np.zeros_like(t)
    for at in [0.03, 0.31, 0.47, 0.84]:
        tick = modes([2600, 4100, 6900], [0.006, 0.004, 0.003], [1, 0.7, 0.4], 0.03)
        place(x, tick, at, 0.5)
        # Tüpün çarpması: kısa "tın"
        ping = modes([1180, 2410], [0.02, 0.015], [1, 0.5], 0.06)
        place(x, ping, at + 0.03, 0.25)
    # Balast: 100 Hz ve tek harmonikleri + hafif cızırtı, yanma anında titreyerek
    env = np.zeros_like(t)
    for a, b in [(0.06, 0.16), (0.5, 0.62), (0.88, total)]:
        env[(t >= a) & (t < b)] = 1
    env = lp(env, 30)
    hum = (np.sin(2 * np.pi * 100 * t) + 0.5 * np.sin(2 * np.pi * 300 * t) + 0.25 * np.sin(2 * np.pi * 500 * t) + 0.1 * np.sin(2 * np.pi * 700 * t))
    buzz = band(rng.normal(0, 1, len(t)), 2000, 7000) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 100 * t)))
    x += env * (hum * 0.12 + buzz * 0.02)
    save('fluorescent.wav', finish(room(x, 0.15), -26, fade_out=0.35))


def sewing_machine(length, speed_hz, bursts, pan_gain=1.0, tone=1.0):
    """Sanayi tipi düz makine: pedal basılınca hızlanır, iğne/çağanoz darbeleri, motor vızıltısı."""
    t = tt(length)
    spd = np.zeros_like(t)
    for start, dur in bursts:
        a, b = n(start), n(start + dur)
        ramp = n(0.12)
        seg = np.ones(b - a)
        seg[:ramp] = np.linspace(0, 1, ramp) ** 0.7
        seg[-ramp:] = np.linspace(1, 0, ramp) ** 1.5
        spd[a:b] = np.maximum(spd[a:b], seg[: len(spd[a:b])])
    freq = speed_hz * spd * (1 + 0.02 * np.sin(2 * np.pi * 0.7 * t))
    phase = np.cumsum(freq) / SR
    hits = np.zeros_like(t)
    idx = np.nonzero(np.diff(np.floor(phase)) > 0)[0]
    hits[idx] = 0.6 + 0.4 * rng.random(len(idx))
    # İğne mili / çağanoz: kısa yüksek metal tık; gövde: tok darbe
    k1 = band(rng.normal(0, 1, n(0.006)), 1800 * tone, 5200 * tone) * np.exp(-tt(0.006) * 900)
    k2 = np.sin(2 * np.pi * 140 * tt(0.03)) * np.exp(-tt(0.03) * 120)
    mech = fftconvolve(hits, k1)[: len(t)] * 0.9 + fftconvolve(hits, k2)[: len(t)] * 0.7
    # Servo motor vızıltısı hızla yükselir
    whine_f = 180 + 420 * spd
    whine = np.sin(2 * np.pi * np.cumsum(whine_f) / SR) * spd * 0.12
    return (mech + whine) * pan_gain


def machines():
    """Bant ambiyansı (döngü): üç makine farklı ritimde, oda uğultusu, uzaktan konuşma mırıltısı yok."""
    length = 12.0
    t = tt(length)
    rnd = np.random.default_rng(5)

    def bursts(seed_off):
        out, cur = [], rnd.uniform(0, 0.8) + seed_off
        while cur < length:
            d = rnd.uniform(0.5, 2.2)
            out.append((cur, d))
            cur += d + rnd.uniform(0.35, 1.6)
        return out

    x = sewing_machine(length, 62, bursts(0), 1.0, 1.0)
    x += sewing_machine(length, 55, bursts(0.4), 0.6, 0.85)
    x += sewing_machine(length, 70, bursts(0.9), 0.4, 1.1)
    # Oda tonu: pembe gürültüye yakın, havalandırma uğultusu
    room_tone = lp(rng.normal(0, 1, len(t)), 400) * 0.05 + np.sin(2 * np.pi * 50 * t) * 0.01
    x = room(x, 0.25) + room_tone
    # Kesintisiz döngü: son 1 sn'yi başa çapraz geçişle karıştır
    cf = n(1.0)
    head, tail = x[:cf].copy(), x[-cf:]
    w = np.linspace(0, 1, cf)
    x[:cf] = head * w + tail * (1 - w)
    x = x[:-cf]
    rms = np.sqrt(np.mean(x ** 2))
    x = np.tanh(x * (10 ** (-24 / 20) / rms) * 1.2) / np.tanh(1.2)
    save('machines.wav', x)


def tea():
    """İnce belli bardakta kaşık: üç hızlı karıştırma tıkı, sonra bardak tabağa konur."""
    x = np.zeros(n(1.1))
    glass = lambda: modes([2650, 4980, 7700, 9900], [0.22, 0.14, 0.08, 0.05], [1, 0.55, 0.3, 0.15], 0.5, 0.02)
    for at, g in [(0.02, 0.55), (0.17, 0.45), (0.29, 0.6)]:
        place(x, glass(), at, g)
        place(x, band(rng.normal(0, 1, n(0.004)), 4000, 12000), at, 0.4)
    porcelain = modes([1850, 3420, 5600], [0.06, 0.04, 0.03], [1, 0.6, 0.3], 0.5)
    place(x, porcelain + glass() * 0.3, 0.62, 0.8)
    save('tea.wav', finish(room(x, 0.18), -24, fade_out=0.2))


def cash():
    """Eski yazar kasa: çekmece mekanizması + zil."""
    x = np.zeros(n(1.0))
    clunk = band(rng.normal(0, 1, n(0.08)), 150, 1500) * np.exp(-tt(0.08) * 60)
    clunk += np.sin(2 * np.pi * 110 * tt(0.08)) * np.exp(-tt(0.08) * 50)
    place(x, clunk, 0.0, 0.8)
    bell = modes([2093, 5230, 8420], [0.35, 0.2, 0.1], [1, 0.4, 0.15], 0.9)
    place(x, bell, 0.07, 0.6)
    roll = band(rng.normal(0, 1, n(0.2)), 300, 3000) * np.linspace(1, 0, n(0.2))
    place(x, roll, 0.09, 0.15)
    save('cash.wav', finish(room(x, 0.15), -23, fade_out=0.2))


def step(name, seed, heel=1.0):
    """Kaldırımda kösele ayakkabı: topuk tıkı, taban tok vuruşu, hafif kum sürtünmesi."""
    r = np.random.default_rng(seed)
    x = np.zeros(n(0.32))
    t = tt(0.09)
    thud = band(r.normal(0, 1, len(t)), 70, 420) * np.exp(-t * 55) + 0.6 * np.sin(2 * np.pi * 82 * t) * np.exp(-t * 60)
    click = band(r.normal(0, 1, n(0.012)), 1400, 4200) * np.exp(-tt(0.012) * 420)
    place(x, click, 0.004, 0.55 * heel)
    place(x, thud, 0.008, 1.0)
    # Taban yere yayılırken: ikinci, daha yumuşak temas
    t2 = tt(0.07)
    sole = band(r.normal(0, 1, len(t2)), 200, 1800) * np.exp(-t2 * 70)
    place(x, sole, 0.07, 0.35)
    grit = band(r.normal(0, 1, n(0.1)), 2500, 8000) * np.sin(np.pi * np.linspace(0, 1, n(0.1))) ** 2
    place(x, grit, 0.06, 0.05)
    save(name, finish(room(x, 0.1), -24, fade_out=0.08))


def whoosh():
    """Uzaydan yere iniş: yükselen hava uğultusu, sonda boğuk bir vuruşla kesilir."""
    total = 2.6
    t = tt(total)
    x = np.zeros_like(t)
    src = rng.normal(0, 1, len(t))
    # Merkez frekansı yükselen dar bantlar: parça parça süzülüp çapraz geçirilir
    seg = n(0.1)
    for i in range(0, len(t) - seg, seg // 2):
        ph = i / len(t)
        f = 180 * (1 + ph * 9) ** 1.25
        piece = band(src[i:i + seg], f * 0.6, min(f * 1.9, 15000)) * np.hanning(seg)
        x[i:i + seg] += piece * (0.15 + ph ** 2.2)
    rumble = lp(rng.normal(0, 1, len(t)), 90) * (t / total) ** 1.5 * 6
    x += rumble
    x *= np.minimum(1, (total - t) / 0.28)
    t2 = tt(0.4)
    place(x, np.sin(2 * np.pi * np.cumsum(55 + 60 * np.exp(-t2 * 25)) / SR) * np.exp(-t2 * 9), total - 0.42, 3.0)
    save('whoosh.wav', finish(room(x, 0.12), -20, fade_in=0.2, fade_out=0.15))


def pluck(freq, sec, bright=0.5, seed=0):
    """Karplus-Strong telli çalgı (bağlama/ud arası). Çift tel için hafif akortsuz iki tel."""
    r = np.random.default_rng(seed)
    out = np.zeros(n(sec))
    for det, g in [(1.0, 0.6), (1.004, 0.4)]:
        period = int(round(SR / (freq * det)))
        buf = lp(r.uniform(-1, 1, period), 1500 + 5000 * bright)
        y = np.empty(n(sec))
        damp = 0.996 - 0.002 * (freq / 600)
        for i in range(len(y)):
            j = i % period
            y[i] = buf[j]
            buf[j] = damp * 0.5 * (buf[j] + buf[(j + 1) % period])
        out += y * g
    return out


def theme():
    """Jenerik: Re hicaz ezgi, bağlama + bas + darbuka; ritmin ziline dikiş makinesi tıkırtısı."""
    bpm = 104
    beat = 60 / bpm
    total = 16 * beat + 3.2
    x = np.zeros(n(total))
    N = {'D3': 146.83, 'G3': 196.0, 'A3': 220.0, 'D4': 293.66, 'Eb4': 311.13, 'F#4': 369.99, 'G4': 392.0,
         'A4': 440.0, 'Bb4': 466.16, 'C5': 523.25, 'D5': 587.33, 'Eb5': 622.25, 'F#5': 739.99}
    # (nota, vuruş) — dört ölçü; son nota uzar
    melody = [
        ('A4', 1), ('Bb4', .5), ('A4', .5), ('G4', .5), ('F#4', .5), ('G4', 1),
        ('F#4', .5), ('Eb4', .5), ('D4', 1), ('Eb4', .5), ('F#4', .5), ('G4', 1),
        ('A4', .5), ('Bb4', .5), ('C5', .5), ('D5', 1), ('C5', .5), ('Bb4', .5), ('A4', .5),
        ('G4', .5), ('F#4', .5), ('Eb4', .5), ('F#4', .5), ('D4', 2),
    ]
    lead = np.zeros_like(x)
    at, k = 0.0, 0
    for name, beats in melody:
        f = N[name]
        dur = beats * beat
        # Uzun notalarda mızrap tremolosu
        hits = [0.0] if beats < 1 else list(np.arange(0, dur - 0.05, beat / 4))
        if name == 'D4' and beats == 2:
            hits = list(np.arange(0, dur, beat / 4))
        for h in hits:
            g = 1.0 if h == 0 else 0.55
            place(lead, pluck(f, 1.2, 0.7, 100 + k), at + h, g)
            place(lead, pluck(f * 2, 0.8, 0.9, 300 + k), at + h, g * 0.35)
            k += 1
        at += dur
    # Bas: ölçü başlarında ve üçüncü vuruşta
    bass = np.zeros_like(x)
    for bar, (a, b) in enumerate([('D3', 'A3'), ('D3', 'G3'), ('D3', 'A3'), ('G3', 'D3')]):
        place(bass, pluck(N[a] / 2, 1.6, 0.15, 500 + bar), bar * 4 * beat, 1.0)
        place(bass, pluck(N[b] / 2, 1.2, 0.15, 520 + bar), (bar * 4 + 2.5) * beat, 0.8)
    # Darbuka: düm tek . tek düm . tek .  (maksum)
    def dum():
        t = tt(0.25)
        return np.sin(2 * np.pi * np.cumsum(60 + 70 * np.exp(-t * 30)) / SR) * np.exp(-t * 16) + band(rng.normal(0, 1, len(t)), 200, 900) * np.exp(-t * 90) * 0.4

    def tek():
        t = tt(0.09)
        return modes([720, 1340, 2100], [0.03, 0.02, 0.012], [1, 0.6, 0.4], 0.09) + band(rng.normal(0, 1, len(t)), 2500, 7000) * np.exp(-t * 110) * 0.5

    drums = np.zeros_like(x)
    tick = band(rng.normal(0, 1, n(0.006)), 1800, 5200) * np.exp(-tt(0.006) * 900)
    for bar in range(4):
        for i, hit in enumerate(['D', 'T', '', 'T', 'D', '', 'T', '']):
            at = (bar * 4 + i * 0.5) * beat
            if hit == 'D':
                place(drums, dum(), at, 1.0)
            elif hit == 'T':
                place(drums, tek(), at, 0.55)
        # Makine tıkırtısı: on altılıklar
        for s16 in range(16):
            place(drums, tick, (bar * 4 + s16 * 0.25) * beat, 0.16 if s16 % 2 else 0.28)
    # Kapanış: Re akoru tarama + düm
    end = 16 * beat
    for i, nm in enumerate(['D3', 'A3', 'D4', 'F#4', 'A4', 'D5']):
        place(lead, pluck(N[nm], 3.0, 0.8, 900 + i), end + i * 0.022, 0.6)
    place(drums, dum(), end, 1.2)
    # Giriş vuruşu da aynı akorla
    for i, nm in enumerate(['D3', 'A3', 'D4', 'A4']):
        place(lead, pluck(N[nm], 1.5, 0.8, 950 + i), i * 0.02, 0.45)
    mix = room(lead, 0.22, ) * 0.9 + bass * 0.9 + room(drums, 0.15) * 0.7
    save('theme.wav', finish(mix, -19, fade_in=0.002, fade_out=1.2))


if __name__ == '__main__':
    import sys

    os.makedirs(OUT, exist_ok=True)
    all_sounds = {
        'shutter': shutter,
        'fluorescent': fluorescent,
        'machines': machines,
        'tea': tea,
        'cash': cash,
        'step': lambda: (step('step1.wav', 11), step('step2.wav', 12, 0.7)),
        'theme': theme,
        'whoosh': whoosh,
    }
    # Argümansız: hepsi. Örnek: python3 scripts/generate-sounds.py step theme
    for key in sys.argv[1:] or all_sounds:
        all_sounds[key]()
    print('sesler yazıldı:', sorted(os.listdir(OUT)))
