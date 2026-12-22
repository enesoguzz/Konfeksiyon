import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import {
  QUALITY_TIERS,
  TRAITS,
  VISIT,
  WAGE_TIERS,
  formatTLShort,
  handleChance,
  hqPolicy,
  managerPay,
  policyLabel,
  siteAttention,
  siteDefById,
  sitePolicyOf,
  visitWait,
  visiting,
  type Manager,
  type QualityTier,
  type SiteDef,
  type SitePolicy,
  type WageTier,
} from '../../engine';
import { Bar, Button, Card, Muted, Pill, Row, styles } from '../components';
import { useGame, useGameState } from '../GameContext';
import { colors, fonts, space } from '../theme';

const huzurColor = (v: number) => (v < 0.4 ? colors.bad : v < 0.6 ? colors.warn : colors.good);
const same = (a: SitePolicy, b: SitePolicy) => a.wage === b.wage && a.overtime === b.overtime && a.quality === b.quality;

/** Müdürün sorunları sana getirmeden çözme oranı, söze dökülmüş hali */
function skillLabel(skill: number): string {
  const share = Math.round(handleChance(skill, 2) * 10);
  return `10 sorunun ${share}'${share === 6 ? 'sını' : share === 9 || share === 10 ? 'unu' : share === 3 || share === 4 ? 'ünü' : 'sini'} kendi çözer`;
}

function Label({ children }: { children: React.ReactNode }) {
  return <Text style={{ width: 62, fontFamily: fonts.medium, fontSize: 13, color: colors.inkSoft }}>{children}</Text>;
}

/** Ücret / mesai / kalite seçici. Şablonda da şubede de aynısı kullanılır. */
function PolicyEditor({ policy, onChange }: { policy: SitePolicy; onChange: (p: SitePolicy) => void }) {
  return (
    <View style={{ gap: space(2), marginTop: space(2) }}>
      <Row>
        <Label>Ücret</Label>
        {(Object.keys(WAGE_TIERS) as WageTier[]).map((k) => (
          <Button key={k} small kind={policy.wage === k ? 'primary' : 'ghost'} label={WAGE_TIERS[k].name} onPress={() => onChange({ ...policy, wage: k })} />
        ))}
      </Row>
      <Row>
        <Label>Mesai</Label>
        <Button small kind={!policy.overtime ? 'primary' : 'ghost'} label="Normal" onPress={() => onChange({ ...policy, overtime: false })} />
        <Button small kind={policy.overtime ? 'primary' : 'ghost'} label="Fazla mesai" onPress={() => onChange({ ...policy, overtime: true })} />
      </Row>
      <Row style={{ flexWrap: 'wrap' }}>
        <Label>Kalite</Label>
        {(Object.keys(QUALITY_TIERS) as QualityTier[]).map((k) => (
          <Button key={k} small kind={policy.quality === k ? 'primary' : 'ghost'} label={QUALITY_TIERS[k].name} onPress={() => onChange({ ...policy, quality: k })} />
        ))}
      </Row>
    </View>
  );
}

function policyEffect(p: SitePolicy): string {
  const parts: string[] = [];
  if (p.wage === 'low') parts.push('işçilik ucuz, kadro huzursuz');
  if (p.wage === 'high') parts.push('işçilik pahalı, kadro memnun');
  if (p.overtime) parts.push('üretim %20 fazla, kadro yorgun');
  if (p.quality === 'fast') parts.push('iş hızlı, defo çok');
  if (p.quality === 'strict') parts.push('defo yarı yarıya az, iş biraz ağır');
  return parts.length ? parts.join('; ') + '.' : 'Dengeli düzen: ne ucuz ne pahalı, sürpriz az.';
}

