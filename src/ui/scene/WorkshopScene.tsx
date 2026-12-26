import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { MACHINES, MATERIALS, productById, signColor, wallPaint, type GameState, type StageId } from '../../engine';
import { fonts } from '../theme';

/**
 * Yandan görünen atölye sahnesi. Çizim dili: kalın mürekkep kontur, doygun düz
 * renkler, taramayla gölge; yağlı boya turkuaz duvar, karo mozaik zemin.
 *
 * Oyun durumundan beslenir: kumaş topları depodaki kumaşa, koliler mamul stoğa,
 * kasalardaki yığınlar aşamalar arası bekleyen işe göre çizilir. En çok yığılan
 * yer sarı uyarıyla işaretlenir: darboğaz orasıdır.
 *
 * İki katman var: arka duvar 1:1 çizilir, zemindeki her şey (insanlar, makineler)
 * zemin çizgisine göre K kat büyütülür ki küçük ekranda da okunabilsin.
 *
 * Animasyon kare kare (10 fps) ilerler; iOS / Android / web'de aynı çalışır.
 */

const W = 400;
const H = 200;
const F = 168; // zemin çizgisi
const K = 1.3; // zemin katmanının büyütmesi
const INK = '#1B1C24';
const SW = 1.15; // kontur kalınlığı (zemin katmanında K ile büyür)
const PAPER = '#FFF6E0';

const SKIN = ['#F0C29B', '#D9A074', '#F5D2B0', '#C78D62'];
const TOP = ['#E5482D', '#2F6FDB', '#F2A81D', '#8E4FB8', '#1E9E7A', '#E8679A'];
const SCARF = ['#C2255C', '#1F6FB5', '#F4C430', '#3C9D4E', '#F0803C'];
const CONE = ['#FFC21A', '#E5482D', '#FFFFFF', '#2F6FDB', '#1E9E7A', '#E8679A'];
const TROUSERS = '#2B3350';
const WOOD = '#E0A458';
/** Kumaş renkleri; üretim bandı da bunları kullanır */
export const FABRIC: Record<string, string> = {
  penye: '#FFF6E0',
  ucIplik: '#F27D6B',
  poplin: '#9FD3F5',
  denim: '#2F56A6',
  kase: '#B8743A',
};

const CHATTER = ['Çay geldi mi?', 'İplik bitti abla!', 'Radyoyu aç biraz', 'Bu parti bugün çıkar', 'Mesai var mı usta?', 'Etiketler nerede?', 'İğne kırıldı yine', 'Öğlen ne yiyoruz?'];
const CHATTER_BUSY = ['Yetişmiyor abla!', 'Yığıldı burası', 'Bir makine daha lazım'];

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

const LOOP = 960;
function useFrame(active: boolean) {
  const [f, setF] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setF((x) => (x + 1) % LOOP), 100);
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

/** Sabit tohumlu küçük rastgele: çizim her karede aynı kalsın */
function rnd(i: number) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Cetvelle çekilmemiş yatay çizgi */
function wobble(x1: number, x2: number, y: number, seed: number, amp = 0.7, step = 26) {
  let d = `M${x1} ${y}`;
  let i = 0;
  for (let x = x1; x < x2; x += step, i++) {
    const nx = Math.min(x2, x + step);
    d += ` Q${(x + nx) / 2} ${(y + (rnd(seed + i) - 0.5) * amp * 2).toFixed(2)} ${nx} ${(y + (rnd(seed + i + 50) - 0.5) * amp).toFixed(2)}`;
  }
  return d;
}

