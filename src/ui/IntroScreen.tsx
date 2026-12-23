import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import type { GameState } from '../engine';
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { GlobeIntro } from './GlobeIntro';
import { WorkshopScene } from './scene/WorkshopScene';
import { play, startAmbience, stop } from './sound';
import { colors, fonts, space } from './theme';

/**
 * Açılış, üç perde:
 * 0) Uzay: dönen dünya, Merter'e iniş, kararma (GlobeIntro).
 * 1) Yürüyüş: patronun gözünden. Baş öne eğik, yalnızca kaldırım ve kendi
 *    ayakkabıları görünür; üstünde stüdyo, oyunun adı ve yükleniyor çubuğu.
 *    Adım adım dükkânın önüne gelir, durur, başını kaldırır: dükkân karşısına
 *    çıkar, tabela yanar, jenerik müziği girer.
 * 2) Kepenk: "Kepengi aç" → kepenk gürültüyle kalkar, floresanlar titreyerek
 *    yanar, makineler çalışmaya başlar, çay bardağı şıngırdar.
 *
 * Dış sahne çizgi film gibi değil, gerçeğe yakın durur: kontur çizgisi yok,
 * doku ve ışık var. Dokular scripts/render-intro-art.js ile üretilir
 * (assets/intro). Dükkânın içi oyunun çizim tarzında kalır.
 *
 * Kamera iki değerle sürülür: `walk` (atılan adım) ve `pitch` (1 = baş yerde,
 * 0 = karşıya bakıyor). Dünya (gökyüzü + cephe) ve zemin bu değerlere göre kayar.
 */
type Phase = 'gate' | 'globe' | 'walk' | 'look' | 'closed' | 'opening' | 'lights' | 'running' | 'ready';

const ART = {
  pavers: require('../../assets/intro/pavers.jpg'),
  grain: require('../../assets/intro/grain.png'),
  lamella: require('../../assets/intro/lamella.png'),
  shade: require('../../assets/intro/shade.png'),
  vignette: require('../../assets/intro/vignette.png'),
  sky: require('../../assets/intro/sky.png'),
  cloud: require('../../assets/intro/cloud.png'),
  sun: require('../../assets/intro/sun.png'),
  glow: require('../../assets/intro/glow.png'),
  manhole: require('../../assets/intro/manhole.png'),
  grate: require('../../assets/intro/grate.png'),
  mat: require('../../assets/intro/mat.png'),
  cone: require('../../assets/intro/cone.png'),
  hopscotch: require('../../assets/intro/hopscotch.png'),
  shoe: require('../../assets/intro/shoe.png'),
  shoeRight: require('../../assets/intro/shoe-right.png'),
  scrapRed: require('../../assets/intro/scrap-red.png'),
  scrapYellow: require('../../assets/intro/scrap-yellow.png'),
  scrapBlue: require('../../assets/intro/scrap-blue.png'),
  scrapPink: require('../../assets/intro/scrap-pink.png'),
  scrapGreen: require('../../assets/intro/scrap-green.png'),
  scrapWhite: require('../../assets/intro/scrap-white.png'),
} as const;

const LAMELLA = 9;
const STEPS = 7;
const STEP_MS = 600;
const LAND = 0.62; // adımın neresinde ayak yere basar
const WALK_END = STEPS + 0.5; // son yarım adım: ayaklar yan yana gelir
const STEP_UNITS = 150; // bir adımda zeminin kaydığı mesafe (zemin düzleminde)
const TILT = 13; // zemin düzleminin eğimi (derece): baş tam öne eğik, neredeyse tepeden bakış

const PLASTER = '#D48B72';
const SHUTTER = '#2E8E9C';
const CONCRETE = '#A3A6AE';

/** Webde ses, sayfaya ilk dokunuştan önce çalmaz; o zaman yürüyüş bir dokunuş bekler. */
function needsTap(): boolean {
  if (Platform.OS !== 'web') return false;
  const ua = (globalThis as { navigator?: { userActivation?: { hasBeenActive: boolean } } }).navigator?.userActivation;
  return !!ua && !ua.hasBeenActive;
}

