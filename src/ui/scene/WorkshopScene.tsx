import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { MACHINES, MATERIALS, type GameState, type StageId } from '../../engine';

/**
 * Yandan görünen canlı atölye sahnesi. Oyun durumundan beslenir:
 * kumaş topları depodaki kumaşa, koliler mamul stoğa, aradaki yığınlar
 * aşamalar arası bekleyen işe (WIP) göre çizilir. En çok yığılan yer kırmızıyla
 * işaretlenir: darboğaz orasıdır.
 *
 * Animasyon kare kare (≈8 fps) yapılır; bu hem "stop-motion" bir sıcaklık verir
 * hem de iOS / Android / web'de aynı şekilde çalışır.
 */

const W = 400;
const H = 190;
const FLOOR = 150;

const SKIN = ['#E7BE98', '#D9A57E', '#C68E68', '#EFC9A8'];
const SHIRT = ['#3E6E8E', '#8C4A3C', '#5B7F4E', '#6D5A8A', '#A0763A', '#41566E'];
const SCARF = ['#B55A6A', '#4F7C9A', '#7A8A4A', '#9A6A9A', '#C88A3A'];
const FABRIC_COLOR: Record<string, string> = {
  penye: '#E8E4DA',
  ucIplik: '#9AA5B1',
  poplin: '#CFE0EA',
  denim: '#3D5A80',
  kase: '#7B5E4A',
};

export interface SceneProps {
  state: GameState;
  /** Makineler çalışıyor mu (giriş animasyonunda başta kapalı) */
  running?: boolean;
  /** 0 = karanlık, 1 = floresanlar açık */
  lights?: number;
  /** Sahnenin yüksekliği (piksel). Genişlik kapsayıcıya uyar. */
  height?: number;
  /** Yakın plan: tavanı kırpıp üretim alanına yaklaşır (oyun içi şerit için) */
  closeUp?: boolean;
}

function useFrame(active: boolean) {
  const [f, setF] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setF((x) => (x + 1) % 1000), 125);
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

