import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { MACHINES, ROLE_NAMES, bonusCost, formatTL, formatTLShort, machineDefById, moraleTarget, trainingCost, wageRatio, workerMonthlyCost, facilityByLevel } from '../../engine';
import { Bar, Button, Card, Muted, Pill, Row, styles } from '../components';
import { useGame, useGameState } from '../GameContext';
import { colors, fonts, space } from '../theme';

export function EkipScreen() {
  const s = useGameState();
  const { dispatch } = useGame();

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: space(4) }}>
      <Card icon="people" title={`Ekip (${s.workers.length}/${facilityByLevel(s.facilityLevel).maxWorkers})`}>
        <Muted>
          Moral, maaşın piyasaya göre yerine bağlıdır: enflasyon ve artan beceri beklentiyi yükseltir, zam yapmazsan usta küser ve gider. Moral hem hızı hem defoyu etkiler.
        </Muted>
        <Row style={{ justifyContent: 'space-between', marginVertical: space(3) }}>
          <Muted>Herkese bir kerelik prim: moral hemen yükselir, kalıcı değildir.</Muted>
          <Button small kind="ghost" label={`Prim ver · ${formatTLShort(bonusCost(s))}`} onPress={() => dispatch({ type: 'giveBonus' })} />
        </Row>
        {s.workers.map((w) => {
          const ratio = wageRatio(s, w);
          const target = moraleTarget(s, w);
          return (
          <View key={w.id} style={{ marginBottom: space(4) }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={styles.h}>{w.name}</Text>
              <Row>
                <Pill text={ROLE_NAMES[w.role]} />
                {!w.insured && <Pill text="Sigortasız" tone="bad" />}
              </Row>
            </Row>
            <Row style={{ marginTop: 3 }}>
              <Text style={[styles.muted, { width: 52 }]}>Beceri</Text>
              <Bar value={w.skill} color={colors.ink} />
              <Text style={[styles.muted, { width: 52 }]}> Moral</Text>
              <Bar value={w.morale} color={w.morale < 0.35 ? colors.bad : colors.good} />
            </Row>
            <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
              <Muted>
                Maaş {formatTL(w.wage)} · Maliyet {formatTL(workerMonthlyCost(w))}/ay
              </Muted>
              <Text style={{ fontSize: 13, fontFamily: fonts.medium, color: ratio < 0.93 ? colors.bad : ratio > 1.05 ? colors.good : colors.inkSoft }}>
                {ratio < 0.93 ? `Piyasanın %${Math.round((1 - ratio) * 100)} altında` : ratio > 1.05 ? `Piyasanın %${Math.round((ratio - 1) * 100)} üstünde` : 'Piyasa maaşında'}
                {target < w.morale - 0.1 ? ' · morali düşüyor' : target > w.morale + 0.1 ? ' · morali toparlıyor' : ''}
              </Text>
            </Row>
            <Row style={{ marginTop: 6, flexWrap: 'wrap' }}>
              <Button small kind="ghost" label="%10 zam" onPress={() => dispatch({ type: 'raiseWage', workerId: w.id })} />
              <Button small kind="ghost" label={`Kurs · ${formatTLShort(trainingCost(s))}`} disabled={w.skill >= 0.9} onPress={() => dispatch({ type: 'trainWorker', workerId: w.id })} />
              <Button small kind="ghost" label={w.insured ? 'Sigortadan çık' : 'Sigortala'} onPress={() => dispatch({ type: 'setInsured', workerId: w.id, insured: !w.insured })} />
              <Button small kind="bad" label="Çıkar" onPress={() => dispatch({ type: 'fireWorker', workerId: w.id })} />
            </Row>
          </View>
          );
        })}
      </Card>

      <Card icon="clipboard" title="İş arayanlar">
        <Muted>Liste her hafta yenilenir.</Muted>
        {s.candidates.map((c, i) => (
          <View key={c.id} style={{ marginTop: space(3) }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={styles.h}>{c.name}</Text>
              <Pill text={ROLE_NAMES[c.role]} />
            </Row>
            {'quip' in c && c.quip ? <Muted>{String(c.quip)}</Muted> : null}
            <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
              <Muted>
                Beceri %{Math.round(c.skill * 100)} · İstediği {formatTL(c.wage)}
              </Muted>
              <Button small kind="good" label="İşe al" onPress={() => dispatch({ type: 'hireWorker', candidateIndex: i })} />
            </Row>
          </View>
        ))}
      </Card>

      <Card icon="gear" title="Makineler">
        {s.machines.map((m) => {
          const d = machineDefById(m.defId);
          const broken = m.brokenUntilDay !== undefined && m.brokenUntilDay > s.day;
          return (
            <Row key={m.id} style={{ justifyContent: 'space-between', marginTop: space(2) }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.text}>
                  {d.name} {broken && <Text style={{ color: colors.bad }}>(arızalı)</Text>}
                </Text>
                <Row>
                  <Bar value={m.condition} color={m.condition < 0.5 ? colors.warn : colors.good} height={6} />
                </Row>
              </View>
              <Row>
                <Button small kind="ghost" label="Bakım" onPress={() => dispatch({ type: 'repairMachine', machineId: m.id })} />
                <Button small kind="ghost" label="Sat" onPress={() => dispatch({ type: 'sellMachine', machineId: m.id })} />
              </Row>
            </Row>
          );
        })}
      </Card>

      <Card icon="machine" title="Makine al">
        {MACHINES.filter((d) => d.minLevel <= s.facilityLevel).map((d) => (
          <Row key={d.id} style={{ justifyContent: 'space-between', marginTop: space(2) }}>
            <Text style={[styles.text, { flex: 1 }]}>
              {d.name}
              {'\n'}
              <Text style={styles.muted}>
                ~{formatTL(d.price * (0.5 + (0.5 * s.market.usdTry) / 43))} · {d.seats} kişilik · hız ×{d.speed}
              </Text>
            </Text>
            <Button small label="Al" onPress={() => dispatch({ type: 'buyMachine', machineDefId: d.id })} />
          </Row>
        ))}
      </Card>
    </ScrollView>
  );
}
