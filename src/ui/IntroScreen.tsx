import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { GameState } from '../engine';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';
import { WorkshopScene } from './scene/WorkshopScene';
import { play, startAmbience } from './sound';
import { colors, fonts, space } from './theme';

/**
 * Açılış: gece, kapalı kepenk ve tabela. "Kepengi aç" → kepenk gürültüyle kalkar,
 * floresanlar titreyerek yanar, makineler çalışmaya başlar, çay bardağı şıngırdar.
 */
type Phase = 'closed' | 'opening' | 'lights' | 'running' | 'ready';

const LAMELLA = 9;

export function IntroScreen({ state, onDone }: { state: GameState; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const [phase, setPhase] = useState<Phase>('closed');
  const [lights, setLights] = useState(0);
  const shutter = useRef(new Animated.Value(0)).current;
  const caption = useRef(new Animated.Value(0)).current;
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const doorW = Math.min(width - space(8), 460);
  const doorH = Math.min(height * 0.42, doorW * 0.5); // sahnenin en-boy oranı

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));

  const open = () => {
    if (phase !== 'closed') return;
    setPhase('opening');
    play('shutter', 0.85);
    Animated.timing(shutter, { toValue: 1, duration: 1900, easing: Easing.bezier(0.3, 0.1, 0.35, 1), useNativeDriver: true }).start();
    // Floresanlar: tık… tık-tık… yandı
    later(2000, () => {
      setPhase('lights');
      play('fluorescent', 0.9);
    });
    later(2050, () => setLights(0.7));
    later(2150, () => setLights(0));
    later(2330, () => setLights(0.8));
    later(2420, () => setLights(0.1));
    later(2780, () => setLights(1));
    later(3100, () => {
      setPhase('running');
      startAmbience();
    });
    later(3700, () => {
      play('tea', 0.8);
      setPhase('ready');
      Animated.timing(caption, { toValue: 1, duration: 600, useNativeDriver: true }).start();
    });
  };

  const skip = () => {
    timers.current.forEach(clearTimeout);
    startAmbience();
    onDone();
  };

  const lamellae = Array.from({ length: Math.ceil(doorH / LAMELLA) + 1 });

  return (
    <View style={st.root}>
      {/* Sabah gökyüzü: güneş ve bulutlar */}
      <View style={st.sky}>
        <View style={st.sun} />
        <View style={[st.cloud, { top: '18%', left: '8%', width: 86 }]} />
        <View style={[st.cloud, { top: '34%', right: '24%', width: 58 }]} />
        <UpperFloor width={doorW + space(10)} />
      </View>
      {/* Bina cephesi */}
      <View style={[st.facade, { width: doorW + space(10) }]}>
        {/* Tabela */}
        <View style={st.sign}>
          <Text style={st.signName} numberOfLines={1} adjustsFontSizeToFit>
            {state.companyName.toLocaleUpperCase('tr-TR')}
          </Text>
          <Text style={st.signSub}>FASON DİKİM YAPILIR · TOPTAN SATIŞ</Text>
        </View>
        {/* Kapı boşluğu: içeride atölye, önünde kepenk */}
        <View style={[st.door, { width: doorW, height: doorH }]}>
          <WorkshopScene state={state} height={doorH} lights={lights} running={phase === 'running' || phase === 'ready'} />
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              st.shutter,
              { transform: [{ translateY: shutter.interpolate({ inputRange: [0, 1], outputRange: [0, -doorH * 0.97] }) }] },
            ]}
          >
            {lamellae.map((_, i) => (
              <View key={i} style={st.lamella} />
            ))}
            <View style={st.handle} />
            <Text style={st.graffiti}>kapı önüne park etmeyiniz</Text>
          </Animated.View>
        </View>
        <View style={st.sidewalk} />
      </View>

      <View style={st.street}>
      <View style={st.bottom}>
        {phase === 'closed' && (
          <>
            <Text style={st.time}>Sabah 07:58 · Merter arka sokak</Text>
            <Pressable onPress={open} style={({ pressed }) => [st.cta, pressed && { opacity: 0.8 }]}>
              <Text style={st.ctaText}>Kepengi aç</Text>
            </Pressable>
          </>
        )}
        {(phase === 'opening' || phase === 'lights' || phase === 'running') && (
          <Text style={st.time}>{phase === 'opening' ? 'Kepenk kalkıyor…' : phase === 'lights' ? 'Floresanlar yanıyor…' : 'Makineler ısınıyor…'}</Text>
        )}
        {phase === 'ready' && (
          <Animated.View style={{ opacity: caption, alignItems: 'center', width: '100%' }}>
            <Text style={st.greet}>Günaydın patron. Çaylar demlendi.</Text>
            <Text style={st.time}>
              Gün {state.day} · {state.workers.length} çalışan · {state.orders.filter((o) => o.status === 'offered').length} yeni teklif masada
            </Text>
            <Pressable onPress={onDone} style={({ pressed }) => [st.cta, pressed && { opacity: 0.8 }]}>
              <Text style={st.ctaText}>Atölyeye gir</Text>
            </Pressable>
          </Animated.View>
        )}
        {phase !== 'ready' && (
          <Pressable onPress={skip} hitSlop={12}>
            <Text style={st.skip}>Geç</Text>
          </Pressable>
        )}
      </View>
      </View>
    </View>
  );
}