export function IntroScreen({ state, onDone }: { state: GameState; onDone: () => void }) {
  // Sahne, pencereye değil içinde durduğu kutuya göre dizilir: uygulama geniş
  // ekranda telefon genişliğinde bir sütuna sığdırılınca pencere ölçüsü yanıltır.
  const win = useWindowDimensions();
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const { width, height } = box ?? win;
  const onBox = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (w > 0 && h > 0 && (!box || Math.abs(box.width - w) > 0.5 || Math.abs(box.height - h) > 0.5)) setBox({ width: w, height: h });
  };
  const [phase, setPhase] = useState<Phase>(() => (needsTap() ? 'gate' : 'globe'));
  const [lights, setLights] = useState(0);
  const [signLit, setSignLit] = useState(false);
  const [streetH, setStreetH] = useState(200);
  const shutter = useRef(new Animated.Value(0)).current;
  const caption = useRef(new Animated.Value(0)).current;
  const walk = useRef(new Animated.Value(0)).current;
  const pitch = useRef(new Animated.Value(1)).current;
  const ui = useRef(new Animated.Value(0)).current;
  const curtain = useRef(new Animated.Value(1)).current;
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const doorW = Math.min(width - space(8), 460);
  const doorH = Math.min(height * 0.42, doorW * 0.5); // sahnenin en-boy oranı
  const facadeW = doorW + space(10);

  // Baş eğikken yalnızca kaldırım görünür: cephenin tabanı ekranın üstünde, görüş dışında kalır.
  const horizonY = -Math.round(height * 0.12);
  const groundH = height - horizonY;
  const lookShift = Math.max(0, height - streetH - horizonY);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));

  const startWalk = () => {
    setPhase('walk');
    Animated.timing(walk, { toValue: WALK_END, duration: WALK_END * STEP_MS, easing: Easing.linear, useNativeDriver: true }).start();
    for (let k = 0; k < STEPS; k++) later((k + LAND) * STEP_MS, () => play(k % 2 ? 'step2' : 'step1', 0.6 + 0.04 * k));
    later(WALK_END * STEP_MS, () => play('step2', 0.5));
    // Durur, bir nefes, sonra başını kaldırır
    const lookAt = WALK_END * STEP_MS + 450;
    later(lookAt, () => {
      setPhase('look');
      Animated.sequence([
        Animated.timing(pitch, { toValue: -0.05, duration: 1800, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
        Animated.delay(1500),
        Animated.timing(pitch, { toValue: 0, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]).start();
    });
    // Tabela görüş alanına girerken müzik başlar, tabela bir iki kırpıp yanar
    later(lookAt + 1100, () => {
      play('theme', 0.9);
      setSignLit(true);
    });
    later(lookAt + 1190, () => setSignLit(false));
    later(lookAt + 1580, () => setSignLit(true));
    later(lookAt + 1400, () => setSignLit(false));
    later(lookAt + 1580, () => setSignLit(true));
    later(lookAt + 4100, arrive);
  };

  const arrive = () => {
    setPhase('closed');
    Animated.timing(ui, { toValue: 1, duration: 450, useNativeDriver: true }).start();
  };

  // Küre sahnesi kararmış ekranda biter; perde açılır ve yürüyüş başlar
  const landed = () => {
    setPhase('walk');
    Animated.timing(curtain, { toValue: 0, duration: 800, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    later(350, startWalk);
  };

  useEffect(() => {
    return () => {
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

  const inSpace = phase === 'gate' || phase === 'globe';
  const walking = inSpace || phase === 'walk' || phase === 'look';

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
    // Baş her adımda yumuşakça yükselip alçalır (sinüs), adım başına bir kez yana kayar
    const bobIn: number[] = [];
    const bobY: number[] = [];
    const bobX: number[] = [];
    const SUB = 8;
    for (let i = 0; i <= STEPS * SUB; i++) {
      const w = i / SUB;
      const fade = Math.min(1, w * 2, (STEPS - w) * 2); // ilk ve son adımda yumuşak giriş/çıkış
      bobIn.push(w);
      bobY.push(-4 * fade * (1 - Math.cos(2 * Math.PI * w)) * 0.5);
      bobX.push(2.5 * fade * Math.sin(Math.PI * w));
    }
    const bobYv = walk.interpolate({ inputRange: bobIn, outputRange: bobY, extrapolate: 'clamp' });
    const bobXv = walk.interpolate({ inputRange: bobIn, outputRange: bobX, extrapolate: 'clamp' });
    const scroll = walk.interpolate({ inputRange: [0, STEPS], outputRange: [0, STEPS * STEP_UNITS], extrapolate: 'clamp' });
    // Ayaklar, gövdeye göre ileri (+) / geri (−). Havadaki ayak hızla öne gelir ve
    // LAND anında basar; yerdeki ayak zeminle birlikte geriye kayar.
    const foot = (first: boolean) => {
      const inp: number[] = [0];
      const off: number[] = [0];
      const lift: number[] = [0];
      for (let k = 0; k < STEPS; k++) {
        const swinging = (k % 2 === 0) === first;
        if (swinging) {
          inp.push(k + LAND * 0.5, k + LAND, k + 1);
          off.push(0.1, 1, 0.75);
          lift.push(1, 0, 0);
        } else {
          inp.push(k + 1);
          off.push(-1);
          lift.push(0);
        }
      }
      inp.push(WALK_END);
      off.push(0);
      lift.push(0);
      return {
        y: walk.interpolate({ inputRange: inp, outputRange: off.map((v) => -v * 46), extrapolate: 'clamp' }),
        // Öndeki ayak uzakta, küçük; havadaki ayak göze yakın, biraz büyük
        s: walk.interpolate({ inputRange: inp, outputRange: off.map((v, i) => 1 - v * 0.03 + lift[i] * 0.05), extrapolate: 'clamp' }),
      };
    };
    // Yere bakarken görünen jenerik yazısı: yürüyüş bitmeden silinir; çubuk adımlarla dolar
    const titleO = walk.interpolate({ inputRange: [STEPS - 1.2, STEPS - 0.2], outputRange: [1, 0], extrapolate: 'clamp' });
    const load = walk.interpolate({ inputRange: [0, STEPS - 1.4], outputRange: [0.02, 1], extrapolate: 'clamp' });
    return { scale, bobYv, bobXv, scroll, titleO, load, footL: foot(true), footR: foot(false) };
  }, [walk]);

  const worldY = pitch.interpolate({ inputRange: [0, 1], outputRange: [0, -lookShift] });
  const groundY = pitch.interpolate({ inputRange: [0, 1], outputRange: [lookShift, 0] });

  const lamellae = Array.from({ length: Math.ceil(doorH / LAMELLA) + 1 });

  return (
    <View style={st.root} onLayout={onBox}>
      {/* Dünya: gökyüzü + cephe. Baş eğikken yukarı kayar, yürürken büyür. */}
      <Animated.View
        style={[
          st.world,
          { transformOrigin: 'bottom', transform: [{ translateY: worldY }, { translateY: cam.bobYv }, { translateX: cam.bobXv }, { scale: cam.scale }] },
        ]}
      >
        {/* Sabah gökyüzü */}
        <Fill source={ART.sky} style={st.skyFill} />
        <View style={st.sky}>
          <Image source={ART.sun} style={st.sun} />
          <Image source={ART.cloud} resizeMode="contain" style={[st.cloud, { top: '14%', left: '2%', width: 190, height: 71 }]} />
          <Image source={ART.cloud} resizeMode="contain" style={[st.cloud, { top: '34%', right: '22%', width: 120, height: 45, opacity: 0.8 }]} />
          <UpperFloor width={facadeW} />
        </View>
        {/* Komşu dükkânlar */}
        <Neighbor side="left" offset={width / 2 + facadeW / 2} width={Math.max(width, 420)} height={doorH + 170} />
        <Neighbor side="right" offset={width / 2 + facadeW / 2} width={Math.max(width, 420)} height={doorH + 128} />
        {/* Bina cephesi */}
        <View style={[st.facade, { width: facadeW }]}>
          <Tiled source={ART.grain} tile={256} width={facadeW} height={doorH + 160} />
          <Fill source={ART.shade} style={st.wallShade} />
          {/* Tabela: ışıklı kutu; oyunun adı, altında firma */}
          <View style={st.signWrap}>
            {signLit && <Fill source={ART.glow} style={st.signGlow} />}
            <View style={[st.sign, signLit && st.signOn]}>
              <Text style={st.signTitle} numberOfLines={1} adjustsFontSizeToFit>
                KONFEKSİYON
              </Text>
              <Text style={st.signSub} numberOfLines={1} adjustsFontSizeToFit>
                {state.companyName.toLocaleUpperCase('tr-TR')} · FASON DİKİM · TOPTAN
              </Text>
              <View style={st.signShine} />
              {!signLit && <View style={st.signOff} />}
            </View>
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
                <Image key={i} source={ART.lamella} resizeMode="stretch" style={st.lamella} />
              ))}
              <Tiled source={ART.grain} tile={256} width={doorW} height={doorH} opacity={0.7} />
              <View style={st.handle} />
              <Text style={st.graffiti}>kapı önüne park etmeyiniz</Text>
            </Animated.View>
            {/* Lentonun kapıya düşen gölgesi */}
            <Fill source={ART.shade} style={st.doorShade} />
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
        {/* Duvar dibindeki gölge */}
        <Fill source={ART.shade} style={st.groundShade} />
        <Shoe side="left" width={width} y={cam.footL.y} scale={cam.footL.s} />
        <Shoe side="right" width={width} y={cam.footR.y} scale={cam.footR.s} />
      </Animated.View>

      {/* Göz kenarı kararması: yürürken belirgin, kepenk önünde hafif */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: ui.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }) }]}>
        <Fill source={ART.vignette} style={StyleSheet.absoluteFill} />
      </Animated.View>

      {/* Yere bakarken: stüdyo, oyunun adı, yükleniyor çubuğu */}
      {walking && (
        <Animated.View pointerEvents="none" style={[st.titles, { top: height * 0.13, opacity: cam.titleO }]}>
          <Text style={st.studio}>OGUZ LABS</Text>
          <Text style={st.studioSub}>sunar</Text>
          <Text style={[st.gameTitle, width < 420 && { fontSize: width * 0.145, lineHeight: width * 0.16 }]} numberOfLines={1}>
            KONFEKSİYON
          </Text>
          <View style={st.loadTrack}>
            <Animated.View style={[st.loadFill, { transformOrigin: 'left', transform: [{ scaleX: cam.load }] }]} />
          </View>
          <Text style={st.loadText}>Yükleniyor…</Text>
        </Animated.View>
      )}

      {walking && (
        <View style={st.walkUi} pointerEvents="box-none">
          <Pressable onPress={skip} hitSlop={16} style={st.walkSkip}>
            <Text style={st.walkSkipText}>Geç</Text>
          </Pressable>
        </View>
      )}

      {/* Perde ve ilk perde: uzaydan Merter'e iniş */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000', zIndex: 6, opacity: curtain }]} />
      {inSpace && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 7 }]}>
          <GlobeIntro active={phase === 'globe'} onDone={landed} />
          {phase === 'gate' && <Pressable style={StyleSheet.absoluteFill} onPress={() => setPhase('globe')} accessibilityRole="button" accessibilityLabel="Başla" />}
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