/** Tarama gölge: eğik kısa çizgiler */
function Hatch({ x, y, w, h, gap = 2.6, op = 0.22 }: { x: number; y: number; w: number; h: number; gap?: number; op?: number }) {
  let d = '';
  for (let i = 0; i < w; i += gap) d += `M${x + i} ${y + h} l${Math.min(h * 0.55, w - i)} ${-h} `;
  return <Path d={d} stroke={INK} strokeWidth={0.5} opacity={op} fill="none" strokeLinecap="round" />;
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
    const col = {} as Record<StageId, string | undefined>;
    for (const l of s.lots)
      for (const st of ['cutting', 'sewing', 'finishing'] as const) {
        q[st] += l.queue[st];
        if (l.queue[st] > 0 && !col[st]) {
          const fid = productById(l.productId).bom.find((b) => FABRIC[b.materialId])?.materialId;
          col[st] = fid ? FABRIC[fid] : undefined;
        }
      }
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
    return { q, col, fabrics, goods, workers, seats, bottleneck };
  }, [s]);

  const vb = closeUp ? { x: 0, y: 50, w: W, h: 148 } : { x: 0, y: 0, w: W, h: H };
  const busy = (st: StageId) => on && d.q[st] > 0;

  const rolls: string[] = [];
  for (const f of d.fabrics) {
    const n = Math.min(6 - rolls.length, Math.max(1, Math.ceil(f.qty / 240)));
    for (let i = 0; i < n; i++) rolls.push(FABRIC[f.id] ?? '#ccc');
  }
  const boxes = Math.min(12, Math.ceil(d.goods / 120));
  const sewTotal = Math.max(d.seats.sewing, d.workers.sewing);
  const sewSlots = Math.min(3, Math.max(sewTotal, 1));
  const slotW = 42;
  const sewX0 = 114 + ((3 - sewSlots) * slotW) / 2;
  const dom = ((s.day - 1) % 30) + 1;
  const lit = lights > 0.5;

  // Laf atan makinacı: 12 saniyede bir, 3,5 saniyeliğine
  const talkTurn = Math.floor(frame / 120);
  const talkSlot = talkTurn % sewSlots;
  const talking = on && frame % 120 >= 30 && frame % 120 < 66 && talkSlot < d.workers.sewing;
  const line = d.bottleneck ? CHATTER_BUSY[(talkTurn + s.day) % CHATTER_BUSY.length] : CHATTER[(talkTurn + s.day * 3) % CHATTER.length];
  const talkX = Math.min(W - 52, (sewX0 + talkSlot * slotW + 12) * K);

  // Çaycı: 48 saniyede bir tepsiyle geçer
  const teaT = (frame % 480) / 150; // 0..1 arası yürüyor
  const teaX = 300 - teaT * 330;

  const clockA = (s.day * 37 + frame / 4) * 0.02;

  // Oyuncunun seçtiği boya ve levha (Profil)
  const paint = wallPaint(s.profile.wall);
  const plate = signColor(s.profile.sign).color;
  const motto = s.profile.motto;

  return (
    <View style={[{ width: '100%', overflow: 'hidden', backgroundColor: '#14151C' }, height ? { height } : { aspectRatio: vb.w / vb.h, maxHeight: 230 }]}>
      <Svg width="100%" height="100%" viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="xMidYMid slice">
        {/* Duvar: üstü badana, altı turkuaz yağlı boya */}
        <Rect x={0} y={0} width={W} height={F} fill="#FFF1CC" />
        <Rect x={0} y={112} width={W} height={F - 112} fill={paint.color} />
        <Rect x={0} y={112} width={W} height={5} fill={paint.trim} />
        <Path d={wobble(0, W, 112, 3, 0.8)} {...ink} strokeWidth={1.4} fill="none" />
        {/* Köşede gölge, sıva çatlağı, rutubet */}
        <Hatch x={0} y={30} w={12} h={82} gap={3} op={0.16} />
        <Hatch x={372} y={117} w={28} h={51} gap={3} op={0.2} />
        <Path d="M268 0 l3 11 l-5 8 l6 12 l-2 7" stroke="#C9B58A" strokeWidth={0.8} fill="none" />
        <Path d="M120 118 q14 6 4 18 q-6 9 6 14" stroke={paint.trim} strokeWidth={1} fill="none" />

        {/* Tavandan giden elektrik borusu, floresanlar ve ışık hüzmesi */}
        <Path d={wobble(0, W, 9, 11, 0.5)} stroke={INK} strokeWidth={2} fill="none" />
        {[86, 214, 336].map((x) => (
          <G key={x}>
            {lit && <Polygon points={`${x - 26},26 ${x + 26},26 ${x + 62},${F} ${x - 62},${F}`} fill="#FFFFFF" opacity={0.13} />}
            <Line x1={x - 20} y1={9} x2={x - 20} y2={19} {...ink} strokeWidth={0.9} />
            <Line x1={x + 20} y1={9} x2={x + 20} y2={19} {...ink} strokeWidth={0.9} />
            <Rect x={x - 30} y={19} width={60} height={5} fill="#E9EDF2" {...ink} />
            <Rect x={x - 27} y={24} width={54} height={3.4} rx={1.7} fill={lit ? '#FFFDE0' : '#8C8E9A'} {...ink} strokeWidth={0.8} />
          </G>
        ))}

        {/* Pencere: karşı apartman, güneş, pervazda saksı */}
        <G>
          <Rect x={14} y={40} width={52} height={44} fill="#8FD3F4" {...ink} strokeWidth={1.6} />
          <Circle cx={54} cy={51} r={6} fill="#FFC21A" />
          <Path d="M14 84 V62 h14 v-8 h13 v30 z" fill="#F4A58A" stroke={INK} strokeWidth={0.7} />
          <Path d="M18 67 h4 v4 h-4 z M18 75 h4 v4 h-4 z M31 59 h4 v4 h-4 z M31 68 h4 v4 h-4 z M31 77 h4 v4 h-4 z" fill="#FFF6E0" stroke={INK} strokeWidth={0.4} />
          <Line x1={40} y1={40} x2={40} y2={84} {...ink} strokeWidth={1.4} />
          <Line x1={14} y1={60} x2={66} y2={60} {...ink} strokeWidth={1.2} />
          <Path d="M45 80 l9 -17 M52 82 l7 -12" stroke="#FFFFFF" strokeWidth={1.1} opacity={0.75} strokeLinecap="round" />
          <Rect x={10} y={84} width={60} height={4} fill="#FFF6E0" {...ink} />
          {/* Sardunya */}
          <Path d="M52 84 l1 -7 h8 l1 7 z" fill="#D9603A" {...ink} strokeWidth={0.8} />
          <Path d="M57 77 q-1 -5 -4 -7 M57 77 q1 -6 4 -8 M57 77 v-8" stroke="#1E9E7A" strokeWidth={1.1} fill="none" strokeLinecap="round" />
          <Circle cx={53} cy={69.5} r={2} fill="#E5482D" />
          <Circle cx={57} cy={67.6} r={2.2} fill="#E8679A" />
          <Circle cx={61} cy={68.6} r={2} fill="#E5482D" />
          {lit && <Polygon points={`14,88 66,88 150,${F} 60,${F}`} fill="#FFE27A" opacity={0.16} />}
        </G>

        {/* Takvim */}
        <G transform="rotate(-2 100 70)">
          <Rect x={90} y={54} width={21} height={27} fill={PAPER} {...ink} />
          <Rect x={90} y={54} width={21} height={7} fill="#E5482D" {...ink} />
          <SvgText x={100.5} y={76.5} fontSize={13} fill={INK} textAnchor="middle" fontFamily={fonts.title}>
            {dom}
          </SvgText>
          <Circle cx={100.5} cy={52.6} r={1.1} fill={INK} />
        </G>

        {/* Tavan vantilatörü: yandan bakınca kanat daralıp genişler */}
        <G>
          <Line x1={150} y1={9} x2={150} y2={34} {...ink} strokeWidth={1.6} />
          {(() => {
            const a = on ? frame * 0.9 : 0.5;
            const w1 = 22 * Math.abs(Math.cos(a)) + 3;
            const w2 = 22 * Math.abs(Math.cos(a + Math.PI / 2)) + 3;
            return (
              <>
                <Ellipse cx={150} cy={36} rx={w2} ry={1.6} fill="#C9B58A" stroke={INK} strokeWidth={0.7} />
                <Ellipse cx={150} cy={36} rx={w1} ry={2.1} fill={WOOD} {...ink} strokeWidth={0.9} />
              </>
            );
          })()}
          <Rect x={145.5} y={32} width={9} height={6} rx={2} fill="#E9EDF2" {...ink} />
        </G>

        {/* Usta işi tabela */}
        <G transform="rotate(1.2 212 72)">
          <Rect x={168} y={60} width={88} height={22} fill={plate} {...ink} strokeWidth={1.4} />
          <SvgText x={212} y={70.5} fontSize={Math.min(7.6, 200 / Math.max(motto.length, 1))} fill={INK} textAnchor="middle" fontFamily={fonts.title}>
            {motto}
          </SvgText>
          <SvgText x={212} y={78} fontSize={5.2} fill="#B8281A" textAnchor="middle" fontFamily={fonts.semi}>
            defolu mal geri döner
          </SvgText>
          <Circle cx={172} cy={63.5} r={0.9} fill={INK} />
          <Circle cx={252} cy={63.5} r={0.9} fill={INK} />
        </G>

        {/* Saat: akrep yelkovan döner */}
        <G>
          <Circle cx={282} cy={66} r={10} fill={PAPER} {...ink} strokeWidth={1.5} />
          <Path d="M282 58 v1.6 M282 72.4 v1.6 M274 66 h1.6 M288.4 66 h1.6" stroke={INK} strokeWidth={0.8} />
          <Line x1={282} y1={66} x2={282 + 4.4 * Math.sin(clockA / 12)} y2={66 - 4.4 * Math.cos(clockA / 12)} {...ink} strokeWidth={1.4} />
          <Line x1={282} y1={66} x2={282 + 6.8 * Math.sin(clockA)} y2={66 - 6.8 * Math.cos(clockA)} stroke="#E5482D" strokeWidth={1} strokeLinecap="round" />
        </G>

        {/* Raf: radyo ve çay kutusu */}
        <G>
          <Path d={wobble(304, 352, 92, 21, 0.4, 16)} {...ink} strokeWidth={2.2} fill="none" />
          <Path d="M309 92 l0 6 M347 92 l0 6" {...ink} />
          <Rect x={312} y={78} width={25} height={14} rx={1.6} fill="#E5482D" {...ink} />
          <Circle cx={319} cy={85} r={3.6} fill={INK} />
          <Circle cx={319} cy={85} r={1.4} fill="#8C8E9A" />
          <Path d="M326 82 h8 M326 85 h8 M326 88 h8" stroke={PAPER} strokeWidth={0.9} />
          <Line x1={334} y1={78} x2={344} y2={62} {...ink} strokeWidth={0.8} />
          {on && (
            <G opacity={0.85}>
              <Path d={`M${346 + (frame % 20) * 0.3} ${72 - (frame % 20) * 0.5} v-6 l4 -1 v6`} stroke={INK} strokeWidth={0.8} fill="none" />
              <Circle cx={345 + (frame % 20) * 0.3} cy={72 - (frame % 20) * 0.5} r={1.3} fill={INK} />
              <Circle cx={349 + (frame % 20) * 0.3} cy={71 - (frame % 20) * 0.5} r={1.3} fill={INK} />
            </G>
          )}
        </G>

        {/* Nazar boncuğu */}
        <G>
          <Line x1={382} y1={44} x2={382} y2={53} {...ink} strokeWidth={0.7} />
          <Circle cx={382} cy={58} r={5} fill="#1F4FC4" {...ink} />
          <Circle cx={382} cy={58} r={3} fill="#FFFFFF" />
          <Circle cx={382} cy={58} r={1.8} fill="#6EC3F0" />
          <Circle cx={382} cy={58} r={0.9} fill={INK} />
        </G>

        {/* Zemin: karo mozaik */}
        <Rect x={0} y={F} width={W} height={H - F} fill="#DDD5C6" />
        {Array.from({ length: 46 }, (_, i) => (
          <Rect key={i} x={rnd(i) * W} y={F + 3 + rnd(i + 99) * (H - F - 6)} width={1.6 + rnd(i + 7) * 2.4} height={1.2 + rnd(i + 13) * 1.2} fill={['#8C4A3A', INK, '#F2A81D', '#FFFFFF', '#6B7A8F'][i % 5]} opacity={0.55} />
        ))}
        {[40, 130, 220, 310, 400].map((x) => (
          <Line key={x} x1={x} y1={F} x2={x - 22} y2={H} stroke="#B3A994" strokeWidth={0.8} />
        ))}
        <Path d={wobble(0, W, F, 31, 0.6)} {...ink} strokeWidth={1.8} fill="none" />

        {/* Koliler: sevkiyata hazır, duvar dibinde */}
        {Array.from({ length: boxes }, (_, i) => {
          const col = i % 3;
          const row = Math.floor(i / 3);
          const x = 343 + col * 19 + (row % 2) * 3;
          const y = F - 15 - row * 15;
          return (
            <G key={i}>
              <Rect x={x} y={y} width={18} height={15} fill={i % 4 === 1 ? '#C98A45' : '#DDA35C'} {...ink} />
              <Rect x={x + 7} y={y} width={4} height={6} fill="#F6DFA8" stroke={INK} strokeWidth={0.5} />
              {i % 3 === 0 && <Rect x={x + 2.5} y={y + 8} width={7} height={4} fill={PAPER} stroke={INK} strokeWidth={0.5} />}
              {i % 3 === 2 && <Path d={`M${x + 11} ${y + 12} v-4 l-1.6 1.6 M${x + 11} ${y + 8} l1.6 1.6`} stroke="#B8281A" strokeWidth={0.9} fill="none" />}
            </G>
          );
        })}

        {/* Zemin katmanı: K kat büyütülür */}
        <G transform={`translate(0 ${F * (1 - K)}) scale(${K})`}>
          {/* Kumaş topları: duvara yaslı */}
          {rolls.map((c, i) => {
            const x = 3 + i * 5.4;
            const h = 60 - (i % 3) * 6;
            return (
              <G key={i} transform={`rotate(${-5 + (i % 2) * 2} ${x + 4} ${F})`}>
                <Rect x={x} y={F - h} width={8.6} height={h} rx={3.4} fill={c} {...ink} />
                <Path d={`M${x + 1.6} ${F - h + 2.2} a2.7 1.3 0 0 0 5.4 0`} {...ink} strokeWidth={0.6} fill="none" />
                <Path d={`M${x + 6.6} ${F - h + 8} V${F - 4}`} stroke={INK} strokeWidth={0.45} opacity={0.3} />
              </G>
            );
          })}
          {rolls.length === 0 && (
            <SvgText x={17} y={F - 34} fontSize={5} fill={PAPER} textAnchor="middle" fontFamily={fonts.semi}>
              kumaş bitti
            </SvgText>
          )}

          <CuttingStation x={36} frame={frame} busy={busy('cutting')} staffed={d.workers.cutting > 0} equipped={d.seats.cutting > 0} color={d.col.cutting} />

          {/* Çay: tabure üstünde tepsi, ince belli bardak */}
          <G>
            <Path d={`M85 ${F} l1.5 -11 h8 l1.5 11`} fill="none" {...ink} />
            <Rect x={83.5} y={F - 13} width={14} height={2.4} fill="#C9CED6" {...ink} strokeWidth={0.8} />
            <Path d={`M88.5 ${F - 13} l0.5 -3 l-0.4 -2.6 h4 l-0.4 2.6 l0.5 3 z`} fill="#C2331A" {...ink} strokeWidth={0.6} />
            <Ellipse cx={90.6} cy={F - 13} rx={3.4} ry={0.8} fill="#FFFFFF" stroke="#E5482D" strokeWidth={0.5} />
            {on && <Path d={`M90.6 ${F - 21 - (frame % 8) * 0.5} q ${Math.sin(frame * 0.8) * 2} -2.5 0 -5`} stroke={INK} strokeWidth={0.5} fill="none" opacity={0.5 - (frame % 8) * 0.05} />}
          </G>

          <Pile x={100} amount={d.q.sewing} hot={d.bottleneck === 'sewing'} color={d.col.sewing} />

          {Array.from({ length: sewSlots }, (_, i) => (
            <SewingStation
              key={i}
              x={sewX0 + i * slotW}
              frame={frame + i * 7}
              hasMachine={i < d.seats.sewing}
              hasWorker={i < d.workers.sewing}
              busy={busy('sewing')}
              idx={i}
              color={d.col.sewing}
              talking={talking && talkSlot === i}
            />
          ))}
          {sewTotal > 3 && (
            <G transform={`rotate(-3 220 ${F + 14})`}>
              <Rect x={190} y={F + 8} width={58} height={10} fill="#FFC21A" {...ink} strokeWidth={0.8} />
              <SvgText x={219} y={F + 15.4} fontSize={6.2} fill={INK} textAnchor="middle" fontFamily={fonts.semi}>
                +{sewTotal - 3} makine daha
              </SvgText>
            </G>
          )}
          <Pile x={243} amount={d.q.finishing} hot={d.bottleneck === 'finishing'} color={d.col.finishing} />

          <IroningStation x={258} frame={frame} busy={busy('finishing')} staffed={d.workers.finishing > 0} equipped={d.seats.finishing > 0} color={d.col.finishing} />

          <Cat x={12} frame={frame} awake={on} />

          {on && teaT < 1 && <TeaMan x={teaX} frame={frame} />}

          {/* Yerde kırpıntılar */}
          <Path d="M52 176 l4 1 M68 181 l3 -2 M118 174 l2 2 M150 183 l4 0 M176 177 l3 1 M236 181 l-3 1 M262 175 l3 -1" stroke={PAPER} strokeWidth={1.5} strokeLinecap="round" />
          <Path d="M60 178 l3 1 M140 177 l2 -1 M206 181 l3 1" stroke="#E5482D" strokeWidth={1.3} strokeLinecap="round" />
          <Path d="M96 182 l3 -1 M228 176 l2 1" stroke="#2F6FDB" strokeWidth={1.3} strokeLinecap="round" />
        </G>

        {talking && <Bubble x={talkX} y={F - 62 * K} text={line} />}

        {halted && (
          <G transform={`rotate(-2 200 122)`}>
            <Rect x={98} y={110} width={204} height={24} fill="#FFC21A" {...ink} strokeWidth={1.6} />
            <SvgText x={200} y={126} fontSize={11} fill={INK} textAnchor="middle" fontFamily={fonts.title}>
              ELEKTRİK YOK. HERKES ÇAY OCAĞINDA.
            </SvgText>
          </G>
        )}

        {/* Işık: floresan kapalıyken karanlık */}
        {lights < 1 && <Rect x={0} y={0} width={W} height={H} fill="#0B0C14" opacity={0.92 * (1 - lights)} />}
      </Svg>
    </View>
  );
}