/** Dükkânın üst katı: panjurlu pencereler, balkonda çamaşır, klima */
function UpperFloor({ width }: { width: number }) {
  const INK = '#14151C';
  const w = 400;
  const shirts = ['#E5482D', '#FFFFFF', '#2F6FDB', '#FFC21A', '#E8679A', '#1E9E7A'];
  return (
    <Svg width={width} height={(width * 96) / w} viewBox={`0 0 ${w} 96`}>
      <Rect x={1} y={6} width={w - 2} height={92} fill="#F08A6B" stroke={INK} strokeWidth={2} />
      <Rect x={0} y={0} width={w} height={9} fill="#C2331A" stroke={INK} strokeWidth={2} />
      {[34, 286].map((x, k) => (
        <G key={x}>
          <Rect x={x} y={26} width={80} height={52} fill={k ? '#FFE27A' : '#8FD3F4'} stroke={INK} strokeWidth={2} />
          <Line x1={x + 40} y1={26} x2={x + 40} y2={78} stroke={INK} strokeWidth={1.6} />
          <Rect x={x - 14} y={26} width={14} height={52} fill="#1E9E7A" stroke={INK} strokeWidth={1.6} />
          <Rect x={x + 80} y={26} width={14} height={52} fill="#1E9E7A" stroke={INK} strokeWidth={1.6} />
          <Path d={`M${x - 11} 36 h8 M${x - 11} 46 h8 M${x - 11} 56 h8 M${x - 11} 66 h8 M${x + 83} 36 h8 M${x + 83} 46 h8 M${x + 83} 56 h8 M${x + 83} 66 h8`} stroke={INK} strokeWidth={1} />
          <Rect x={x - 6} y={78} width={92} height={5} fill="#FFF6E0" stroke={INK} strokeWidth={1.6} />
        </G>
      ))}
      {/* Perde arkasında biri */}
      <Path d="M300 78 v-14 a9 9 0 0 1 18 0 v14 z" fill="#2B3350" />
      {/* Çamaşır ipi */}
      <Path d="M128 34 Q200 52 272 34" stroke={INK} strokeWidth={1.2} fill="none" />
      {shirts.map((c, i) => {
        const x = 140 + i * 21;
        const y = 39 + Math.sin(((i + 0.5) / 6) * Math.PI) * 8;
        return i % 3 === 2 ? (
          <Path key={i} d={`M${x} ${y} h12 l1 22 h-5 l-2 -13 l-2 13 h-5 z`} fill={c} stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
        ) : (
          <Path key={i} d={`M${x + 2} ${y} q4 3 8 0 l5 3 l-2 5 l-3 -1.5 v13 h-8 v-13 l-3 1.5 l-2 -5 z`} fill={c} stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
        );
      })}
      {/* Klima ve damlayan su */}
      <Rect x={186} y={70} width={34} height={20} rx={2} fill="#E9EDF2" stroke={INK} strokeWidth={1.6} />
      <Circle cx={203} cy={80} r={6.5} fill="none" stroke={INK} strokeWidth={1.2} />
      <Path d="M203 73.5 v13 M196.5 80 h13" stroke={INK} strokeWidth={0.9} />
    </Svg>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#8FD3F4', alignItems: 'center' },
  sky: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end', minHeight: 110 },
  sun: { position: 'absolute', top: '12%', right: '10%', width: 64, height: 64, borderRadius: 32, backgroundColor: '#FFC21A', borderWidth: 2, borderColor: '#14151C' },
  cloud: { position: 'absolute', height: 24, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: '#14151C' },
  street: { alignSelf: 'stretch', backgroundColor: '#2B3350', borderTopWidth: 2, borderColor: '#14151C', paddingBottom: space(8) },
  facade: { backgroundColor: '#F08A6B', alignItems: 'center', paddingTop: space(4), borderWidth: 2, borderTopWidth: 0, borderBottomWidth: 0, borderColor: '#14151C' },
  sign: {
    backgroundColor: '#FFC21A',
    transform: [{ rotate: '-1deg' }],
    borderWidth: 1.5,
    borderColor: '#0E0F0D',
    paddingHorizontal: space(4),
    paddingTop: space(1),
    paddingBottom: space(2),
    marginBottom: space(3),
    alignItems: 'center',
    maxWidth: '92%',
  },
  signName: { color: '#1C1D1A', fontSize: 30, fontFamily: fonts.title, letterSpacing: 0.5 },
  signSub: { color: '#B8281A', fontSize: 12, fontFamily: fonts.semi, borderTopWidth: 2, borderColor: '#DC3A26', paddingTop: 2 },
  door: { overflow: 'hidden', borderWidth: 3, borderColor: '#14151C', borderBottomWidth: 0, backgroundColor: '#0B0C14' },
  shutter: { backgroundColor: '#2A8FA0', overflow: 'hidden' },
  lamella: { height: LAMELLA, borderBottomWidth: 1.5, borderColor: '#14151C', backgroundColor: '#35A7B8', borderTopWidth: 1.5, borderTopColor: '#7FD3DF' },
  handle: { position: 'absolute', bottom: 8, alignSelf: 'center', width: 38, height: 8, borderRadius: 4, backgroundColor: '#FFC21A', borderWidth: 1.5, borderColor: '#14151C' },
  graffiti: { position: 'absolute', top: '36%', alignSelf: 'center', color: '#FFFFFF', fontFamily: fonts.title, fontSize: 17, opacity: 0.9, transform: [{ rotate: '-4deg' }] },
  sidewalk: { height: 16, alignSelf: 'stretch', backgroundColor: '#8D93A8', borderTopWidth: 2, borderColor: '#14151C' },
  bottom: { marginTop: space(6), alignItems: 'center', gap: space(3), minHeight: 140, width: '100%', paddingHorizontal: space(6) },
  time: { color: '#C9D0F0', fontSize: 14, textAlign: 'center', fontFamily: fonts.body },
  greet: { color: '#FFFFFF', fontSize: 28, fontFamily: fonts.title, textAlign: 'center', marginBottom: space(1) },
  cta: { backgroundColor: colors.accent, paddingVertical: space(3.5), paddingHorizontal: space(10), borderRadius: 12, marginTop: space(2), borderWidth: 2, borderBottomWidth: 6, borderColor: '#0B0C14' },
  ctaText: { color: '#1B1C24', fontFamily: fonts.title, fontSize: 21 },
  skip: { color: '#9AA3CF', fontSize: 13, textDecorationLine: 'underline', fontFamily: fonts.body },
});
