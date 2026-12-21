import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { MACHINES, productById, type GameState, type StageId } from '../../engine';
import { colors, fonts } from '../theme';
import { FABRIC } from './WorkshopScene';

/**
 * Üretim bandı: işin hangi aşamada ne olduğunu gösteren şematik hat.
 *
 *   Kumaş → 1 Kesim → 2 Dikim → 3 Ütü → 4 Paket → Depo
 *
 * Bantta giden parça her istasyonun altından geçerken şekil değiştirir:
 * kumaş katı → kesilmiş parçalar → dikilmiş (buruşuk) ürün → ütülü katlanmış
 * ürün → koli. Bir aşama çalışmıyorsa o bölümdeki bant durur ve parçalar
 * istasyonun önünde bekler; oyuncu tıkanan yeri bakınca görür.
 *
 * Motorda Ütü ve Paket tek aşamadır ("finishing"); burada iki istasyon olarak
 * çizilir ve aynı kuyruğu paylaşır.
 */

const W = 320;
const H = 136;
const FLOOR = 104;
const BELT = 84; // bandın üst yüzeyi
const INK = colors.ink;
const SW = 1.1;
const ink = { stroke: INK, strokeWidth: SW, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };

const BELT_X0 = 34;
const BELT_X1 = 286;
/** İstasyon merkezleri. Aralık (60) parça aralığının (30) tam katı: parçalar bütün istasyonlara aynı anda varır. */
const STATION_X = [70, 130, 190, 250];
const GAP = 30;
/** Bir parçanın bir sonraki parçanın yerine gelmesi kaç kare sürer */
const PERIOD = 14;
/** Parçanın istasyonun tam altında olduğu kare */
const HIT = ((STATION_X[0] - BELT_X0) % GAP) / GAP * PERIOD;

type Shape = 'fabric' | 'cut' | 'sewn' | 'pressed' | 'box';
const SEGMENTS: { from: number; to: number; shape: Shape }[] = [
  { from: BELT_X0, to: STATION_X[0], shape: 'fabric' },
  { from: STATION_X[0], to: STATION_X[1], shape: 'cut' },
  { from: STATION_X[1], to: STATION_X[2], shape: 'sewn' },
  { from: STATION_X[2], to: STATION_X[3], shape: 'pressed' },
  { from: STATION_X[3], to: BELT_X1, shape: 'box' },
];

const STATIONS: { name: string; stage: StageId }[] = [
  { name: 'KESİM', stage: 'cutting' },
  { name: 'DİKİM', stage: 'sewing' },
  { name: 'ÜTÜ', stage: 'finishing' },
  { name: 'PAKET', stage: 'finishing' },
];

type Lamp = 'run' | 'idle' | 'stop';
const LAMP: Record<Lamp, string> = { run: '#2ED47A', idle: '#E9EDF2', stop: colors.bad };

function fmt(n: number): string {
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

function useFrame(active: boolean) {
  const [f, setF] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setF((x) => (x + 1) % (PERIOD * 240)), 100);
    return () => clearInterval(id);
  }, [active]);
  return f;
}

function fabricOf(productId: string | undefined): string {
  if (!productId) return '#FFF6E0';
  const fabricId = productById(productId).bom.find((b) => FABRIC[b.materialId])?.materialId;
  return (fabricId && FABRIC[fabricId]) || '#FFF6E0';
}