/** Bir görseli kabına gerer (gölge, gökyüzü, ışıma gibi yumuşak geçişler için). */
function Fill({ source, style }: { source: ImageSourcePropType; style?: StyleProp<ViewStyle> }) {
  return (
    <View pointerEvents="none" style={style}>
      <Image source={source} resizeMode="stretch" style={{ width: '100%', height: '100%' }} />
    </View>
  );
}

/** Bir dokuyu döşeyerek alanı kaplar (resizeMode="repeat" platformlar arasında tutarsız). */
function Tiled({ source, tile, width, height, opacity = 1 }: { source: ImageSourcePropType; tile: number; width: number; height: number; opacity?: number }) {
  const cols = Math.ceil(width / tile);
  const rows = Math.ceil(height / tile);
  const cells = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) cells.push(<Image key={`${r}-${c}`} source={source} style={{ position: 'absolute', left: c * tile, top: r * tile, width: tile, height: tile }} />);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden', opacity }]}>
      {cells}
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
  const depth = height * 1.6; // perspektif uzaklığı
  // Ekranın üst kenarına denk gelen zemin mesafesi: yürüyüş bitince kapı eşiği oraya yakın durur
  const rad = (TILT * Math.PI) / 180;
  const reach = height / (Math.cos(rad) - (height * Math.sin(rad)) / depth);
  const art = useMemo(() => <PavementArt w={planeW} h={stripH} door={travel + reach * 0.86} />, [planeW, stripH, travel, reach]);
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
          transform: [{ perspective: depth }, { rotateX: `${TILT}deg` }],
        }}
      >
        <Animated.View style={{ position: 'absolute', left: 0, top: -travel, width: planeW, height: stripH, transform: [{ translateY: scroll }] }}>{art}</Animated.View>
      </View>
    </View>
  );
}

