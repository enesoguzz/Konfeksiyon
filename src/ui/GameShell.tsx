import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { dateLabel, formatTLShort } from '../engine';
import { Button, Muted, Row, Stat } from './components';
import { useGame, useGameState } from './GameContext';
import { Icon, type IconName } from './icons';
import { IntroScreen } from './IntroScreen';
import { WorkshopScene } from './scene/WorkshopScene';
import { AtolyeScreen } from './screens/AtolyeScreen';
import { DepoScreen } from './screens/DepoScreen';
import { EkipScreen } from './screens/EkipScreen';
import { FinansScreen } from './screens/FinansScreen';
import { HaberScreen } from './screens/HaberScreen';
import { HaritaScreen } from './screens/HaritaScreen';
import { SiparisScreen } from './screens/SiparisScreen';
import { isMuted, onMutedChange, setMuted } from './sound';
import { colors, fonts, space } from './theme';

const TABS: { id: string; label: string; icon: IconName; C: React.ComponentType }[] = [
  { id: 'atolye', label: 'Atölye', icon: 'machine', C: AtolyeScreen },
  { id: 'siparis', label: 'Sipariş', icon: 'clipboard', C: SiparisScreen },
  { id: 'harita', label: 'Harita', icon: 'map', C: HaritaScreen },
  { id: 'depo', label: 'Depo', icon: 'roll', C: DepoScreen },
  { id: 'ekip', label: 'Ekip', icon: 'people', C: EkipScreen },
  { id: 'finans', label: 'Finans', icon: 'cheque', C: FinansScreen },
  { id: 'haber', label: 'Defter', icon: 'news', C: HaberScreen },
];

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
      <Icon name={m ? 'mute' : 'sound'} size={18} color={colors.inkSoft} />
    </Pressable>
  );
}