// ---------------------------------------------------------------------------

function Bubble({ x, y, text }: { x: number; y: number; text: string }) {
  const w = text.length * 4.1 + 12;
  const bx = Math.max(4, x - 10);
  return (
    <G>
      <Path d={`M${bx} ${y - 15} h${w} v14 h${-(w - 16)} l-6 6 l1 -6 h-11 z`} fill="#FFFFFF" {...ink} strokeWidth={1.3} />
      <SvgText x={bx + w / 2} y={y - 5.2} fontSize={8} fill={INK} textAnchor="middle" fontFamily={fonts.semi}>
        {text}
      </SvgText>
    </G>
  );
}

type Look = 'scarf' | 'bun' | 'man' | 'cap';

function Head({ x, y, idx, facing, look, frame = 0, open = false }: { x: number; y: number; idx: number; facing: 1 | -1; look: Look; frame?: number; open?: boolean }) {
  const skin = SKIN[idx % SKIN.length];
  const f = facing;
  const blink = (frame + idx * 17) % 43 < 2;
  return (
    <G>
      {look === 'bun' && <Circle cx={x - f * 5} cy={y - 3.6} r={2.6} fill="#3A2A22" {...ink} strokeWidth={0.8} />}
      <Circle cx={x} cy={y} r={5.2} fill={skin} {...ink} />
      {look === 'scarf' && (
        // Başörtüsü: yüzü çevreler, arkadan omuza iner
        <Path
          d={`M${x + f * 2.4} ${y - 5.1} C${x - f * 5} ${y - 7.8} ${x - f * 7.8} ${y - 1} ${x - f * 5.8} ${y + 6.8} L${x - f * 0.5} ${y + 5.8} C${x - f * 1.8} ${y + 2} ${x - f * 1} ${y - 2} ${x + f * 2.4} ${y - 5.1} Z`}
          fill={SCARF[idx % SCARF.length]}
          {...ink}
        />
      )}
      {(look === 'man' || look === 'bun') && (
        <Path
          d={`M${x + f * 3.9} ${y - 3.6} C${x} ${y - 8.4} ${x - f * 6.8} ${y - 5} ${x - f * 5} ${y + 1.4} C${x - f * 3} ${y - 1.5} ${x} ${y - 2.6} ${x + f * 3.9} ${y - 3.6} Z`}
          fill={look === 'bun' ? '#3A2A22' : idx % 2 ? '#22201F' : '#5A4632'}
          {...ink}
          strokeWidth={0.8}
        />
      )}
      {look === 'cap' && (
        <G>
          <Path d={`M${x - f * 5.2} ${y - 1.6} C${x - f * 5.6} ${y - 7.6} ${x + f * 3.4} ${y - 8} ${x + f * 4.4} ${y - 2.6} Z`} fill="#6B7A8F" {...ink} strokeWidth={0.9} />
          <Path d={`M${x + f * 3.6} ${y - 2.8} l${f * 4.2} 0.9`} {...ink} strokeWidth={1.5} />
        </G>
      )}
      {(look === 'cap' || (look === 'man' && idx % 2 === 1)) && <Path d={`M${x + f * 1.4} ${y + 1.9} q${f * 1.8} -1 ${f * 3.4} 0.5`} stroke="#22201F" strokeWidth={1.3} fill="none" strokeLinecap="round" />}
      {/* Göz, yanak, ağız */}
      {blink ? <Path d={`M${x + f * 1.9} ${y - 0.5} h${f * 1.4}`} stroke={INK} strokeWidth={0.6} /> : <Circle cx={x + f * 2.6} cy={y - 0.6} r={0.7} fill={INK} />}
      <Circle cx={x + f * 1.2} cy={y + 1.3} r={1.1} fill="#F08A7A" opacity={0.55} />
      {open ? <Ellipse cx={x + f * 3} cy={y + 2.8} rx={0.9} ry={1.1} fill="#7A2318" /> : <Path d={`M${x + f * 2.2} ${y + 2.8} q${f * 0.9} 0.7 ${f * 1.8} 0`} stroke={INK} strokeWidth={0.5} fill="none" strokeLinecap="round" />}
    </G>
  );
}

