import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { GOALS, MOTTOS, MOTTO_MAX, NAME_MAX, OWNER_MAX, SIGN_COLORS, WALL_PAINTS, dateLabel, facilityByLevel, formatTLShort } from '../../engine';
import { Bar, Button, Card, Muted, Row, Stat, styles } from '../components';
import { useGame, useGameState } from '../GameContext';
import { WorkshopScene } from '../scene/WorkshopScene';
import { isMuted, onMutedChange, setMuted } from '../sound';
import { colors, fonts, space } from '../theme';

/** Firma kartı (profil) ve oyun ayarları */
export function ProfilScreen() {
  const s = useGameState();
  const { restart, dispatch } = useGame();
  const [confirm, setConfirm] = useState(false);
  const [muted, setM] = useState(isMuted());
  useEffect(() => onMutedChange(setM), []);
  // Ad düzenleme taslağı (null: kapalı)
  const [draft, setDraft] = useState<{ company: string; owner: string } | null>(null);
  const [decor, setDecor] = useState(false);
  const [mottoDraft, setMottoDraft] = useState('');
  const saveNames = () => {
    if (draft && dispatch({ type: 'setProfile', companyName: draft.company, ownerName: draft.owner })) setDraft(null);
  };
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
              {s.profile.ownerName ? `Patron ${s.profile.ownerName} · ` : ''}
              {facilityByLevel(s.facilityLevel).name}
              {s.brand ? ` · ${s.brand.name}` : ''} · {dateLabel(s.day)}
            </Muted>
          </View>
          {!draft && <Button small kind="ghost" label="Düzenle" onPress={() => setDraft({ company: s.companyName, owner: s.profile.ownerName })} />}
        </Row>
        {draft && (
          <View style={{ marginTop: space(3), gap: space(2) }}>
            <Field label="Firma adı (tabelada yazar)" value={draft.company} onChange={(company) => setDraft({ ...draft, company })} max={NAME_MAX} />
            <Field label="Senin adın" value={draft.owner} onChange={(owner) => setDraft({ ...draft, owner })} max={OWNER_MAX} placeholder="Patronun adı" />
            <Row style={{ gap: space(2), marginTop: space(1) }}>
              <View style={{ flex: 1 }}>
                <Button label="Kaydet" disabled={!draft.company.trim()} onPress={saveNames} />
              </View>
              <Button kind="ghost" label="Vazgeç" onPress={() => setDraft(null)} />
            </Row>
          </View>
        )}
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

      <Card icon="building" title="Atölyem" right={<Button small kind="ghost" label={decor ? 'Tamam' : 'Kişiselleştir'} onPress={() => setDecor(!decor)} />}>
        <View style={{ borderRadius: 8, borderWidth: 1.5, borderColor: colors.ink, overflow: 'hidden' }}>
          <WorkshopScene state={s} closeUp running={false} />
        </View>
        {decor && (
          <View style={{ marginTop: space(3), gap: space(3) }}>
            <Swatches title="Duvar boyası" items={WALL_PAINTS} value={s.profile.wall} onPick={(wall) => dispatch({ type: 'setProfile', wall })} />
            <Swatches title="Levha rengi" items={SIGN_COLORS} value={s.profile.sign} onPick={(sign) => dispatch({ type: 'setProfile', sign })} />
            <View>
              <Text style={styles.h}>Levha yazısı</Text>
              <View style={{ gap: space(1.5), marginTop: space(1.5) }}>
                {MOTTOS.map((m) => {
                  const active = m === s.profile.motto;
                  return (
                    <Pressable key={m} onPress={() => dispatch({ type: 'setProfile', motto: m })} style={[local.motto, active && { backgroundColor: colors.accentSoft, borderColor: colors.ink }]} accessibilityRole="radio" accessibilityState={{ checked: active }}>
                      <Text style={{ fontFamily: fonts.titleSemi, fontSize: 16, color: colors.ink }}>{m}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Row style={{ gap: space(2), marginTop: space(2) }}>
                <TextInput
                  value={mottoDraft}
                  onChangeText={setMottoDraft}
                  placeholder="Kendi sözünü yaz"
                  placeholderTextColor={colors.inkSoft}
                  maxLength={MOTTO_MAX}
                  autoCapitalize="characters"
                  style={[local.input, { flex: 1 }]}
                />
                <Button
                  small
                  label="Levhaya yaz"
                  disabled={!mottoDraft.trim()}
                  onPress={() => {
                    if (dispatch({ type: 'setProfile', motto: mottoDraft })) setMottoDraft('');
                  }}
                />
              </Row>
            </View>
          </View>
        )}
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

function Field({ label, value, onChange, max, placeholder }: { label: string; value: string; onChange: (v: string) => void; max: number; placeholder?: string }) {
  return (
    <View>
      <Text style={[styles.muted, { marginBottom: 4 }]}>{label}</Text>
      <TextInput value={value} onChangeText={onChange} maxLength={max} placeholder={placeholder} placeholderTextColor={colors.inkSoft} autoCapitalize="words" accessibilityLabel={label} style={local.input} />
    </View>
  );
}

function Swatches({ title, items, value, onPick }: { title: string; items: readonly { id: string; name: string; color: string }[]; value: string; onPick: (id: string) => void }) {
  return (
    <View>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={styles.h}>{title}</Text>
        <Text style={styles.muted}>{items.find((i) => i.id === value)?.name}</Text>
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(1.5) }}>
        {items.map((it) => {
          const active = it.id === value;
          return (
            <Pressable key={it.id} onPress={() => onPick(it.id)} hitSlop={4} accessibilityRole="radio" accessibilityState={{ checked: active }} accessibilityLabel={`${title}: ${it.name}`} style={[local.swatchRing, active && { borderColor: colors.ink }]}>
              <View style={[local.swatch, { backgroundColor: it.color }]} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const local = StyleSheet.create({
  input: { minHeight: 46, borderWidth: 1.5, borderColor: colors.ink, borderRadius: 8, paddingHorizontal: space(3), paddingVertical: space(2), color: colors.ink, fontFamily: fonts.semi, fontSize: 16, backgroundColor: '#fff' },
  swatchRing: { width: 48, height: 48, borderRadius: 24, borderWidth: 2.5, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderBottomWidth: 3, borderColor: colors.ink },
  motto: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space(3), borderRadius: 8, borderWidth: 1.5, borderColor: colors.line },
});
