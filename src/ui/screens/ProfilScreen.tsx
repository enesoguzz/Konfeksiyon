import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { GOALS, dateLabel, facilityByLevel, formatTLShort } from '../../engine';
import { Bar, Button, Card, Muted, Row, Stat, styles } from '../components';
import { useGame, useGameState } from '../GameContext';
import { isMuted, onMutedChange, setMuted } from '../sound';
import { colors, fonts, space } from '../theme';

/** Firma kartı (profil) ve oyun ayarları */
export function ProfilScreen() {
  const s = useGameState();
  const { restart, dispatch } = useGame();
  const [confirm, setConfirm] = useState(false);
  const [muted, setM] = useState(isMuted());
  useEffect(() => onMutedChange(setM), []);
  const initial = (s.companyName.trim()[0] ?? 'K').toLocaleUpperCase('tr-TR');

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: space(4) }}>
      <Card>
        <Row style={{ gap: space(3) }}>
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.accent, borderWidth: 1.5, borderBottomWidth: 4, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontFamily: fonts.title, fontSize: 28, color: colors.ink }}>{initial}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: fonts.title, fontSize: 24, color: colors.ink }} numberOfLines={1}>
              {s.companyName}
            </Text>
            <Muted>
              {facilityByLevel(s.facilityLevel).name}
              {s.brand ? ` · ${s.brand.name}` : ''} · {dateLabel(s.day)}
            </Muted>
          </View>
        </Row>
        <View style={{ marginTop: space(3) }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={styles.h}>Hedefler</Text>
            <Text style={styles.muted}>
              {s.goalsDone.length}/{GOALS.length}
            </Text>
          </Row>
          <View style={{ marginTop: space(1) }}>
            <Bar value={s.goalsDone.length / GOALS.length} color={colors.accent} height={8} />
          </View>
        </View>
      </Card>

      <Card icon="chart" title="Karne">
        <Row style={{ alignItems: 'flex-start', flexWrap: 'wrap', rowGap: space(3) }}>
          <Stat label="Gün" value={String(s.day)} />
          <Stat label="Teslim edilen iş" value={String(s.stats.ordersDelivered)} />
          <Stat label="Geciken iş" value={String(s.stats.ordersLate)} tone={s.stats.ordersLate > 0 ? 'warn' : undefined} />
          <Stat label="Dikilen ürün" value={s.stats.unitsProduced.toLocaleString('tr-TR')} />
          <Stat label="Toplam ciro" value={formatTLShort(s.stats.totalRevenue)} />
          <Stat label="Ödenen vergi" value={formatTLShort(s.stats.taxPaid)} />
        </Row>
      </Card>

      <Card icon="gear" title="Ayarlar">
        <Setting title="Ses" note="Makine uğultusu ve efektler" value={muted ? 'Kapalı' : 'Açık'} on={!muted} onPress={() => setMuted(!muted)} />
        {!s.tutorial.dismissed && <Setting title="İlk adımlar rehberi" note="Ekranın üstündeki yönlendirme kutusu" value="Açık" on onPress={() => dispatch({ type: 'dismissTutorial' })} />}
        <Muted>Oyun her değişiklikte kendiliğinden kaydedilir.</Muted>
      </Card>

      <Card title="Yeni oyun">
        <Muted>Bu atölyeyi kapatıp sıfırdan başlarsın.</Muted>
        <View style={{ gap: space(2), marginTop: space(3) }}>
          {confirm ? (
            <>
              <Text style={{ color: colors.bad, fontFamily: fonts.medium, fontSize: 14 }}>Bu atölye kapanacak ve yeni firma kurulunca kaydın silinecek. Emin misin?</Text>
              <Button kind="bad" label="Evet, yeni oyun başlat" onPress={() => restart()} />
              <Button kind="ghost" label="Vazgeç" onPress={() => setConfirm(false)} />
            </>
          ) : (
            <Button kind="bad" label="Yeni oyun" onPress={() => setConfirm(true)} />
          )}
        </View>
      </Card>
    </ScrollView>
  );
}

function Setting({ title, note, value, on, onPress }: { title: string; note: string; value: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(3), marginBottom: space(3), minHeight: 44 }} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={title}>
      <View style={{ flex: 1 }}>
        <Text style={styles.h}>{title}</Text>
        <Text style={styles.muted}>{note}</Text>
      </View>
      <View style={{ minWidth: 70, alignItems: 'center', paddingVertical: 6, paddingHorizontal: space(3), borderRadius: 18, borderWidth: 1.5, borderBottomWidth: 3, borderColor: colors.ink, backgroundColor: on ? colors.accent : colors.card }}>
        <Text style={{ fontFamily: fonts.semi, fontSize: 14, color: colors.ink }}>{value}</Text>
      </View>
    </Pressable>
  );
}