const SEW_LOOKS: Look[] = ['scarf', 'bun', 'scarf'];

/** Makine başında oturan makinacı (sağa bakar) */
function SeatedWorker({ x, frame, busy, idx, talking }: { x: number; frame: number; busy: boolean; idx: number; talking: boolean }) {
  const top = TOP[(idx * 5 + 1) % TOP.length];
  const lean = busy ? 0.5 + Math.sin(frame * 0.5) * 0.6 : -1.2;
  const hand = busy ? 0.8 + Math.sin(frame * 1.3) * 1 : -2;
  const sh: [number, number] = [x + 5 + lean, F - 35];
  return (
    <G>
      {/* Tabure */}
      <Path d={`M${x - 4} ${F} l1 -13 M${x + 4} ${F} l-1 -13`} fill="none" {...ink} />
      <Rect x={x - 6.5} y={F - 16} width={13} height={3} rx={1.2} fill="#E5482D" {...ink} strokeWidth={0.9} />
      {/* Bacak: pedalda */}
      <Limb pts={[[x, F - 18.5], [x + 11, F - 17.5], [x + 12, F - 3.5]]} color={idx % 2 ? '#6A4C93' : TROUSERS} w={4.4} />
      <Path d={`M${x + 10} ${F - 1.6} h6.5`} stroke={INK} strokeWidth={2.8} strokeLinecap="round" />
      {/* Gövde */}
      <Limb pts={[[x, F - 19.5], sh]} color={top} w={8.8} />
      {/* Kol */}
      <Limb pts={[sh, [x + 9 + lean, F - 27.5], [x + 16.5 + hand, F - 26.2]]} color={top} w={3.6} />
      <Circle cx={x + 17.5 + hand} cy={F - 26.2} r={1.8} fill={SKIN[idx % SKIN.length]} {...ink} strokeWidth={0.7} />
      <Head x={x + 8 + lean * 1.3} y={F - 43 + (busy ? 0 : -0.6)} idx={idx} facing={1} look={SEW_LOOKS[idx % 3]} frame={frame} open={talking && frame % 4 < 2} />
    </G>
  );
}

