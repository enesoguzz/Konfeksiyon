import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { play } from './sound';
import { colors, fonts, space } from './theme';

/**
 * Açılışın ilk perdesi: uzaydan dünya. Küre bir iki saniye döner, Türkiye öne
 * gelince durur; kamera İstanbul'a, Merter'e iner, orada iki saniye bekler ve
 * ekran kararır.
 *
 * Görseller scripts/render-globe.py ile üretilir (NASA Blue Marble + Natural
 * Earth kıyıları, ikisi de kamu malı). Dönüş, önceden çizilmiş karelerden
 * oynatılır; yakınlaşma, hepsi Merter merkezli ve her biri bir öncekinin iki
 * kat yakını olan on bir harita katının sırayla büyütülüp birbirine karışmasıdır.
 * Katlar sık olduğu için hiçbir görüntü ~2,5 kattan fazla büyütülmez, pikselleşmez.
 */
const ART = {
  stars: require('../../assets/intro/globe/stars.jpg'),
  spin: require('../../assets/intro/globe/spin.jpg'),
  globe: require('../../assets/intro/globe/globe.jpg'),
  levels: [
    require('../../assets/intro/globe/zoom01.jpg'),
    require('../../assets/intro/globe/zoom02.jpg'),
    require('../../assets/intro/globe/zoom03.jpg'),
    require('../../assets/intro/globe/zoom04.jpg'),
    require('../../assets/intro/globe/zoom05.jpg'),
    require('../../assets/intro/globe/zoom06.jpg'),
    require('../../assets/intro/globe/zoom07.jpg'),
    require('../../assets/intro/globe/zoom08.jpg'),
    require('../../assets/intro/globe/zoom09.jpg'),
    require('../../assets/intro/globe/zoom10.jpg'),
    require('../../assets/intro/globe/zoom11.jpg'),
  ],
} as const;

// render-globe.py ile aynı olmalı
const FRAMES = 40;
const COLS = 8;
const GLOBE_FILL = 0.84;
const EARTH_KM = 12742;
const LEVEL_KM = Array.from({ length: 11 }, (_, k) => 16000 / Math.pow(2, k));

const SPIN_MS = 1900;
const HOLD_MS = 280;
const ZOOM_MS = 4800;
const ARRIVE_MS = 2000; // Merter'in üstünde bekleme
const BLACK_MS = 550;
const FADE = 0.4; // katlar arası karışma süresi (yakınlaşma biriminde; 1 birim = iki kat yakın)