export function ProductionLine({ state: s, running = true }: { state: GameState; running?: boolean }) {
  const d = useMemo(() => {
    const stages = ['cutting', 'sewing', 'finishing'] as const;
    const q = { cutting: 0, sewing: 0, finishing: 0 } as Record<StageId, number>;
    const lotAt = {} as Record<StageId, string | undefined>;
    for (const l of s.lots) {
      for (const st of stages) {
        q[st] += l.queue[st];
        if (l.queue[st] > 0 && !lotAt[st]) lotAt[st] = l.productId;
      }
    }
    const workers = {} as Record<StageId, number>;
    const seats = {} as Record<StageId, number>;
    for (const st of stages) {
      workers[st] = s.workers.filter((w) => w.role === st).length;
      seats[st] = s.machines.reduce((a, m) => {
        const def = MACHINES.find((x) => x.id === m.defId);
        const broken = m.brokenUntilDay !== undefined && m.brokenUntilDay > s.day;
        return def && def.stage === st && !broken ? a + def.seats : a;
      }, 0);
    }
    const goods = Object.values(s.stock.good).reduce((a, b) => a + b, 0) + s.lots.reduce((a, l) => a + l.done, 0);
    // Banda girecek kumaş: kesimdeki işin kumaşı, yoksa depoda en çok olan
    const cutProduct = lotAt.cutting;
    const cutFabricId = cutProduct ? productById(cutProduct).bom.find((b) => FABRIC[b.materialId])?.materialId : undefined;
    const stocked = Object.keys(FABRIC)
      .map((id) => ({ id, qty: s.materials[id] ?? 0 }))
      .sort((a, b) => b.qty - a.qty)[0];
    const rollId = cutFabricId ?? (stocked && stocked.qty > 0 ? stocked.id : undefined);
    const fabricStock = Object.keys(FABRIC).reduce((a, id) => a + (s.materials[id] ?? 0), 0);
    // Kesim kuyruğu yeni açılan iştir; tıkanma dikim ya da ütü önünde birikir
    const worst: StageId = q.sewing >= q.finishing ? 'sewing' : 'finishing';
    return { q, lotAt, workers, seats, goods, rollId, fabricStock, bottleneck: q[worst] > 150 ? worst : undefined };
  }, [s]);

  const halted = s.productionHaltedUntil !== undefined && s.productionHaltedUntil >= s.day;
  const canWork = (st: StageId) => running && !halted && d.workers[st] > 0 && d.seats[st] > 0;
  const work = {
    cutting: canWork('cutting') && d.q.cutting > 0,
    sewing: canWork('sewing') && d.q.sewing > 0,
    finishing: canWork('finishing') && d.q.finishing > 0,
  };
  const anyWork = work.cutting || work.sewing || work.finishing;
  const frame = useFrame(anyWork);

  const shift = ((frame % PERIOD) / PERIOD) * GAP;
  // Parça istasyonun altındayken 1, uzaklaştıkça 0: bıçak, pres ve itici buna göre iner
  const phase = frame % PERIOD;
  const dist = Math.min(Math.abs(phase - HIT), PERIOD - Math.abs(phase - HIT));
  const press = Math.max(0, 1 - dist / 2.6);

  // Bölüm bölüm: bant yürüyor mu, üstünde parça var mı, hangi ürün
  const seg = [
    { move: work.cutting, show: d.q.cutting > 0, product: d.lotAt.cutting },
    { move: work.cutting || work.sewing, show: d.q.sewing > 0 || work.cutting, product: d.lotAt.sewing ?? d.lotAt.cutting },
    { move: work.sewing || work.finishing, show: d.q.finishing > 0 || work.sewing, product: d.lotAt.finishing ?? d.lotAt.sewing },
    { move: work.finishing, show: work.finishing, product: d.lotAt.finishing },
    { move: work.finishing, show: work.finishing, product: d.lotAt.finishing },
  ];

  const status = (i: number): { text: string; lamp: Lamp; warn?: boolean } => {
    const st = STATIONS[i].stage;
    if (halted) return { text: 'elektrik yok', lamp: 'stop' };
    if (d.seats[st] === 0) return { text: 'makine yok', lamp: 'stop' };
    if (d.workers[st] === 0) return { text: 'işçi yok', lamp: 'stop' };
    if (d.q[st] === 0) return { text: 'iş bekliyor', lamp: 'idle' };
    if (i === 3) return { text: 'kolileniyor', lamp: 'run' };
    return { text: `${fmt(d.q[st])} sırada`, lamp: 'run', warn: d.bottleneck === st };
  };

  const boxes = Math.min(6, Math.ceil(d.goods / 150));
  const rollColor = d.rollId ? FABRIC[d.rollId] : undefined;

  const summary =
    `Üretim bandı. Kesimde ${fmt(d.q.cutting)}, dikimde ${fmt(d.q.sewing)}, ütü ve pakette ${fmt(d.q.finishing)} parça sırada. ` +
    `Depoda ${fmt(d.goods)} hazır ürün.`;

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={summary} style={{ width: '100%', aspectRatio: W / H }}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
        {/* Duvar ve zemin */}
        <Rect x={0} y={0} width={W} height={FLOOR} fill="#FFF1CC" />
        <Rect x={0} y={FLOOR - 34} width={W} height={34} fill="#2BB3A8" />
        <Rect x={0} y={FLOOR - 34} width={W} height={3} fill="#1E948B" />
        <Line x1={0} y1={FLOOR - 34} x2={W} y2={FLOOR - 34} {...ink} />
        <Rect x={0} y={FLOOR} width={W} height={5} fill="#DDD5C6" />
        <Line x1={0} y1={FLOOR} x2={W} y2={FLOOR} {...ink} />

        {/* Kumaş topu: sehpada, ucu banda veriliyor */}
        <G>
          <Path d={`M8 ${FLOOR} L15 70 L22 ${FLOOR}`} fill="none" {...ink} strokeWidth={1.3} />
          {rollColor ? (
            <G>
              <Path d={`M15 81 Q26 ${BELT + 1} ${BELT_X0 + 2} ${BELT - 1.2}`} stroke={INK} strokeWidth={3.6} fill="none" strokeLinecap="round" />
              <Path d={`M15 81 Q26 ${BELT + 1} ${BELT_X0 + 2} ${BELT - 1.2}`} stroke={rollColor} strokeWidth={1.8} fill="none" strokeLinecap="round" />
              <Circle cx={15} cy={70} r={11} fill={rollColor} {...ink} />
              <Circle cx={15} cy={70} r={6.5} fill="none" stroke={INK} strokeWidth={0.5} opacity={0.5} />
            </G>
          ) : null}
          <Circle cx={15} cy={70} r={2.6} fill="#E0A458" {...ink} strokeWidth={0.8} />
          {rollColor && work.cutting && (
            <Line
              x1={15}
              y1={70}
              x2={15 + 9 * Math.cos((frame / PERIOD) * Math.PI)}
              y2={70 + 9 * Math.sin((frame / PERIOD) * Math.PI)}
              stroke={INK}
              strokeWidth={0.6}
              opacity={0.55}
            />
          )}
        </G>

        {/* İstasyon direkleri (bandın arkasında) */}
        {STATION_X.map((cx) => (
          <G key={cx}>
            <Rect x={cx - 16.5} y={33} width={3} height={FLOOR - 33} fill="#6B7A8F" {...ink} strokeWidth={0.8} />
            <Rect x={cx + 13.5} y={33} width={3} height={FLOOR - 33} fill="#6B7A8F" {...ink} strokeWidth={0.8} />
          </G>
        ))}

        {/* Bant: ayaklar, makaralar, kayış */}
        {[BELT_X0 + 18, 100, 160, 220, BELT_X1 - 18].map((x) => (
          <Path key={x} d={`M${x} ${BELT + 6} V${FLOOR} M${x - 3} ${FLOOR} h6`} fill="none" {...ink} strokeWidth={1.2} />
        ))}
        <Rect x={BELT_X0 - 4} y={BELT} width={BELT_X1 - BELT_X0 + 8} height={7} rx={3.5} fill="#2B3350" {...ink} />
        {SEGMENTS.map((sg, i) => {
          const off = seg[i].move ? shift : 0;
          const marks: number[] = [];
          for (let x = BELT_X0 + (off % 10); x < BELT_X1; x += 10) if (x >= sg.from && x < sg.to) marks.push(x);
          return marks.map((x) => <Line key={`${i}-${x.toFixed(1)}`} x1={x} y1={BELT + 1.6} x2={x - 2} y2={BELT + 5.4} stroke="#FFC21A" strokeWidth={0.9} />);
        })}
        <Circle cx={BELT_X0 - 0.5} cy={BELT + 3.5} r={1.6} fill="#E9EDF2" />
        <Circle cx={BELT_X1 + 0.5} cy={BELT + 3.5} r={1.6} fill="#E9EDF2" />

        {/* Banttaki parçalar */}
        {SEGMENTS.map((sg, i) => {
          if (!seg[i].show) return null;
          const off = seg[i].move ? shift : 0;
          const color = fabricOf(seg[i].product);
          const pants = seg[i].product === 'kot';
          const out: React.ReactNode[] = [];
          for (let x = BELT_X0 + off; x < BELT_X1 - 4; x += GAP) {
            if (x < sg.from || x >= sg.to) continue;
            out.push(<Piece key={`${i}-${Math.round(x - off)}`} x={x} shape={sg.shape} color={color} pants={pants} />);
          }
          return out;
        })}

        {/* İstasyonlar */}
        <Cutter cx={STATION_X[0]} press={work.cutting ? press : 0} />
        <Sewer cx={STATION_X[1]} on={work.sewing} frame={frame} press={work.sewing ? press : 0} />
        <Presser cx={STATION_X[2]} press={work.finishing ? press : 0} />
        <Packer cx={STATION_X[3]} on={work.finishing} frame={frame} press={work.finishing ? press : 0} />

        {/* Üst kiriş: sıra numarası ve durum lambası */}
        {STATION_X.map((cx, i) => {
          const stt = status(i);
          return (
            <G key={cx}>
              <Rect x={cx - 19} y={22} width={38} height={11} rx={2.5} fill="#FFC21A" {...ink} />
              <Circle cx={cx - 12} cy={27.5} r={3.6} fill={INK} />
              <SvgText x={cx - 12} y={29.9} fontSize={6.4} fill="#F7F5EE" textAnchor="middle" fontFamily={fonts.semi}>
                {i + 1}
              </SvgText>
              <Circle cx={cx + 12} cy={27.5} r={2.8} fill={LAMP[stt.lamp]} {...ink} strokeWidth={0.8} />
            </G>
          );
        })}

        {/* Depo: palet üstünde koliler */}
        <G>
          <Path d={`M291 ${FLOOR - 3} h27 M293 ${FLOOR - 3} v3 M304.5 ${FLOOR - 3} v3 M316 ${FLOOR - 3} v3`} fill="none" {...ink} strokeWidth={1.3} />
          {Array.from({ length: boxes }, (_, i) => {
            const x = 292 + (i % 2) * 13;
            const y = FLOOR - 13.6 - Math.floor(i / 2) * 10;
            return <Carton key={i} x={x} y={y} />;
          })}
        </G>

        {/* Etiketler */}
        <Label x={15} name="KUMAŞ" text={d.fabricStock > 0 ? `${fmt(d.fabricStock)} m` : 'bitti'} tone={d.fabricStock > 0 ? undefined : 'bad'} />
        {STATION_X.map((cx, i) => {
          const stt = status(i);
          return <Label key={cx} x={cx} name={STATIONS[i].name} text={stt.text} tone={stt.lamp === 'stop' ? 'bad' : stt.warn ? 'warn' : undefined} />;
        })}
        <Label x={304.5} name="DEPO" text={`${fmt(d.goods)} adet`} />
      </Svg>
    </View>
  );
}