function SewingStation({ x, frame, hasMachine, hasWorker, busy, idx, color, talking }: { x: number; frame: number; hasMachine: boolean; hasWorker: boolean; busy: boolean; idx: number; color?: string; talking: boolean }) {
  const working = busy && hasMachine && hasWorker;
  const needle = working && frame % 2 === 1 ? 1.8 : 0;
  const tx = x + 16; // masa başlangıcı
  const cloth = color ?? PAPER;
  return (
    <G>
      <Ellipse cx={x + 20} cy={F + 1.5} rx={22} ry={2.2} fill={INK} opacity={0.14} />
      {hasWorker && <SeatedWorker x={x + 2} frame={frame} busy={working} idx={idx} talking={talking} />}
      {/* Masa: sunta tabla, demir ayak, pedal */}
      <Path d={`M${tx + 3} ${F - 22} V${F - 1} M${tx + 21} ${F - 22} V${F - 1} M${tx + 1} ${F - 1} h6 M${tx + 18} ${F - 1} h6 M${tx + 3} ${F - 8} h18`} fill="none" {...ink} strokeWidth={1.4} />
      <Rect x={tx} y={F - 24.8} width={25} height={3.1} fill={WOOD} {...ink} />
      {hasMachine ? (
        <G>
          {/* Dikilen parça: tabladan sarkar */}
          {working && (
            <G>
              <Path d={`M${tx - 1} ${F - 24.8} q4 -${1.4 + Math.sin(frame) * 0.5} 9 0 l3 0 v1 h-12 z`} fill={cloth} {...ink} strokeWidth={0.7} />
              <Path d={`M${tx + 12} ${F - 24.6} q6 1 9 ${5 + Math.sin(frame * 0.4)} `} stroke={INK} strokeWidth={3.6} fill="none" strokeLinecap="round" />
              <Path d={`M${tx + 12} ${F - 24.6} q6 1 9 ${5 + Math.sin(frame * 0.4)} `} stroke={cloth} strokeWidth={2.2} fill="none" strokeLinecap="round" />
            </G>
          )}
          {/* Makine kafası: gövde, kol, iğne mili, volan */}
          <Path
            d={`M${tx + 6} ${F - 24.8} V${F - 27} H${tx + 16} V${F - 37} H${tx + 6.5} Q${tx + 4.5} ${F - 37} ${tx + 4.5} ${F - 35} V${F - 31.5} H${tx + 8.5} V${F - 33.2} H${tx + 16} M${tx + 16} ${F - 37} H${tx + 21} V${F - 24.8} Z`}
            fill="#FDFBF4"
            {...ink}
          />
          <Rect x={tx + 9.5} y={F - 36} width={5} height={1.8} fill={['#E5482D', '#2F6FDB', '#1E9E7A'][idx % 3]} />
          <Line x1={tx + 6.4} y1={F - 31.5} x2={tx + 6.4} y2={F - 27 + needle} {...ink} strokeWidth={0.7} />
          <Circle cx={tx + 22.2} cy={F - 33} r={3.2} fill="#2B3350" {...ink} strokeWidth={0.8} />
          <Line x1={tx + 22.2} y1={F - 33} x2={tx + 22.2 + 2.4 * Math.cos(working ? frame * 1.7 : 0.4)} y2={F - 33 + 2.4 * Math.sin(working ? frame * 1.7 : 0.4)} stroke="#FFC21A" strokeWidth={0.9} />
          {/* İplik çardağı ve koni */}
          <Line x1={tx + 18.5} y1={F - 37} x2={tx + 18.5} y2={F - 54} {...ink} strokeWidth={0.8} />
          <Path d={`M${tx + 14.5} ${F - 49} h8`} {...ink} strokeWidth={0.8} />
          <Path d={`M${tx + 13.4} ${F - 49} l1.8 -7.4 h1 l1.8 7.4 z`} fill={CONE[idx % CONE.length]} {...ink} strokeWidth={0.7} />
          <Path d={`M${tx + 19.4} ${F - 49} l1.6 -6.4 h0.8 l1.6 6.4 z`} fill={CONE[(idx + 3) % CONE.length]} {...ink} strokeWidth={0.7} />
          <Path d={`M${tx + 15.6} ${F - 56.4} Q${tx + 12} ${F - 58} ${tx + 11} ${F - 37}`} stroke={CONE[idx % CONE.length]} strokeWidth={0.6} fill="none" />
        </G>
      ) : (
        <G transform={`rotate(-6 ${tx + 12} ${F - 30})`}>
          <Rect x={tx + 1} y={F - 35} width={23} height={8} fill={PAPER} {...ink} strokeWidth={0.7} />
          <SvgText x={tx + 12.5} y={F - 29.2} fontSize={5} fill="#C2331A" textAnchor="middle" fontFamily={fonts.semi}>
            makine yok
          </SvgText>
        </G>
      )}
    </G>
  );
}

