import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { MACHINES, MATERIALS, type GameState, type StageId } from '../../engine';
import { fonts } from '../theme';

/**
 * Yandan görünen atölye sahnesi; mürekkep konturlu, az renkli bir çizim dili.
 * Oyun durumundan beslenir: kumaş topları depodaki kumaşa, koliler mamul stoğa,
 * aradaki yığınlar aşamalar arası bekleyen işe göre çizilir. En çok yığılan yer
 * sarı uyarı etiketiyle işaretlenir: darboğaz orasıdır.
 *
 * Animasyon kare kare (≈8 fps) ilerler; iOS / Android / web'de aynı çalışır.
 */

const W = 400;
const H = 190;
const F = 152; // zemin çizgisi
const INK = '#1C1D1A';
const SW = 1.1; // kontur kalınlığı

const SKIN = ['#E2B893', '#CF9F78', '#EBC8A6', '#C28E66'];
const TOP = ['#5F7F8E', '#A0584A', '#6F7D4F', '#7A6A8C', '#B08A4A', '#4E6A5C'];
const SCARF = ['#8C3F4E', '#2F5D73', '#C9B458', '#6B7A3A', '#B9683C'];
const CONE = ['#E3B529', '#C23B2E', '#F4F1E6', '#2F5D73', '#1C1D1A'];
export const FABRIC: Record<string, string> = {
  penye: '#F1EEE4',
  ucIplik: '#A9AFB4',
  poplin: '#C9DCE6',
  denim: '#3F5878',
  kase: '#7A5F4C',
};

export interface SceneProps {
  state: GameState;
  /** Makineler çalışıyor mu (giriş animasyonunda başta kapalı) */
  running?: boolean;
  /** 0 = karanlık, 1 = floresanlar açık */
  lights?: number;
  /** Sahnenin yüksekliği (piksel). Verilmezse genişliğe göre oranlanır. */
  height?: number;
  /** Yakın plan: tavanı kırpıp üretim alanına yaklaşır (oyun içi şerit için) */
  closeUp?: boolean;
}

function useFrame(active: boolean) {
  const [f, setF] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setF((x) => (x + 1) % 960), 125);
    return () => clearInterval(id);
  }, [active]);
  return f;
}

function seatsFor(s: GameState, stage: StageId) {
  return s.machines.reduce((a, m) => {
    const d = MACHINES.find((x) => x.id === m.defId);
    const broken = m.brokenUntilDay !== undefined && m.brokenUntilDay > s.day;
    return d && d.stage === stage && !broken ? a + d.seats : a;
  }, 0);
}

