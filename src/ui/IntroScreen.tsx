import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { GameState } from '../engine';
import { WorkshopScene } from './scene/WorkshopScene';
import { play, startAmbience } from './sound';
import { colors, space } from './theme';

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
  const doorH = Math.min(height * 0.42, doorW * 0.62);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));

  const open = () => {
    if (phase !== 'closed') return;
    setPhase('opening');
    play('shutter', 0.9);
    Animated.timing(shutter, { toValue: 1, duration: 1900, easing: Easing.bezier(0.3, 0.1, 0.35, 1), useNativeDriver: true }).start();
    // Floresanlar: tık… tık-tık… yandı
    later(2000, () => {
      setPhase('lights');
      play('fluorescent', 0.6);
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
      play('tea', 0.7);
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
      {/* Gece gökyüzü + bina cephesi */}
      <View style={st.sky}>
        {Array.from({ length: 18 }, (_, i) => (
          <View key={i} style={[st.star, { left: `${(i * 37) % 100}%`, top: `${(i * 23) % 60}%`, opacity: 0.25 + ((i * 13) % 5) / 10 }]} />
        ))}
      </View>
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
            <Text style={st.graffiti}>KİRALIK DEĞİLDİR</Text>
          </Animated.View>
        </View>
        <View style={st.sidewalk} />
      </View>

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
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121625', alignItems: 'center', justifyContent: 'center' },
  sky: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  star: { position: 'absolute', width: 2, height: 2, borderRadius: 1, backgroundColor: '#fff' },
  facade: { backgroundColor: '#5B4A42', alignItems: 'center', paddingTop: space(4), borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  sign: {
    backgroundColor: '#1F2A44',
    borderWidth: 2,
    borderColor: '#C8553D',
    paddingHorizontal: space(4),
    paddingVertical: space(2),
    borderRadius: 4,
    marginBottom: space(3),
    alignItems: 'center',
    maxWidth: '92%',
  },
  signName: { color: '#FFF4E0', fontSize: 22, fontWeight: '900', letterSpacing: 1 },
  signSub: { color: '#F2B8A8', fontSize: 10, fontWeight: '700', marginTop: 2 },
  door: { overflow: 'hidden', borderWidth: 4, borderColor: '#3A2E28', borderBottomWidth: 0, backgroundColor: '#0B0E16' },
  shutter: { backgroundColor: '#8E959E', overflow: 'hidden' },
  lamella: { height: LAMELLA, borderBottomWidth: 1.5, borderColor: '#6E757E', backgroundColor: '#9AA1AA' },
  handle: { position: 'absolute', bottom: 8, alignSelf: 'center', width: 34, height: 6, borderRadius: 3, backgroundColor: '#4A5058' },
  graffiti: { position: 'absolute', top: '38%', alignSelf: 'center', color: '#C8553D', fontWeight: '900', fontSize: 13, opacity: 0.55, transform: [{ rotate: '-4deg' }] },
  sidewalk: { height: 14, alignSelf: 'stretch', backgroundColor: '#7C7A76', borderTopWidth: 3, borderColor: '#9A9893' },
  bottom: { marginTop: space(8), alignItems: 'center', gap: space(3), minHeight: 140, width: '100%', paddingHorizontal: space(6) },
  time: { color: '#C9CED8', fontSize: 13, textAlign: 'center' },
  greet: { color: '#FFF4E0', fontSize: 20, fontWeight: '800', textAlign: 'center', marginBottom: space(1) },
  cta: { backgroundColor: colors.accent, paddingVertical: space(3.5), paddingHorizontal: space(10), borderRadius: 12, marginTop: space(2) },
  ctaText: { color: '#fff', fontWeight: '800', fontSize: 17 },
  skip: { color: '#8A93A6', fontSize: 13, textDecorationLine: 'underline' },
});
