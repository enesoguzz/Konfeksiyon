import React, { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import {
  BRAND_LAUNCH_COST,
  BRAND_MIN_LEVEL,
  PRICE_TIERS,
  PRODUCTS,
  freeStock,
  SITES,
  brandChannels,
  brandMarkup,
  channelDemand,
  facilityByLevel,
  formatTL,
  formatTLShort,
  inTransit,
  productById,
  siteBlocker,
  siteMonthlyCost,
  siteOutput,
  siteSetupCost,
  siteUnitCost,
  productMarketPrice,
  type FactorySiteDef,
  type PriceTier,
  type RegionId,
  type SiteDef,
  type StoreSiteDef,
} from '../../engine';
import { Bar, Button, Card, Muted, Pill, Row, Stat, styles } from '../components';
import { useGame, useGameState } from '../GameContext';
import { MapView } from '../map/MapView';
import { colors, fonts, space } from '../theme';
import { SiteManagement, SitesOverview, TemplateCard } from './SubeYonetimi';

const REGIONS: { id: RegionId; label: string }[] = [
  { id: 'istanbul', label: 'İstanbul' },
  { id: 'turkiye', label: 'Türkiye' },
  { id: 'dunya', label: 'Dünya' },
];

const pct = (v: number) => `%${Math.round(v * 100)}`;

export function HaritaScreen() {
  const s = useGameState();
  const [region, setRegion] = useState<RegionId>('istanbul');
  const [selected, setSelected] = useState<string>('merter');
  const def = SITES.find((d) => d.id === selected);
  const inRegion = SITES.filter((d) => d.region === region);
  const openCount = (r: RegionId) => s.sites.filter((x) => SITES.find((d) => d.id === x.defId)?.region === r).length;

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: space(4) }}>
      <View style={{ flexDirection: 'row', marginBottom: space(2), borderWidth: 1.5, borderBottomWidth: 4, borderColor: colors.ink, borderRadius: 10, overflow: 'hidden' }}>
        {REGIONS.map((r, i) => {
          const active = r.id === region;
          const n = openCount(r.id);
          return (
            <Pressable
              key={r.id}
              onPress={() => {
                setRegion(r.id);
                setSelected('merter');
              }}
              style={{ flex: 1, paddingVertical: space(2), alignItems: 'center', backgroundColor: active ? colors.accent : colors.card, borderLeftWidth: i === 0 ? 0 : 1.5, borderColor: colors.ink }}
            >
              <Text style={{ fontFamily: fonts.semi, fontSize: 14, color: colors.ink }}>
                {r.label}
                {n > 0 ? ` · ${n}` : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={{ marginBottom: space(3), backgroundColor: colors.card, borderRadius: 10, overflow: 'hidden', borderWidth: 1.5, borderBottomWidth: 4, borderColor: colors.ink }}>
        <MapView state={s} region={region} selected={selected} onSelect={setSelected} />
      </View>

      {def ? def.kind === 'factory' ? <FactoryCard def={def} /> : <StoreCard def={def} /> : <HqCard />}

      <SitesOverview
        onSelect={(id) => {
          const d = SITES.find((x) => x.id === id);
          if (d) setRegion(d.region);
          setSelected(id);
        }}
      />
      <TemplateCard />
      <Card icon="map" title={region === 'istanbul' ? 'İstanbul\'daki yerler' : region === 'turkiye' ? 'Anadolu\'daki yerler' : 'Yurt dışı'}>
        {inRegion.map((d) => {
          const open = s.sites.some((x) => x.defId === d.id);
          const blocker = open ? undefined : siteBlocker(s, d);
          return (
            <Pressable key={d.id} onPress={() => setSelected(d.id)} style={{ paddingVertical: space(2), borderTopWidth: 1, borderColor: colors.line }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={[styles.h, { flex: 1 }]} numberOfLines={1}>
                  {d.name}
                </Text>
                {open ? <Pill text="Açık" tone="good" /> : blocker ? <Pill text="Kilitli" /> : <Pill text={formatTLShort(siteSetupCost(s, d))} tone="accent" />}
              </Row>
              <Muted>{d.kind === 'factory' ? 'Fabrika' : 'Mağaza'}{blocker ? ` · ${blocker}` : ''}</Muted>
            </Pressable>
          );
        })}
      </Card>

      <BrandCard />
    </ScrollView>
  );
}

function HqCard() {
  const s = useGameState();
  const f = facilityByLevel(s.facilityLevel);
  const factories = s.sites.filter((x) => SITES.find((d) => d.id === x.defId)?.kind === 'factory').length;
  return (
    <Card icon="star" title={`Merter · ${f.name}`} right={<Pill text="Merkez" tone="accent" />}>
      <Muted>
        Her şey buradan yönetiliyor. Şube fabrikalarının malı buradaki depoya gelir; mağazalar da malı buradan çeker. Haritadaki bir yere dokunarak ayrıntısını gör.
      </Muted>
      <Row style={{ marginTop: space(3) }}>
        <Stat label="Fabrika" value={String(factories)} />
        <Stat label="Mağaza" value={String(s.sites.length - factories)} />
        <Stat label="Yoldaki mal" value={`${inTransit(s)}`} />
      </Row>
    </Card>
  );
}

function Requirements({ def }: { def: SiteDef }) {
  const s = useGameState();
  const blocker = siteBlocker(s, def);
  return (
    <>
      <Row style={{ marginTop: space(3) }}>
        <Stat label="Açılış" value={formatTLShort(siteSetupCost(s, def))} tone={s.cash < siteSetupCost(s, def) ? 'bad' : undefined} />
        <Stat label="Aylık gider" value={formatTLShort(siteMonthlyCost(s, def))} />
      </Row>
      {blocker && <Text style={{ color: colors.warn, fontFamily: fonts.medium, fontSize: 14, marginTop: space(2) }}>{blocker}</Text>}
    </>
  );
}

function FactoryCard({ def }: { def: FactorySiteDef }) {
  const s = useGameState();
  const { dispatch } = useGame();
  const site = s.sites.find((x) => x.defId === def.id);
  const blocker = siteBlocker(s, def);

  if (!site) {
    return (
      <Card icon="building" title={def.name} right={<Pill text="Fabrika" />}>
        <Muted>{def.description}</Muted>
        <Muted>
          Üretir: {def.products.map((id) => productById(id).name).join(', ')} · Mal {def.shipDays > 0 ? `${def.shipDays} günde` : 'aynı gün'} depoda
        </Muted>
        <Requirements def={def} />
        <View style={{ marginTop: space(3) }}>
          <Button label="Fabrikayı aç" disabled={!!blocker} onPress={() => dispatch({ type: 'openSite', siteId: def.id })} />
        </View>
      </Card>
    );
  }

  const pid = site.productId;
  const daily = pid ? siteOutput(s, site, def, pid) : 0;
  const unit = pid ? siteUnitCost(s, def, pid) : 0;
  return (
    <Card icon="building" title={def.name} right={<Pill text="Açık" tone="good" />}>
      <Muted>{def.description}</Muted>
      <Text style={[styles.h, { marginTop: space(3) }]}>Ne dikilsin?</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(2) }}>
        {def.products.map((id) => (
          <Button key={id} small kind={pid === id ? 'primary' : 'ghost'} label={productById(id).name} onPress={() => dispatch({ type: 'setSiteProduction', siteId: def.id, productId: id, rate: site.rate || 0.5 })} />
        ))}
      </View>
      <Text style={[styles.h, { marginTop: space(3) }]}>Kapasite kullanımı</Text>
      <Row style={{ marginTop: space(2) }}>
        {[0, 0.25, 0.5, 1].map((r) => (
          <Button key={r} small kind={site.rate === r ? 'primary' : 'ghost'} label={r === 0 ? 'Dur' : pct(r)} onPress={() => dispatch({ type: 'setSiteProduction', siteId: def.id, productId: pid, rate: r })} />
        ))}
      </Row>
      {pid ? (
        <>
          <Row style={{ marginTop: space(3), alignItems: 'flex-start' }}>
            <Stat label="Günlük" value={`${daily} adet`} />
            <Stat label="Birim maliyet" value={formatTL(unit)} />
            <Stat label="Toptan fiyat" value={formatTL(productMarketPrice(s, pid))} />
          </Row>
          <Muted>
            Günlük üretim gideri {formatTL(daily * unit)}; kasadan peşin çıkar. Yolda {inTransit(s, pid)} adet, depoda {s.stock.good[pid] ?? 0} adet {productById(pid).name} var.
          </Muted>
        </>
      ) : (
        <Muted>Hat boş bekliyor. Bir ürün seç.</Muted>
      )}
      <SiteManagement def={def} />
      <Row style={{ marginTop: space(3), justifyContent: 'space-between' }}>
        <Muted>Aylık sabit gider (müdür dahil): {formatTL(siteMonthlyCost(s, def))}</Muted>
        <Button small kind="bad" label="Kapat" onPress={() => dispatch({ type: 'closeSite', siteId: def.id })} />
      </Row>
    </Card>
  );
}

function StoreCard({ def }: { def: StoreSiteDef }) {
  const s = useGameState();
  const { dispatch } = useGame();
  const open = s.sites.some((x) => x.defId === def.id);
  const blocker = siteBlocker(s, def);
  const ch = brandChannels(s).find((c) => c.id === def.id);
  return (
    <Card icon="store" title={def.name} right={open ? <Pill text="Açık" tone="good" /> : <Pill text="Mağaza" />}>
      <Muted>{def.description}</Muted>
      <Row style={{ marginTop: space(3), alignItems: 'flex-start' }}>
        <Stat label="Yaya trafiği" value={def.traffic >= 250 ? 'Çok yoğun' : def.traffic >= 150 ? 'Yoğun' : 'Orta'} />
        <Stat label="Fiyat" value={`×${def.priceMul.toFixed(2).replace('.', ',')}`} />
        <Stat label="Prestij" value={def.prestige >= 2.5 ? 'Çok yüksek' : def.prestige >= 1.5 ? 'Yüksek' : 'Normal'} />
      </Row>
      {open && ch ? (
        <>
          <Muted>
            Bugünkü itibarla günde yaklaşık {Math.round(channelDemand(s, ch))} müşteri mal arıyor. Raf depodan beslenir; depoda mal yoksa satış da olmaz.
          </Muted>
          <SiteManagement def={def} />
          <Row style={{ marginTop: space(3), justifyContent: 'space-between' }}>
            <Muted>Aylık kira, kadro ve müdür: {formatTL(siteMonthlyCost(s, def))}</Muted>
            <Button small kind="bad" label="Kapat" onPress={() => dispatch({ type: 'closeSite', siteId: def.id })} />
          </Row>
        </>
      ) : (
        <>
          <Requirements def={def} />
          <View style={{ marginTop: space(3) }}>
            <Button label="Mağazayı aç" disabled={!!blocker} onPress={() => dispatch({ type: 'openSite', siteId: def.id })} />
          </View>
        </>
      )}
    </Card>
  );
}

function BrandCard() {
  const s = useGameState();
  const { dispatch } = useGame();
  const [name, setName] = useState('');
  const b = s.brand;

  if (!b) {
    const locked = s.facilityLevel < BRAND_MIN_LEVEL;
    return (
      <Card icon="tag" title="Kendi markan">
        <Muted>
          Başkasının etiketini dikmek yerine kendi etiketini dik. Marka kurunca depodaki mallar internetten satılmaya başlar; haritada mağaza açtıkça satış da, markanın itibarı da büyür.
        </Muted>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Marka adı"
          placeholderTextColor={colors.inkSoft}
          style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 4, padding: space(3), marginVertical: space(2), color: colors.ink, fontFamily: fonts.body, fontSize: 16 }}
        />
        <Button label={`Markayı kur · ${formatTLShort(BRAND_LAUNCH_COST * s.market.priceLevel)}`} disabled={locked} onPress={() => dispatch({ type: 'launchBrand', name })} />
        {locked && <Muted>Önce ana atölye "{facilityByLevel(BRAND_MIN_LEVEL).name}" seviyesine çıkmalı.</Muted>}
      </Card>
    );
  }

  const channels = brandChannels(s);
  const shelf = PRODUCTS.filter((p) => (s.stock.good[p.id] ?? 0) > 0);
  const stockedUnits = shelf.reduce((a, p) => a + (b.offShelf[p.id] ? 0 : freeStock(s, p.id)), 0);
  return (
    <Card icon="tag" title={b.name} right={<Pill text="Marka" tone="accent" />}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={styles.h}>Marka itibarı</Text>
        <Text style={styles.h}>%{(b.awareness * 100).toFixed(1).replace('.', ',')}</Text>
      </Row>
      <Row style={{ marginTop: 4 }}>
        <Bar value={b.awareness} color={colors.accent} height={10} />
      </Row>
      <Muted>Satış yaptıkça artar, raf boş kalırsa söner. İtibar yükseldikçe etikete daha çok para verilir ve yeni semtler açılır.</Muted>
      <Row style={{ marginTop: space(3), alignItems: 'flex-start' }}>
        <Stat label="Fiyat çarpanı" value={`×${(brandMarkup(b.awareness, s.investments) * PRICE_TIERS[b.priceTier].price).toFixed(2).replace('.', ',')}`} />
        <Stat label="Son 30 gün" value={formatTLShort(b.recentRevenue)} tone="good" />
        <Stat label="Toplam satış" value={`${b.unitsSold}`} />
      </Row>
      <Text style={[styles.h, { marginTop: space(3) }]}>Satış kanalları</Text>
      {channels.map((c) => (
        <Row key={c.id} style={{ justifyContent: 'space-between', marginTop: 4 }}>
          <Text style={styles.text}>{c.name}</Text>
          <Muted>günde ~{Math.round(channelDemand(s, c))} adet talep</Muted>
        </Row>
      ))}
      <Text style={[styles.h, { marginTop: space(3) }]}>Fiyat politikası</Text>
      <Row style={{ marginTop: space(2) }}>
        {(Object.keys(PRICE_TIERS) as PriceTier[]).map((k) => (
          <Button key={k} small kind={b.priceTier === k ? 'primary' : 'ghost'} label={PRICE_TIERS[k].name} onPress={() => dispatch({ type: 'setPriceTier', tier: k })} />
        ))}
      </Row>
      <Muted>{PRICE_TIERS[b.priceTier].note}</Muted>

      <Text style={[styles.h, { marginTop: space(3) }]}>Raf</Text>
      <Muted>Mağazalar yalnızca rafa koyduğun ve siparişe ayrılmamış malı satar. Mevsimi geçen mal rafta ağır döner.</Muted>
      {shelf.map((p) => {
        const on = !b.offShelf[p.id];
        return (
          <Row key={p.id} style={{ justifyContent: 'space-between', marginTop: space(2) }}>
            <Text style={[styles.text, { flex: 1 }]}>
              {p.name} <Text style={styles.muted}>· satılabilir {freeStock(s, p.id)} / depoda {s.stock.good[p.id] ?? 0}</Text>
            </Text>
            <Button small kind={on ? 'primary' : 'ghost'} label={on ? 'Rafta' : 'Depoda tut'} onPress={() => dispatch({ type: 'setShelf', productId: p.id, on: !on })} />
          </Row>
        );
      })}
      {stockedUnits === 0 && <Text style={{ color: colors.warn, fontFamily: fonts.medium, fontSize: 14, marginTop: space(2) }}>Rafta satacak mal yok. Atölyeden stoğa üret ya da bir fabrikadan mal getir.</Text>}
      <Row style={{ marginTop: space(3) }}>
        {[250_000, 1_000_000].map((v) => (
          <Button key={v} small kind="ghost" label={`Reklam ${formatTLShort(v)}`} onPress={() => dispatch({ type: 'runCampaign', budget: v })} />
        ))}
      </Row>
    </Card>
  );
}