/**
 * Kilit taşı döşeme ve yolda görülenler. Konumlar şeridin altından (b) ve ortasından (dx) ölçülür.
 * `door`: yürüyüş bitince görüş alanının en ucunda kalan yer, yani kapı eşiği.
 */
function PavementArt({ w, h, door }: { w: number; h: number; door: number }) {
  const cx = w / 2;
  const TILE = 448;
  // Döşeme ortadan hizalanır ki taş sırası ekran genişliğinden bağımsız olsun
  const x0 = (cx % TILE) - TILE;
  const tiles = [];
  for (let y = h - TILE, r = 0; y > -TILE; y -= TILE, r++)
    for (let x = x0, c = 0; x < w; x += TILE, c++)
      tiles.push(<Image key={`${r}-${c}`} source={ART.pavers} style={{ position: 'absolute', left: x, top: y, width: TILE, height: TILE }} />);
  const item = (key: string, source: ImageSourcePropType, dx: number, b: number, iw: number, ih: number, rot = 0) => (
    <Image
      key={key}
      source={source}
      style={{ position: 'absolute', left: cx + dx - iw / 2, top: h - b - ih / 2, width: iw, height: ih, transform: [{ rotate: `${rot}deg` }] }}
    />
  );
  return (
    <View style={{ width: w, height: h, backgroundColor: '#8E9099' }}>
      {tiles}
      {/* Kapı önü: beton eşik ve paspas */}
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: h - door, backgroundColor: '#B9BBC2', borderBottomWidth: 6, borderColor: '#6F7178' }} />
      {item('mat', ART.mat, 0, door - 80, 290, 145)}
      {item('manhole', ART.manhole, 175, 330, 150, 150)}
      {item('s1', ART.scrapRed, -150, 420, 78, 56, 18)}
      {item('s2', ART.scrapYellow, -112, 456, 78, 56, -30)}
      {item('s3', ART.scrapBlue, 170, 760, 78, 56, 40)}
      {item('cone', ART.cone, -185, 830, 190, 116, -28)}
      {item('hop', ART.hopscotch, 150, 1360, 190, 570)}
      {item('s4', ART.scrapPink, -190, 1480, 78, 56, 12)}
      {item('s5', ART.scrapGreen, 140, 1900, 78, 56, -24)}
      {item('s6', ART.scrapWhite, 205, 1940, 78, 56, 50)}
      {item('grate', ART.grate, -210, door - 560, 180, 106)}
    </View>
  );
}

