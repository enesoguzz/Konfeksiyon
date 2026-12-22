import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { GameState } from '../engine';
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';
import { WorkshopScene } from './scene/WorkshopScene';
import { play, startAmbience, stop } from './sound';
import { colors, fonts, space } from './theme';

/**
 * Açılış, iki perde:
 * 1) Yürüyüş: patronun gözünden. Baş öne eğik, kaldırım ve kendi ayakkabıları
 *    görünür; adım adım dükkânın önüne gelir, durur, başını kaldırır. Tabelada
 *    oyunun adı belirir, ampuller yanar, jenerik müziği girer.
 * 2) Kepenk: "Kepengi aç" → kepenk gürültüyle kalkar, floresanlar titreyerek
 *    yanar, makineler çalışmaya başlar, çay bardağı şıngırdar.
 *
 * Kamera iki değerle sürülür: `walk` (atılan adım) ve `pitch` (1 = baş yerde,
 * 0 = karşıya bakıyor). Dünya (gökyüzü + cephe) ve zemin bu değerlere göre kayar.
 */
type Phase = 'gate' | 'walk' | 'look' | 'closed' | 'opening' | 'lights' | 'running' | 'ready';

const LAMELLA = 9;
const INK = '#14151C';
const STEPS = 7;
const STEP_MS = 540;
const WALK_END = STEPS + 0.5; // son yarım adım: ayaklar yan yana gelir
const STEP_UNITS = 150; // bir adımda zeminin kaydığı mesafe (zemin düzleminde)
const TILT = 40; // zemin düzleminin eğimi (derece)

/** Webde ses, sayfaya ilk dokunuştan önce çalmaz; o zaman yürüyüş bir dokunuş bekler. */
function needsTap(): boolean {
  if (Platform.OS !== 'web') return false;
  const ua = (globalThis as { navigator?: { userActivation?: { hasBeenActive: boolean } } }).navigator?.userActivation;
  return !!ua && !ua.hasBeenActive;
}