// ---------------------------------------------------------------------------

function Label({ x, name, text, tone }: { x: number; name: string; text: string; tone?: 'bad' | 'warn' }) {
  return (
    <G>
      <SvgText x={x} y={118} fontSize={9.5} fill={INK} textAnchor="middle" fontFamily={fonts.title}>
        {name}
      </SvgText>
      <SvgText x={x} y={128.5} fontSize={7.2} fill={tone ? colors[tone] : colors.inkSoft} textAnchor="middle" fontFamily={tone ? fonts.semi : fonts.body}>
        {text}
      </SvgText>
    </G>
  );
}

function Carton({ x, y }: { x: number; y: number }) {
  return (
    <G>
      <Rect x={x} y={y} width={12} height={10} fill="#DDA35C" {...ink} strokeWidth={0.9} />
      <Line x1={x + 6} y1={y} x2={x + 6} y2={y + 3.4} stroke="#F6DFA8" strokeWidth={1.5} />
    </G>
  );
}

/** Bantta giden parça. x merkez, taban bandın üstü. */
function Piece({ x, shape, color, pants }: { x: number; shape: Shape; color: string; pants: boolean }) {
  const y = BELT;
  const thin = { ...ink, strokeWidth: 0.8 };
  switch (shape) {
    case 'fabric':
      // Pastal: üst üste serilmiş kumaş katları
      return (
        <G>
          <Rect x={x - 9} y={y - 5} width={18} height={5} fill={color} {...thin} />
          <Path d={`M${x - 9} ${y - 3.3} h18 M${x - 9} ${y - 1.6} h18`} stroke={INK} strokeWidth={0.35} opacity={0.5} />
        </G>
      );
    case 'cut':
      // Kesilmiş parçalar: beden ve iki kol (ya da iki paça)
      return pants ? (
        <G>
          <Path d={`M${x - 7} ${y - 10} h5 l0.6 10 h-4.6 z`} fill={color} {...thin} />
          <Path d={`M${x + 1} ${y - 10} h5 l1 10 h-4.6 z`} fill={color} {...thin} />
        </G>
      ) : (
        <G>
          <Path d={`M${x - 8} ${y - 9.5} q3 2 6 0 v9.5 h-6 z`} fill={color} {...thin} />
          <Path d={`M${x} ${y - 6} l4 -2 l1.4 3 l-4 2 z`} fill={color} {...thin} />
          <Path d={`M${x + 2} ${y - 1} l4.4 -1.6 l1 2.6 h-5 z`} fill={color} {...thin} />
        </G>
      );
    case 'sewn':
      // Dikilmiş ama ütüsüz: kırışıklar
      return (
        <G>
          <Path d={garment(x, y, pants)} fill={color} {...thin} />
          <Path d={`M${x - 3} ${y - 6.5} q1.5 1.6 3 0 M${x - 1} ${y - 3} q1.6 -1.6 3.2 0 M${x - 3.4} ${y - 1.4} l2 -1`} stroke={INK} strokeWidth={0.4} fill="none" opacity={0.6} />
        </G>
      );
    case 'pressed':
      // Ütülü ve katlı
      return (
        <G>
          <Rect x={x - 6.5} y={y - 8} width={13} height={8} rx={0.8} fill={color} {...thin} />
          <Path d={`M${x - 2.6} ${y - 8} l2.6 2.6 l2.6 -2.6`} fill="none" {...thin} strokeWidth={0.6} />
          <Line x1={x - 6.5} y1={y - 2.2} x2={x + 6.5} y2={y - 2.2} stroke={INK} strokeWidth={0.35} opacity={0.5} />
        </G>
      );
    case 'box':
      return <Carton x={x - 6} y={y - 10} />;
  }
}