export function WorkshopScene({ state: s, running = true, lights = 1, height, closeUp = false }: SceneProps) {
  const frame = useFrame(running);
  const halted = s.productionHaltedUntil !== undefined && s.productionHaltedUntil >= s.day;
  const on = running && !halted;

  const data = useMemo(() => {
    const q = { cutting: 0, sewing: 0, finishing: 0 } as Record<StageId, number>;
    for (const l of s.lots) for (const st of ['cutting', 'sewing', 'finishing'] as const) q[st] += l.queue[st];
    const fabrics = MATERIALS.filter((m) => m.kind === 'fabric')
      .map((m) => ({ id: m.id, qty: s.materials[m.id] ?? 0 }))
      .filter((f) => f.qty > 1);
    const goods = Object.values(s.stock.good).reduce((a, b) => a + b, 0) + s.lots.reduce((a, l) => a + l.done, 0);
    const workers = {
      cutting: s.workers.filter((w) => w.role === 'cutting'),
      sewing: s.workers.filter((w) => w.role === 'sewing'),
      finishing: s.workers.filter((w) => w.role === 'finishing'),
    };
    const seats = { cutting: seatsFor(s, 'cutting'), sewing: seatsFor(s, 'sewing'), finishing: seatsFor(s, 'finishing') };
    // Darboğaz: en büyük yığın (kesim kuyruğu hariç; o "kesilmeyi bekleyen kumaş")
    const piles = { sewing: q.sewing, finishing: q.finishing };
    const worst = piles.sewing >= piles.finishing ? 'sewing' : 'finishing';
    const bottleneck = piles[worst] > 150 ? worst : undefined;
    return { q, fabrics, goods, workers, seats, bottleneck };
  }, [s]);

  const vb = closeUp ? { x: 0, y: 52, w: W, h: H - 64 } : { x: 0, y: 0, w: W, h: H };
  const busy = (st: StageId) => on && data.q[st] > 0;

  // Kumaş topları: her 150 metreye bir top, en fazla 9
  const rolls: { color: string }[] = [];
  for (const f of data.fabrics) {
    const n = Math.min(9 - rolls.length, Math.max(1, Math.ceil(f.qty / 150)));
    for (let i = 0; i < n; i++) rolls.push({ color: FABRIC_COLOR[f.id] ?? '#ccc' });
  }
  const boxes = Math.min(14, Math.ceil(data.goods / 100));
  const sewSlots = Math.min(6, Math.max(data.seats.sewing, data.workers.sewing.length, 1));
  const slotW = 145 / sewSlots;

  return (
    <View style={[{ width: '100%', overflow: 'hidden', backgroundColor: '#1B1F2A' }, height ? { height } : { aspectRatio: vb.w / vb.h, maxHeight: 200 }]}>
      <Svg width="100%" height="100%" viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#EFE7D8" />
            <Stop offset="1" stopColor="#DCCFB8" />
          </LinearGradient>
          <LinearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#A8987E" />
            <Stop offset="1" stopColor="#8E7F67" />
          </LinearGradient>
          <LinearGradient id="glow" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#FFFBE6" stopOpacity="0.55" />
            <Stop offset="1" stopColor="#FFFBE6" stopOpacity="0" />
          </LinearGradient>
        </Defs>

        {/* Duvar, pencere, pano */}
        <Rect x={0} y={0} width={W} height={FLOOR} fill="url(#wall)" />
        <Rect x={0} y={FLOOR - 26} width={W} height={26} fill="#C9B99D" opacity={0.5} />
        <Rect x={14} y={30} width={44} height={30} rx={2} fill="#9CB8C8" stroke="#7A6A55" strokeWidth={2} />
        <Line x1={36} y1={30} x2={36} y2={60} stroke="#7A6A55" strokeWidth={1.5} />
        <Rect x={170} y={34} width={62} height={20} rx={2} fill="#FFFDF5" stroke="#9A8B70" />
        <SvgText x={201} y={42} fontSize={5.5} fill="#5A4A3A" textAnchor="middle" fontWeight="bold">
          KALİTE BİZİM İŞİMİZ
        </SvgText>
        <SvgText x={201} y={50} fontSize={4.5} fill="#8A7A6A" textAnchor="middle">
          Defolu mal = kayıp para
        </SvgText>
        <Circle cx={352} cy={42} r={9} fill="#FFFDF5" stroke="#5A4A3A" strokeWidth={1.5} />
        <Line x1={352} y1={42} x2={352} y2={36} stroke="#333" strokeWidth={1.2} />
        <Line x1={352} y1={42} x2={356 + (frame % 8 === 0 ? 0 : 0)} y2={44} stroke="#333" strokeWidth={1} />

        {/* Floresanlar */}
        {[70, 200, 330].map((x) => (
          <G key={x}>
            <Line x1={x} y1={0} x2={x} y2={8} stroke="#666" strokeWidth={0.8} />
            <Rect x={x - 26} y={8} width={52} height={5} rx={2} fill={lights > 0.5 ? '#FFFDF0' : '#9A9A9A'} stroke="#888" strokeWidth={0.6} />
            {lights > 0.5 && <Path d={`M${x - 26} 13 L${x - 60} ${FLOOR} L${x + 60} ${FLOOR} L${x + 26} 13 Z`} fill="url(#glow)" opacity={0.5 * lights} />}
          </G>
        ))}

        {/* Zemin */}
        <Rect x={0} y={FLOOR} width={W} height={H - FLOOR} fill="url(#floor)" />
        {Array.from({ length: 10 }, (_, i) => (
          <Line key={i} x1={i * 44} y1={FLOOR} x2={i * 44 - 20} y2={H} stroke="#7E705A" strokeWidth={0.5} opacity={0.6} />
        ))}

        {/* Kumaş topları (dikine yaslanmış) */}
        {rolls.map((r, i) => {
          const col = i % 5;
          const row = Math.floor(i / 5);
          const x = 6 + col * 9;
          const y = FLOOR - 62 - row * 4;
          return (
            <G key={i}>
              <Rect x={x} y={y} width={8} height={62 - row * 2} rx={3} fill={r.color} stroke="#00000030" strokeWidth={0.6} />
              <Ellipse cx={x + 4} cy={y + 1} rx={4} ry={1.6} fill="#00000025" />
            </G>
          );
        })}
        {rolls.length === 0 && (
          <SvgText x={28} y={FLOOR - 6} fontSize={5} fill="#8A7A6A" textAnchor="middle">
            kumaş yok
          </SvgText>
        )}

        {/* Kesim masası */}
        <CuttingStation x={58} frame={frame} busy={busy('cutting')} workers={data.workers.cutting.length} seats={data.seats.cutting} />
        <Pile x={114} amount={data.q.sewing} hot={data.bottleneck === 'sewing'} />

        {/* Dikim bandı */}
        {Array.from({ length: sewSlots }, (_, i) => (
          <SewingStation
            key={i}
            x={128 + i * slotW}
            w={slotW}
            frame={frame + i * 3}
            hasMachine={i < data.seats.sewing}
            hasWorker={i < Math.min(data.workers.sewing.length, Math.max(data.seats.sewing, 0))}
            busy={busy('sewing')}
            idx={i}
          />
        ))}
        {(data.seats.sewing > 6 || data.workers.sewing.length > 6) && (
          <SvgText x={200} y={FLOOR + 14} fontSize={7} fill="#3A2E22" textAnchor="middle" fontWeight="bold">
            × {Math.max(data.seats.sewing, data.workers.sewing.length)} makine
          </SvgText>
        )}
        <Pile x={276} amount={data.q.finishing} hot={data.bottleneck === 'finishing'} />

        {/* Ütü & paket */}
        <IroningStation x={290} frame={frame} busy={busy('finishing')} workers={data.workers.finishing.length} seats={data.seats.finishing} />

        {/* Koliler */}
        {Array.from({ length: boxes }, (_, i) => {
          const col = i % 4;
          const row = Math.floor(i / 4);
          const x = 344 + col * 13 + (row % 2) * 4;
          const y = FLOOR - 11 - row * 11;
          return (
            <G key={i}>
              <Rect x={x} y={y} width={12} height={11} fill="#C49A5E" stroke="#8C6A3A" strokeWidth={0.6} />
              <Line x1={x} y1={y + 3} x2={x + 12} y2={y + 3} stroke="#A87E46" strokeWidth={0.8} />
              {row === 0 && col === 0 && (
                <SvgText x={x + 6} y={y + 9} fontSize={3} fill="#5A3A1A" textAnchor="middle">
                  KOLİ
                </SvgText>
              )}
            </G>
          );
        })}

        {/* Çay: kesim masasının yanında tabure + ince belli bardak, buharı tüter */}
        <Rect x={102} y={FLOOR - 12} width={9} height={12} fill="#6A4E3A" />
        <Rect x={100} y={FLOOR - 14} width={13} height={2.5} rx={1} fill="#7E5E46" />
        <Path d="M104 136 L109 136 L108.2 132 L108.6 129 L104.4 129 L104.8 132 Z" fill="#B23A1E" opacity={0.85} />
        {on && (
          <Path
            d={`M106.5 ${126 - (frame % 4)} q ${frame % 2 ? 2 : -2} -3 0 -6`}
            stroke="#FFFFFF"
            strokeWidth={0.8}
            fill="none"
            opacity={0.6}
          />
        )}

        {halted && (
          <G>
            <Rect x={120} y={70} width={160} height={22} rx={4} fill="#1F2A44" opacity={0.85} />
            <SvgText x={200} y={84} fontSize={8} fill="#FFFFFF" textAnchor="middle" fontWeight="bold">
              ⚡ Elektrik yok, herkes çay ocağında
            </SvgText>
          </G>
        )}

        {/* Karanlık katmanı (giriş animasyonunda ışıklar yanmadan önce) */}
        {lights < 1 && <Rect x={0} y={0} width={W} height={H} fill="#0B0E16" opacity={0.88 * (1 - lights)} />}
      </Svg>
    </View>
  );
}