/** Konturlu uzuv: aynı çizgi önce mürekkeple kalın, sonra renkle ince çizilir */
function Limb({ pts, color, w }: { pts: [number, number][]; color: string; w: number }) {
  const p = pts.map((q) => q.join(',')).join(' ');
  return (
    <G>
      <Polyline points={p} stroke={INK} strokeWidth={w + SW * 2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <Polyline points={p} stroke={color} strokeWidth={w} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </G>
  );
}

const ink = { stroke: INK, strokeWidth: SW, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };

export function WorkshopScene({ state: s, running = true, lights = 1, height, closeUp = false }: SceneProps) {
  const frame = useFrame(running);
  const halted = s.productionHaltedUntil !== undefined && s.productionHaltedUntil >= s.day;
  const on = running && !halted;

  const d = useMemo(() => {
    const q = { cutting: 0, sewing: 0, finishing: 0 } as Record<StageId, number>;
    for (const l of s.lots) for (const st of ['cutting', 'sewing', 'finishing'] as const) q[st] += l.queue[st];
    const fabrics = MATERIALS.filter((m) => m.kind === 'fabric' && !m.siteOnly)
      .map((m) => ({ id: m.id, qty: s.materials[m.id] ?? 0 }))
      .filter((f) => f.qty > 1);
    const goods = Object.values(s.stock.good).reduce((a, b) => a + b, 0) + s.lots.reduce((a, l) => a + l.done, 0);
    const workers = {
      cutting: s.workers.filter((w) => w.role === 'cutting').length,
      sewing: s.workers.filter((w) => w.role === 'sewing').length,
      finishing: s.workers.filter((w) => w.role === 'finishing').length,
    };
    const seats = { cutting: seatsFor(s, 'cutting'), sewing: seatsFor(s, 'sewing'), finishing: seatsFor(s, 'finishing') };
    const worst = q.sewing >= q.finishing ? 'sewing' : 'finishing';
    const bottleneck = q[worst] > 150 ? worst : undefined;
    return { q, fabrics, goods, workers, seats, bottleneck };
  }, [s]);

  const vb = closeUp ? { x: 0, y: 56, w: W, h: 122 } : { x: 0, y: 0, w: W, h: H };
  const busy = (st: StageId) => on && d.q[st] > 0;

  const rolls: string[] = [];
  for (const f of d.fabrics) {
    const n = Math.min(8 - rolls.length, Math.max(1, Math.ceil(f.qty / 180)));
    for (let i = 0; i < n; i++) rolls.push(FABRIC[f.id] ?? '#ccc');
  }
  const boxes = Math.min(11, Math.ceil(d.goods / 120));
  const sewTotal = Math.max(d.seats.sewing, d.workers.sewing);
  const sewSlots = Math.min(4, Math.max(sewTotal, 1));
  const slotW = 148 / sewSlots;
  const dom = ((s.day - 1) % 30) + 1;

  return (
    <View style={[{ width: '100%', overflow: 'hidden', backgroundColor: '#17181A' }, height ? { height } : { aspectRatio: vb.w / vb.h, maxHeight: 210 }]}>
      <Svg width="100%" height="100%" viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="xMidYMid slice">
        {/* Duvar: üstü kireç badana, altı yağlı boya (her atölyede olduğu gibi) */}
        <Rect x={0} y={0} width={W} height={F} fill="#F1EFE8" />
        <Rect x={0} y={F - 46} width={W} height={46} fill="#C5D1C6" />
        <Line x1={0} y1={F - 46} x2={W} y2={F - 46} {...ink} strokeWidth={0.8} />
        {/* Sıva çatlağı ve rutubet lekesi */}
        <Path d="M262 0 l3 9 l-4 7 l5 10 l-2 6" stroke="#B9B6AB" strokeWidth={0.6} fill="none" />
        {/* Tavandan giden elektrik borusu ve floresanlar */}
        <Line x1={0} y1={10} x2={W} y2={10} stroke="#8C8D87" strokeWidth={1.4} />
        {[78, 204, 330].map((x) => (
          <G key={x}>
            <Line x1={x - 18} y1={10} x2={x - 18} y2={20} stroke={INK} strokeWidth={0.6} />
            <Line x1={x + 18} y1={10} x2={x + 18} y2={20} stroke={INK} strokeWidth={0.6} />
            <Rect x={x - 28} y={20} width={56} height={4} fill="#D8D8D2" {...ink} strokeWidth={0.8} />
            <Rect x={x - 26} y={24} width={52} height={2.6} rx={1.3} fill={lights > 0.5 ? '#FFFDE8' : '#A9AAA4'} {...ink} strokeWidth={0.6} />
          </G>
        ))}

        {/* Duvardakiler: pencere, saat, takvim, tabela, raf + radyo, nazar boncuğu */}
        <G>
          <Rect x={14} y={38} width={40} height={30} fill="#BFD3DC" {...ink} />
          <Line x1={34} y1={38} x2={34} y2={68} {...ink} strokeWidth={0.8} />
          <Line x1={14} y1={53} x2={54} y2={53} {...ink} strokeWidth={0.8} />
          <Path d="M18 62 l8 -14 M24 64 l6 -10" stroke="#FFFFFF" strokeWidth={0.8} opacity={0.7} />
        </G>
        <G>
          <Rect x={150} y={64} width={74} height={17} fill="#F7F5EE" {...ink} strokeWidth={0.8} />
          <SvgText x={187} y={72} fontSize={6} fill={INK} textAnchor="middle" fontFamily={fonts.title}>
            ÖNCE KALİTE, SONRA SEVKİYAT
          </SvgText>
          <SvgText x={187} y={78} fontSize={4.2} fill="#5E605A" textAnchor="middle" fontFamily={fonts.body}>
            defolu mal geri döner
          </SvgText>
        </G>
        <G>
          <Circle cx={250} cy={72} r={8} fill="#F7F5EE" {...ink} />
          <Line x1={250} y1={72} x2={250} y2={66.5} {...ink} strokeWidth={0.9} />
          <Line x1={250} y1={72} x2={253.5} y2={73.5} {...ink} strokeWidth={0.9} />
        </G>
        <G>
          <Rect x={104} y={62} width={17} height={22} fill="#F7F5EE" {...ink} strokeWidth={0.8} />
          <Rect x={104} y={62} width={17} height={5.5} fill="#C23B2E" {...ink} strokeWidth={0.8} />
          <SvgText x={112.5} y={80} fontSize={10} fill={INK} textAnchor="middle" fontFamily={fonts.title}>
            {dom}
          </SvgText>
        </G>
        <G>
          <Line x1={290} y1={84} x2={330} y2={84} {...ink} strokeWidth={1.6} />
          <Path d="M294 84 l0 5 M326 84 l0 5" {...ink} strokeWidth={0.8} />
          <Rect x={297} y={74} width={18} height={10} rx={1} fill="#6B5B4B" {...ink} strokeWidth={0.8} />
          <Circle cx={302} cy={79} r={2.4} fill="#2B2C29" />
          <Line x1={308} y1={77} x2={313} y2={77} stroke="#E3B529" strokeWidth={0.8} />
          <Line x1={313} y1={74} x2={320} y2={64} {...ink} strokeWidth={0.6} />
          {on && frame % 8 < 4 && <Path d="M319 72 q3 3 0 6 M322 70 q5 5 0 10" stroke={INK} strokeWidth={0.5} fill="none" opacity={0.5} />}
        </G>
        <G>
          <Line x1={372} y1={58} x2={372} y2={64} {...ink} strokeWidth={0.5} />
          <Circle cx={372} cy={67} r={3.4} fill="#2F5D73" {...ink} strokeWidth={0.6} />
          <Circle cx={372} cy={67} r={1.7} fill="#F7F5EE" />
          <Circle cx={372} cy={67} r={0.8} fill={INK} />
        </G>

        {/* Zemin: beton, derz çizgileri, kırpıntılar */}
        <Rect x={0} y={F} width={W} height={H - F} fill="#B9B6AB" />
        <Line x1={0} y1={F} x2={W} y2={F} {...ink} />
        {[60, 150, 240, 330].map((x) => (
          <Line key={x} x1={x} y1={F} x2={x - 14} y2={H} stroke="#9C998E" strokeWidth={0.6} />
        ))}
        <Path d="M70 160 l4 1 M88 166 l3 -2 M96 158 l2 2 M150 170 l4 0 M212 162 l3 1 M236 172 l-3 1 M300 164 l3 -1" stroke="#F1EEE4" strokeWidth={1.3} strokeLinecap="round" />
        <Path d="M82 162 l3 1 M178 166 l2 -1 M266 160 l3 1" stroke="#E3B529" strokeWidth={1.1} strokeLinecap="round" />

        {/* Kumaş topları: duvara yaslı */}
        {rolls.map((c, i) => {
          const x = 5 + i * 5.6;
          const h = 58 - (i % 3) * 5;
          return (
            <G key={i} transform={`rotate(${-4 + (i % 2) * 1.5} ${x + 4} ${F})`}>
              <Rect x={x} y={F - h} width={8} height={h} rx={3.2} fill={c} {...ink} />
              <Path d={`M${x + 1.5} ${F - h + 2} a2.5 1.2 0 0 0 5 0`} {...ink} strokeWidth={0.6} fill="none" />
            </G>
          );
        })}
        {rolls.length === 0 && (
          <SvgText x={28} y={F - 6} fontSize={5.5} fill="#5E605A" textAnchor="middle" fontFamily={fonts.body}>
            kumaş bitti
          </SvgText>
        )}

        <CuttingStation x={58} frame={frame} busy={busy('cutting')} staffed={d.workers.cutting > 0} equipped={d.seats.cutting > 0} />
        <Pile x={117} amount={d.q.sewing} hot={d.bottleneck === 'sewing'} />

        {Array.from({ length: sewSlots }, (_, i) => (
          <SewingStation
            key={i}
            x={128 + i * slotW + (slotW - 41) / 2}
            frame={frame + i * 3}
            hasMachine={i < d.seats.sewing}
            hasWorker={i < d.workers.sewing}
            busy={busy('sewing')}
            idx={i}
          />
        ))}
        {sewTotal > 4 && (
          <G>
            <Rect x={236} y={F + 7} width={40} height={10} fill="#F7F5EE" {...ink} strokeWidth={0.7} />
            <SvgText x={256} y={F + 14.5} fontSize={6} fill={INK} textAnchor="middle" fontFamily={fonts.semi}>
              +{sewTotal - 4} makine
            </SvgText>
          </G>
        )}
        <Pile x={281} amount={d.q.finishing} hot={d.bottleneck === 'finishing'} />

        <IroningStation x={296} frame={frame} busy={busy('finishing')} staffed={d.workers.finishing > 0} equipped={d.seats.finishing > 0} />

        {/* Koliler: sevkiyata hazır */}
        {Array.from({ length: boxes }, (_, i) => {
          const perRow = 3;
          const col = i % perRow;
          const row = Math.floor(i / perRow);
          const x = 352 + col * 15 + (row % 2) * 3;
          const y = F - 12 - row * 12;
          return (
            <G key={i}>
              <Rect x={x} y={y} width={14} height={12} fill="#C8A26B" {...ink} />
              <Line x1={x + 7} y1={y} x2={x + 7} y2={y + 4} stroke="#8A6B3E" strokeWidth={1.6} />
              {i === 0 && <Rect x={x + 2} y={y + 6} width={6} height={3.6} fill="#F7F5EE" stroke={INK} strokeWidth={0.4} />}
            </G>
          );
        })}

        {/* Çay: tabure üstünde tepsi, ince belli bardak */}
        <G>
          <Path d={`M104 ${F} l1.5 -11 h8 l1.5 11`} fill="none" {...ink} />
          <Rect x={103} y={F - 13} width={13} height={2.4} fill="#8C8D87" {...ink} strokeWidth={0.8} />
          <Path d={`M107.5 ${F - 13} l0.5 -3 l-0.4 -2.6 h4 l-0.4 2.6 l0.5 3 z`} fill="#A8371D" {...ink} strokeWidth={0.6} />
          {on && <Path d={`M110 ${F - 21 - (frame % 4) * 0.7} q ${frame % 2 ? 1.6 : -1.6} -2.5 0 -5`} stroke={INK} strokeWidth={0.5} fill="none" opacity={0.45} />}
        </G>

        {halted && (
          <G>
            <Rect x={118} y={96} width={164} height={18} fill="#E3B529" {...ink} />
            <SvgText x={200} y={108} fontSize={8} fill={INK} textAnchor="middle" fontFamily={fonts.semi}>
              Elektrik yok. Herkes çay ocağında.
            </SvgText>
          </G>
        )}

        {/* Işık: floresan yanınca hafif sıcak ton, kapalıyken karanlık */}
        {lights < 1 && <Rect x={0} y={0} width={W} height={H} fill="#0C0D0E" opacity={0.9 * (1 - lights)} />}
      </Svg>
    </View>
  );
}

// ---------------------------------------------------------------------------

function Head({ x, y, idx, facing }: { x: number; y: number; idx: number; facing: 1 | -1 }) {
  const skin = SKIN[idx % SKIN.length];
  const scarfed = idx % 3 !== 1;
  return (
    <G>
      <Circle cx={x} cy={y} r={5} fill={skin} {...ink} />
      {scarfed ? (
        // Başörtüsü: yüzü çevreler, arkadan omuza iner
        <Path
          d={`M${x + facing * 2.2} ${y - 4.9} C${x - facing * 5} ${y - 7.5} ${x - facing * 7.5} ${y - 1} ${x - facing * 5.6} ${y + 6.5} L${x - facing * 0.5} ${y + 5.6} C${x - facing * 1.8} ${y + 2} ${x - facing * 1} ${y - 2} ${x + facing * 2.2} ${y - 4.9} Z`}
          fill={SCARF[idx % SCARF.length]}
          {...ink}
        />
      ) : (
        <Path d={`M${x + facing * 3.6} ${y - 3.6} C${x} ${y - 8} ${x - facing * 6.5} ${y - 5} ${x - facing * 4.8} ${y + 1.2} C${x - facing * 3} ${y - 1.5} ${x} ${y - 2.6} ${x + facing * 3.6} ${y - 3.6} Z`} fill="#2B2C29" {...ink} strokeWidth={0.8} />
      )}
      <Circle cx={x + facing * 2.6} cy={y - 0.3} r={0.55} fill={INK} />
    </G>
  );
}

/** Makine başında oturan makinacı (sağa bakar) */
function SeatedWorker({ x, frame, busy, idx }: { x: number; frame: number; busy: boolean; idx: number }) {
  const top = TOP[(idx * 5 + 1) % TOP.length];
  const lean = busy ? (frame % 6 < 3 ? 0 : 0.7) : -1.2;
  const hand = busy ? (frame % 4 < 2 ? 0 : 1.6) : -2;
  const sh: [number, number] = [x + 5 + lean, F - 35];
  return (
    <G>
      {/* Tabure */}
      <Path d={`M${x - 4} ${F} l1 -13 M${x + 4} ${F} l-1 -13`} fill="none" {...ink} />
      <Rect x={x - 6} y={F - 15.5} width={12} height={2.6} rx={1} fill="#6B5B4B" {...ink} strokeWidth={0.8} />
      {/* Bacak: pedalda */}
      <Limb pts={[[x, F - 18], [x + 11, F - 17], [x + 12, F - 3.5]]} color="#3F4347" w={4.2} />
      <Path d={`M${x + 10} ${F - 1.6} h6.5`} stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
      {/* Gövde */}
      <Limb pts={[[x, F - 19], sh]} color={top} w={8.4} />
      {/* Kol */}
      <Limb pts={[sh, [x + 9 + lean, F - 27.5], [x + 16.5 + hand, F - 26.2]]} color={top} w={3.4} />
      <Circle cx={x + 17.5 + hand} cy={F - 26.2} r={1.7} fill={SKIN[idx % SKIN.length]} {...ink} strokeWidth={0.7} />
      <Head x={x + 8 + lean * 1.3} y={F - 42.5 + (busy ? 0 : -0.6)} idx={idx} facing={1} />
    </G>
  );
}

function SewingStation({ x, frame, hasMachine, hasWorker, busy, idx }: { x: number; frame: number; hasMachine: boolean; hasWorker: boolean; busy: boolean; idx: number }) {
  const working = busy && hasMachine && hasWorker;
  const needle = working && frame % 2 === 1 ? 1.8 : 0;
  const tx = x + 16; // masa başlangıcı
  return (
    <G>
      {hasWorker && <SeatedWorker x={x + 2} frame={frame} busy={working} idx={idx} />}
      {/* Masa: sunta tabla, demir ayak, pedal */}
      <Path d={`M${tx + 3} ${F - 22} V${F - 1} M${tx + 21} ${F - 22} V${F - 1} M${tx + 1} ${F - 1} h6 M${tx + 18} ${F - 1} h6 M${tx + 3} ${F - 8} h18`} fill="none" {...ink} strokeWidth={1.3} />
      <Rect x={tx} y={F - 24.5} width={25} height={2.8} fill="#D6B88C" {...ink} />
      {hasMachine ? (
        <G>
          {/* Dikilen parça */}
          {working && <Path d={`M${tx + 1} ${F - 24.8} q4 -${1.4 + (frame % 3) * 0.3} 8 0 l3 0`} stroke="#F1EEE4" strokeWidth={2} fill="none" strokeLinecap="round" />}
          {/* Makine kafası: gövde, kol, iğne mili, volan */}
          <Path
            d={`M${tx + 6} ${F - 24.5} V${F - 27} H${tx + 16} V${F - 37} H${tx + 6.5} Q${tx + 4.5} ${F - 37} ${tx + 4.5} ${F - 35} V${F - 31.5} H${tx + 8.5} V${F - 33.2} H${tx + 16} M${tx + 16} ${F - 37} H${tx + 21} V${F - 24.5} Z`}
            fill="#F4F1E6"
            {...ink}
          />
          <Line x1={tx + 6.4} y1={F - 31.5} x2={tx + 6.4} y2={F - 27 + needle} {...ink} strokeWidth={0.7} />
          <Circle cx={tx + 22.2} cy={F - 33} r={3} fill="#2B2C29" {...ink} strokeWidth={0.8} />
          <Line x1={tx + 22.2} y1={F - 33} x2={tx + 22.2 + (working ? [2.2, 0, -2.2, 0][frame % 4] : 2.2)} y2={F - 33 + (working ? [0, 2.2, 0, -2.2][frame % 4] : 0)} stroke="#F4F1E6" strokeWidth={0.7} />
          {/* İplik çardağı ve koni */}
          <Line x1={tx + 18.5} y1={F - 37} x2={tx + 18.5} y2={F - 54} {...ink} strokeWidth={0.8} />
          <Path d={`M${tx + 14.5} ${F - 49} h8`} {...ink} strokeWidth={0.8} />
          <Path d={`M${tx + 13.6} ${F - 49} l1.6 -7 h1 l1.6 7 z`} fill={CONE[idx % CONE.length]} {...ink} strokeWidth={0.7} />
          <Path d={`M${tx + 19.6} ${F - 49} l1.4 -6 h0.8 l1.4 6 z`} fill={CONE[(idx + 2) % CONE.length]} {...ink} strokeWidth={0.7} />
          <Path d={`M${tx + 15.6} ${F - 56} Q${tx + 12} ${F - 58} ${tx + 11} ${F - 37}`} stroke={CONE[idx % CONE.length]} strokeWidth={0.45} fill="none" />
        </G>
      ) : (
        <SvgText x={tx + 12.5} y={F - 29} fontSize={5} fill="#C23B2E" textAnchor="middle" fontFamily={fonts.semi}>
          makine yok
        </SvgText>
      )}
    </G>
  );
}

/** Ayakta çalışan: kesimci ve ütücü */
function StandingWorker({ x, idx, facing, handX, handY, busy, frame }: { x: number; idx: number; facing: 1 | -1; handX: number; handY: number; busy: boolean; frame: number }) {
  const top = TOP[(idx * 5 + 1) % TOP.length];
  const sway = busy && frame % 6 < 3 ? 0.6 : 0;
  const sh: [number, number] = [x + facing * (1.5 + sway), F - 44];
  return (
    <G>
      <Limb pts={[[x - 1.6, F - 25], [x - 2, F - 2.5]]} color="#3F4347" w={4} />
      <Limb pts={[[x + 2, F - 25], [x + 2.4, F - 2.5]]} color="#3F4347" w={4} />
      <Path d={`M${x - 4} ${F - 1.4} h4 M${x + 0.5} ${F - 1.4} h4.5`} stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
      <Limb pts={[[x, F - 26], sh]} color={top} w={9} />
      {/* Önlük */}
      <Path d={`M${x - 3} ${F - 37} L${x + 3.6} ${F - 37} L${x + 4.2} ${F - 21} L${x - 4.2} ${F - 21} Z`} fill="#E7E3D6" {...ink} strokeWidth={0.8} />
      <Limb pts={[sh, [x + facing * 6, F - 36], [handX, handY]]} color={top} w={3.4} />
      <Circle cx={handX} cy={handY} r={1.7} fill={SKIN[idx % SKIN.length]} {...ink} strokeWidth={0.7} />
      <Head x={x + facing * (2.5 + sway)} y={F - 51.5} idx={idx} facing={facing} />
    </G>
  );
}

function CuttingStation({ x, frame, busy, staffed, equipped }: { x: number; frame: number; busy: boolean; staffed: boolean; equipped: boolean }) {
  const k = busy ? [0, 5, 10, 15, 20, 14, 8, 3][frame % 8] : 6; // bıçağın masadaki yeri
  const kx = x + 10 + k;
  return (
    <G>
      {staffed && equipped && <StandingWorker x={x + 2} idx={4} facing={1} handX={kx - 1} handY={F - 40} busy={busy} frame={frame} />}
      {/* Kesim masası */}
      <Path d={`M${x + 6} ${F - 26} V${F} M${x + 40} ${F - 26} V${F} M${x + 6} ${F - 10} H${x + 40}`} fill="none" {...ink} strokeWidth={1.4} />
      <Rect x={x + 2} y={F - 29} width={43} height={3.2} fill="#D6B88C" {...ink} />
      {/* Pastal: kat kat serilmiş kumaş */}
      {busy && (
        <G>
          <Rect x={x + 5} y={F - 34} width={37} height={5} fill="#F1EEE4" {...ink} strokeWidth={0.8} />
          <Path d={`M${x + 5} ${F - 32.4} h37 M${x + 5} ${F - 30.8} h37`} stroke="#B9B6AB" strokeWidth={0.4} />
          <Path d={`M${x + 12} ${F - 34} q3 -1 6 0 M${x + 26} ${F - 34} q4 -1.4 8 0`} stroke="#8C8D87" strokeWidth={0.4} fill="none" />
        </G>
      )}
      {equipped ? (
        <G>
          {/* Dik bıçak (motorlu kesim) */}
          <Rect x={kx - 1} y={F - 46} width={5} height={6.5} rx={1} fill="#1F4A3B" {...ink} strokeWidth={0.8} />
          <Rect x={kx + 0.7} y={F - 39.5} width={1.6} height={10.5} fill="#D8D8D2" {...ink} strokeWidth={0.5} />
          <Rect x={kx - 2.4} y={F - 30} width={7.8} height={1.4} fill="#8C8D87" {...ink} strokeWidth={0.5} />
          <Path d={`M${kx + 1.5} ${F - 46} q2 -10 -14 -16`} stroke={INK} strokeWidth={0.5} fill="none" />
        </G>
      ) : (
        <SvgText x={x + 23} y={F - 34} fontSize={5} fill="#C23B2E" textAnchor="middle" fontFamily={fonts.semi}>
          kesim masası yok
        </SvgText>
      )}
      {/* Masa altı kırpıntı çuvalı */}
      <Path d={`M${x + 22} ${F} q-2 -9 3 -10 q6 -1 9 1 q4 2 2 9 z`} fill="#A9AFB4" {...ink} strokeWidth={0.8} />
    </G>
  );
}

function IroningStation({ x, frame, busy, staffed, equipped }: { x: number; frame: number; busy: boolean; staffed: boolean; equipped: boolean }) {
  const k = busy ? [0, 4, 8, 12, 16, 12, 8, 4][frame % 8] : 5;
  const ix = x + 4 + k;
  return (
    <G>
      {staffed && equipped && <StandingWorker x={x + 42} idx={2} facing={-1} handX={ix + 6} handY={F - 33} busy={busy} frame={frame} />}
      {/* Ütü paskalası */}
      <Path d={`M${x + 8} ${F - 26} L${x + 26} ${F} M${x + 28} ${F - 26} L${x + 8} ${F}`} fill="none" {...ink} strokeWidth={1.2} />
      <Path d={`M${x - 2} ${F - 26} Q${x - 3} ${F - 29.6} ${x + 3} ${F - 29.6} H${x + 36} V${F - 26} Z`} fill="#E7E3D6" {...ink} />
      {busy && <Path d={`M${x + 2} ${F - 30} q6 -2 14 -0.4 q8 1.4 18 0`} stroke="#F1EEE4" strokeWidth={2.2} fill="none" strokeLinecap="round" />}
      {equipped ? (
        <G>
          <Path d={`M${ix - 2} ${F - 30.4} Q${ix - 1} ${F - 35} ${ix + 5} ${F - 35} H${ix + 11} V${F - 30.4} Z`} fill="#48627A" {...ink} strokeWidth={0.9} />
          <Path d={`M${ix + 3} ${F - 35} q3 -4 7 0`} fill="none" {...ink} strokeWidth={1.2} />
          {/* Tavandan gelen buhar hortumu */}
          <Path d={`M${ix + 11} ${F - 34} Q${x + 30} ${F - 62} ${x + 20} ${F - 92}`} stroke={INK} strokeWidth={0.6} fill="none" />
          {busy && frame % 4 < 2 && <Path d={`M${ix - 3} ${F - 33} q-3 -2 -1.5 -5 M${ix - 5} ${F - 31} q-4 -1 -3.5 -5`} stroke={INK} strokeWidth={0.5} fill="none" opacity={0.5} />}
        </G>
      ) : (
        <SvgText x={x + 17} y={F - 34} fontSize={5} fill="#C23B2E" textAnchor="middle" fontFamily={fonts.semi}>
          ütü yok
        </SvgText>
      )}
    </G>
  );
}

/** Aşamalar arası bekleyen iş: kasada istif */
function Pile({ x, amount, hot }: { x: number; amount: number; hot?: boolean }) {
  const n = Math.min(8, Math.ceil(amount / 70));
  if (n === 0) return null;
  const top = F - 6 - n * 3.4;
  return (
    <G>
      {Array.from({ length: n }, (_, i) => (
        <Path
          key={i}
          d={`M${x + (i % 2)} ${F - 6 - i * 3.4} q5.5 ${i % 2 ? -1 : 1} 11 0 v-3 q-5.5 ${i % 2 ? 1 : -1} -11 0 z`}
          fill={i % 3 === 0 ? '#E7E3D6' : '#F1EEE4'}
          {...ink}
          strokeWidth={0.7}
        />
      ))}
      {/* Plastik kasa */}
      <Path d={`M${x - 2} ${F - 7} l1.2 7 h12.6 l1.2 -7 z`} fill="#48627A" {...ink} strokeWidth={0.9} />
      {hot && (
        <G>
          <Path d={`M${x + 6} ${top - 13} l6.5 11 h-13 z`} fill="#E3B529" {...ink} strokeWidth={0.9} />
          <Line x1={x + 6} y1={top - 9} x2={x + 6} y2={top - 5.6} {...ink} strokeWidth={1.1} />
          <Circle cx={x + 6} cy={top - 3.9} r={0.6} fill={INK} />
        </G>
      )}
    </G>
  );
}
