import React from 'react';
import { FlatList, Text, View } from 'react-native';
import { styles as c } from '../components';
import { useGameState } from '../GameContext';
import { colors, space } from '../theme';

const tone = { info: colors.ink, good: colors.good, bad: colors.bad, event: colors.accent, money: colors.inkSoft };

export function HaberScreen() {
  const s = useGameState();
  return (
    <FlatList
      contentContainerStyle={{ padding: space(4) }}
      data={s.log}
      keyExtractor={(_, i) => String(i)}
      renderItem={({ item }) => (
        <View style={{ flexDirection: 'row', paddingVertical: space(2), borderBottomWidth: 1, borderColor: colors.line }}>
          <Text style={[c.muted, { width: 44 }]}>G{item.day}</Text>
          <Text style={{ flex: 1, color: tone[item.kind], fontSize: 14, lineHeight: 20 }}>{item.text}</Text>
        </View>
      )}
    />
  );
}