function garment(x: number, y: number, pants: boolean): string {
  if (pants) return `M${x - 5} ${y - 11} h10 l1 11 h-4 l-2 -7.4 l-2 7.4 h-4 z`;
  return (
    `M${x - 3.6} ${y - 11} q3.6 2.6 7.2 0 l4.4 2.2 l-1.6 3.4 l-1.9 -1 V${y} H${x - 4.5} V${y - 6.4} l-1.9 1 l-1.6 -3.4 z`
  );
}

/** 1 · Kesim: motorlu dik bıçak, parça alta gelince iner */
function Cutter({ cx, press }: { cx: number; press: number }) {
  const tip = 64 + press * (BELT - 64);
  return (
    <G>
      <Rect x={cx - 1.4} y={33} width={2.8} height={tip - 33 - 9} fill="#6B7A8F" {...ink} strokeWidth={0.7} />
      <Rect x={cx - 5.5} y={tip - 25} width={11} height={11} rx={1.5} fill="#E5482D" {...ink} />
      <Rect x={cx + 5.5} y={tip - 22} width={4} height={2.4} rx={1} fill={INK} />
      <Path d={`M${cx - 1.3} ${tip - 14} h2.6 V${tip - 2.5} L${cx} ${tip} L${cx - 1.3} ${tip - 2.5} z`} fill="#E9EDF2" {...ink} strokeWidth={0.6} />
    </G>
  );
}