// ---------------------------------------------------------------------------

function Person({ x, y, seated, frame, busy, idx, facing = 1, armReach = 4 }: { x: number; y: number; seated?: boolean; frame: number; busy: boolean; idx: number; facing?: 1 | -1; armReach?: number }) {
  const skin = SKIN[idx % SKIN.length];
  const shirt = SHIRT[(idx * 7 + 3) % SHIRT.length];
  const scarf = idx % 3 !== 1; // çoğu makinacı başörtülü, bazıları değil
  const bob = busy ? (frame % 2 === 0 ? 0 : 0.6) : 0;
  const arm = busy ? (frame % 4 < 2 ? armReach : armReach - 2.5) : armReach - 3;
  const bodyH = seated ? 14 : 20;
  const top = y - bodyH - 9;
  return (
    <G>
      {/* Gövde */}
      <Rect x={x - 5} y={top + 9 + bob} width={10} height={bodyH} rx={3.5} fill={shirt} />
      {/* Kol */}
      <Line x1={x} y1={top + 13 + bob} x2={x + facing * (arm + 3)} y2={top + 18 + bob} stroke={shirt} strokeWidth={3} strokeLinecap="round" />
      <Circle cx={x + facing * (arm + 3.5)} cy={top + 18 + bob} r={1.6} fill={skin} />
      {/* Baş */}
      <Circle cx={x} cy={top + 4 + bob} r={4.6} fill={skin} />
      {scarf ? (
        <Path d={`M${x - 5.2} ${top + 5 + bob} A5.2 5.2 0 0 1 ${x + 5.2} ${top + 5 + bob} L${x + 5.2} ${top + 9 + bob} L${x - 5.6} ${top + 10 + bob} Z`} fill={SCARF[idx % SCARF.length]} />
      ) : (
        <Path d={`M${x - 4.8} ${top + 3 + bob} A4.8 4.8 0 0 1 ${x + 4.8} ${top + 3 + bob} Z`} fill="#3A2A1E" />
      )}
      {seated && <Rect x={x - 6} y={y - 9} width={12} height={2.5} fill="#4A3A2E" />}
      {seated && <Line x1={x} y1={y - 7} x2={x} y2={y} stroke="#4A3A2E" strokeWidth={1.5} />}
      {!seated && <Rect x={x - 4} y={top + 9 + bodyH} width={8} height={y - (top + 9 + bodyH)} fill="#3B3F4A" />}
    </G>
  );
}

