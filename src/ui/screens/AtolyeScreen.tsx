import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import {
  FACILITY_LEVELS,
  INVESTMENTS,
  MACHINES,
  OUTSOURCE_MIN_LEVEL,
  formatTLShort,
  lotMaterialCost,
  outsourceDays,
  outsourceUnitCost,
  seasonFactor,
  upgradeRequirements,
  STAGES,
  STAGE_NAMES,
  dailyOverhead,
  defectRate,
  estimatedDailyOutput,
  facilityByLevel,
  formatTL,
  productById,
  PRODUCTS,
  stageCapacity,
  type Lot,
} from '../../engine';
import { Bar, Button, Card, Muted, Pill, Row, Segments, Stat, styles } from '../components';
import { useGame, useGameState } from '../GameContext';
import { useNav, type AtolyeSection } from '../nav';
import { ProductionLine } from '../scene/ProductionLine';
import { WorkshopScene } from '../scene/WorkshopScene';
import { DepoScreen } from './DepoScreen';
import { EkipScreen } from './EkipScreen';
import { colors, fonts, space } from '../theme';

const SECTIONS: { id: AtolyeSection; label: string }[] = [
  { id: 'uretim', label: 'Üretim' },
  { id: 'ekip', label: 'Ekip' },
  { id: 'depo', label: 'Depo' },
  { id: 'yatirim', label: 'Büyüme' },
];

/** Atölye sekmesi: üretim, ekip, depo ve büyüme tek çatı altında */
export function AtolyeScreen() {
  const { atolye, setAtolye } = useNav();
  return (
    <View style={{ flex: 1 }}>
      <Segments items={SECTIONS} value={atolye} onChange={setAtolye} />
      <View style={{ flex: 1 }}>{atolye === 'uretim' ? <Uretim /> : atolye === 'ekip' ? <EkipScreen /> : atolye === 'depo' ? <DepoScreen /> : <Buyume />}</View>
    </View>
  );
}