/** Patronun ayakkabısı ve bacağı, dik yukarıdan. Bacak ekranın altından, göze doğru genişleyerek çıkar. */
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
  // Görsel 170×460 birim; ayakkabının kendisi 110 birim genişliğinde, ortada
  const shoeW = Math.min(118, width * 0.26);
  const w = (shoeW * 170) / 110;
  const h = (shoeW * 460) / 110;
  const gap = shoeW * 0.2;
  const left = (side === 'left' ? width / 2 - gap - shoeW / 2 : width / 2 + gap + shoeW / 2) - w / 2;
  return (
    // Baş tam öne eğik: ayaklar görüşün ortasına yakın, bacaklar alttan (gözden) gelir
    <Animated.View style={{ position: 'absolute', left, bottom: -35, width: w, height: h, transform: [{ translateY: y }, { scale }] }}>
      <Image source={side === 'right' ? ART.shoeRight : ART.shoe} style={{ width: w, height: h }} />
    </Animated.View>
  );
}

/** Yandaki dükkân: sıvalı duvar, inik kepenk, tente. Yürürken ve geniş ekranda görünür. */
function Neighbor({ side, offset, width, height }: { side: 'left' | 'right'; offset: number; width: number; height: number }) {
  const l = side === 'left';
  return (
    <View
      style={[
        st.neighbor,
        { width, height, backgroundColor: l ? '#D8B878' : '#9DB6C9' },
        l ? { right: offset, alignItems: 'flex-end' } : { left: offset, alignItems: 'flex-start' },
      ]}
    >
      <Tiled source={ART.grain} tile={256} width={width} height={height} />
      <Fill source={ART.shade} style={st.wallShade} />
      <View style={[st.neighborRoof, { backgroundColor: l ? '#8A6A3A' : '#5F7C92' }]} />
      <View style={{ flex: 1 }} />
      <View style={[st.awning, { backgroundColor: l ? '#A8402C' : '#D9D6CC' }]}>
        <Fill source={ART.shade} style={[StyleSheet.absoluteFill, { transform: [{ scaleY: -1 }], opacity: 0.6 }]} />
      </View>
      <View style={[st.neighborDoor, { backgroundColor: l ? '#8D9097' : '#6A6D75' }]}>
        {Array.from({ length: 9 }).map((_, i) => (
          <Image key={i} source={ART.lamella} resizeMode="stretch" style={st.neighborSlat} />
        ))}
        <Fill source={ART.shade} style={st.doorShade} />
      </View>
      <View style={st.sidewalk} />
    </View>
  );
}