/** Bütün şubeler tek bakışta: kim yönetiyor, hangisi sana bakıyor */
export function SitesOverview({ onSelect }: { onSelect: (siteId: string) => void }) {
  const s = useGameState();
  if (s.sites.length === 0) return null;
  const rows = s.sites
    .map((site) => ({ site, def: siteDefById(site.defId), flag: siteAttention(s, site) }))
    .sort((a, b) => Number(!!b.flag) - Number(!!a.flag));
  const flagged = rows.filter((r) => r.flag).length;
  return (
    <Card icon="people" title="Şubeler ve müdürler" right={flagged > 0 ? <Pill text={`${flagged} şube sana bakıyor`} tone="warn" /> : <Pill text="Hepsi yolunda" tone="good" />}>
      <Muted>Gündelik işi müdürler çözer. Sana yalnızca çözemedikleri gelir; sorun aynı anda birden fazla kapını çalmaz.</Muted>
      {rows.map(({ site, def, flag }) => (
        <Pressable key={def.id} onPress={() => onSelect(def.id)} style={{ paddingVertical: space(2), borderTopWidth: 1, borderColor: colors.line, marginTop: space(2) }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={[styles.h, { flexShrink: 1 }]} numberOfLines={1}>
              {def.short}
              <Text style={styles.muted}>{site.manager ? ` · ${site.manager.name}` : ''}</Text>
            </Text>
            {flag ? <Pill text={flag} tone={flag === 'Huzursuz' ? 'warn' : 'bad'} /> : site.manager ? <Pill text={TRAITS[site.manager.trait].name} /> : null}
          </Row>
          <Row style={{ marginTop: 6 }}>
            <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.inkSoft, width: 44 }}>Huzur</Text>
            <Bar value={site.huzur} color={huzurColor(site.huzur)} />
            <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.inkSoft, width: 92, textAlign: 'right' }}>{site.policy ? 'Kendi düzeni' : 'Şablon'}</Text>
          </Row>
        </Pressable>
      ))}
    </Card>
  );
}

/** Şube şablonu: bir kez kur, bütün şubeler izlesin */
export function TemplateCard() {
  const s = useGameState();
  const { dispatch } = useGame();
  if (s.sites.length === 0) return null;
  const followers = s.sites.filter((x) => !x.policy).length;
  const hq = hqPolicy(s);
  return (
    <Card icon="clipboard" title="Şube şablonu" right={<Pill text={`${followers}/${s.sites.length} şube izliyor`} tone="accent" />}>
      <Muted>Yeni şube bu düzenle açılır. Burada yaptığın değişiklik, kendi düzeni olmayan bütün şubelere aynı anda işler.</Muted>
      <PolicyEditor policy={s.sitePolicy} onChange={(policy) => dispatch({ type: 'setTemplate', policy })} />
      <Muted>{policyEffect(s.sitePolicy)}</Muted>
      {!same(hq, s.sitePolicy) && (
        <View style={{ marginTop: space(3) }}>
          <Muted>Merter'deki atölyende bugün: {policyLabel(hq)}.</Muted>
          <View style={{ marginTop: space(2), alignSelf: 'flex-start' }}>
            <Button small kind="ghost" label="Merter'deki düzeni şablon yap" onPress={() => dispatch({ type: 'templateFromHq' })} />
          </View>
        </View>
      )}
    </Card>
  );
}

