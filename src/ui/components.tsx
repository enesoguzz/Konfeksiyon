import React from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { Icon, type IconName } from './icons';
import { colors, fonts, radius, space } from './theme';

export function Card({ title, icon, right, children, style }: { title?: string; icon?: IconName; right?: React.ReactNode; children?: React.ReactNode; style?: ViewStyle }) {
  return (
    <View style={[styles.card, style]}>
      {(title || right) && (
        <View style={styles.cardHead}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
            {icon && <Icon name={icon} size={18} color={colors.primary} />}
            {title ? <Text style={styles.cardTitle}>{title}</Text> : null}
          </View>
          {right}
        </View>
      )}
      {children}
    </View>
  );
}

type BtnKind = 'primary' | 'ghost' | 'good' | 'bad';
export function Button({ label, onPress, kind = 'primary', disabled, small }: { label: string; onPress: () => void; kind?: BtnKind; disabled?: boolean; small?: boolean }) {
  const bg = { primary: colors.primary, ghost: 'transparent', good: colors.good, bad: 'transparent' }[kind];
  const fg = kind === 'ghost' ? colors.ink : kind === 'bad' ? colors.bad : '#fff';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.btn,
        small && styles.btnSmall,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        kind === 'ghost' && { borderWidth: 1, borderColor: '#BDBAB0' },
        kind === 'bad' && { borderWidth: 1, borderColor: colors.bad },
      ]}
    >
      <Text style={[styles.btnText, small && { fontSize: 13 }, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Bar({ value, color = colors.primary, height = 6 }: { value: number; color?: string; height?: number }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={[styles.barBg, { height }]}>
      <View style={{ width: `${v * 100}%`, height, backgroundColor: color }} />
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

export function SectionTitle({ children, icon }: { children: React.ReactNode; icon?: IconName }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: space(2), marginTop: space(1) }}>
      {icon && <Icon name={icon} size={18} color={colors.primary} />}
      <Text style={styles.section}>{children}</Text>
    </View>
  );
}

export function Pill({ text, tone = 'ink' }: { text: string; tone?: 'ink' | 'good' | 'bad' | 'warn' | 'accent' }) {
  const map = {
    ink: [colors.line, colors.ink],
    good: [colors.goodSoft, colors.good],
    bad: [colors.badSoft, colors.bad],
    warn: [colors.warnSoft, colors.warn],
    accent: [colors.accentSoft, '#6E5308'],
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
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space(2), gap: space(2) },
  cardTitle: { fontSize: 19, fontFamily: fonts.title, color: colors.ink },
  section: { fontSize: 20, fontFamily: fonts.title, color: colors.ink },
  btn: { paddingVertical: space(3), paddingHorizontal: space(4), borderRadius: 4, alignItems: 'center' },
  btnSmall: { paddingVertical: space(1.5), paddingHorizontal: space(3) },
  btnText: { fontFamily: fonts.semi, fontSize: 15 },
  barBg: { backgroundColor: '#E2E0D8', overflow: 'hidden', flex: 1 },
  stat: { flex: 1, minWidth: 80 },
  statLabel: { fontSize: 12, color: colors.inkSoft, fontFamily: fonts.medium },
  statValue: { fontSize: 22, fontFamily: fonts.title, color: colors.ink, marginTop: 0 },
  muted: { color: colors.inkSoft, fontSize: 13, fontFamily: fonts.body, lineHeight: 18 },
  pill: { paddingHorizontal: space(2), paddingVertical: 2, borderRadius: 3 },
  pillText: { fontSize: 12, fontFamily: fonts.semi },
  text: { color: colors.ink, fontSize: 15, fontFamily: fonts.body },
  h: { color: colors.ink, fontSize: 16, fontFamily: fonts.semi },
});
