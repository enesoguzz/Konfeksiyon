import React from 'react';
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { SITES, siteBlocker, type GameState, type RegionId, type SiteDef } from '../../engine';
import { colors, fonts } from '../theme';
import { HQ_PIN, ISTANBUL_WATER, MAP_H, MAP_W, ROUTES, SEA_LABELS, SITE_PINS, TURKIYE_PATHS, WORLD_PATHS, type Pin } from './mapData';

/**
 * Elle çizilmiş kroki tarzında harita: mürekkep kontur, yeşil kara, canlı mavi su,
 * kiremit çatılı mahalleler. Pinlere dokununca şube seçilir.
 */

const INK = colors.ink;
const LAND = '#CDEBB5';
const WATER = '#62C6E0';
const LABEL_BG = '#FFFFFF';
const SW = 1.2;

type PinState = 'hq' | 'open' | 'ready' | 'locked';

export function MapView({ state, region, selected, onSelect }: { state: GameState; region: RegionId; selected?: string; onSelect: (id: string) => void }) {
  const sites = SITES.filter((d) => d.region === region);
  const isOpen = (id: string) => state.sites.some((x) => x.defId === id);
  // Uzak haritalarda İstanbul'daki şubeler tek noktada toplanır; rotalar yine de merkeze bağlanır
  const routes = sites.filter((d) => isOpen(d.id) && ROUTES[d.id]);

  return (
    <Svg width="100%" viewBox={`0 0 ${MAP_W} ${MAP_H}`} style={{ aspectRatio: MAP_W / MAP_H }}>
      {region === 'istanbul' ? <IstanbulBase /> : region === 'turkiye' ? <TurkiyeBase /> : <WorldBase />}

      {SEA_LABELS[region].map((l) => (
        <SvgText
          key={l.text}
          x={l.x}
          y={l.y}
          fontSize={8}
          fontFamily={fonts.medium}
          fill="#0F5E78"
          letterSpacing={1.4}
          transform={l.rotate ? `rotate(${l.rotate} ${l.x} ${l.y})` : undefined}
        >
          {l.text}
        </SvgText>
      ))}

      {routes.map((d) => (
        <Path key={d.id} d={ROUTES[d.id]} stroke="#DC3A26" strokeWidth={1.8} strokeDasharray="5 4" strokeLinecap="round" fill="none" />
      ))}

      {sites.map((d) => {
        const st: PinState = isOpen(d.id) ? 'open' : siteBlocker(state, d) ? 'locked' : 'ready';
        return <SitePin key={d.id} pin={SITE_PINS[d.id]} kind={d.kind} label={d.short} state={st} selected={selected === d.id} onPress={() => onSelect(d.id)} />;
      })}
      <SitePin pin={HQ_PIN[region]} kind="hq" label={region === 'istanbul' ? 'Merter' : 'İstanbul'} state="hq" selected={selected === 'merter'} onPress={() => onSelect('merter')} />
    </Svg>
  );
}

function Frame() {
  return null;
}

/** Mahalle: birkaç kiremit çatılı ev */
function Houses({ at }: { at: [number, number][] }) {
  return (
    <>
      {at.map(([x, y], i) => (
        <G key={i}>
          <Rect x={x} y={y} width={5} height={4} fill="#FFF6E0" stroke={INK} strokeWidth={0.6} />
          <Path d={`M${x - 0.8} ${y}l3.3 -3 3.3 3z`} fill={i % 3 === 1 ? '#F2A81D' : '#E5482D'} stroke={INK} strokeWidth={0.6} strokeLinejoin="round" />
        </G>
      ))}
    </>
  );
}

/** Koru: üç beş ağaç */
function Trees({ at }: { at: [number, number][] }) {
  return (
    <>
      {at.map(([x, y], i) => (
        <G key={i}>
          <Path d={`M${x} ${y}v4`} stroke={INK} strokeWidth={0.8} />
          <Circle cx={x} cy={y - 1} r={3} fill="#3DA35D" stroke={INK} strokeWidth={0.6} />
        </G>
      ))}
    </>
  );
}

