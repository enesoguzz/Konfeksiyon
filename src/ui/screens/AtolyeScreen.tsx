import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import {
  FACILITY_LEVELS,
  MACHINES,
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
import { Bar, Button, Card, Muted, Pill, Row, Stat, styles } from '../components';
import { useGame, useGameState } from '../GameContext';
import { ProductionLine } from '../scene/ProductionLine';
import { colors, fonts, space } from '../theme';

export function AtolyeScreen() {
  const s = useGameState();
  const { dispatch } = useGame();
  const cap = stageCapacity(s);
  const facility = facilityByLevel(s.facilityLevel);
  const next = FACILITY_LEVELS.find((f) => f.level === s.facilityLevel + 1);
  const maxCap = Math.max(...STAGES.map((st) => cap[st]), 1);
  const available = PRODUCTS.filter((p) => p.minLevel <= s.facilityLevel);

  return (
    <ScrollView contentContainerStyle={{ padding: space(4) }}>
      <Card icon="building" title={facility.name} right={<Pill text={`Seviye ${s.facilityLevel}`} tone="accent" />}>
        <Muted>{facility.description}</Muted>
        <Row style={{ marginTop: space(3) }}>
          <Stat label="Çalışan" value={`${s.workers.length}/${facility.maxWorkers}`} />
          <Stat label="Makine" value={`${s.machines.length}/${facility.maxMachines}`} />
          <Stat label="Defo oranı" value={`%${(defectRate(s) * 100).toFixed(1)}`} tone={defectRate(s) > 0.06 ? 'warn' : undefined} />
        </Row>
        <Muted>Günlük genel gider: {formatTL(dailyOverhead(s))}</Muted>
      </Card>

      <Card icon="machine" title="Üretim hattı">
        <ProductionLine state={s} />
        <View style={{ marginBottom: space(3), marginTop: space(1) }}>
          <Muted>Kumaş kesilir, dikilir, ütülenir, paketlenir ve depoya iner. Bandın durduğu yer işin tıkandığı yerdir.</Muted>
        </View>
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

      <Card icon="scissors" title="Hattaki partiler">
        {s.lots.length === 0 && <Muted>Hat boş. Siparişler sekmesinden ya da aşağıdan stoğa üretim başlat.</Muted>}
        {s.lots.map((l) => (
          <LotRow key={l.id} lot={l} />
        ))}
      </Card>

      <Card icon="box" title="Stoğa üret">
        <Muted>Siparişsiz üretim: elinde mal olur, partiye ya da (markan varsa) kendi mağazalarında satarsın.</Muted>
        {available.map((p) => (
          <Row key={p.id} style={{ justifyContent: 'space-between', marginTop: space(2) }}>
            <Text style={styles.text}>{p.name}</Text>
            <Row>
              <Button small kind="ghost" label="+100" onPress={() => dispatch({ type: 'startLot', productId: p.id, quantity: 100 })} />
              <Button small kind="ghost" label="+500" onPress={() => dispatch({ type: 'startLot', productId: p.id, quantity: 500 })} />
            </Row>
          </Row>
        ))}
      </Card>

      {next && (
        <Card icon="building" title={`Büyü: ${next.name}`}>
          <Muted>{next.description}</Muted>
          <Muted>Açılanlar: {next.unlocks.join(', ')}</Muted>
          <Muted>
            Bedel: {formatTL(next.upgradeCost * s.market.priceLevel)} · Kira: {formatTL(next.monthlyRent * s.market.priceLevel)}/ay · Gerekli itibar: %
            {Math.round((0.2 + 0.1 * s.facilityLevel) * 100)}
          </Muted>
          <View style={{ marginTop: space(2) }}>
            <Button label="Taşın / Büyü" onPress={() => dispatch({ type: 'upgradeFacility' })} />
          </View>
        </Card>
      )}
    </ScrollView>
  );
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