export function GlobeIntro({ active, onDone }: { active: boolean; onDone: () => void }) {
  // Sahne, pencereye değil içinde durduğu kutuya göre dizilir: uygulama geniş
  // ekranda telefon genişliğinde bir sütuna sığdırılınca pencere ölçüsü yanıltır.
  const win = useWindowDimensions();
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const { width, height } = box ?? win;
  const onBox = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (w > 0 && h > 0 && (!box || Math.abs(box.width - w) > 0.5 || Math.abs(box.height - h) > 0.5)) setBox({ width: w, height: h });
  };
  const [ready, setReady] = useState(false);
  const [still, setStill] = useState(false);
  const spin = useRef(new Animated.Value(0)).current;
  const zoom = useRef(new Animated.Value(0)).current;
  const black = useRef(new Animated.Value(0)).current;
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const finished = useRef(false);

  const size = Math.round(Math.min(width, height) * 0.86); // kürenin karesi
  const base = Math.max(width, height) * 1.25; // harita katının ekranı örttüğü boy
  const kmPerPx = EARTH_KM / (size * GLOBE_FILL);

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    timers.current.forEach(clearTimeout);
    onDone();
  };

  // Kareler yüklenince başla; yüklenmezse de bekletme
  useEffect(() => {
    const t = setTimeout(() => setReady(true), 1500);
    return () => {
      clearTimeout(t);
      timers.current.forEach(clearTimeout);
      spin.stopAnimation();
      zoom.stopAnimation();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const view = useMemo(() => {
    // Kat k, ekranı örtecek kadar büyüdüğü anda (z = start) belirmeye başlar
    const levels = LEVEL_KM.map((km) => {
      const c = km / kmPerPx / base; // z = 0'daki ölçek
      return { c, start: Math.max(0, Math.log2(1 / c)) };
    });
    // İniş son katın biraz içinde biter; beklerken çok hafif yaklaşmaya devam eder
    const zStop = levels[levels.length - 1].start + 0.5;
    const zEnd = zStop + 0.12;
    const zs: number[] = [];
    for (let z = 0; z <= zEnd + 0.001; z += 0.125) zs.push(z);
    const scaleOf = (c: number) => zoom.interpolate({ inputRange: zs, outputRange: zs.map((z) => c * Math.pow(2, z)), extrapolate: 'clamp' });
    const layers = levels.map((l, i) => {
      const next = levels[i + 1];
      const inputRange = next ? [l.start, l.start + FADE, next.start + FADE, next.start + FADE + 0.05] : [l.start, l.start + FADE];
      const outputRange = next ? [0, 1, 1, 0] : [0, 1];
      return { start: l.start, scale: scaleOf(l.c), opacity: zoom.interpolate({ inputRange, outputRange, extrapolate: 'clamp' }) };
    });
    const first = levels[0].start;
    const last = levels[levels.length - 1].start;
    return {
      zStop,
      zEnd,
      layers,
      globeScale: scaleOf(1),
      globeOpacity: zoom.interpolate({ inputRange: [first + FADE, first + FADE + 0.05], outputRange: [1, 0], extrapolate: 'clamp' }),
      starsOpacity: zoom.interpolate({ inputRange: [0, first], outputRange: [1, 0], extrapolate: 'clamp' }),
      label: zoom.interpolate({ inputRange: [last + 0.2, last + 0.5], outputRange: [0, 1], extrapolate: 'clamp' }),
    };
  }, [zoom, kmPerPx, base]);

  // Telefonda belleği korumak için yalnızca o an görünen katın çevresi yüklü tutulur
  const [near, setNear] = useState(0);
  useEffect(() => {
    const id = zoom.addListener(({ value }) => {
      const k = view.layers.filter((l) => l.start <= value).length;
      setNear((prev) => (prev === k ? prev : k));
    });
    return () => zoom.removeListener(id);
  }, [zoom, view]);
  const mounted = (i: number) => Platform.OS === 'web' || (i >= near - 2 && i <= near + 2);

  useEffect(() => {
    if (!active || !ready) return;
    const later = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));
    Animated.timing(spin, { toValue: FRAMES - 0.001, duration: SPIN_MS, easing: Easing.linear, useNativeDriver: true }).start();
    later(SPIN_MS, () => setStill(true));
    later(SPIN_MS + HOLD_MS, () => {
      play('whoosh', 0.8);
      Animated.sequence([
        Animated.timing(zoom, { toValue: view.zStop, duration: ZOOM_MS, easing: Easing.bezier(0.45, 0, 0.4, 1), useNativeDriver: true }),
        Animated.timing(zoom, { toValue: view.zEnd, duration: ARRIVE_MS + BLACK_MS, easing: Easing.linear, useNativeDriver: true }),
      ]).start();
    });
    later(SPIN_MS + HOLD_MS + ZOOM_MS + ARRIVE_MS, () => {
      Animated.timing(black, { toValue: 1, duration: BLACK_MS, useNativeDriver: true }).start();
    });
    later(SPIN_MS + HOLD_MS + ZOOM_MS + ARRIVE_MS + BLACK_MS + 100, finish);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, ready]);

  // Kare kare oynatma: film şeridi, her karede bir kare boyu kayar
  const frame = useMemo(() => {
    const input: number[] = [];
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < FRAMES; i++) {
      input.push(i, i + 0.999);
      xs.push(-(i % COLS) * size, -(i % COLS) * size);
      ys.push(-Math.floor(i / COLS) * size, -Math.floor(i / COLS) * size);
    }
    return {
      x: spin.interpolate({ inputRange: input, outputRange: xs, extrapolate: 'clamp' }),
      y: spin.interpolate({ inputRange: input, outputRange: ys, extrapolate: 'clamp' }),
    };
  }, [spin, size]);

  const rows = Math.ceil(FRAMES / COLS);

  return (
    <View style={st.root} onLayout={onBox}>
      <Animated.Image source={ART.stars} resizeMode="cover" style={[StyleSheet.absoluteFill, st.fill, { opacity: view.starsOpacity }]} />

      {/* Küre: önce dönen kareler, durunca keskin tek görüntü */}
      <Animated.View style={{ width: size, height: size, opacity: view.globeOpacity, transform: [{ scale: view.globeScale }] }}>
        <View style={{ width: size, height: size, overflow: 'hidden' }}>
          <Animated.Image
            source={ART.spin}
            onLoad={() => setReady(true)}
            style={{ width: size * COLS, height: size * rows, transform: [{ translateX: frame.x }, { translateY: frame.y }] }}
          />
        </View>
        <Image source={ART.globe} style={[StyleSheet.absoluteFill, st.fill, { opacity: still ? 1 : 0 }]} />
      </Animated.View>

      {/* Harita katları: uzaktan yakına */}
      {view.layers.map((l, i) =>
        !mounted(i) ? null : (
        <Animated.Image
          key={i}
          source={ART.levels[i]}
          style={[st.level, { width: base, height: base, left: (width - base) / 2, top: (height - base) / 2, opacity: l.opacity, transform: [{ scale: l.scale }] }]}
        />
        ),
      )}

      <Animated.View pointerEvents="none" style={[st.label, { opacity: view.label }]}>
        <View style={st.pin} />
        <Text style={st.labelText}>MERTER · İSTANBUL</Text>
      </Animated.View>

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: black }]} />

      {active ? (
        <Pressable onPress={finish} hitSlop={16} style={st.skip}>
          <Text style={st.skipText}>Geç</Text>
        </Pressable>
      ) : (
        <View style={st.start} pointerEvents="none">
          <View style={st.cta}>
            <Text style={st.ctaText}>Başla</Text>
          </View>
        </View>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  fill: { width: '100%', height: '100%' },
  level: { position: 'absolute' },
  label: { position: 'absolute', alignItems: 'center', gap: space(2) },
  pin: { width: 14, height: 14, borderRadius: 7, backgroundColor: colors.accent, borderWidth: 2, borderColor: '#FFFFFF' },
  labelText: { color: '#FFFFFF', fontFamily: fonts.semi, fontSize: 14, letterSpacing: 3, textShadowColor: 'rgba(0,0,0,0.9)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 1 } },
  skip: { position: 'absolute', right: space(5), bottom: space(8), backgroundColor: 'rgba(255,255,255,0.14)', paddingVertical: space(1.5), paddingHorizontal: space(4), borderRadius: 16 },
  skipText: { color: '#FFFFFF', fontSize: 13, fontFamily: fonts.semi },
  start: { position: 'absolute', left: 0, right: 0, bottom: '14%', alignItems: 'center' },
  cta: { backgroundColor: colors.accent, paddingVertical: space(3.5), paddingHorizontal: space(10), borderRadius: 12, borderWidth: 2, borderBottomWidth: 6, borderColor: '#0B0C14' },
  ctaText: { color: '#1B1C24', fontFamily: fonts.title, fontSize: 21 },
});