function CuttingStation({ x, frame, busy, workers, seats }: { x: number; frame: number; busy: boolean; workers: number; seats: number }) {
  const knife = busy ? (frame % 6) * 6 : 10;
  return (
    <G>
      {workers > 0 && seats > 0 && <Person x={x + 22} y={FLOOR} frame={frame} busy={busy} idx={11} armReach={knife > 18 ? 6 : 3} />}
      {/* Masa */}
      <Rect x={x} y={FLOOR - 26} width={46} height={3} fill="#8A6A4A" />
      <Rect x={x + 2} y={FLOOR - 23} width={2.5} height={23} fill="#6A4E36" />
      <Rect x={x + 41.5} y={FLOOR - 23} width={2.5} height={23} fill="#6A4E36" />
      {/* Pastal (kat kat kumaş) */}
      {busy && <Rect x={x + 2} y={FLOOR - 30} width={42} height={4} fill="#E6E0D2" stroke="#BFB6A2" strokeWidth={0.4} />}
      {/* Dik bıçak */}
      {seats > 0 && (
        <G>
          <Rect x={x + 4 + knife} y={FLOOR - 42} width={3} height={14} fill="#9AA3AD" />
          <Rect x={x + 2.5 + knife} y={FLOOR - 46} width={6} height={5} rx={1} fill="#C8553D" />
        </G>
      )}
      {seats === 0 && (
        <SvgText x={x + 23} y={FLOOR - 32} fontSize={5} fill="#B3261E" textAnchor="middle">
          masa yok
        </SvgText>
      )}
    </G>
  );
}