/** 2 · Dikim: makine kafası, iğne ve dönen volan; kirişte iplik konisi */
function Sewer({ cx, on, frame, press }: { cx: number; on: boolean; frame: number; press: number }) {
  const needle = 68 + (on ? (frame % 2) * 3 + press * 3 : 0);
  const a = on ? (frame % 4) * (Math.PI / 2) : 0.6;
  return (
    <G>
      {/* İplik konisi ve iplik */}
      <Path d={`M${cx - 4} 22 l2.2 -9 h1.2 l2.2 9 z`} fill={colors.accent} {...ink} strokeWidth={0.8} />
      <Path d={`M${cx - 1.2} 13 Q${cx - 8} 40 ${cx - 5.5} 58`} stroke={colors.accent} strokeWidth={0.6} fill="none" />
      <Line x1={cx + 4} y1={33} x2={cx + 4} y2={44} {...ink} strokeWidth={2.2} />
      <Path d={`M${cx - 8.5} 44 H${cx + 9.5} V58 H${cx - 3} V54 H${cx - 8.5} Z`} fill="#FDFBF4" {...ink} />
      <Line x1={cx - 5.5} y1={54} x2={cx - 5.5} y2={needle} {...ink} strokeWidth={0.8} />
      <Path d={`M${cx - 8} ${needle - 2} h5`} {...ink} strokeWidth={1.2} />
      <Circle cx={cx + 6} cy={51} r={4.2} fill="#2B3350" {...ink} strokeWidth={0.8} />
      <Line x1={cx + 6} y1={51} x2={cx + 6 + 3.2 * Math.cos(a)} y2={51 + 3.2 * Math.sin(a)} stroke="#FDFBF4" strokeWidth={0.8} />
    </G>
  );
}

