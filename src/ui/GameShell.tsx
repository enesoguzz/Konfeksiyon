import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dateLabel, formatTLShort } from '../engine';
import { Button, Muted, Row, Stat } from './components';
import { useGame, useGameState } from './GameContext';
import { AtolyeScreen } from './screens/AtolyeScreen';
import { DepoScreen } from './screens/DepoScreen';
import { EkipScreen } from './screens/EkipScreen';
import { FinansScreen } from './screens/FinansScreen';
import { HaberScreen } from './screens/HaberScreen';
import { SiparisScreen } from './screens/SiparisScreen';
import { IntroScreen } from './IntroScreen';
import { WorkshopScene } from './scene/WorkshopScene';
import { isMuted, onMutedChange, setMuted } from './sound';
import { colors, space } from './theme';

const TABS = [
  { id: 'atolye', label: 'Atölye', icon: '🏭', C: AtolyeScreen },
  { id: 'siparis', label: 'Sipariş', icon: '📨', C: SiparisScreen },
  { id: 'depo', label: 'Depo', icon: '🧶', C: DepoScreen },
  { id: 'ekip', label: 'Ekip', icon: '👷', C: EkipScreen },
  { id: 'finans', label: 'Finans', icon: '💰', C: FinansScreen },
  { id: 'haber', label: 'Haberler', icon: '📰', C: HaberScreen },
] as const;

export function GameShell() {
  const { loading, state } = useGame();
  if (loading || !state) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.ink} />
        <Muted>Makineler ısınıyor…</Muted>
      </View>
    );
  }
  return <WithIntro />;
}

function WithIntro() {
  const s = useGameState();
  const [introDone, setIntroDone] = useState(false);
  if (!introDone) return <IntroScreen state={s} onDone={() => setIntroDone(true)} />;
  return <Loaded />;
}

function MuteButton() {
  const [m, setM] = useState(isMuted());
  useEffect(() => onMutedChange(setM), []);
  return (
    <Pressable onPress={() => setMuted(!m)} hitSlop={8} style={st.mute} accessibilityLabel={m ? 'Sesi aç' : 'Sesi kapat'}>
      <Text style={{ fontSize: 16 }}>{m ? '🔇' : '🔊'}</Text>
    </Pressable>
  );
}

function Loaded() {
  const s = useGameState();
  const { nextDay } = useGame();
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('atolye');
  const [sceneOpen, setSceneOpen] = useState(true);
  const Active = TABS.find((t) => t.id === tab)!.C;
  const offers = s.orders.filter((o) => o.status === 'offered').length;
  const openRecv = s.receivables.filter((r) => r.status === 'open').reduce((a, r) => a + r.amount, 0);
  const sector = s.market.sectorIndex;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <View style={st.header}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View>
            <Text style={st.company}>{s.companyName}</Text>
            <Text style={st.date}>{dateLabel(s.day)}</Text>
          </View>
          <Row>
            <MuteButton />
            <Button small label="+1 gün" onPress={() => nextDay(1)} />
            <Button small kind="ghost" label="+7" onPress={() => nextDay(7)} />
          </Row>
        </Row>
        <Row style={{ marginTop: space(3) }}>
          <Stat label="Kasa" value={formatTLShort(s.cash)} tone={s.cash < 0 ? 'bad' : undefined} />
          <Stat label="Alacak" value={formatTLShort(openRecv)} />
          <Stat label="İtibar" value={`%${Math.round(s.reputation * 100)}`} />
          <Stat label="Sektör" value={sector > 1.1 ? '📈 İyi' : sector < 0.85 ? '📉 Kötü' : '➖ Orta'} tone={sector < 0.85 ? 'bad' : sector > 1.1 ? 'good' : undefined} />
        </Row>
        <Muted>
          Dolar ₺{s.market.usdTry.toFixed(2)} · Aylık enflasyon %{(s.market.monthlyInflation * 100).toFixed(1)}
        </Muted>
      </View>

      {sceneOpen && <WorkshopScene state={s} closeUp />}
      <Pressable onPress={() => setSceneOpen((v) => !v)} style={st.sceneToggle}>
        <Text style={st.sceneToggleText}>{sceneOpen ? '▲ Sahneyi gizle' : '▼ Atölyeyi göster'}</Text>
      </Pressable>

      <View style={{ flex: 1 }}>
        <Active />
      </View>

      <View style={st.tabbar}>
        {TABS.map((t) => (
          <Pressable key={t.id} onPress={() => setTab(t.id)} style={st.tab}>
            <Text style={{ fontSize: 20, opacity: tab === t.id ? 1 : 0.5 }}>{t.icon}</Text>
            <Text style={[st.tabLabel, tab === t.id && { color: colors.accent }]}>{t.label}</Text>
            {t.id === 'siparis' && offers > 0 && (
              <View style={st.badge}>
                <Text style={st.badgeText}>{offers}</Text>
              </View>
            )}
          </Pressable>
        ))}
      </View>

      <EventModal />
      <GameOverModal />
      <Toast />
    </SafeAreaView>
  );
}