function SewingStation({ x, w, frame, hasMachine, hasWorker, busy, idx }: { x: number; w: number; frame: number; hasMachine: boolean; hasWorker: boolean; busy: boolean; idx: number }) {
  const cx = x + w / 2;
  const working = busy && hasMachine && hasWorker;
  const needle = working ? (frame % 2 === 0 ? 0 : 2) : 0;
  return (
    <G>
      {hasWorker && <Person x={cx - 8} y={FLOOR} seated frame={frame} busy={working} idx={idx} armReach={5} />}
      {/* Masa */}
      <Rect x={cx - 4} y={FLOOR - 24} width={20} height={2.5} fill="#7E5E46" />
      <Rect x={cx + 13} y={FLOOR - 22} width={2} height={22} fill="#5A4232" />
      {hasMachine ? (
        <G>
          {/* Makine gövdesi */}
          <Path d={`M${cx + 1} ${FLOOR - 24} L${cx + 1} ${FLOOR - 34} L${cx + 13} ${FLOOR - 34} L${cx + 13} ${FLOOR - 30} L${cx + 5} ${FLOOR - 30} L${cx + 5} ${FLOOR - 24} Z`} fill="#2E3440" />
          <Line x1={cx + 3} y1={FLOOR - 30} x2={cx + 3} y2={FLOOR - 26 + needle} stroke="#C0C6CE" strokeWidth={0.8} />
          <Circle cx={cx + 12} cy={FLOOR - 32} r={2} fill={working ? '#C8553D' : '#555'} />
          {/* Dikilen parça */}
          {working && <Rect x={cx - 3 + (frame % 3)} y={FLOOR - 26} width={7} height={1.8} fill="#E6E0D2" />}
        </G>
      ) : (
        <SvgText x={cx + 6} y={FLOOR - 28} fontSize={4.5} fill="#B3261E" textAnchor="middle">
          makine yok
        </SvgText>
      )}
    </G>
  );
}

function IroningStation({ x, frame, busy, workers, seats }: { x: number; frame: number; busy: boolean; workers: number; seats: number }) {
  const iron = busy ? Math.abs((frame % 8) - 4) * 4 : 4;
  return (
    <G>
      {workers > 0 && seats > 0 && <Person x={x + 30} y={FLOOR} frame={frame} busy={busy} idx={5} facing={-1} armReach={iron > 8 ? 7 : 4} />}
      {/* Ütü masası */}
      <Path d={`M${x} ${FLOOR - 26} L${x + 34} ${FLOOR - 26} Q${x + 40} ${FLOOR - 24.5} ${x + 34} ${FLOOR - 23} L${x} ${FLOOR - 23} Z`} fill="#D9D2C2" stroke="#A89E88" strokeWidth={0.5} />
      <Line x1={x + 6} y1={FLOOR - 23} x2={x + 26} y2={FLOOR} stroke="#777" strokeWidth={1.2} />
      <Line x1={x + 26} y1={FLOOR - 23} x2={x + 6} y2={FLOOR} stroke="#777" strokeWidth={1.2} />
      {seats > 0 ? (
        <G>
          <Path d={`M${x + 4 + iron} ${FLOOR - 26} L${x + 14 + iron} ${FLOOR - 26} L${x + 12 + iron} ${FLOOR - 30} L${x + 6 + iron} ${FLOOR - 30} Z`} fill="#3F5F7A" />
          {busy && frame % 3 === 0 && <Path d={`M${x + 9 + iron} ${FLOOR - 31} q -2 -3 0 -6 q 2 -3 0 -6`} stroke="#FFFFFF" strokeWidth={0.9} fill="none" opacity={0.7} />}
        </G>
      ) : (
        <SvgText x={x + 17} y={FLOOR - 30} fontSize={5} fill="#B3261E" textAnchor="middle">
          ütü yok
        </SvgText>
      )}
    </G>
  );
}

/** Aşamalar arası bekleyen iş yığını */
function Pile({ x, amount, hot }: { x: number; amount: number; hot?: boolean }) {
  const n = Math.min(9, Math.ceil(amount / 60));
  if (n === 0) return null;
  return (
    <G>
      {Array.from({ length: n }, (_, i) => (
        <Rect key={i} x={x + (i % 2) * 1.5} y={FLOOR - 4 - i * 4} width={11} height={3.6} rx={1} fill={hot ? '#D98B7A' : '#E6E0D2'} stroke={hot ? '#B3261E' : '#BFB6A2'} strokeWidth={0.5} />
      ))}
      {hot && (
        <G>
          <Circle cx={x + 6} cy={FLOOR - 12 - n * 4} r={4} fill="#B3261E" />
          <SvgText x={x + 6} y={FLOOR - 9.8 - n * 4} fontSize={6} fill="#fff" textAnchor="middle" fontWeight="bold">
            !
          </SvgText>
        </G>
      )}
    </G>
  );
}