function Candidate({ m, def, onPick }: { m: Manager; def: SiteDef; onPick: () => void }) {
  const s = useGameState();
  const t = TRAITS[m.trait];
  return (
    <View style={{ borderTopWidth: 1, borderColor: colors.line, paddingVertical: space(2) }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={[styles.h, { flexShrink: 1 }]} numberOfLines={1}>
          {m.name}
        </Text>
        <Pill text={t.name} tone="accent" />
      </Row>
      <Muted>{t.note}</Muted>
      {m.quip ? <Text style={[styles.muted, { fontStyle: 'italic' }]}>{m.quip}</Text> : null}
      <Row style={{ justifyContent: 'space-between', marginTop: space(2) }}>
        <Muted>
          {skillLabel(m.skill)} · {formatTLShort(managerPay(s, def, m))}/ay
        </Muted>
        <Button small label="Ata" onPress={onPick} />
      </Row>
    </View>
  );
}

/** Açık bir şubenin yönetimi: müdür, düzen, sahaya inme, müdürün defteri */
export function SiteManagement({ def }: { def: SiteDef }) {
  const s = useGameState();
  const { dispatch } = useGame();
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState(false);
  const site = s.sites.find((x) => x.defId === def.id);
  if (!site) return null;
  const m = site.manager;
  const policy = sitePolicyOf(s, site);
  const here = visiting(s, site);
  const wait = visitWait(s);
  const halted = (site.haltedUntil ?? 0) >= s.day;
  const showPool = !m || picking;

  return (
    <View style={{ marginTop: space(4), paddingTop: space(3), borderTopWidth: 1.5, borderColor: colors.ink }}>
      {halted && (
        <Text style={{ color: colors.bad, fontFamily: fonts.semi, fontSize: 14, marginBottom: space(2) }}>
          Şube duruyor: {site.haltedUntil! - s.day + 1} gün sonra açılır.
        </Text>
      )}
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={styles.h}>Müdür</Text>
        {m ? <Pill text={TRAITS[m.trait].name} tone="accent" /> : <Pill text="Müdür yok" tone="bad" />}
      </Row>
      {m ? (
        <>
          <Text style={[styles.text, { marginTop: 4 }]}>{m.name}</Text>
          <Muted>{TRAITS[m.trait].note}</Muted>
          <Muted>
            {skillLabel(m.skill)} · {formatTLShort(managerPay(s, def, m))}/ay
          </Muted>
          <Row style={{ marginTop: space(2) }}>
            <Button small kind="ghost" label={picking ? 'Vazgeç' : 'Müdürü değiştir'} onPress={() => setPicking(!picking)} />
          </Row>
        </>
      ) : (
        <Text style={{ color: colors.warn, fontFamily: fonts.medium, fontSize: 14, marginTop: 4 }}>
          Usta başı vekâleten idare ediyor: verim düşük, defo fazla ve her sorun sana geliyor. Aşağıdan bir müdür ata.
        </Text>
      )}
      {showPool && (
        <View style={{ marginTop: space(2) }}>
          {m && <Muted>Yenisini atarsan {m.name} bir maaş tazminatla ayrılır.</Muted>}
          {s.managerPool.map((c) => (
            <Candidate
              key={c.id}
              m={c}
              def={def}
              onPick={() => {
                dispatch({ type: 'assignManager', siteId: def.id, candidateId: c.id });
                setPicking(false);
              }}
            />
          ))}
          {s.managerPool.length === 0 && <Muted>Bugün aday yok; yarın yeni başvurular gelir.</Muted>}
          <Muted>Adaylar iki haftada bir yenilenir.</Muted>
        </View>
      )}

      <Row style={{ marginTop: space(4) }}>
        <Text style={[styles.h, { width: 62 }]}>Huzur</Text>
        <Bar value={site.huzur} color={huzurColor(site.huzur)} height={10} />
        <Text style={[styles.h, { width: 44, textAlign: 'right' }]}>%{Math.round(site.huzur * 100)}</Text>
      </Row>
      <Muted>Huzur düştükçe verim düşer, zam ve iş bırakma konuşulur. Ücret, mesai ve müdürün huyu belirler.</Muted>

      <Row style={{ justifyContent: 'space-between', marginTop: space(4) }}>
        <Text style={styles.h}>Düzen</Text>
        <Pill text={site.policy ? 'Kendi düzeni' : 'Şablonu izliyor'} tone={site.policy ? 'warn' : 'good'} />
      </Row>
      <Muted>
        {policyLabel(policy).replace(/^./, (c) => c.toLocaleUpperCase('tr'))}. {policyEffect(policy)}
      </Muted>
      {editing ? (
        <>
          <PolicyEditor policy={policy} onChange={(p) => dispatch({ type: 'setSitePolicy', siteId: def.id, policy: p })} />
          <Row style={{ marginTop: space(2) }}>
            <Button small kind="ghost" label="Tamam" onPress={() => setEditing(false)} />
            {site.policy && <Button small kind="ghost" label="Şablona dön" onPress={() => dispatch({ type: 'setSitePolicy', siteId: def.id })} />}
          </Row>
        </>
      ) : (
        <Row style={{ marginTop: space(2) }}>
          <Button small kind="ghost" label="Bu şubeye özel düzen" onPress={() => setEditing(true)} />
          {site.policy && <Button small kind="ghost" label="Şablona dön" onPress={() => dispatch({ type: 'setSitePolicy', siteId: def.id })} />}
        </Row>
      )}

      <Row style={{ justifyContent: 'space-between', marginTop: space(4) }}>
        <Text style={styles.h}>Sahaya in</Text>
        {here && <Pill text={`${s.visit!.untilDay - s.day + 1} gün daha buradasın`} tone="accent" />}
      </Row>
      <Muted>
        {VISIT.days} gün işin başında durursun: üretim %15 artar, kadro toparlanır. Zorunlu değil; aynı anda tek şubede olabilirsin.
      </Muted>
      {!here && (
        <View style={{ marginTop: space(2), alignSelf: 'flex-start' }}>
          <Button small kind="ghost" disabled={wait > 0} label={wait > 0 ? `${wait} gün sonra çıkabilirsin` : 'Sahaya in'} onPress={() => dispatch({ type: 'visitSite', siteId: def.id })} />
        </View>
      )}

      {site.notes.length > 0 && (
        <>
          <Text style={[styles.h, { marginTop: space(4) }]}>Müdürün defteri</Text>
          {site.notes.map((n, i) => (
            <Muted key={`${n.day}-${i}`}>
              {s.day - n.day === 0 ? 'Bugün' : `${s.day - n.day} gün önce`}: {n.text}
            </Muted>
          ))}
        </>
      )}
    </View>
  );
}