/** 3 · Ütü: buharlı pres, parçanın üstüne kapanır */
function Presser({ cx, press }: { cx: number; press: number }) {
  const top = 54 + press * (BELT - 8 - 7 - 54);
  return (
    <G>
      <Path d={`M${cx + 7} ${top + 2} Q${cx + 12} 44 ${cx + 9} 33`} stroke={INK} strokeWidth={0.6} fill="none" />
      <Rect x={cx - 1.6} y={33} width={3.2} height={top - 33} fill="#6B7A8F" {...ink} strokeWidth={0.7} />
      <Path d={`M${cx - 6.5} ${top} H${cx + 6.5} L${cx + 10} ${top + 7} H${cx - 10} Z`} fill={colors.stage.finishing} {...ink} />
      <Line x1={cx - 10} y1={top + 7} x2={cx + 10} y2={top + 7} stroke="#E9EDF2" strokeWidth={1.2} strokeLinecap="round" />
      {press > 0.55 && (
        <Path
          d={`M${cx - 12} ${top + 4} q-3 -2 -1.6 -5 q1.4 -3 -1 -5 M${cx + 12.5} ${top + 4} q3 -2 1.6 -5 q-1.4 -3 1 -5`}
          stroke={INK}
          strokeWidth={0.6}
          fill="none"
          opacity={0.5}
        />
      )}
    </G>
  );
}

/** 4 · Paket: düz koli haznesi, itici ve bant rulosu */
function Packer({ cx, on, frame, press }: { cx: number; on: boolean; frame: number; press: number }) {
  const plate = 58 + press * (BELT - 10 - 3 - 58);
  const a = on ? (frame % 6) * (Math.PI / 3) : 0.4;
  return (
    <G>
      <Path d={`M${cx - 9} 33 H${cx + 9} L${cx + 5.5} 46 H${cx - 5.5} Z`} fill="#DDA35C" {...ink} />
      <Path d={`M${cx - 6} 37 h12 M${cx - 5} 41 h10`} stroke="#F6DFA8" strokeWidth={0.6} />
      <Rect x={cx - 1.2} y={46} width={2.4} height={plate - 46} fill="#6B7A8F" {...ink} strokeWidth={0.6} />
      <Rect x={cx - 7.5} y={plate} width={15} height={3} rx={0.8} fill="#FDFBF4" {...ink} strokeWidth={0.9} />
      <Circle cx={cx + 10.5} cy={62} r={3.8} fill={colors.accent} {...ink} strokeWidth={0.9} />
      <Circle cx={cx + 10.5} cy={62} r={1.2} fill="#F7F5EE" stroke={INK} strokeWidth={0.5} />
      <Line x1={cx + 10.5} y1={62} x2={cx + 10.5 + 3.4 * Math.cos(a)} y2={62 + 3.4 * Math.sin(a)} stroke={INK} strokeWidth={0.5} />
    </G>
  );
}