/** Ayakta çalışan: kesimci ve ütücü */
function StandingWorker({ x, idx, facing, handX, handY, busy, frame, look, apron }: { x: number; idx: number; facing: 1 | -1; handX: number; handY: number; busy: boolean; frame: number; look: Look; apron: string }) {
  const top = TOP[(idx * 5 + 1) % TOP.length];
  const sway = busy ? 0.3 + Math.sin(frame * 0.45) * 0.5 : 0;
  const sh: [number, number] = [x + facing * (1.5 + sway), F - 44];
  return (
    <G>
      <Limb pts={[[x - 1.6, F - 25], [x - 2, F - 2.5]]} color={TROUSERS} w={4.2} />
      <Limb pts={[[x + 2, F - 25], [x + 2.4, F - 2.5]]} color={TROUSERS} w={4.2} />
      <Path d={`M${x - 4} ${F - 1.4} h4 M${x + 0.5} ${F - 1.4} h4.5`} stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
      <Limb pts={[[x, F - 26], sh]} color={top} w={9.4} />
      {/* Önlük */}
      <Path d={`M${x - 3} ${F - 37} L${x + 3.6} ${F - 37} L${x + 4.4} ${F - 20} L${x - 4.4} ${F - 20} Z`} fill={apron} {...ink} strokeWidth={0.8} />
      <Path d={`M${x - 1.6} ${F - 29} h3.4 v3.4 h-3.4 z`} fill="none" stroke={INK} strokeWidth={0.5} />
      <Limb pts={[sh, [x + facing * 6, F - 36], [handX, handY]]} color={top} w={3.6} />
      <Circle cx={handX} cy={handY} r={1.8} fill={SKIN[idx % SKIN.length]} {...ink} strokeWidth={0.7} />
      <Head x={x + facing * (2.5 + sway)} y={F - 52} idx={idx} facing={facing} look={look} frame={frame} />
    </G>
  );
}

