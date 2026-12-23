"""Açılıştaki dünya küresi ve Merter'e yakınlaşma görsellerini üretir.

Kaynaklar (ikisi de kamu malı, depoya alınmaz; npm'den indirilir):
  - NASA Blue Marble: `npm pack three-globe` → example/img/earth-blue-marble.jpg
  - Natural Earth 10m kara: `npm pack world-atlas` → land-10m.json

Çalıştır:  pip install numpy scipy pillow
           python3 scripts/render-globe.py earth-blue-marble.jpg land-10m.json
Çıktı:     assets/intro/globe/{spin,globe,zoom01..11,stars}.jpg

Hepsi Merter merkezli ortografik izdüşümdür. Küre uydu görüntüsünden gelir;
yakın katlarda görüntü çözünürlüğü yetmediği için kıyı çizgisi vektör veriden
keskin çizilir, renkler uydu görüntüsünden yayılır, şehir dokusu üretilir.
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'intro', 'globe')
LAT0, LON0 = 41.007, 28.896  # Merter
R_KM = 6371.0
SPIN_FRAMES, SPIN_COLS, SPIN_PX = 40, 8, 448
SPIN_DEG = 220
GLOBE_PX = 1024
GLOBE_FILL = 0.84  # kürenin kareye oranı (kalan pay atmosfer ışıması)
LEVEL_PX = 1280
# Her kat bir öncekinin iki kat yakını: büyütme hiçbir katta ~2,5 katı geçmez, görüntü pikselleşmez
LEVEL_KM = [16000 / 2 ** k for k in range(11)]  # zoom01..11 görüntülerinin kapsadığı genişlik (km)
rng = np.random.default_rng(3)


def sample(tex, lat, lon):
    """Eş dikdörtgen dokudan çift doğrusal örnekleme (lat/lon radyan)."""
    h, w, _ = tex.shape
    u = ((lon / (2 * np.pi) + 0.5) % 1.0) * w - 0.5
    v = np.clip((0.5 - lat / np.pi) * h - 0.5, 0, h - 1.001)
    u0 = np.floor(u).astype(int)
    v0 = np.floor(v).astype(int)
    fu = (u - u0)[..., None]
    fv = (v - v0)[..., None]
    a, b = u0 % w, (u0 + 1) % w
    top = tex[v0, a] * (1 - fu) + tex[v0, b] * fu
    bot = tex[v0 + 1, a] * (1 - fu) + tex[v0 + 1, b] * fu
    return top * (1 - fv) + bot * fv


def inverse(x, y, lon0_deg):
    """Görüş düzlemindeki (x sağ, y yukarı; birim küre) noktanın enlem/boylamı."""
    z = np.sqrt(np.clip(1 - x * x - y * y, 0, 1))
    p0 = np.radians(LAT0)
    lat = np.arcsin(np.clip(z * np.sin(p0) + y * np.cos(p0), -1, 1))
    lon = np.radians(lon0_deg) + np.arctan2(x, z * np.cos(p0) - y * np.sin(p0))
    return lat, lon, z


def sunlight(x, y, z):
    """Güneş sol üstten: gündüz yüzü aydınlık, kenara doğru kararma."""
    return np.clip(0.52 * z - 0.33 * x + 0.36 * y + 0.38, 0.06, 1.25)


def relief(px, strength):
    """Üretilmiş arazi kabartması: gürültü alanının sol üstten aydınlatılmış eğimi (çarpan, ~1 çevresinde)."""
    hgt = noise(px, 96, 6)
    dx = np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)
    dy = np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)
    return 1 + np.clip((dx + dy) * 26, -1, 1) * strength


def globe(tex, px, lon0_deg):
    c = (np.arange(px) + 0.5 - px / 2) / (px / 2 * GLOBE_FILL)
    x, y = np.meshgrid(c, -c)
    r2 = x * x + y * y
    lat, lon, z = inverse(x, y, lon0_deg)
    img = sample(tex, lat, lon)
    light = sunlight(x, y, z)[..., None]
    img = img * light + np.array([40, 70, 120]) * (1 - z[..., None]) ** 3 * 0.9
    inside = r2 <= 1
    out = np.zeros((px, px, 3))
    out[inside] = img[inside]
    # Atmosfer: kürenin dışına taşan ince mavi ışıma
    d = np.sqrt(r2) - 1
    halo = np.exp(-np.clip(d, 0, None) / 0.035) * (d > 0) * (0.55 - 0.3 * x + 0.3 * y).clip(0.1, 1)
    out += halo[..., None] * np.array([70, 130, 230])
    # Kenar yumuşatma
    edge = np.clip((1 - np.sqrt(r2)) * px / 2 * GLOBE_FILL + 0.5, 0, 1)[..., None]
    out = np.where(inside[..., None], out * edge + np.array([70, 130, 230]) * (1 - edge) * 0.5, out)
    return np.clip(out, 0, 255).astype(np.uint8)


def load_rings(path):
    """TopoJSON kara çokgenlerini (dış halka + delikler) lon/lat dizileri olarak okur."""
    t = json.load(open(path))
    sc, tr = t['transform']['scale'], t['transform']['translate']
    arcs = [np.cumsum(np.array(a, dtype=float), axis=0) * sc + tr for a in t['arcs']]

    def ring(idx):
        parts = [arcs[i] if i >= 0 else arcs[~i][::-1] for i in idx]
        return np.concatenate([p if k == 0 else p[1:] for k, p in enumerate(parts)])

    polys = []
    for g in t['objects']['land']['geometries']:
        for poly in g['arcs'] if g['type'] == 'MultiPolygon' else [g['arcs']]:
            polys.append([ring(r) for r in poly])
    return polys


def land_mask(polys, km, px):
    """Kat görüntüsü için keskin kara maskesi (0..1)."""
    S = 2
    span = np.degrees(km / R_KM) * 1.2
    im = Image.new('L', (px * S, px * S), 0)
    dr = ImageDraw.Draw(im)
    p0 = np.radians(LAT0)
    for poly in polys:
        ext = poly[0]
        if ext[:, 0].max() < LON0 - span * 1.5 or ext[:, 0].min() > LON0 + span * 1.5 or ext[:, 1].max() < LAT0 - span or ext[:, 1].min() > LAT0 + span:
            continue
        for k, r in enumerate(poly):
            lat, dl = np.radians(r[:, 1]), np.radians(r[:, 0] - LON0)
            x = np.cos(lat) * np.sin(dl)
            y = np.cos(p0) * np.sin(lat) - np.sin(p0) * np.cos(lat) * np.cos(dl)
            sx = (x * R_KM / km + 0.5) * px * S
            sy = (0.5 - y * R_KM / km) * px * S
            if len(sx) >= 3:
                dr.polygon(list(zip(sx.tolist(), sy.tolist())), fill=0 if k else 255)
    return np.asarray(im.resize((px, px), Image.LANCZOS), dtype=float) / 255


def blur(a, sigma):
    """Büyük yarıçaplı bulanıklık: çeyrek boyutta yapılır."""
    q = 4 if sigma >= 8 else 1
    h, w = a.shape[:2]
    chans = a if a.ndim == 3 else a[..., None]
    out = []
    for c in range(chans.shape[2]):
        im = Image.fromarray(chans[..., c].astype(np.float32), 'F')
        if q > 1:
            im = im.resize((w // q, h // q), Image.BILINEAR)
        im = Image.fromarray(gaussian_filter(np.asarray(im), sigma / q), 'F')
        if q > 1:
            im = im.resize((w, h), Image.BICUBIC)
        out.append(np.asarray(im))
    out = np.stack(out, -1)
    return out if a.ndim == 3 else out[..., 0]


def noise(px, cell, octaves=3):
    out = np.zeros((px, px))
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        n = max(2, px // max(1, cell // 2 ** o))
        g = Image.fromarray(rng.random((n, n)).astype(np.float32), 'F').resize((px, px), Image.BICUBIC)
        out += np.asarray(g) * amp
        tot += amp
        amp *= 0.5
    return out / tot


def roads(px, km):
    """Ana yollar (E-5, TEM ve bağlantılar): km cinsinden tanımlı, her katta aynı yerde."""
    im = Image.new('L', (px * 2, px * 2), 0)
    dr = ImageDraw.Draw(im)
    lines = [
        ([(-40, 3.5), (-12, 1.2), (-3, -0.1), (0, -0.35), (4, -0.9), (9, 0.4), (40, 6)], 0.07),  # E-5
        ([(-40, 9), (-10, 6.5), (0, 6.2), (8, 8), (40, 14)], 0.06),  # TEM
        ([(-1.6, -6), (-1.3, -0.2), (-2.2, 6.4), (-3, 14)], 0.045),
        ([(3.2, -4), (2.6, -0.8), (3.4, 6.6), (3, 12)], 0.045),
        ([(-9, -2.5), (-2, -2.2), (6, -3.2)], 0.035),  # sahil yolu
    ]
    for pts, w_km in lines:
        xy = [((x / km + 0.5) * px * 2, (0.5 - y / km) * px * 2) for x, y in pts]
        dr.line(xy, fill=255, width=max(2, int(round(w_km / km * px * 2))), joint='curve')
    return np.asarray(im.resize((px, px), Image.LANCZOS), dtype=float) / 255


CITY = None


def city(px, km):
    """Üretilmiş şehir dokusu: her mahallenin kendi yönünde sokak ızgarası, ada ada çatı renkleri, parklar.
    Mahalleler km cinsinden sabittir; farklı katlarda aynı yerde aynı sokaklar çıkar."""
    global CITY
    if CITY is None:
        r = np.random.default_rng(21)
        n = 1500
        CITY = dict(tree=cKDTree(r.uniform(-22, 22, (n, 2))), ang=r.uniform(0, np.pi, n), bu=r.uniform(0.09, 0.15, n), bv=r.uniform(0.06, 0.1, n), park=r.random(n) < 0.09)
    c = (np.arange(px) + 0.5 - px / 2) / px * km
    x, y = np.meshgrid(c, -c)
    dist, idx2 = CITY['tree'].query(np.stack([x.ravel(), y.ravel()], 1), k=2)
    idx = idx2[:, 0].reshape(px, px)
    edge = (dist[:, 1] - dist[:, 0]).reshape(px, px)
    ca, sa = np.cos(CITY['ang'])[idx], np.sin(CITY['ang'])[idx]
    u, v = x * ca + y * sa, -x * sa + y * ca
    bu, bv = CITY['bu'][idx], CITY['bv'][idx]
    street_w = max(0.014, 1.2 * km / px)
    street = ((np.mod(u, bu) < street_w) | (np.mod(v, bv) < street_w)).astype(float)
    avenue = (edge < max(0.03, 1.6 * km / px)).astype(float)  # mahalle sınırları cadde olur
    h = (np.floor(u / bu).astype(np.int64) * 73856093) ^ (np.floor(v / bv).astype(np.int64) * 19349663) ^ (idx.astype(np.int64) * 83492791)
    palette = np.array([[172, 118, 96], [196, 186, 166], [154, 154, 152], [118, 120, 126], [184, 150, 122], [208, 204, 196], [140, 126, 112]], dtype=float)
    rgb = palette[np.mod(h, len(palette))] * (0.82 + 0.3 * (np.mod(h >> 5, 97) / 97.0))[..., None]
    park = CITY['park'][idx]
    green = np.array([78, 104, 62]) * (0.8 + 0.4 * noise(px, 10, 2))[..., None]
    rgb = np.where(park[..., None], green, rgb)
    asphalt = np.clip(street * (~park) + avenue, 0, 1)[..., None]
    rgb = rgb * (1 - asphalt * 0.78) + np.array([74, 74, 78]) * asphalt * 0.78
    return gaussian_filter(rgb, (0.55, 0.55, 0))


def level(tex, polys, k, km):
    px = LEVEL_PX
    c = (np.arange(px) + 0.5 - px / 2) / px * km / R_KM
    x, y = np.meshgrid(c, -c)
    lat, lon, z = inverse(x, y, LON0)
    base = sample(tex, lat, lon)
    on_globe = np.clip((1 - np.sqrt(x * x + y * y)) * R_KM / km * px + 0.5, 0, 1)[..., None]
    mask = land_mask(polys, km, px)
    # Uydu görüntüsünün bir pikseli bu katta kaç piksel ediyor
    texel = (40075 / tex.shape[1]) / (km / px)
    if texel < 1.5:
        out = base
    else:
        sig = max(4, texel * 1.2)
        inner = np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(int(min(texel, 12)) // 2 * 2 + 1)), dtype=float) / 255
        outer = 1 - np.asarray(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(int(min(texel, 12)) // 2 * 2 + 1)), dtype=float) / 255

        def spread(m, fallback):
            num, den = blur(base * m[..., None], sig), blur(m, sig)[..., None]
            wgt = np.clip(den * 6, 0, 1)
            return num / np.maximum(den, 1e-3) * wgt + np.array(fallback) * (1 - wgt)

        land = spread(inner, (96, 104, 74))
        sea = spread(outer, (14, 34, 66))
        sea = sea * 0.55 + np.array([12, 40, 78]) * 0.45
        # Kara: ince arazi dokusu; kıyıya yakın sığ su açık
        land = land * (0.86 + 0.28 * noise(px, 40, 4))[..., None] * relief(px, min(0.5, 0.12 * texel ** 0.5))[..., None]
        sea = sea * (0.96 + 0.08 * noise(px, 12, 3))[..., None]
        shallow = np.clip(blur(mask, max(3, 0.8 / km * px)) * 2.2, 0, 1)[..., None]
        sea = sea * (1 - shallow * 0.45) + np.array([44, 96, 122]) * shallow * 0.45
        m = mask[..., None]
        out = land * m + sea * (1 - m)
        if km <= 70:
            # İstanbul: merkezden uzaklaştıkça seyrelen yapılaşma
            d_km = np.sqrt(x * x + y * y) * R_KM
            urban = np.clip(1.25 - d_km / 22, 0, 1)
            if km > 40:
                urban = urban * np.clip(0.55 + noise(px, max(8, int(6 / km * px)), 3), 0, 1)
            urban = (np.clip(urban, 0, 1) * mask)[..., None]
            grey = np.array([156, 150, 142]) * (0.8 + 0.4 * noise(px, 6, 2))[..., None]
            out = out * (1 - urban * 0.85) + grey * urban * 0.85
            if km <= 40:
                out = out * (1 - urban) + city(px, km) * urban
            mr = (roads(px, km) * mask * (0.9 if km <= 40 else 0.6))[..., None]
            out = out * (1 - mr) + np.array([206, 200, 188]) * mr
    # Küreyle aynı ışık; kürenin dışı uzay
    out = out * sunlight(x, y, z)[..., None] * on_globe
    return np.clip(out, 0, 255).astype(np.uint8)


def stars():
    px = 1024
    a = np.zeros((px, px, 3))
    n = 520
    xs, ys = rng.integers(0, px, n), rng.integers(0, px, n)
    a[ys, xs] = (rng.random(n) ** 3 * 230 + 25)[:, None] * (0.85 + 0.15 * rng.random((n, 3)))
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    glow = im.filter(ImageFilter.GaussianBlur(1.1))
    return Image.fromarray(np.clip(np.asarray(im, dtype=float) + np.asarray(glow, dtype=float) * 1.6, 0, 255).astype(np.uint8))


def main():
    tex = np.asarray(Image.open(sys.argv[1]).convert('RGB'), dtype=float)
    polys = load_rings(sys.argv[2])
    os.makedirs(OUT, exist_ok=True)
    save = lambda im, name, q=82: (im if isinstance(im, Image.Image) else Image.fromarray(im)).save(os.path.join(OUT, name), quality=q)
    # Dönüş kareleri: sona doğru yavaşlar, son kare Merter'de durur
    rows = -(-SPIN_FRAMES // SPIN_COLS)
    sheet = Image.new('RGB', (SPIN_COLS * SPIN_PX, rows * SPIN_PX))
    for i in range(SPIN_FRAMES):
        t = i / (SPIN_FRAMES - 1)
        lon = LON0 + SPIN_DEG * (1 - t) ** 2.4
        sheet.paste(Image.fromarray(globe(tex, SPIN_PX, lon)), ((i % SPIN_COLS) * SPIN_PX, (i // SPIN_COLS) * SPIN_PX))
    save(sheet, 'spin.jpg', 86)
    save(globe(tex, GLOBE_PX, LON0), 'globe.jpg', 88)
    for k, km in enumerate(LEVEL_KM):
        save(level(tex, polys, k, km), f'zoom{k + 1:02d}.jpg', 84)
    save(stars(), 'stars.jpg', 85)
    print('küre görselleri yazıldı:', OUT)


if __name__ == '__main__':
    main()
