import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { Icon, type IconName } from './icons';
import { colors, fonts, radius, space } from './theme';

/** `info`: uzun açıklama. Kart kalabalık durmasın diye "?" düğmesine basılınca açılır. */
export function Card({ title, icon, right, info, children, style }: { title?: string; icon?: IconName; right?: React.ReactNode; info?: string; children?: React.ReactNode; style?: ViewStyle }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.card, style]}>
      {(title || right || info) && (
        <View style={styles.cardHead}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
            {icon && <Icon name={icon} size={18} color={colors.primary} />}
            {title ? <Text style={styles.cardTitle}>{title}</Text> : null}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {right}
            {info && (
              <Pressable onPress={() => setOpen((v) => !v)} hitSlop={12} style={[styles.infoBtn, open && { backgroundColor: colors.primarySoft }]} accessibilityRole="button" accessibilityLabel={open ? 'Açıklamayı gizle' : 'Açıklamayı göster'}>
                <Text style={styles.infoBtnText}>?</Text>
              </Pressable>
            )}
          </View>
        </View>
      )}
      {info && open && (
        <View style={styles.infoBox}>
          <Text style={styles.muted}>{info}</Text>
        </View>
      )}
      {children}
    </View>
  );
}

/** Bir sekmenin içindeki alt bölümler arasında geçiş */
export function Segments<T extends string>({ items, value, onChange }: { items: { id: T; label: string; badge?: number }[]; value: T; onChange: (id: T) => void }) {
  return (
    <View style={styles.segments}>
      {items.map((it) => {
        const active = it.id === value;
        return (
          <Pressable key={it.id} onPress={() => onChange(it.id)} style={[styles.segment, active && styles.segmentActive]} accessibilityRole="tab" accessibilityState={{ selected: active }}>
            <Text style={[styles.segmentText, active && { color: colors.ink, fontFamily: fonts.semi }]}>
              {it.label}
              {it.badge ? ` · ${it.badge}` : ''}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type BtnKind = 'primary' | 'ghost' | 'good' | 'bad';
export function Button({ label, onPress, kind = 'primary', disabled, small }: { label: string; onPress: () => void; kind?: BtnKind; disabled?: boolean; small?: boolean }) {
  // Basılabilir hissi: mürekkep kontur ve altta kalın kenar
  const bg = { primary: colors.accent, ghost: colors.card, good: colors.good, bad: colors.card }[kind];
  const fg = kind === 'good' ? '#fff' : kind === 'bad' ? colors.bad : colors.ink;
  const edge = kind === 'bad' ? colors.bad : colors.ink;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={small ? 6 : undefined}
      style={({ pressed }) => [
        styles.btn,
        small && styles.btnSmall,
        { backgroundColor: bg, borderColor: edge, opacity: disabled ? 0.4 : 1 },
        pressed && !disabled && styles.btnPressed,
      ]}
    >
      <Text style={[styles.btnText, small && { fontSize: 13.5 }, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Bar({ value, color = colors.primary, height = 6 }: { value: number; color?: string; height?: number }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={[styles.barBg, { height, borderRadius: height / 2 }]}>
      <View style={{ width: `${v * 100}%`, height, backgroundColor: color, borderRadius: height / 2 }} />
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
    ink: ['#E2E8E8', colors.ink],
    good: [colors.goodSoft, colors.good],
    bad: [colors.badSoft, colors.bad],
    warn: [colors.warnSoft, colors.warn],
    accent: [colors.accent, colors.ink],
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
    borderWidth: 1.5,
    borderColor: colors.ink,
    borderBottomWidth: 4,
  },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space(2), gap: space(2) },
  infoBtn: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  infoBtnText: { fontFamily: fonts.semi, fontSize: 14, color: colors.inkSoft },
  infoBox: { backgroundColor: colors.bg, borderRadius: 8, padding: space(2.5), marginBottom: space(2) },
  segments: { flexDirection: 'row', backgroundColor: colors.card, borderBottomWidth: 1.5, borderColor: colors.ink, paddingHorizontal: space(2) },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderBottomWidth: 3, borderColor: 'transparent' },
  segmentActive: { borderColor: colors.accent },
  segmentText: { fontFamily: fonts.medium, fontSize: 14.5, color: colors.inkSoft },
  cardTitle: { fontSize: 19, fontFamily: fonts.title, color: colors.ink },
  section: { fontSize: 20, fontFamily: fonts.title, color: colors.ink },
  btn: { minHeight: 48, justifyContent: 'center', paddingVertical: space(2.5), paddingHorizontal: space(4), borderRadius: 9, alignItems: 'center', borderWidth: 1.5, borderBottomWidth: 4 },
  btnPressed: { borderBottomWidth: 1.5, marginTop: 2.5 },
  btnSmall: { minHeight: 38, paddingVertical: space(1.25), paddingHorizontal: space(3), borderBottomWidth: 3 },
  btnText: { fontFamily: fonts.semi, fontSize: 15 },
  barBg: { backgroundColor: '#DDE5E5', overflow: 'hidden', flex: 1 },
  stat: { flex: 1, minWidth: 80 },
  statLabel: { fontSize: 12, color: colors.inkSoft, fontFamily: fonts.medium },
  statValue: { fontSize: 22, fontFamily: fonts.title, color: colors.ink, marginTop: 0 },
  muted: { color: colors.inkSoft, fontSize: 13, fontFamily: fonts.body, lineHeight: 18 },
  pill: { paddingHorizontal: space(2), paddingVertical: 2, borderRadius: 20 },
  pillText: { fontSize: 12, fontFamily: fonts.semi },
  text: { color: colors.ink, fontSize: 15, fontFamily: fonts.body },
  h: { color: colors.ink, fontSize: 16, fontFamily: fonts.semi },
});