function EventModal() {
  const s = useGameState();
  const { dispatch } = useGame();
  const ev = s.pendingEvents[0];
  return (
    <Modal visible={!!ev} transparent animationType="fade">
      <View style={st.backdrop}>
        {ev && (
          <View style={st.sheet}>
            <Text style={st.evKicker}>📰 SON DAKİKA</Text>
            <Text style={st.evTitle}>{ev.title}</Text>
            <Text style={st.evText}>{ev.text}</Text>
            <View style={{ gap: space(2), marginTop: space(4) }}>
              {ev.choices.map((c) => (
                <Button key={c.id} label={c.label} onPress={() => dispatch({ type: 'resolveEvent', instanceId: ev.instanceId, choiceId: c.id })} />
              ))}
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

function GameOverModal() {
  const s = useGameState();
  const { restart } = useGame();
  return (
    <Modal visible={!!s.gameOver} transparent animationType="fade">
      <View style={st.backdrop}>
        <View style={st.sheet}>
          <Text style={st.evTitle}>🪦 Atölye kapandı</Text>
          <Text style={st.evText}>{s.gameOver?.reason}</Text>
          <Muted>
            {s.day} gün dayandın · {s.stats.ordersDelivered} sipariş teslim ettin · {s.stats.unitsProduced} ürün diktin.
          </Muted>
          <View style={{ marginTop: space(4) }}>
            <Button label="Yeniden başla (bu sefer akıllıca)" onPress={() => restart(s.companyName)} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function Toast() {
  const { toast, clearToast } = useGame();
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(clearToast, 2600);
    return () => clearTimeout(t);
  }, [toast, clearToast]);
  if (!toast) return null;
  return (
    <Pressable onPress={clearToast} style={[st.toast, { backgroundColor: toast.ok ? colors.good : colors.bad }]}>
      <Text style={{ color: '#fff', fontWeight: '600' }}>{toast.text}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  header: { paddingHorizontal: space(4), paddingTop: space(2), paddingBottom: space(3), borderBottomWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  company: { fontSize: 18, fontWeight: '800', color: colors.ink },
  date: { fontSize: 12, color: colors.inkSoft },
  tabbar: { flexDirection: 'row', borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.card, paddingVertical: space(1.5) },
  tab: { flex: 1, alignItems: 'center' },
  tabLabel: { fontSize: 10, color: colors.inkSoft, marginTop: 2, fontWeight: '600' },
  badge: { position: 'absolute', top: -2, right: 12, backgroundColor: colors.accent, borderRadius: 8, paddingHorizontal: 5 },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  backdrop: { flex: 1, backgroundColor: 'rgba(20,24,36,0.55)', justifyContent: 'center', padding: space(5) },
  sheet: { backgroundColor: colors.card, borderRadius: 18, padding: space(5), borderTopWidth: 6, borderTopColor: colors.accent },
  evKicker: { color: colors.accent, fontWeight: '800', fontSize: 11, letterSpacing: 1 },
  evTitle: { fontSize: 22, fontWeight: '800', color: colors.ink, marginTop: space(1) },
  evText: { fontSize: 15, color: colors.ink, lineHeight: 22, marginTop: space(2) },
  mute: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  sceneToggle: { alignItems: 'center', paddingVertical: 3, backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.line },
  sceneToggleText: { fontSize: 11, color: colors.inkSoft, fontWeight: '600' },
  toast: { position: 'absolute', left: space(4), right: space(4), bottom: 90, padding: space(3), borderRadius: 12 },
});
