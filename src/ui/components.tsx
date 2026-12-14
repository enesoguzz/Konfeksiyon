import React from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { colors, radius, space } from './theme';

export function Card({ title, right, children, style }: { title?: string; right?: React.ReactNode; children?: React.ReactNode; style?: ViewStyle }) {
  return (
    <View style={[styles.card, style]}>
      {(title || right) && (
        <View style={styles.cardHead}>
          {title ? <Text style={styles.cardTitle}>{title}</Text> : <View />}
          {right}
        </View>
      )}
      {children}
    </View>
  );
}

type BtnKind = 'primary' | 'ghost' | 'good' | 'bad';
export function Button({ label, onPress, kind = 'primary', disabled, small }: { label: string; onPress: () => void; kind?: BtnKind; disabled?: boolean; small?: boolean }) {
  const bg = { primary: colors.ink, ghost: 'transparent', good: colors.good, bad: colors.bad }[kind];
  const fg = kind === 'ghost' ? colors.ink : '#fff';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.btn,
        small && styles.btnSmall,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        kind === 'ghost' && { borderWidth: 1, borderColor: colors.line },
      ]}
    >
      <Text style={[styles.btnText, small && { fontSize: 13 }, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Bar({ value, color = colors.ink, height = 8 }: { value: number; color?: string; height?: number }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={[styles.barBg, { height }]}>
      <View style={{ width: `${v * 100}%`, height, backgroundColor: color, borderRadius: height }} />
    </View>
  );
}

export function Stat({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' | 'warn' }) {
  const color = tone ? colors[tone] : colors.ink;
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, { color }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

export function Row({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space(2) }, style]}>{children}</View>;
}

export function Muted({ children }: { children: React.ReactNode }) {
  return <Text style={styles.muted}>{children}</Text>;
}

export function Pill({ text, tone = 'ink' }: { text: string; tone?: 'ink' | 'good' | 'bad' | 'warn' | 'accent' }) {
  const map = {
    ink: [colors.line, colors.ink],
    good: [colors.goodSoft, colors.good],
    bad: [colors.badSoft, colors.bad],
    warn: [colors.warnSoft, colors.warn],
    accent: [colors.accentSoft, colors.accent],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Text style={[styles.pillText, { color: fg }]}>{text}</Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius,
    padding: space(4),
    marginBottom: space(3),
    borderWidth: 1,
    borderColor: colors.line,
  },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space(2) },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  btn: { paddingVertical: space(3), paddingHorizontal: space(4), borderRadius: 10, alignItems: 'center' },
  btnSmall: { paddingVertical: space(1.5), paddingHorizontal: space(3) },
  btnText: { fontWeight: '700', fontSize: 15 },
  barBg: { backgroundColor: colors.line, borderRadius: 8, overflow: 'hidden', flex: 1 },
  stat: { flex: 1, minWidth: 90 },
  statLabel: { fontSize: 11, color: colors.inkSoft, textTransform: 'uppercase', letterSpacing: 0.5 },
  statValue: { fontSize: 18, fontWeight: '800', color: colors.ink, marginTop: 2 },
  muted: { color: colors.inkSoft, fontSize: 13 },
  pill: { paddingHorizontal: space(2), paddingVertical: 2, borderRadius: 999 },
  pillText: { fontSize: 11, fontWeight: '700' },
  text: { color: colors.ink, fontSize: 14 },
  h: { color: colors.ink, fontSize: 15, fontWeight: '700' },
});