function CuttingStation({ x, frame, busy, staffed, equipped, color }: { x: number; frame: number; busy: boolean; staffed: boolean; equipped: boolean; color?: string }) {
  const k = busy ? 10 + Math.sin(frame * 0.35) * 10 : 6; // bıçağın masadaki yeri
  const kx = x + 10 + k;
  const cloth = color ?? PAPER;
  return (
    <G>
      <Ellipse cx={x + 23} cy={F + 1.5} rx={26} ry={2.4} fill={INK} opacity={0.14} />
      {staffed && equipped && <StandingWorker x={x + 2} idx={4} facing={1} handX={kx - 1} handY={F - 40} busy={busy} frame={frame} look="cap" apron="#F4E3B8" />}
      {/* Kesim masası */}
      <Path d={`M${x + 6} ${F - 26} V${F} M${x + 40} ${F - 26} V${F} M${x + 6} ${F - 10} H${x + 40}`} fill="none" {...ink} strokeWidth={1.5} />
      <Rect x={x + 2} y={F - 29.4} width={43} height={3.6} fill={WOOD} {...ink} />
      <Hatch x={x + 7} y={F - 25.6} w={32} h={6} op={0.28} />
      {/* Pastal: kat kat serilmiş kumaş */}
      {busy && (
        <G>
          <Rect x={x + 5} y={F - 35} width={37} height={5.6} fill={cloth} {...ink} strokeWidth={0.9} />
          <Path d={`M${x + 5} ${F - 33.2} h37 M${x + 5} ${F - 31.4} h37`} stroke={INK} strokeWidth={0.4} opacity={0.45} />
          {/* Tebeşir kalıp izleri */}
          <Path d={`M${x + 11} ${F - 35} q3 -1.2 6 0 M${x + 25} ${F - 35} q4 -1.6 8 0`} stroke="#2F6FDB" strokeWidth={0.6} fill="none" />
        </G>
      )}
      {equipped ? (
        <G>
          {/* Dik bıçak (motorlu kesim) */}
          <Rect x={kx - 1.4} y={F - 47} width={6} height={7.5} rx={1.2} fill="#E5482D" {...ink} strokeWidth={0.9} />
          <Rect x={kx + 0.7} y={F - 39.5} width={1.7} height={10.5} fill="#E9EDF2" {...ink} strokeWidth={0.5} />
          <Rect x={kx - 2.4} y={F - 30.6} width={8} height={1.5} fill="#8C8E9A" {...ink} strokeWidth={0.5} />
          <Path d={`M${kx + 1.5} ${F - 47} q2 -10 -14 -16`} stroke={INK} strokeWidth={0.6} fill="none" />
          {busy && frame % 3 === 0 && <Path d={`M${kx + 5} ${F - 36} l2.4 -1.6 M${kx + 5.4} ${F - 33.6} l2.8 0.4`} stroke={INK} strokeWidth={0.5} opacity={0.6} />}
        </G>
      ) : (
        <SvgText x={x + 23} y={F - 34} fontSize={5} fill="#C2331A" textAnchor="middle" fontFamily={fonts.semi}>
          kesim masası yok
        </SvgText>
      )}
      {/* Masa altı kırpıntı çuvalı */}
      <Path d={`M${x + 22} ${F} q-2 -9 3 -10 q6 -1 9 1 q4 2 2 9 z`} fill="#9FD3F5" {...ink} strokeWidth={0.9} />
      <Path d={`M${x + 26} ${F - 10} l2 -2.4 M${x + 30} ${F - 10.2} l-0.6 -3 M${x + 33} ${F - 9.4} l2.2 -1.6`} stroke="#E5482D" strokeWidth={1.1} strokeLinecap="round" />
    </G>
  );
}

function IroningStation({ x, frame, busy, staffed, equipped, color }: { x: number; frame: number; busy: boolean; staffed: boolean; equipped: boolean; color?: string }) {
  const k = busy ? 8 + Math.sin(frame * 0.4) * 8 : 5;
  const ix = x + 4 + k;
  const cloth = color ?? PAPER;
  const puff = frame % 10;
  return (
    <G>
      <Ellipse cx={x + 22} cy={F + 1.5} rx={26} ry={2.4} fill={INK} opacity={0.14} />
      {staffed && equipped && <StandingWorker x={x + 42} idx={2} facing={-1} handX={ix + 6} handY={F - 33.6} busy={busy} frame={frame} look="man" apron="#CDEDEA" />}
      {/* Ütü paskalası */}
      <Path d={`M${x + 8} ${F - 26} L${x + 26} ${F} M${x + 28} ${F - 26} L${x + 8} ${F}`} fill="none" {...ink} strokeWidth={1.3} />
      <Path d={`M${x - 2} ${F - 26} Q${x - 3} ${F - 30} ${x + 3} ${F - 30} H${x + 36} V${F - 26} Z`} fill="#F4E3B8" {...ink} />
      {busy && <Path d={`M${x + 1} ${F - 30.4} q6 -2 14 -0.4 q8 1.4 19 0 v1.6 h-33 z`} fill={cloth} {...ink} strokeWidth={0.7} />}
      {equipped ? (
        <G>
          <Path d={`M${ix - 2} ${F - 31} Q${ix - 1} ${F - 36} ${ix + 5} ${F - 36} H${ix + 11} V${F - 31} Z`} fill="#2F6FDB" {...ink} strokeWidth={0.9} />
          <Path d={`M${ix + 3} ${F - 36} q3 -4 7 0`} fill="none" {...ink} strokeWidth={1.3} />
          {/* Tavandan gelen buhar hortumu */}
          <Path d={`M${ix + 11} ${F - 35} Q${x + 30} ${F - 62} ${x + 20} ${F - 100}`} stroke={INK} strokeWidth={0.7} fill="none" />
          {/* Buhar bulutu: büyüyerek yükselir */}
          {busy && (
            <G opacity={0.9 - puff * 0.08}>
              <Circle cx={ix - 4 - puff * 0.3} cy={F - 34 - puff * 1.1} r={1.6 + puff * 0.28} fill="#FFFFFF" stroke={INK} strokeWidth={0.4} />
              <Circle cx={ix - 1.4 - puff * 0.2} cy={F - 36 - puff * 1.3} r={1.2 + puff * 0.24} fill="#FFFFFF" stroke={INK} strokeWidth={0.4} />
            </G>
          )}
        </G>
      ) : (
        <SvgText x={x + 17} y={F - 34} fontSize={5} fill="#C2331A" textAnchor="middle" fontFamily={fonts.semi}>
          ütü yok
        </SvgText>
      )}
    </G>
  );
}