function Loaded() {
  const s = useGameState();
  const { nextDay } = useGame();
  const [tab, setTab] = useState('atolye');
  const [sceneOpen, setSceneOpen] = useState(true);
  const Active = TABS.find((t) => t.id === tab)!.C;
  const offers = s.orders.filter((o) => o.status === 'offered').length;
  const openRecv = s.receivables.filter((r) => r.status === 'open').reduce((a, r) => a + r.amount, 0);
  const sector = s.market.sectorIndex;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <View style={st.header}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Text style={st.company} numberOfLines={1}>
              {s.companyName}
            </Text>
            <Text style={st.date}>{dateLabel(s.day)}</Text>
          </View>
          <Row>
            <Button small label="Ertesi gün" onPress={() => nextDay(1)} />
            <Button small kind="ghost" label="1 hafta" onPress={() => nextDay(7)} />
          </Row>
        </Row>
        <Row style={{ marginTop: space(3), alignItems: 'flex-start' }}>
          <Stat label="Kasa" value={formatTLShort(s.cash)} tone={s.cash < 0 ? 'bad' : undefined} />
          <Stat label="Alacak" value={formatTLShort(openRecv)} />
          <Stat label="İtibar" value={`%${Math.round(s.reputation * 100)}`} />
          <Stat label="Piyasa" value={sector > 1.1 ? 'Canlı' : sector < 0.85 ? 'Durgun' : 'Normal'} tone={sector < 0.85 ? 'bad' : sector > 1.1 ? 'good' : undefined} />
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <Muted>
            Dolar ₺{s.market.usdTry.toFixed(2)} · Aylık enflasyon %{(s.market.monthlyInflation * 100).toFixed(1)}
          </Muted>
          <MuteButton />
        </Row>
      </View>

      {/* Harita sekmesinde yer haritaya kalsın diye atölye şeridi gizlenir */}
      {tab !== 'harita' && sceneOpen && <WorkshopScene state={s} closeUp />}
      {tab !== 'harita' && (
        <Pressable onPress={() => setSceneOpen((v) => !v)} style={st.sceneToggle}>
          <Text style={st.sceneToggleText}>{sceneOpen ? 'Atölye görünümünü gizle' : 'Atölyeyi göster'}</Text>
        </Pressable>
      )}

      <View style={{ flex: 1 }}>
        <Active />
      </View>

      <View style={st.tabbar}>
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <Pressable key={t.id} onPress={() => setTab(t.id)} style={[st.tab, active && st.tabActive]}>
              <Icon name={t.icon} size={22} color={active ? colors.primary : '#8A8C85'} strokeWidth={active ? 2 : 1.6} />
              <Text style={[st.tabLabel, active && { color: colors.primary }]}>{t.label}</Text>
              {t.id === 'siparis' && offers > 0 && (
                <View style={st.badge}>
                  <Text style={st.badgeText}>{offers}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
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
            <View style={st.tape} />
            <Text style={st.evKicker}>Atölyeden haber · {dateLabel(ev.day)}</Text>
            <Text style={st.evTitle}>{ev.title}</Text>
            <Text style={st.evText}>{ev.text}</Text>
            <View style={{ gap: space(2), marginTop: space(4) }}>
              {ev.choices.map((c, i) => (
                <Button key={c.id} kind={i === 0 ? 'primary' : 'ghost'} label={c.label} onPress={() => dispatch({ type: 'resolveEvent', instanceId: ev.instanceId, choiceId: c.id })} />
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
          <View style={[st.tape, { backgroundColor: colors.bad }]} />
          <Text style={st.evTitle}>Atölye kapandı</Text>
          <Text style={st.evText}>{s.gameOver?.reason}</Text>
          <Muted>
            {s.day} gün dayandın · {s.stats.ordersDelivered} sipariş teslim ettin · {s.stats.unitsProduced} ürün diktin.
          </Muted>
          <View style={{ marginTop: space(4) }}>
            <Button label="Yeniden başla" onPress={() => restart(s.companyName)} />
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
    <Pressable onPress={clearToast} style={[st.toast, { borderLeftColor: toast.ok ? colors.good : colors.bad }]}>
      <Text style={{ color: '#fff', fontFamily: fonts.medium, fontSize: 14 }}>{toast.text}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  header: { paddingHorizontal: space(4), paddingTop: space(2), paddingBottom: space(2), backgroundColor: colors.card },
  company: { fontSize: 23, fontFamily: fonts.title, color: colors.ink },
  date: { fontSize: 12, color: colors.inkSoft, fontFamily: fonts.body },
  tabbar: { flexDirection: 'row', borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  tab: { flex: 1, alignItems: 'center', paddingVertical: space(2), borderTopWidth: 3, borderTopColor: 'transparent' },
  tabActive: { borderTopColor: colors.accent },
  tabLabel: { fontSize: 11.5, color: '#8A8C85', marginTop: 2, fontFamily: fonts.medium },
  badge: { position: 'absolute', top: 4, right: 10, backgroundColor: colors.bad, borderRadius: 8, minWidth: 16, paddingHorizontal: 4, alignItems: 'center' },
  badgeText: { color: '#fff', fontSize: 11, fontFamily: fonts.semi },
  backdrop: { flex: 1, backgroundColor: 'rgba(20,21,18,0.6)', justifyContent: 'center', padding: space(5) },
  sheet: { backgroundColor: colors.card, borderRadius: 6, padding: space(5), paddingTop: space(6), overflow: 'hidden' },
  tape: { position: 'absolute', top: 0, left: 0, right: 0, height: 8, backgroundColor: colors.accent },
  evKicker: { color: colors.inkSoft, fontFamily: fonts.medium, fontSize: 13 },
  evTitle: { fontSize: 30, lineHeight: 32, fontFamily: fonts.title, color: colors.ink, marginTop: space(1) },
  evText: { fontSize: 16, color: colors.ink, lineHeight: 24, marginTop: space(2), fontFamily: fonts.body },
  mute: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  sceneToggle: { alignItems: 'center', paddingVertical: 4, backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.line },
  sceneToggleText: { fontSize: 12, color: colors.inkSoft, fontFamily: fonts.medium },
  toast: { position: 'absolute', left: space(4), right: space(4), bottom: 84, padding: space(3), borderRadius: 4, backgroundColor: colors.ink, borderLeftWidth: 5 },
});
