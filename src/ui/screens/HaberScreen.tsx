import React from 'react';
import { FlatList, ScrollView, Text, View } from 'react-native';
import { GOALS, formatTLShort } from '../../engine';
import { Bar, Card, Muted, Pill, Row, styles as c } from '../components';
import { useGameState } from '../GameContext';
import { colors, fonts, space } from '../theme';

const tone = { info: colors.ink, good: colors.good, bad: colors.bad, event: colors.primary, money: colors.inkSoft };

const stripEmoji = (t: string) => t.replace(/^[^\p{L}\p{N}"₺]+/u, '');

/** Hedef listesi: tamamlananlar, sıradaki ve ilerideki üç hedef */
function Goals() {
  const s = useGameState();
  const firstOpen = GOALS.findIndex((g) => !s.goalsDone.includes(g.id));
  return (
    <Card icon="star" title="Hedefler" right={<Pill text={`${s.goalsDone.length}/${GOALS.length}`} tone="accent" />}>
      {s.won && <Muted>Bütün hedefler tamam. Bundan sonrası keyif.</Muted>}
      {GOALS.map((g, i) => {
        const done = s.goalsDone.includes(g.id);
        const [cur, target] = g.progress(s);
        // Çok ilerideki hedefler kalabalık etmesin
        if (!done && firstOpen >= 0 && i > firstOpen + 3) return null;
        return (
          <View key={g.id} style={{ marginTop: space(2), opacity: done ? 0.55 : 1 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={[c.h, { flex: 1 }]}>{g.title}</Text>
              {done ? <Pill text="Tamam" tone="good" /> : <Muted>{g.money ? `${formatTLShort(cur)} / ${formatTLShort(target)}` : `${Math.min(cur, target)} / ${target}`}</Muted>}
            </Row>
            <Muted>{g.text}</Muted>
            {!done && i === firstOpen && (
              <Row style={{ marginTop: 4 }}>
                <Bar value={cur / target} color={colors.accent} height={8} />
              </Row>
            )}
          </View>
        );
      })}
      {firstOpen >= 0 && firstOpen + 4 < GOALS.length && <Muted>… ve {GOALS.length - firstOpen - 4} hedef daha.</Muted>}
    </Card>
  );
}

/** `only`: hedef listesi mi, olay defteri mi */
export function HaberScreen({ only }: { only: 'hedefler' | 'defter' }) {
  const s = useGameState();
  if (only === 'hedefler') {
    return (
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: space(4) }}>
        <Goals />
      </ScrollView>
    );
  }
  return (
    <FlatList
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ padding: space(4) }}
      data={s.log}
      keyExtractor={(_, i) => String(i)}
      renderItem={({ item }) => (
        <View style={{ flexDirection: 'row', paddingVertical: space(2), borderBottomWidth: 1, borderColor: colors.line }}>
          <Text style={[c.muted, { width: 44 }]}>G{item.day}</Text>
          <Text style={{ flex: 1, color: tone[item.kind], fontSize: 15, lineHeight: 21, fontFamily: fonts.body }}>{stripEmoji(item.text)}</Text>
        </View>
      )}
    />
  );
}