/** Suya serpiştirilmiş küçük dalga çizgileri */
function Waves({ at }: { at: [number, number][] }) {
  return (
    <>
      {at.map(([x, y], i) => (
        <Path key={i} d={`M${x} ${y}q3 -3 6 0t6 0`} stroke="#FFFFFF" strokeWidth={1.2} fill="none" strokeLinecap="round" />
      ))}
    </>
  );
}

function Compass({ x, y }: { x: number; y: number }) {
  return (
    <G>
      <Circle cx={x} cy={y} r={9} fill="#FFFFFF" stroke={INK} strokeWidth={1.1} />
      <Path d={`M${x} ${y - 7}l2.6 7h-5.2z`} fill="#DC3A26" stroke={INK} strokeWidth={0.6} />
      <Path d={`M${x} ${y + 7}l2.6 -7h-5.2z`} fill="none" stroke={INK} strokeWidth={0.8} />
      <SvgText x={x} y={y - 11} fontSize={7} fontFamily={fonts.semi} fill={INK} textAnchor="middle">
        K
      </SvgText>
    </G>
  );
}

function IstanbulBase() {
  return (
    <>
      <Rect width={MAP_W} height={MAP_H} fill={LAND} />
      <Path d={ISTANBUL_WATER} fill={WATER} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      {/* E-5 ve sahil yolu: ince kurşun kalem */}
      <Path d="M0 128 C40 130 90 138 138 146 C165 150 190 148 208 142" stroke={INK} strokeWidth={4} fill="none" strokeLinecap="round" />
      <Path d="M0 128 C40 130 90 138 138 146 C165 150 190 148 208 142" stroke="#FFC21A" strokeWidth={2.2} fill="none" strokeLinecap="round" />
      <Path d="M0 96 C50 92 110 96 160 92 C185 90 205 84 226 74" stroke="#FFFFFF" strokeWidth={2.2} fill="none" strokeLinecap="round" />
      <Path d="M270 150 C300 140 340 150 400 168" stroke="#FFFFFF" strokeWidth={2.2} fill="none" strokeLinecap="round" />
      <Houses at={[[30, 108], [40, 112], [60, 104], [88, 110], [120, 104], [150, 120], [176, 112], [70, 70], [110, 60], [160, 64], [300, 130], [326, 122], [350, 140], [310, 90], [356, 100], [46, 150], [96, 158]]} />
      <Trees at={[[20, 40], [30, 46], [44, 36], [130, 30], [142, 36], [196, 40], [300, 50], [312, 44], [340, 60], [372, 80], [364, 72]]} />
      {/* Boğaz köprüleri */}
      <Path d="M240 102 L258 106" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
      <Path d="M250 52 L267 57" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
      {/* Tarihi yarımada: iki minare, bir kubbe */}
      <Path d="M192 150 q5 -8 10 0 M189 150v-9 M205 150v-9" stroke={INK} strokeWidth={0.9} fill="none" strokeLinecap="round" />
      {/* Vapur */}
      <Path d="M236 168 h14 l-3 5 h-9 z M241 168 v-4 h5 v4" stroke={INK} strokeWidth={0.9} fill="#FFFFFF" strokeLinejoin="round" />
      <Waves at={[[40, 205], [96, 198], [286, 200], [330, 214], [214, 190], [356, 204]]} />
      <Compass x={378} y={24} />
      <Frame />
    </>
  );
}

function TurkiyeBase() {
  return (
    <>
      <Rect width={MAP_W} height={MAP_H} fill={WATER} />
      {TURKIYE_PATHS.land.map((d, i) => (
        <Path key={i} d={d} fill={LAND} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      ))}
      {/* Birkaç dağ işareti */}
      {[[250, 70], [270, 78], [330, 92], [300, 150], [180, 160], [120, 110]].map(([x, y], i) => (
        <Path key={i} d={`M${x} ${y}l5 -8 5 8 M${x + 7} ${y}l4 -6 4 6`} stroke={INK} strokeWidth={1} fill="#C98A45" strokeLinejoin="round" />
      ))}
      <Waves at={[[60, 20], [300, 20], [40, 200], [250, 210], [340, 205], [12, 100]]} />
      <Compass x={378} y={24} />
      <Frame />
    </>
  );
}