/** Dükkânın üst katı: panjurlu pencereler, balkonda çamaşır, klima */
function UpperFloor({ width }: { width: number }) {
  const w = 400;
  const h = (width * 96) / w;
  const EDGE = '#3B2A26';
  const shirts = ['#C8452E', '#EDEAE2', '#3A63B0', '#E0AB2A', '#D0668D', '#2F8A6E'];
  return (
    <View style={{ width, height: h, backgroundColor: PLASTER, overflow: 'hidden' }}>
      <Tiled source={ART.grain} tile={256} width={width} height={h} />
      <Svg width={width} height={h} viewBox={`0 0 ${w} 96`}>
        <Defs>
          <LinearGradient id="glassA" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#B9D6E8" />
            <Stop offset="0.5" stopColor="#6E94AE" />
            <Stop offset="1" stopColor="#3D566B" />
          </LinearGradient>
          <LinearGradient id="glassB" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#F2DC9A" />
            <Stop offset="1" stopColor="#C99A4A" />
          </LinearGradient>
          <LinearGradient id="wood" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#2F7F68" />
            <Stop offset="1" stopColor="#1E5A49" />
          </LinearGradient>
          <LinearGradient id="cornice" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#A2513C" />
            <Stop offset="1" stopColor="#6E2E20" />
          </LinearGradient>
          <LinearGradient id="metal" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#F1F2F4" />
            <Stop offset="1" stopColor="#B9BDC4" />
          </LinearGradient>
        </Defs>
        {/* Saçak ve gölgesi */}
        <Rect x={0} y={0} width={w} height={8} fill="url(#cornice)" />
        <Rect x={0} y={8} width={w} height={5} fill="#000" opacity={0.18} />
        {[34, 286].map((x, k) => (
          <G key={x}>
            {/* Pencere boşluğu, cam, doğrama */}
            <Rect x={x - 2} y={24} width={84} height={56} fill="#00000030" />
            <Rect x={x} y={26} width={80} height={52} fill={k ? 'url(#glassB)' : 'url(#glassA)'} />
            {!k && <Path d={`M${x + 8} 78 L${x + 34} 26 h14 L${x + 22} 78 z`} fill="#fff" opacity={0.18} />}
            <Rect x={x} y={26} width={80} height={52} fill="none" stroke="#EDE6D6" strokeWidth={2.4} />
            <Rect x={x + 38.8} y={26} width={2.4} height={52} fill="#EDE6D6" />
            <Rect x={x} y={26} width={80} height={5} fill="#000" opacity={0.25} />
            {/* Panjur kanatları */}
            {[x - 14, x + 80].map((sx) => (
              <G key={sx}>
                <Rect x={sx} y={26} width={14} height={52} fill="url(#wood)" />
                <Path d={`M${sx + 2} 32 h10 M${sx + 2} 38 h10 M${sx + 2} 44 h10 M${sx + 2} 50 h10 M${sx + 2} 56 h10 M${sx + 2} 62 h10 M${sx + 2} 68 h10 M${sx + 2} 74 h10`} stroke="#123B30" strokeWidth={1.1} opacity={0.7} />
              </G>
            ))}
            {/* Denizlik ve gölgesi */}
            <Rect x={x - 6} y={78} width={92} height={4.5} fill="#E6DFCF" />
            <Rect x={x - 6} y={82.5} width={92} height={3} fill="#000" opacity={0.22} />
          </G>
        ))}
        {/* Perde arkasında biri */}
        <Path d="M300 78 v-14 a9 9 0 0 1 18 0 v14 z" fill="#3A2A1C" opacity={0.75} />
        {/* Çamaşır ipi */}
        <Path d="M128 34 Q200 52 272 34" stroke={EDGE} strokeWidth={0.7} fill="none" />
        {shirts.map((c, i) => {
          const x = 140 + i * 21;
          const y = 39 + Math.sin(((i + 0.5) / 6) * Math.PI) * 8;
          const d =
            i % 3 === 2
              ? `M${x} ${y} h12 l1 22 h-5 l-2 -13 l-2 13 h-5 z`
              : `M${x + 2} ${y} q4 3 8 0 l5 3 l-2 5 l-3 -1.5 v13 h-8 v-13 l-3 1.5 l-2 -5 z`;
          return (
            <G key={i}>
              <Path d={d} fill="#000" opacity={0.2} transform="translate(2 3)" />
              <Path d={d} fill={c} stroke="#00000055" strokeWidth={0.5} strokeLinejoin="round" />
            </G>
          );
        })}
        {/* Klima */}
        <Rect x={188} y={73} width={34} height={20} fill="#000" opacity={0.22} />
        <Rect x={186} y={70} width={34} height={20} rx={1.5} fill="url(#metal)" />
        <Rect x={190} y={73} width={18} height={14} rx={7} fill="#8E939B" />
        <Path d="M190 76 h18 M190 80 h18 M190 84 h18" stroke="#5E636B" strokeWidth={0.8} />
        <Rect x={211} y={74} width={6} height={3} fill="#7C8189" />
      </Svg>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#4F8FCB', alignItems: 'center', overflow: 'hidden' },
  world: { flex: 1, alignSelf: 'stretch', alignItems: 'center' },
  skyFill: { position: 'absolute', left: -600, right: -600, top: -400, bottom: 0 },
  ground: { position: 'absolute', left: 0, right: 0, backgroundColor: '#8E9099' },
  groundShade: { position: 'absolute', left: 0, right: 0, top: 0, height: 70, opacity: 0.75 },
  walkUi: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 5 },
  titles: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: space(6), zIndex: 4 },
  studio: { color: '#FFFFFF', fontFamily: fonts.semi, fontSize: 15, letterSpacing: 6, textShadowColor: 'rgba(0,0,0,0.75)', textShadowRadius: 8, textShadowOffset: { width: 0, height: 1 } },
  studioSub: { color: '#E4E6EE', fontFamily: fonts.body, fontSize: 13, marginTop: 2, textShadowColor: 'rgba(0,0,0,0.75)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  gameTitle: { color: '#FFFFFF', fontFamily: fonts.title, fontSize: 62, lineHeight: 68, letterSpacing: 3, marginTop: space(3), textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 14, textShadowOffset: { width: 0, height: 3 } },
  loadTrack: { width: 180, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.28)', marginTop: space(5), overflow: 'hidden' },
  loadFill: { width: '100%', height: '100%', backgroundColor: '#FFC21A' },
  loadText: { color: '#E4E6EE', fontFamily: fonts.body, fontSize: 12, marginTop: space(2), letterSpacing: 1, textShadowColor: 'rgba(0,0,0,0.75)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  walkSkip: { position: 'absolute', right: space(5), bottom: space(8), backgroundColor: 'rgba(20,21,28,0.55)', paddingVertical: space(1.5), paddingHorizontal: space(4), borderRadius: 16 },
  walkSkipText: { color: '#FFFFFF', fontSize: 13, fontFamily: fonts.semi },
  neighbor: { position: 'absolute', bottom: 0, borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(0,0,0,0.35)', overflow: 'hidden' },
  neighborRoof: { height: 10, alignSelf: 'stretch', borderBottomWidth: 3, borderColor: 'rgba(0,0,0,0.25)' },
  awning: { width: 190, height: 22, marginHorizontal: space(5), borderBottomLeftRadius: 3, borderBottomRightRadius: 3, overflow: 'hidden' },
  neighborDoor: { width: 170, height: 120, marginHorizontal: space(7.5), borderWidth: 3, borderBottomWidth: 0, borderColor: '#2B2C31', overflow: 'hidden' },
  neighborSlat: { height: 14, width: '100%' },
  sky: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end', minHeight: 110 },
  sun: { position: 'absolute', top: '4%', right: '0%', width: 170, height: 170 },
  cloud: { position: 'absolute' },
  street: { alignSelf: 'stretch', backgroundColor: '#22242B', borderTopWidth: 1, borderColor: '#0E0F13', paddingBottom: space(8) },
  facade: { backgroundColor: PLASTER, alignItems: 'center', paddingTop: space(4), borderLeftWidth: 1, borderRightWidth: 1, borderColor: 'rgba(0,0,0,0.4)' },
  wallShade: { position: 'absolute', left: 0, right: 0, top: 0, height: '70%', opacity: 0.4 },
  signWrap: { alignItems: 'center', maxWidth: '92%', marginBottom: space(3) },
  signGlow: { position: 'absolute', left: '-22%', right: '-22%', top: '-60%', bottom: '-60%' },
  sign: {
    backgroundColor: '#E9B424',
    borderWidth: 3,
    borderColor: '#3A3B40',
    borderRadius: 3,
    paddingHorizontal: space(4),
    paddingVertical: space(1.5),
    alignItems: 'center',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  signOn: { backgroundColor: '#FFCB3A' },
  // Kapalıyken pleksi donuk durur
  signOff: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(60,45,20,0.32)' },
  // Pleksi yüzeyin üst yarısındaki yansıma
  signShine: { position: 'absolute', left: 0, right: 0, top: 0, height: '42%', backgroundColor: 'rgba(255,255,255,0.16)' },
  signTitle: { color: '#1C1D1A', fontSize: 46, lineHeight: 48, fontFamily: fonts.title, letterSpacing: 2 },
  signSub: { color: '#9E2216', fontSize: 12, fontFamily: fonts.semi, borderTopWidth: 2, borderColor: '#B8281A', paddingTop: 2, marginBottom: 2 },
  door: { overflow: 'hidden', borderWidth: 4, borderColor: '#2B2C31', borderBottomWidth: 0, backgroundColor: '#0B0C14' },
  doorShade: { position: 'absolute', left: 0, right: 0, top: 0, height: '38%', opacity: 0.8 },
  shutter: { backgroundColor: SHUTTER, overflow: 'hidden' },
  lamella: { height: LAMELLA, width: '100%' },
  handle: { position: 'absolute', bottom: 7, alignSelf: 'center', width: 40, height: 7, borderRadius: 3.5, backgroundColor: '#C9CCD2', borderBottomWidth: 2, borderColor: '#5E6068' },
  graffiti: { position: 'absolute', top: '40%', alignSelf: 'center', color: '#F2F0E8', fontFamily: fonts.title, fontSize: 17, opacity: 0.72, transform: [{ rotate: '-4deg' }] },
  sidewalk: { height: 16, alignSelf: 'stretch', backgroundColor: CONCRETE, borderTopWidth: 2, borderTopColor: '#C9CBD1', borderBottomWidth: 3, borderBottomColor: '#6F7178' },
  bottom: { marginTop: space(6), alignItems: 'center', gap: space(3), minHeight: 140, width: '100%', paddingHorizontal: space(6) },
  time: { color: '#C9D0F0', fontSize: 14, textAlign: 'center', fontFamily: fonts.body },
  greet: { color: '#FFFFFF', fontSize: 28, fontFamily: fonts.title, textAlign: 'center', marginBottom: space(1) },
  cta: { backgroundColor: colors.accent, paddingVertical: space(3.5), paddingHorizontal: space(10), borderRadius: 12, marginTop: space(2), borderWidth: 2, borderBottomWidth: 6, borderColor: '#0B0C14' },
  ctaText: { color: '#1B1C24', fontFamily: fonts.title, fontSize: 21 },
  skip: { color: '#9AA3CF', fontSize: 13, textDecorationLine: 'underline', fontFamily: fonts.body },
});
