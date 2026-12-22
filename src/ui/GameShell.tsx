import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GOALS, dateLabel, isSiteIssue, formatTLShort, nextGoal, orderCutQuantity, readyForOrder, type GameState } from '../engine';
import { Bar, Button, Muted, Row, Stat } from './components';
import { useGame, useGameState } from './GameContext';
import { Icon, type IconName } from './icons';
import { IntroScreen } from './IntroScreen';
import { SetupScreen } from './SetupScreen';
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
  if (!loading && !state) return <SetupScreen />;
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
  // Yeni oyunda kepenk yeniden açılsın
  const seed = s.seed;
  useEffect(() => setIntroDone(false), [seed]);
  if (!introDone) return <IntroScreen state={s} onDone={() => setIntroDone(true)} />;
  return <Loaded />;
}

function MuteButton() {
  const [m, setM] = useState(isMuted());
  useEffect(() => onMutedChange(setM), []);
  return (
    <Pressable onPress={() => setMuted(!m)} hitSlop={8} style={st.mute} accessibilityLabel={m ? 'Sesi aç' : 'Sesi kapat'}>
      <Icon name={m ? 'mute' : 'sound'} size={18} color={colors.ink} />
    </Pressable>
  );
}

function Loaded() {
  const s = useGameState();
  const { nextDay } = useGame();
  const [tab, setTab] = useState('atolye');
  const [sceneOpen, setSceneOpen] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const readyOrders = s.orders.filter((o) => o.status === 'accepted' && readyForOrder(s, o.id) >= Math.ceil(o.quantity * 0.97)).length;
  const goal = nextGoal(s);
  const Active = TABS.find((t) => t.id === tab)!.C;
  const offers = s.orders.filter((o) => o.status === 'offered').length;
  const openRecv = s.receivables.filter((r) => r.status === 'open').reduce((a, r) => a + r.amount, 0);
  const sector = s.market.sectorIndex;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
      <View style={st.topbar}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable style={{ flex: 1 }} onPress={() => setMenuOpen(true)} accessibilityLabel="Menü">
            <Text style={st.company} numberOfLines={1}>
              {s.companyName}
            </Text>
            <Text style={st.date}>{dateLabel(s.day)} · menü</Text>
          </Pressable>
          <Row>
            <Button small label="Ertesi gün" onPress={() => nextDay(1)} />
            <Button small kind="ghost" label="1 hafta" onPress={() => nextDay(7)} />
          </Row>
        </Row>
      </View>
      <View style={st.header}>
        <Row style={{ alignItems: 'flex-start' }}>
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

      {goal && (
        <Pressable onPress={() => setTab('haber')} style={st.goalStrip}>
          <Icon name="star" size={15} color={colors.ink} strokeWidth={2.2} />
          <Text style={st.goalText} numberOfLines={1}>
            Hedef {s.goalsDone.length + 1}/{GOALS.length}: {goal.text}
          </Text>
          <View style={{ width: 54 }}>
            <Bar value={goal.progress(s)[0] / goal.progress(s)[1]} color={colors.ink} height={7} />
          </View>
        </Pressable>
      )}

      {/* Harita sekmesinde yer haritaya kalsın diye atölye şeridi gizlenir */}
      {tab !== 'harita' && sceneOpen && <WorkshopScene state={s} closeUp />}
      {tab !== 'harita' && (
        <Pressable onPress={() => setSceneOpen((v) => !v)} style={st.sceneToggle}>
          <Text style={st.sceneToggleText}>{sceneOpen ? 'Atölye görünümünü gizle' : 'Atölyeyi göster'}</Text>
        </Pressable>
      )}

      <Tutorial state={s} tab={tab} goTo={setTab} />

      <View style={{ flex: 1 }}>
        <Active />
      </View>

      <View style={st.tabbar}>
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <Pressable key={t.id} onPress={() => setTab(t.id)} style={st.tab}>
              <View style={[st.tabIcon, active && st.tabIconActive]}>
                <Icon name={t.icon} size={22} color={active ? colors.ink : '#6B7080'} strokeWidth={active ? 2 : 1.6} />
              </View>
              <Text style={[st.tabLabel, active && { color: colors.ink, fontFamily: fonts.semi }]}>{t.label}</Text>
              {t.id === 'siparis' && offers + readyOrders > 0 && (
                <View style={[st.badge, readyOrders > 0 && { backgroundColor: colors.good }]}>
                  <Text style={st.badgeText}>{readyOrders > 0 ? `${readyOrders} hazır` : offers}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>

      <EventModal />
      <GameOverModal />
      <WinModal />
      <MenuModal visible={menuOpen} onClose={() => setMenuOpen(false)} />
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
            <Text style={st.evKicker}>{isSiteIssue(ev.eventId) ? 'Şubeden haber' : 'Atölyeden haber'} · {dateLabel(ev.day)}</Text>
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

/** İlk adımlar: oyuncunun o an yapması gereken tek şeyi söyler */
function Tutorial({ state: s, tab, goTo }: { state: GameState; tab: string; goTo: (t: string) => void }) {
  const { dispatch } = useGame();
  if (s.tutorial.dismissed) return null;
  const accepted = s.orders.filter((o) => o.status === 'accepted');
  const ready = accepted.some((o) => readyForOrder(s, o.id) >= Math.ceil(o.quantity * 0.9));
  const needsCut = accepted.some((o) => orderCutQuantity(s, o) > 0 && !s.lots.some((l) => l.orderId === o.id));
  let step: { n: number; text: string; tab?: string; done?: boolean };
  if (s.stats.ordersDelivered > 0) {
    step = { n: 5, text: 'İlk işi teslim ettin. Para çoğu zaman vadeli çekle gelir: Finans sekmesinde alacaklarını izle. Sıkışırsan çeki bankaya kırdırabilirsin ama limit var ve çek ödenmezse banka parayı geri ister. Ay sonunda kira ve maaş çıkar; kasa 30 gün ekside kalırsa atölye kapanır.', tab: 'finans', done: true };
  } else if (ready) {
    step = { n: 4, text: 'Sipariş hazır. Sipariş sekmesinde "Teslim et"e bas.', tab: 'siparis' };
  } else if (accepted.length > 0 && !needsCut) {
    step = { n: 3, text: 'Mal hatta: kesilir, dikilir, ütülenip paketlenir. Sağ üstteki "Ertesi gün" ile günü ilerlet; sipariş hazır olunca haber gelir.' };
  } else if (accepted.length > 0) {
    step = { n: 2, text: 'İşi aldın. Sipariş sekmesindeki aktif siparişte "Malzemeyi al ve kesime ver"e bas; eksik kumaş kendiliğinden alınır.', tab: 'siparis' };
  } else {
    step = { n: 1, text: 'Sipariş sekmesinde gelen tekliflere bak. Kartta işin kaç günde biteceği ve ne bırakacağı yazar. Yetişecek bir işi kabul et; fason işte kumaşı müşteri verir, risk azdır.', tab: 'siparis' };
  }
  return (
    <View style={st.tutorial}>
      <Text style={st.tutorialKicker}>İlk adımlar · {step.n}/5</Text>
      <Text style={st.tutorialText}>{step.text}</Text>
      <Row style={{ marginTop: space(2) }}>
        {step.tab && step.tab !== tab && <Button small label={`${TABS.find((t) => t.id === step.tab)!.label} sekmesine git`} onPress={() => goTo(step.tab!)} />}
        <Button small kind="ghost" label={step.done ? 'Anladım' : 'Rehberi kapat'} onPress={() => dispatch({ type: 'dismissTutorial' })} />
      </Row>
    </View>
  );
}

function WinModal() {
  const s = useGameState();
  const { dispatch } = useGame();
  const show = !!s.won && !s.won.seen;
  return (
    <Modal visible={show} transparent animationType="fade">
      <View style={st.backdrop}>
        <View style={st.sheet}>
          <View style={[st.tape, { backgroundColor: colors.good }]} />
          <Text style={st.evKicker}>{dateLabel(s.won?.day ?? s.day)}</Text>
          <Text style={st.evTitle}>Merter'den dünyaya</Text>
          <Text style={st.evText}>
            Bodrum katta beş makineyle başlayan {s.companyName}, bugün kendi markası, mağazaları, fabrikaları ve adını taşıyan bir okulu olan bir firma. Bütün hedefleri tamamladın.
          </Text>
          <Muted>
            {s.day} gün · {s.stats.ordersDelivered} sipariş · {s.stats.unitsProduced} ürün · {formatTLShort(s.stats.taxPaid)} vergi
          </Muted>
          <View style={{ marginTop: space(4) }}>
            <Button label="Oynamaya devam et" onPress={() => dispatch({ type: 'ackWin' })} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function MenuModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const s = useGameState();
  const { restart, dispatch } = useGame();
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!visible) setConfirm(false);
  }, [visible]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={st.backdrop}>
        <View style={st.sheet}>
          <View style={st.tape} />
          <Text style={st.evKicker}>{dateLabel(s.day)}</Text>
          <Text style={st.evTitle}>{s.companyName}</Text>
          <Muted>
            {s.stats.ordersDelivered} sipariş teslim edildi · {s.goalsDone.length}/{GOALS.length} hedef tamam. Oyun her değişiklikte kendiliğinden kaydedilir.
          </Muted>
          <View style={{ gap: space(2), marginTop: space(4) }}>
            <Button label="Oyuna dön" onPress={onClose} />
            {s.tutorial.dismissed ? null : <Button kind="ghost" label="Rehberi kapat" onPress={() => dispatch({ type: 'dismissTutorial' })} />}
            {confirm ? (
              <>
                <Text style={{ color: colors.bad, fontFamily: fonts.medium, fontSize: 14 }}>Bu atölye kapanacak ve yeni firma kurulunca kaydın silinecek. Emin misin?</Text>
                <Button
                  kind="bad"
                  label="Evet, yeni oyun başlat"
                  onPress={() => {
                    onClose();
                    restart();
                  }}
                />
              </>
            ) : (
              <Button kind="bad" label="Yeni oyun" onPress={() => setConfirm(true)} />
            )}
          </View>
        </View>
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
            <Button label="Yeni atölye kur" onPress={() => restart()} />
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
    const t = setTimeout(clearToast, toast.text.length > 60 ? 5200 : 2600);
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
  topbar: { paddingHorizontal: space(4), paddingTop: space(2), paddingBottom: space(2.5), backgroundColor: colors.primary, borderBottomWidth: 1.5, borderColor: colors.ink },
  header: { paddingHorizontal: space(4), paddingTop: space(2), paddingBottom: space(1), backgroundColor: colors.card, borderBottomWidth: 1.5, borderColor: colors.ink },
  company: { fontSize: 24, fontFamily: fonts.title, color: '#FFFFFF' },
  date: { fontSize: 12.5, color: '#CFF3EF', fontFamily: fonts.medium },
  tabbar: { flexDirection: 'row', borderTopWidth: 1.5, borderColor: colors.ink, backgroundColor: colors.card },
  tab: { flex: 1, alignItems: 'center', paddingTop: space(1.5), paddingBottom: space(1.5) },
  tabIcon: { paddingHorizontal: 9, paddingVertical: 2, borderRadius: 12, borderWidth: 1.5, borderColor: 'transparent' },
  tabIconActive: { backgroundColor: colors.accent, borderColor: colors.ink },
  tabLabel: { fontSize: 11.5, color: '#6B7080', marginTop: 1, fontFamily: fonts.medium },
  badge: { position: 'absolute', top: 2, right: 2, backgroundColor: colors.bad, borderRadius: 9, minWidth: 18, paddingHorizontal: 4, alignItems: 'center', borderWidth: 1.5, borderColor: colors.ink },
  badgeText: { color: '#fff', fontSize: 11, fontFamily: fonts.semi },
  backdrop: { flex: 1, backgroundColor: 'rgba(16,18,28,0.68)', justifyContent: 'center', padding: space(5) },
  sheet: { backgroundColor: colors.card, borderRadius: 12, padding: space(5), paddingTop: space(7), overflow: 'hidden', borderWidth: 1.5, borderBottomWidth: 5, borderColor: colors.ink },
  tape: { position: 'absolute', top: 0, left: 0, right: 0, height: 12, backgroundColor: colors.accent, borderBottomWidth: 1.5, borderColor: colors.ink },
  evKicker: { color: colors.primary, fontFamily: fonts.semi, fontSize: 13 },
  evTitle: { fontSize: 30, lineHeight: 32, fontFamily: fonts.title, color: colors.ink, marginTop: space(1) },
  evText: { fontSize: 16, color: colors.ink, lineHeight: 24, marginTop: space(2), fontFamily: fonts.body },
  mute: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  sceneToggle: { alignItems: 'center', paddingVertical: 4, backgroundColor: colors.ink },
  sceneToggleText: { fontSize: 12, color: '#FFFFFF', fontFamily: fonts.medium },
  goalStrip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space(4), paddingVertical: 6, backgroundColor: colors.accent, borderBottomWidth: 1.5, borderColor: colors.ink },
  goalText: { flex: 1, fontSize: 13.5, color: colors.ink, fontFamily: fonts.semi },
  tutorial: { backgroundColor: colors.primarySoft, borderBottomWidth: 1.5, borderColor: colors.ink, paddingHorizontal: space(4), paddingVertical: space(3) },
  tutorialKicker: { fontSize: 12, fontFamily: fonts.semi, color: colors.primary },
  tutorialText: { fontSize: 15, lineHeight: 21, fontFamily: fonts.body, color: colors.ink, marginTop: 2 },
  toast: { position: 'absolute', left: space(4), right: space(4), bottom: 84, padding: space(3), borderRadius: 10, backgroundColor: colors.ink, borderLeftWidth: 6 },
});