function Uretim() {
  const s = useGameState();
  const { dispatch } = useGame();
  const cap = stageCapacity(s);
  const facility = facilityByLevel(s.facilityLevel);
  const maxCap = Math.max(...STAGES.map((st) => cap[st]), 1);
  const available = PRODUCTS.filter((p) => p.minLevel <= s.facilityLevel);

  return (
    <ScrollView showsVerticalScrollIndicator={false}>
      <WorkshopScene state={s} closeUp />
      <View style={{ padding: space(4) }}>
      <Card icon="building" title={facility.name} right={<Pill text={`Seviye ${s.facilityLevel}`} tone="accent" />} info={`${facility.description} Fazla mesai kapasiteyi %25 artırır; mesai ücreti günlük gidere biner, moral düşer, defo artar. Sıkışık işte aç, iş bitince kapat.`}>
        <Row>
          <Stat label="Çalışan" value={`${s.workers.length}/${facility.maxWorkers}`} />
          <Stat label="Makine" value={`${s.machines.length}/${facility.maxMachines}`} />
          <Stat label="Defo oranı" value={`%${(defectRate(s) * 100).toFixed(1)}`} tone={defectRate(s) > 0.06 ? 'warn' : undefined} />
        </Row>
        <Row style={{ justifyContent: 'space-between', marginTop: space(3) }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.h}>Fazla mesai {s.overtime ? 'açık' : 'kapalı'}</Text>
            <Muted>Günlük gider {formatTL(dailyOverhead(s))}</Muted>
          </View>
          <Button small kind={s.overtime ? 'bad' : 'ghost'} label={s.overtime ? 'Mesaiyi bitir' : 'Mesaiye bırak'} onPress={() => dispatch({ type: 'setOvertime', on: !s.overtime })} />
        </Row>
      </Card>

      <Card icon="machine" title="Üretim hattı" info="Kumaş kesilir, dikilir, ütülenir, paketlenir ve depoya iner. Bandın durduğu yer işin tıkandığı yerdir. Çubuklar her aşamanın günlük kapasitesini gösterir.">
        <ProductionLine state={s} />
        <View style={{ height: space(3) }} />
        {STAGES.map((st) => {
          const wip = s.lots.reduce((a, l) => a + l.queue[st], 0);
          const workers = s.workers.filter((w) => w.role === st).length;
          const seats = s.machines
            .filter((m) => MACHINES.find((d) => d.id === m.defId)?.stage === st)
            .reduce((a, m) => a + (MACHINES.find((d) => d.id === m.defId)?.seats ?? 0), 0);
          return (
            <View key={st} style={{ marginBottom: space(3) }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={styles.h}>{STAGE_NAMES[st]}</Text>
                <Muted>
                  {workers} kişi · {seats} istasyon · bekleyen {wip}
                </Muted>
              </Row>
              <Row style={{ marginTop: 4 }}>
                <Bar value={cap[st] / maxCap} color={colors.stage[st]} height={10} />
                <Text style={[styles.muted, { width: 70, textAlign: 'right' }]}>{Math.round(cap[st])} dk</Text>
              </Row>
              {workers > seats && <Text style={{ color: colors.warn, fontSize: 13, fontFamily: fonts.medium }}>{workers - seats} işçi makine bekliyor</Text>}
            </View>
          );
        })}
        <Muted>
          Günlük tahmini çıktı:{' '}
          {available.map((p) => `${p.name} ${estimatedDailyOutput(s, p.id)}`).join(' · ')}
        </Muted>
      </Card>

      {s.lots.length > 0 && (
        <Card icon="scissors" title="Hattaki partiler">
          {s.lots.map((l) => (
            <LotRow key={l.id} lot={l} />
          ))}
        </Card>
      )}

      <Card icon="box" title="Stoğa üret" info="Siparişsiz üretim: elinde mal olur, partiye ya da (markan varsa) kendi mağazalarında satarsın. Eksik malzeme kendiliğinden alınır. Mevsimi geçen mal ucuza gider.">
        {available.map((p) => {
          const daily = Math.max(10, estimatedDailyOutput(s, p.id));
          const round = (n: number) => (n >= 1000 ? Math.round(n / 100) * 100 : Math.max(10, Math.round(n / 10) * 10));
          const season = seasonFactor(p.id, s.day + 20);
          return (
            <View key={p.id} style={{ marginBottom: space(3) }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={styles.h}>{p.name}</Text>
                <Pill text={season > 1.1 ? 'Mevsimi' : season < 0.8 ? 'Mevsim dışı' : 'Normal'} tone={season > 1.1 ? 'good' : season < 0.8 ? 'warn' : 'ink'} />
              </Row>
              <Row style={{ marginTop: 4, flexWrap: 'wrap' }}>
                {[
                  ['1 gün', round(daily)],
                  ['3 gün', round(daily * 3)],
                  ['1 hafta', round(daily * 7)],
                ].map(([label, q]) => (
                  <Button
                    key={String(label)}
                    small
                    kind="ghost"
                    label={`${label}: ${q} · ${formatTLShort(lotMaterialCost(s, p.id, Number(q), false))}`}
                    onPress={() => dispatch({ type: 'startLot', productId: p.id, quantity: Number(q), autoBuy: true })}
                  />
                ))}
              </Row>
            </View>
          );
        })}
      </Card>

      {s.facilityLevel >= OUTSOURCE_MIN_LEVEL && (
        <Card icon="people" title="Fason ver" info="Kendi hattın doluyken işi başka atölyeye diktir. Kumaş senden, dikim onlardan; mal birkaç gün sonra depoya gelir ve siparişlerde kullanılır. Kendi dikiminden pahalıdır, yaklaşık %5 defo çıkar.">
          {available.map((p) => {
            const unit = outsourceUnitCost(s, p.id);
            return (
              <View key={p.id} style={{ marginBottom: space(3) }}>
                <Text style={styles.h}>
                  {p.name} <Text style={styles.muted}>· adedi {formatTL(unit)}</Text>
                </Text>
                <Row style={{ marginTop: 4, flexWrap: 'wrap' }}>
                  {[2000, 10_000, 30_000].map((q) => (
                    <Button
                      key={q}
                      small
                      kind="ghost"
                      label={`${q.toLocaleString('tr-TR')} · ${formatTLShort(unit * q)} · ${outsourceDays(p.id, q)} gün`}
                      onPress={() => dispatch({ type: 'outsource', productId: p.id, qty: q })}
                    />
                  ))}
                </Row>
              </View>
            );
          })}
        </Card>
      )}
      </View>
    </ScrollView>
  );
}

function Buyume() {
  const s = useGameState();
  const { dispatch } = useGame();
  const next = FACILITY_LEVELS.find((f) => f.level === s.facilityLevel + 1);
  const req = upgradeRequirements(s.facilityLevel);

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: space(4) }}>
      {next && (
        <Card icon="building" title={`Büyü: ${next.name}`} info={`${next.description} Taşınınca alıcılar daha büyük iş getirir; kadron küçükse o işler yetişmez. Önce adam ve makine.`}>
          <Muted>Açılanlar: {next.unlocks.join(', ')}</Muted>
          <Muted>
            Bedel: {formatTL(next.upgradeCost * s.market.priceLevel)} · Kira: {formatTL(next.monthlyRent * s.market.priceLevel)}/ay
          </Muted>
          <Requirement ok={s.stats.ordersDelivered >= req.delivered} text={`En az ${req.delivered} sipariş teslim etmiş olmak (şu an ${s.stats.ordersDelivered})`} />
          <Requirement ok={s.reputation >= req.reputation} text={`Piyasa itibarı en az %${Math.round(req.reputation * 100)} (şu an %${Math.round(s.reputation * 100)})`} />
          <Requirement ok={s.cash >= next.upgradeCost * s.market.priceLevel} text={`Kasada ${formatTLShort(next.upgradeCost * s.market.priceLevel)}`} />
          <View style={{ marginTop: space(2) }}>
            <Button label="Taşın / Büyü" onPress={() => dispatch({ type: 'upgradeFacility' })} />
          </View>
        </Card>
      )}

      <Card icon="star" title="Yatırımlar" info="Kalıcı iyileştirmeler. Her biri bir kez yapılır, aylık gideri vardır.">
        {INVESTMENTS.map((d) => {
          const have = s.investments.includes(d.id);
          const locked = s.facilityLevel < d.minLevel;
          const cost = d.cost * s.market.priceLevel;
          return (
            <View key={d.id} style={{ marginBottom: space(3), opacity: locked ? 0.55 : 1 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={[styles.h, { flex: 1 }]}>{d.name}</Text>
                {have ? <Pill text="Kuruldu" tone="good" /> : locked ? <Pill text={facilityByLevel(d.minLevel).name} /> : <Pill text={formatTLShort(cost)} tone="accent" />}
              </Row>
              <Muted>{d.effect}</Muted>
              {!have && !locked && (
                <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
                  <Muted>Aylık {formatTLShort(d.monthlyCost * s.market.priceLevel)}</Muted>
                  <Button small label="Yatırım yap" disabled={s.cash < cost} onPress={() => dispatch({ type: 'invest', investmentId: d.id })} />
                </Row>
              )}
            </View>
          );
        })}
      </Card>
    </ScrollView>
  );
}

function Requirement({ ok, text }: { ok: boolean; text: string }) {
  return <Text style={{ color: ok ? colors.good : colors.warn, fontSize: 14, fontFamily: fonts.medium, marginTop: 2 }}>{ok ? 'Tamam' : 'Eksik'} · {text}</Text>;
}

function LotRow({ lot }: { lot: Lot }) {
  const p = productById(lot.productId);
  const total = lot.quantity;
  const cut = total - lot.queue.cutting;
  const sewn = cut - lot.queue.sewing;
  const fin = sewn - lot.queue.finishing;
  return (
    <View style={{ marginBottom: space(3) }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={styles.h}>
          {total} {p.name}
        </Text>
        {lot.orderId ? <Pill text={lot.isFason ? 'Fason' : 'Sipariş'} tone="accent" /> : <Pill text="Stok" />}
      </Row>
      {(['cutting', 'sewing', 'finishing'] as const).map((st, i) => (
        <Row key={st} style={{ marginTop: 3 }}>
          <Text style={[styles.muted, { width: 80 }]}>{STAGE_NAMES[st]}</Text>
          <Bar value={[cut, sewn, fin][i] / total} color={colors.stage[st]} />
          <Text style={[styles.muted, { width: 48, textAlign: 'right' }]}>{[cut, sewn, fin][i]}</Text>
        </Row>
      ))}
      {lot.defects > 0 && <Muted>Defolu: {lot.defects}</Muted>}
    </View>
  );
}
