import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import {
  formatTL,
  formatTLShort,
  missingMaterialCost,
  offerEstimate,
  orderCutQuantity,
  orderValue,
  productById,
  readyForOrder,
  type GameState,
  type Order,
} from '../../engine';
import { Bar, Button, Card, Muted, Pill, Row, SectionTitle, styles } from '../components';
import { useGame, useGameState } from '../GameContext';
import { colors, fonts, space } from '../theme';

function clientOf(s: GameState, o: Order) {
  return s.clients.find((c) => c.id === o.clientId)!;
}

function vadeText(o: Order) {
  return o.paymentTermDays === 0 ? 'Peşin' : `${o.paymentTermDays} gün vade`;
}

export function SiparisScreen() {
  const s = useGameState();
  const offers = s.orders.filter((o) => o.status === 'offered');
  const active = s.orders.filter((o) => o.status === 'accepted');
  const done = s.orders.filter((o) => o.status === 'delivered').slice(-5).reverse();

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: space(4) }}>
      <SectionTitle icon="clipboard">Gelen teklifler</SectionTitle>
      {offers.length === 0 && <Muted>Şu an teklif yok. Telefon çalar, merak etme.</Muted>}
      {offers.map((o) => (
        <OfferCard key={o.id} o={o} />
      ))}

      <SectionTitle icon="scissors">Aktif siparişler</SectionTitle>
      {active.length === 0 && <Muted>Aktif sipariş yok.</Muted>}
      {active.map((o) => (
        <ActiveCard key={o.id} o={o} />
      ))}

      {done.length > 0 && (
        <Card icon="box" title="Son teslimatlar">
          {done.map((o) => (
            <Muted key={o.id}>
              {clientOf(s, o).name}: {o.deliveredQty} {productById(o.productId).name} · gün {o.deliveredDay}
            </Muted>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

function OfferCard({ o }: { o: Order }) {
  const s = useGameState();
  const { dispatch } = useGame();
  const c = clientOf(s, o);
  const p = productById(o.productId);
  const est = offerEstimate(s, o);
  const left = o.dueDay - s.day;
  const siteOnly = p.minLevel > s.facilityLevel;
  const stars = Math.round(c.reliability * 5);
  const fitTone = est.fits === 'yes' ? colors.good : est.fits === 'tight' ? colors.warn : colors.bad;
  const fitText = est.fits === 'yes' ? 'Yetişir' : est.fits === 'tight' ? `Sıkışık, önce ${est.queueDays} günlük iş var` : 'Bu kapasiteyle yetişmez';
  const costText = siteOnly
    ? `Şube fabrikasından gelen stokla teslim edilir. Üretim ve nakliye ~${formatTLShort(est.materialCost)}.`
    : o.isFason
      ? `Kumaş müşteriden, sadece işçilik. Bu sürede atölyenin gideri ~${formatTLShort(est.runningCost)}.`
      : `Malzeme ~${formatTLShort(est.materialCost)} (peşin), bu sürede atölyenin gideri ~${formatTLShort(est.runningCost)}.`;
  return (
    <Card
      title={`${o.quantity} × ${p.name}`}
      right={<Row>{o.isFason && <Pill text="Fason" tone="accent" />}<Pill text={vadeText(o)} tone={o.paymentTermDays > 90 ? 'warn' : 'ink'} /></Row>}
      info={`Birim ${formatTL(o.unitPrice)}, toplam ${formatTL(orderValue(o))}. Günde ${est.daily} adet çıkar. ${costText} Gecikme cezası günlük %${(o.latePenaltyRate * 100).toFixed(1)}. Müşterinin ödeme güveni ${stars}/5.`}
    >
      <Text style={styles.text}>
        {c.name} <Text style={{ color: stars <= 2 ? colors.bad : colors.inkSoft, fontSize: 13 }}>· güven {stars}/5</Text>
      </Text>
      <Row style={{ marginTop: space(2), alignItems: 'flex-start' }}>
        <Fact label="Tahmini kalan" value={formatTLShort(est.profit)} color={est.profit >= 0 ? colors.ink : colors.bad} />
        <Fact label="Teslim" value={`${left} gün`} />
        <Fact label="Üretim" value={`~${est.productionDays} gün`} color={fitTone} />
      </Row>
      <Text style={{ color: fitTone, fontSize: 14, fontFamily: fonts.semi, marginTop: space(2) }}>{fitText}</Text>
      <Muted>
        {o.paymentTermDays > 0 ? `Para teslimden ${o.paymentTermDays} gün sonra` : 'Teslimde nakit'} · teklif {Math.max(0, o.offerExpiresDay - s.day)} gün geçerli
      </Muted>
      <Row style={{ marginTop: space(3) }}>
        <View style={{ flex: 1 }}>
          <Button kind="good" label="Kabul" onPress={() => dispatch({ type: 'acceptOrder', orderId: o.id })} />
        </View>
        <View style={{ flex: 1 }}>
          <Button kind="ghost" label="Geç" onPress={() => dispatch({ type: 'declineOrder', orderId: o.id })} />
        </View>
      </Row>
    </Card>
  );
}

function Fact({ label, value, color = colors.ink }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={{ fontSize: 12, color: colors.inkSoft, fontFamily: fonts.medium }}>{label}</Text>
      <Text style={{ fontSize: 19, fontFamily: fonts.title, color }} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function ActiveCard({ o }: { o: Order }) {
  const s = useGameState();
  const { dispatch } = useGame();
  const c = clientOf(s, o);
  const p = productById(o.productId);
  const ready = readyForOrder(s, o.id);
  const inLots = s.lots
    .filter((l) => l.orderId === o.id)
    .reduce((a, l) => a + l.queue.cutting + l.queue.sewing + l.queue.finishing, 0);
  const siteOnly = p.minLevel > s.facilityLevel;
  const toStart = siteOnly ? 0 : orderCutQuantity(s, o);
  const daysLeft = o.dueDay - s.day;
  const buyCost = toStart > 0 ? missingMaterialCost(s, p.id, toStart, o.isFason) : 0;
  const canDeliver = ready >= Math.ceil(o.quantity * 0.9);
  const isReady = ready >= Math.ceil(o.quantity * 0.97);
  return (
    <Card
      title={`${o.quantity} × ${p.name}`}
      style={isReady ? { borderColor: colors.good, borderWidth: 2 } : undefined}
      right={
        <Row>
          {isReady && <Pill text="Hazır" tone="good" />}
          <Pill text={daysLeft >= 0 ? `${daysLeft} gün` : `${-daysLeft} gün gecikti`} tone={daysLeft < 0 ? 'bad' : daysLeft < 4 ? 'warn' : 'good'} />
        </Row>
      }
    >
      <Text style={styles.text}>
        {c.name} <Text style={{ color: colors.inkSoft, fontSize: 13 }}>· {formatTLShort(orderValue(o))} · {vadeText(o)}</Text>
      </Text>
      <Row style={{ marginTop: space(2) }}>
        <Bar value={ready / o.quantity} color={colors.good} height={10} />
        <Text style={[styles.muted, { width: 90, textAlign: 'right' }]}>
          {ready}/{o.quantity}
        </Text>
      </Row>
      <Muted>{siteOnly ? 'Bu ürün haritadaki fabrikada üretilir; depoya gelen mal bu siparişe ayrılır.' : `Hatta: ${inLots} adet${o.isFason ? ' · fason (kumaş müşteriden)' : ''}`}</Muted>
      {toStart > 0 && buyCost > s.cash && (
        <Text style={{ color: colors.bad, fontSize: 13, fontFamily: fonts.medium }}>Malzeme için {formatTL(buyCost)} lazım, kasa yetmiyor. Finans sekmesinden çek kırdır ya da kredi çek.</Text>
      )}
      <Row style={{ marginTop: space(3) }}>
        {toStart > 0 && (
          <View style={{ flex: 1.4 }}>
            <Button
              label={buyCost > 0 ? `Malzemeyi al ve kesime ver · ${formatTLShort(buyCost)}` : `Kesime ver (${toStart})`}
              onPress={() => dispatch({ type: 'buyForOrder', orderId: o.id })}
            />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Button kind="good" label="Teslim et" disabled={!canDeliver} onPress={() => dispatch({ type: 'deliverOrder', orderId: o.id })} />
        </View>
      </Row>
      {canDeliver && !isReady && <Muted>Eksik teslim edebilirsin: eksik adet ödenmez ve itibar biraz düşer.</Muted>}
    </Card>
  );
}