/** Aşamalar arası bekleyen iş: kasada istif */
function Pile({ x, amount, hot, color }: { x: number; amount: number; hot?: boolean; color?: string }) {
  const n = Math.min(8, Math.ceil(amount / 70));
  if (n === 0) return null;
  const top = F - 6 - n * 3.4;
  const c = color ?? PAPER;
  return (
    <G>
      {Array.from({ length: n }, (_, i) => (
        <Path key={i} d={`M${x + (i % 2)} ${F - 6 - i * 3.4} q5.5 ${i % 2 ? -1 : 1} 11 0 v-3 q-5.5 ${i % 2 ? 1 : -1} -11 0 z`} fill={c} {...ink} strokeWidth={0.7} />
      ))}
      {/* Plastik kasa */}
      <Path d={`M${x - 2} ${F - 7} l1.2 7 h12.6 l1.2 -7 z`} fill="#E5482D" {...ink} strokeWidth={0.9} />
      <Path d={`M${x + 1.5} ${F - 4.6} h8.6 M${x + 2} ${F - 2.4} h7.6`} stroke={INK} strokeWidth={0.5} opacity={0.5} />
      {hot && (
        <G>
          <Path d={`M${x + 6} ${top - 14} l7 12 h-14 z`} fill="#FFC21A" {...ink} strokeWidth={1} />
          <Line x1={x + 6} y1={top - 9.6} x2={x + 6} y2={top - 5.8} {...ink} strokeWidth={1.2} />
          <Circle cx={x + 6} cy={top - 4} r={0.7} fill={INK} />
        </G>
      )}
    </G>
  );
}

/** Atölye kedisi: top kumaşların dibinde uyur, arada kuyruğunu oynatır */
function Cat({ x, frame, awake }: { x: number; frame: number; awake: boolean }) {
  const y = F + 9;
  const flick = awake && frame % 70 < 14 ? Math.sin(frame * 0.9) * 2.4 : 0;
  const breathe = awake ? Math.sin(frame * 0.25) * 0.35 : 0;
  return (
    <G>
      <Ellipse cx={x + 6} cy={y + 0.6} rx={11} ry={1.4} fill={INK} opacity={0.14} />
      <Path d={`M${x + 12} ${y - 1.4} q7 ${1 + flick * 0.3} 7.5 ${-4 + flick}`} stroke={INK} strokeWidth={3.2} fill="none" strokeLinecap="round" />
      <Path d={`M${x + 12} ${y - 1.4} q7 ${1 + flick * 0.3} 7.5 ${-4 + flick}`} stroke="#F2A81D" strokeWidth={1.9} fill="none" strokeLinecap="round" />
      <Path d={`M${x - 2} ${y} q-1 ${-7 - breathe} 7 ${-7.4 - breathe} q9 -0.4 9 7.4 z`} fill="#F2A81D" {...ink} strokeWidth={0.9} />
      <Path d={`M${x + 5} ${y - 7} l0.6 3 M${x + 8.6} ${y - 6.6} l0.4 3 M${x + 11.4} ${y - 5} l-0.2 2.4`} stroke="#C9741A" strokeWidth={0.9} strokeLinecap="round" />
      <Circle cx={x - 0.4} cy={y - 3.4} r={3.5} fill="#F2A81D" {...ink} strokeWidth={0.9} />
      <Path d={`M${x - 3.6} ${y - 5} l-0.2 -3.2 l2.4 1.6 M${x + 0.6} ${y - 6.6} l1.6 -2.6 l1 3`} fill="#F2A81D" {...ink} strokeWidth={0.8} />
      <Path d={`M${x - 2.4} ${y - 3.2} q0.8 0.8 1.6 0 M${x + 0.2} ${y - 3.2} q0.8 0.8 1.6 0`} stroke={INK} strokeWidth={0.5} fill="none" strokeLinecap="round" />
    </G>
  );
}

/** Çaycı: askılı tepsiyle sağdan sola geçer */
function TeaMan({ x, frame }: { x: number; frame: number }) {
  const sw = Math.sin(frame * 0.9);
  const y0 = F + 12; // öndeki koridordan yürür
  const bob = Math.abs(sw) * 0.8;
  const sh: [number, number] = [x - 1.5, y0 - 44 - bob];
  return (
    <G>
      <Ellipse cx={x} cy={y0 + 0.5} rx={8} ry={1.5} fill={INK} opacity={0.16} />
      <Limb pts={[[x - 0.5, y0 - 25 - bob], [x - 0.5 + sw * 5, y0 - 2.5]]} color="#4A3B32" w={4.2} />
      <Limb pts={[[x + 0.5, y0 - 25 - bob], [x + 0.5 - sw * 5, y0 - 2.5]]} color="#4A3B32" w={4.2} />
      <Limb pts={[[x, y0 - 26 - bob], sh]} color="#FDFBF4" w={9.4} />
      {/* Yelek */}
      <Path d={`M${x + 1.6} ${y0 - 45 - bob} L${x + 4} ${y0 - 27 - bob} L${x - 0.4} ${y0 - 27 - bob} L${x - 0.8} ${y0 - 40 - bob} Z`} fill="#2B3350" {...ink} strokeWidth={0.7} />
      <Limb pts={[sh, [x - 5, y0 - 36 - bob], [x - 9, y0 - 40 - bob]]} color="#FDFBF4" w={3.4} />
      {/* Askılı tepsi */}
      <Path d={`M${x - 9.5} ${y0 - 41 - bob} l-4.5 11 M${x - 9.5} ${y0 - 41 - bob} l0 11 M${x - 9.5} ${y0 - 41 - bob} l4.5 11`} stroke={INK} strokeWidth={0.6} fill="none" />
      <Ellipse cx={x - 9.5} cy={y0 - 29.6 - bob} rx={6.4} ry={1.5} fill="#C9CED6" {...ink} strokeWidth={0.8} />
      {[-13, -9.5, -6].map((dx) => (
        <Path key={dx} d={`M${x + dx - 1.2} ${y0 - 30.4 - bob} l0.3 -2 l-0.3 -1.6 h2.4 l-0.3 1.6 l0.3 2 z`} fill="#C2331A" stroke={INK} strokeWidth={0.45} />
      ))}
      <Circle cx={x - 9.5} cy={y0 - 41 - bob} r={1.7} fill={SKIN[1]} {...ink} strokeWidth={0.7} />
      <Head x={x - 2.4} y={y0 - 52 - bob} idx={3} facing={-1} look="man" frame={frame} />
    </G>
  );
}