export function IntroScreen({ state, onDone }: { state: GameState; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const [phase, setPhase] = useState<Phase>(() => (needsTap() ? 'gate' : 'walk'));
  const [lights, setLights] = useState(0);
  const [signLit, setSignLit] = useState(false);
  const [streetH, setStreetH] = useState(200);
  const shutter = useRef(new Animated.Value(0)).current;
  const caption = useRef(new Animated.Value(0)).current;
  const walk = useRef(new Animated.Value(0)).current;
  const pitch = useRef(new Animated.Value(1)).current;
  const ui = useRef(new Animated.Value(0)).current;
  const blink = useRef(new Animated.Value(0)).current;
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const doorW = Math.min(width - space(8), 460);
  const doorH = Math.min(height * 0.42, doorW * 0.5); // sahnenin en-boy oranı
  const facadeW = doorW + space(10);

  // Baş eğikken cephenin tabanı ekranın üst beşte birinde durur; altı kaldırım.
  const horizonY = Math.round(height * 0.2);
  const groundH = height - horizonY;
  const lookShift = Math.max(0, height - streetH - horizonY);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));

  const startWalk = () => {
    setPhase('walk');
    Animated.timing(walk, { toValue: WALK_END, duration: WALK_END * STEP_MS, easing: Easing.linear, useNativeDriver: true }).start();
    for (let k = 1; k <= STEPS; k++) later(k * STEP_MS, () => play(k % 2 ? 'step1' : 'step2', 0.55 + 0.05 * k));
    later(WALK_END * STEP_MS, () => play('step2', 0.5));
    // Durur, bir nefes, sonra başını kaldırır
    const lookAt = WALK_END * STEP_MS + 450;
    later(lookAt, () => {
      setPhase('look');
      Animated.sequence([
        Animated.timing(pitch, { toValue: -0.07, duration: 1400, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
        Animated.delay(1500),
        Animated.timing(pitch, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]).start();
    });
    // Tabela görüş alanına girerken müzik ve ampuller
    later(lookAt + 800, () => {
      play('theme', 0.9);
      setSignLit(true);
    });
    later(lookAt + 3600, arrive);
  };

  const arrive = () => {
    setPhase('closed');
    Animated.timing(ui, { toValue: 1, duration: 450, useNativeDriver: true }).start();
  };

  useEffect(() => {
    if (phase === 'walk') later(500, startWalk);
    Animated.loop(
      Animated.sequence([
        Animated.timing(blink, { toValue: 1, duration: 520, useNativeDriver: true }),
        Animated.timing(blink, { toValue: 0, duration: 520, useNativeDriver: true }),
      ]),
    ).start();
    return () => {
      blink.stopAnimation();
      walk.stopAnimation();
      pitch.stopAnimation();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const walking = phase === 'gate' || phase === 'walk' || phase === 'look';

  const enter = () => {
    stop('theme');
    onDone();
  };

  const skip = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (walking) {
      // Yürüyüşü geç: doğrudan kepengin önüne
      walk.stopAnimation();
      pitch.stopAnimation();
      walk.setValue(WALK_END);
      pitch.setValue(0);
      setSignLit(true);
      arrive();
      return;
    }
    startAmbience();
    enter();
  };

  // --- Kamera ---
  const cam = useMemo(() => {
    const ks = Array.from({ length: STEPS + 1 }, (_, k) => k);
    // Yaklaştıkça cephe büyür (1/mesafe)
    const scale = walk.interpolate({
      inputRange: ks,
      outputRange: ks.map((k) => 1 / (1 + (STEPS - k) * 0.03)),
      extrapolate: 'clamp',
    });
    // Her adımda baş hafifçe yükselip alçalır, sağa sola salınır
    const bobIn: number[] = [];
    const bobY: number[] = [];
    const bobX: number[] = [];
    for (let k = 0; k < STEPS; k++) {
      bobIn.push(k, k + 0.5);
      bobY.push(0, -7);
      bobX.push(0, k % 2 ? 4 : -4);
    }
    bobIn.push(STEPS, WALK_END);
    bobY.push(0, 0);
    bobX.push(0, 0);
    const bobYv = walk.interpolate({ inputRange: bobIn, outputRange: bobY, extrapolate: 'clamp' });
    const bobXv = walk.interpolate({ inputRange: bobIn, outputRange: bobX, extrapolate: 'clamp' });
    const scroll = walk.interpolate({ inputRange: [0, STEPS], outputRange: [0, STEPS * STEP_UNITS], extrapolate: 'clamp' });
    // Ayaklar: gövdeye göre ileri (+1) / geri (-1); üçgen dalga, sonda yan yana
    const footIn = [...ks, WALK_END];
    const left = footIn.map((k, i) => (i === 0 || i === footIn.length - 1 ? 0 : k % 2 ? 1 : -1));
    const foot = (sign: 1 | -1) => {
      const o = left.map((v) => v * sign);
      return {
        y: walk.interpolate({ inputRange: footIn, outputRange: o.map((v) => -v * 44), extrapolate: 'clamp' }),
        s: walk.interpolate({ inputRange: footIn, outputRange: o.map((v) => 1 - v * 0.1), extrapolate: 'clamp' }),
      };
    };
    return { scale, bobYv, bobXv, scroll, footL: foot(1), footR: foot(-1) };
  }, [walk]);

  const worldY = pitch.interpolate({ inputRange: [0, 1], outputRange: [0, -lookShift] });
  const groundY = pitch.interpolate({ inputRange: [0, 1], outputRange: [lookShift, 0] });

  const lamellae = Array.from({ length: Math.ceil(doorH / LAMELLA) + 1 });
  const bulbs = Array.from({ length: Math.max(7, Math.floor((doorW * 0.8) / 26)) });
  const bulbRow = (offset: number) => (
    <View style={st.bulbs}>
      {bulbs.map((_, i) => (
        <Animated.View
          key={i}
          style={[
            st.bulb,
            signLit && st.bulbOn,
            signLit && { opacity: blink.interpolate({ inputRange: [0, 1], outputRange: (i + offset) % 2 ? [1, 0.35] : [0.35, 1] }) },
          ]}
        />
      ))}
    </View>
  );

  return (
    <View style={st.root}>
      {/* Dünya: gökyüzü + cephe. Baş eğikken yukarı kayar, yürürken büyür. */}
      <Animated.View
        style={[
          st.world,
          { transformOrigin: 'bottom', transform: [{ translateY: worldY }, { translateY: cam.bobYv }, { translateX: cam.bobXv }, { scale: cam.scale }] },
        ]}
      >
        {/* Sabah gökyüzü: güneş ve bulutlar */}
        <View style={st.sky}>
          <View style={st.sun} />
          <View style={[st.cloud, { top: '18%', left: '8%', width: 86 }]} />
          <View style={[st.cloud, { top: '34%', right: '24%', width: 58 }]} />
          <UpperFloor width={facadeW} />
        </View>
        {/* Komşu dükkânlar */}
        <Neighbor side="left" offset={width / 2 + facadeW / 2} width={Math.max(width, 420)} height={doorH + 170} />
        <Neighbor side="right" offset={width / 2 + facadeW / 2} width={Math.max(width, 420)} height={doorH + 128} />
        {/* Bina cephesi */}
        <View style={[st.facade, { width: facadeW }]}>
          {/* Tabela: oyunun adı, altında firma */}
          <View style={st.sign}>
            {bulbRow(0)}
            <Text style={st.signTitle} numberOfLines={1} adjustsFontSizeToFit>
              KONFEKSİYON
            </Text>
            <Text style={st.signSub} numberOfLines={1} adjustsFontSizeToFit>
              {state.companyName.toLocaleUpperCase('tr-TR')} · FASON DİKİM · TOPTAN
            </Text>
            {bulbRow(1)}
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
      </Animated.View>

      {/* Zemin: baş eğikken ekranın çoğu; baş kalkınca aşağı kayıp sokağa dönüşür */}
      <Animated.View
        pointerEvents="none"
        style={[st.ground, { top: horizonY, height: groundH + 40, transform: [{ translateY: groundY }, { translateY: cam.bobYv }, { translateX: cam.bobXv }] }]}
      >
        <Pavement width={width} height={groundH} scroll={cam.scroll} />
        <View style={st.groundShade} />
        <Shoe side="left" width={width} y={cam.footL.y} scale={cam.footL.s} />
        <Shoe side="right" width={width} y={cam.footR.y} scale={cam.footR.s} />
      </Animated.View>

      {walking && (
        <View style={st.walkUi} pointerEvents="box-none">
          {phase === 'gate' ? (
            <Pressable style={st.gate} onPress={startWalk} accessibilityRole="button">
              <Text style={st.time}>Sabah 07:58 · Merter arka sokak</Text>
              <View style={st.cta}>
                <Text style={st.ctaText}>Dükkâna yürü</Text>
              </View>
            </Pressable>
          ) : (
            <Pressable onPress={skip} hitSlop={16} style={st.walkSkip}>
              <Text style={st.walkSkipText}>Geç</Text>
            </Pressable>
          )}
        </View>
      )}

      <Animated.View
        style={[st.street, { opacity: ui }]}
        pointerEvents={walking ? 'none' : 'auto'}
        onLayout={(e) => setStreetH(e.nativeEvent.layout.height)}
      >
        <View style={st.bottom}>
          {(walking || phase === 'closed') && (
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
              <Pressable onPress={enter} style={({ pressed }) => [st.cta, pressed && { opacity: 0.8 }]}>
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
      </Animated.View>
    </View>
  );
}

/**
 * Kaldırım: geriye yatırılmış (perspektifli) bir düzlem; yürüdükçe taşlar öne akar.
 * Düzlem ekrandan uzun ve geniştir, çünkü uzaklaştıkça küçülür.
 */
function Pavement({ width, height, scroll }: { width: number; height: number; scroll: Animated.AnimatedInterpolation<number> }) {
  const planeW = Math.round(width * 2.4);
  const planeH = Math.round(height * 3);
  const travel = STEPS * STEP_UNITS;
  const stripH = planeH + travel;
  const art = useMemo(() => <PavementArt w={planeW} h={stripH} door={travel + planeH * 0.87} />, [planeW, stripH, travel, planeH]);
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <View
        style={{
          position: 'absolute',
          bottom: 0,
          left: (width - planeW) / 2,
          width: planeW,
          height: planeH,
          transformOrigin: 'bottom',
          transform: [{ perspective: height * 1.6 }, { rotateX: `${TILT}deg` }],
        }}
      >
        <Animated.View style={{ position: 'absolute', left: 0, top: -travel, transform: [{ translateY: scroll }] }}>{art}</Animated.View>
      </View>
    </View>
  );
}

/**
 * Kilit taşı derzleri ve yolda görülenler; koordinatlar şeridin altından (b) ölçülür.
 * `door`: yürüyüş bitince görüş alanının en ucunda kalan yer, yani kapı eşiği.
 */
function PavementArt({ w, h, door }: { w: number; h: number; door: number }) {
  const cx = w / 2;
  const ROW = 56;
  const COL = 112;
  let joints = '';
  for (let y = 0, r = 0; y < h; y += ROW, r++) {
    joints += `M0 ${y}H${w}`;
    for (let x = (r % 2 ? COL / 2 : 0) + (cx % COL) - COL; x < w; x += COL) joints += `M${x} ${y}v${ROW}`;
  }
  const at = (b: number) => h - b;
  const scraps: [number, number, string, number][] = [
    [-150, 420, '#E5482D', 18],
    [-118, 452, '#FFC21A', -30],
    [170, 760, '#2F6FDB', 40],
    [-190, 1480, '#E8679A', 12],
    [140, 1900, '#1E9E7A', -24],
    [205, 1940, '#FFFFFF', 50],
  ];
  const hop = 1080; // seksek çizgilerinin başladığı yer
  return (
    <Svg width={w} height={h}>
      <Rect x={0} y={0} width={w} height={h} fill="#A7ADBF" />
      <Path d={joints} stroke="#737A90" strokeWidth={2.5} fill="none" />
      {/* Kapı önü: eşik ve paspas */}
      <Rect x={0} y={0} width={w} height={at(door)} fill="#C9CEDB" />
      <Line x1={0} y1={at(door)} x2={w} y2={at(door)} stroke={INK} strokeWidth={5} />
      <Rect x={cx - 120} y={at(door - 20)} width={240} height={110} rx={6} fill="#C2331A" stroke={INK} strokeWidth={4} />
      <Path d={`M${cx - 96} ${at(door - 48)}h192M${cx - 96} ${at(door - 76)}h192M${cx - 96} ${at(door - 104)}h192`} stroke="#8E2212" strokeWidth={5} />
      {/* Rögar kapağı */}
      <G transform={`translate(${cx + 175} ${at(330)})`}>
        <Circle r={62} fill="#5B6072" stroke={INK} strokeWidth={4} />
        <Circle r={46} fill="none" stroke={INK} strokeWidth={2.5} />
        <Path d="M-46 0h92M0 -46v92M-32 -32l64 64M-32 32l64 -64" stroke={INK} strokeWidth={2.5} />
      </G>
      {/* Kumaş kırpıntıları */}
      {scraps.map(([dx, b, c, rot], i) => (
        <Path
          key={i}
          transform={`translate(${cx + dx} ${at(b)}) rotate(${rot})`}
          d="M-22 -6 l14 -8 l20 4 l10 12 l-16 10 l-24 -2 z"
          fill={c}
          stroke={INK}
          strokeWidth={2.5}
          strokeLinejoin="round"
        />
      ))}
      {/* Düşmüş konik iplik */}
      <G transform={`translate(${cx - 185} ${at(830)}) rotate(-28)`}>
        <Path d="M-34 -20 L34 -9 L34 9 L-34 20 Z" fill="#E5482D" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
        <Path d="M-20 -17v34M-4 -15v30M12 -12v24" stroke="#A82C15" strokeWidth={2.5} />
        <Ellipse cx={-34} cy={0} rx={6} ry={20} fill="#FFF6E0" stroke={INK} strokeWidth={3} />
        <Path d="M34 0 q26 18 12 44 t22 46" stroke="#E5482D" strokeWidth={3} fill="none" />
      </G>
      {/* Mahalle çocuklarının tebeşirle çizdiği seksek */}
      <G stroke="#FFFFFF" strokeWidth={5} fill="none" opacity={0.85} transform={`translate(${cx + 150} 0)`}>
        {[0, 1, 2].map((i) => (
          <Rect key={i} x={-45} y={at(hop + 90 * (i + 1))} width={90} height={90} />
        ))}
        <Rect x={-90} y={at(hop + 360)} width={90} height={90} />
        <Rect x={0} y={at(hop + 360)} width={90} height={90} />
        <Rect x={-45} y={at(hop + 450)} width={90} height={90} />
        <Path d={`M-45 ${at(hop + 450)} a45 45 0 0 1 90 0`} />
      </G>
      {/* Mazgal */}
      <G transform={`translate(${cx - 210} ${at(door - 560)})`}>
        <Rect x={-70} y={-40} width={140} height={80} fill="#3E4354" stroke={INK} strokeWidth={4} />
        <Path d="M-46 -40v80M-23 -40v80M0 -40v80M23 -40v80M46 -40v80" stroke={INK} strokeWidth={5} />
      </G>
    </Svg>
  );
}

/** Patronun ayakkabısı ve paçası, yukarıdan. Paça ekranın altından çıkar. */
function Shoe({
  side,
  width,
  y,
  scale,
}: {
  side: 'left' | 'right';
  width: number;
  y: Animated.AnimatedInterpolation<number>;
  scale: Animated.AnimatedInterpolation<number>;
}) {
  const w = Math.min(120, width * 0.27);
  const h = (w * 300) / 110;
  const gap = w * 0.16;
  const left = side === 'left' ? width / 2 - gap - w : width / 2 + gap;
  return (
    <Animated.View style={{ position: 'absolute', left, bottom: 40 - h * 0.42, width: w, height: h, transform: [{ translateY: y }, { scale }] }}>
      <Svg width={w} height={h} viewBox="0 0 110 300">
        <G transform={side === 'right' ? 'translate(110 0) scale(-1 1)' : undefined}>
          {/* Gölge */}
          <Ellipse cx={58} cy={96} rx={46} ry={84} fill="#14151C" opacity={0.22} />
          {/* Taban ve saya */}
          <Path d="M52 8 C82 8 94 44 92 92 C91 128 88 152 84 176 L22 176 C16 150 12 124 12 92 C12 44 24 8 52 8 Z" fill="#3A2416" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
          <Path d="M52 16 C76 16 86 48 84 92 C83 124 81 146 78 170 L28 170 C23 146 20 122 20 92 C20 48 30 16 52 16 Z" fill="#9A552B" />
          {/* Burun dikişi ve parlama */}
          <Path d="M23 70 C38 58 68 58 83 70" stroke={INK} strokeWidth={2.5} fill="none" />
          <Path d="M36 30 C42 22 52 20 60 22" stroke="#D08A55" strokeWidth={5} strokeLinecap="round" fill="none" />
          {/* Bağcıklar */}
          <Path d="M38 84 L68 92 M38 100 L68 108 M38 116 L68 124 M68 84 L38 92 M68 100 L38 108" stroke="#FFF6E0" strokeWidth={3.5} strokeLinecap="round" />
          <Path d="M53 126 q-16 10 -18 22 M53 126 q16 8 20 20" stroke="#FFF6E0" strokeWidth={3} strokeLinecap="round" fill="none" />
          {/* Paça */}
          <Path d="M10 150 C30 140 78 140 98 150 L108 300 L0 300 Z" fill="#2B3350" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
          <Path d="M54 146 V300" stroke="#1D2338" strokeWidth={3} />
          <Path d="M12 164 C34 156 76 156 96 164" stroke="#1D2338" strokeWidth={3} fill="none" />
        </G>
      </Svg>
    </Animated.View>
  );
}

/** Yandaki dükkân: boyalı duvar, inik kepenk, tente. Yürürken ve geniş ekranda görünür. */
function Neighbor({ side, offset, width, height }: { side: 'left' | 'right'; offset: number; width: number; height: number }) {
  const l = side === 'left';
  return (
    <View
      style={[
        st.neighbor,
        { width, height, backgroundColor: l ? '#F6C75B' : '#7DB8E8' },
        l ? { right: offset, alignItems: 'flex-end' } : { left: offset, alignItems: 'flex-start' },
      ]}
    >
      <View style={[st.neighborRoof, { backgroundColor: l ? '#B86200' : '#2F6FDB' }]} />
      <View style={{ flex: 1 }} />
      <View style={[st.awning, { backgroundColor: l ? '#E5482D' : '#FFFFFF' }]} />
      <View style={[st.neighborDoor, { backgroundColor: l ? '#8D93A8' : '#5B6072' }]}>
        {Array.from({ length: 9 }).map((_, i) => (
          <View key={i} style={st.neighborSlat} />
        ))}
      </View>
      <View style={st.sidewalk} />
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
  root: { flex: 1, backgroundColor: '#8FD3F4', alignItems: 'center', overflow: 'hidden' },
  world: { flex: 1, alignSelf: 'stretch', alignItems: 'center' },
  ground: { position: 'absolute', left: 0, right: 0, backgroundColor: '#A7ADBF', borderTopWidth: 2, borderColor: '#14151C' },
  groundShade: { position: 'absolute', left: 0, right: 0, top: 0, height: 26, backgroundColor: '#14151C', opacity: 0.12 },
  walkUi: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 5 },
  gate: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space(2), backgroundColor: 'rgba(20,21,28,0.45)' },
  walkSkip: { position: 'absolute', right: space(5), bottom: space(8), backgroundColor: 'rgba(20,21,28,0.55)', paddingVertical: space(1.5), paddingHorizontal: space(4), borderRadius: 16 },
  walkSkipText: { color: '#FFFFFF', fontSize: 13, fontFamily: fonts.semi },
  neighbor: { position: 'absolute', bottom: 0, borderWidth: 2, borderBottomWidth: 0, borderColor: '#14151C' },
  neighborRoof: { height: 10, alignSelf: 'stretch', borderBottomWidth: 2, borderColor: '#14151C' },
  awning: { width: 190, height: 20, marginHorizontal: space(5), borderWidth: 2, borderColor: '#14151C', borderBottomLeftRadius: 8, borderBottomRightRadius: 8 },
  neighborDoor: { width: 170, height: 120, marginHorizontal: space(7.5), borderWidth: 2, borderBottomWidth: 0, borderColor: '#14151C', overflow: 'hidden' },
  neighborSlat: { height: 14, borderBottomWidth: 1.5, borderColor: '#14151C' },
  sky: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end', minHeight: 110 },
  sun: { position: 'absolute', top: '12%', right: '10%', width: 64, height: 64, borderRadius: 32, backgroundColor: '#FFC21A', borderWidth: 2, borderColor: '#14151C' },
  cloud: { position: 'absolute', height: 24, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: '#14151C' },
  street: { alignSelf: 'stretch', backgroundColor: '#2B3350', borderTopWidth: 2, borderColor: '#14151C', paddingBottom: space(8) },
  facade: { backgroundColor: '#F08A6B', alignItems: 'center', paddingTop: space(4), borderWidth: 2, borderTopWidth: 0, borderBottomWidth: 0, borderColor: '#14151C' },
  sign: {
    backgroundColor: '#FFC21A',
    transform: [{ rotate: '-1deg' }],
    borderWidth: 2.5,
    borderColor: '#14151C',
    paddingHorizontal: space(3),
    paddingVertical: space(1.5),
    marginBottom: space(3),
    alignItems: 'center',
    maxWidth: '92%',
  },
  signTitle: { color: '#1C1D1A', fontSize: 46, lineHeight: 48, fontFamily: fonts.title, letterSpacing: 2 },
  bulbs: { flexDirection: 'row', gap: 14, justifyContent: 'center', marginVertical: 2 },
  bulb: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#8A6A10', borderWidth: 1.5, borderColor: '#14151C' },
  bulbOn: { backgroundColor: '#FFFFFF', shadowColor: '#FFFFFF', shadowOpacity: 0.9, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
  signSub: { color: '#B8281A', fontSize: 12, fontFamily: fonts.semi, borderTopWidth: 2, borderColor: '#DC3A26', paddingTop: 2, marginBottom: 2 },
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