function WorldBase() {
  return (
    <>
      <Rect width={MAP_W} height={MAP_H} fill={WATER} />
      {WORLD_PATHS.land.map((d, i) => (
        <Path key={i} d={d} fill={LAND} stroke={INK} strokeWidth={1} strokeLinejoin="round" />
      ))}
      {WORLD_PATHS.lakes.map((d, i) => (
        <Path key={i} d={d} fill={WATER} stroke={INK} strokeWidth={0.9} strokeLinejoin="round" />
      ))}
      <Waves at={[[190, 205], [300, 200], [20, 60], [250, 180], [340, 216]]} />
      <Frame />
    </>
  );
}

function SitePin({ pin, kind, label, state, selected, onPress }: { pin: Pin; kind: SiteDef['kind'] | 'hq'; label: string; state: PinState; selected: boolean; onPress: () => void }) {
  const { x, y } = pin;
  const r = kind === 'hq' ? 9 : 8;
  const fill = state === 'hq' ? colors.accent : state === 'open' ? '#DC3A26' : '#FFFFFF';
  const glyph = state === 'open' ? '#fff' : state === 'locked' ? '#7B8794' : INK;
  const stroke = state === 'locked' ? '#7B8794' : INK;
  const lx = pin.label === 'r' ? x + r + 4 : pin.label === 'l' ? x - r - 4 : x;
  const ly = pin.label === 't' ? y - r - 4 : pin.label === 'b' ? y + r + 11 : y + 3.5;
  const anchor = pin.label === 'r' ? 'start' : pin.label === 'l' ? 'end' : 'middle';
  const text = { x: lx, y: ly, fontSize: 10.5, fontFamily: fonts.semi, textAnchor: anchor as 'start' | 'end' | 'middle' };
  return (
    <G onPress={onPress}>
      {/* Dokunma alanı */}
      <Circle cx={x} cy={y} r={18} fill="transparent" />
      {selected && <Circle cx={x} cy={y} r={r + 4} fill="none" stroke={colors.accent} strokeWidth={2.4} />}
      <Circle cx={x} cy={y + 1.6} r={r} fill={INK} opacity={state === 'locked' ? 0 : 0.9} />
      <Circle cx={x} cy={y} r={r} fill={fill} stroke={stroke} strokeWidth={1.4} strokeDasharray={state === 'locked' ? '2.5 2' : undefined} />
      {kind === 'factory' && <Path d={`M${x - 4.5} ${y + 3.5}v-5l3 -2v2l3 -2v2l3 -2v7z`} fill="none" stroke={glyph} strokeWidth={1.1} strokeLinejoin="round" />}
      {kind === 'store' && (
        <Path d={`M${x - 4.5} ${y - 3.5}h9l1 3h-11z M${x - 3.5} ${y - 0.5}v4.5h7v-4.5`} fill="none" stroke={glyph} strokeWidth={1.1} strokeLinejoin="round" />
      )}
      {kind === 'hq' && <Path d={`M${x} ${y - 5}l1.6 3.3 3.6 .5 -2.6 2.5 .6 3.6 -3.2 -1.7 -3.2 1.7 .6 -3.6 -2.6 -2.5 3.6 -.5z`} fill={INK} />}
      {state === 'ready' && <Circle cx={x + r - 1} cy={y - r + 1} r={3} fill={colors.accent} stroke={INK} strokeWidth={0.8} />}
      <SvgText {...text} stroke={LABEL_BG} strokeWidth={3.4} strokeLinejoin="round" fill={LABEL_BG}>
        {label}
      </SvgText>
      <SvgText {...text} fill={state === 'locked' ? '#4D5562' : INK}>
        {label}
      </SvgText>
    </G>
  );
}
