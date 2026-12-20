import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import {
  formatTL,
  missingMaterials,
  orderValue,
  productById,
  productMaterialCost,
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
    <ScrollView contentContainerStyle={{ padding: space(4) }}>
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
  const matCost = o.isFason ? 0 : productMaterialCost(s, p.id);
  const margin = o.unitPrice - matCost;
  const stars = Math.round(c.reliability * 5);
  return (
    <Card
      title={`${o.quantity} × ${p.name}`}
      right={<Row>{o.isFason && <Pill text="Fason" tone="accent" />}<Pill text={vadeText(o)} tone={o.paymentTermDays > 90 ? 'warn' : 'ink'} /></Row>}
    >
      <Text style={styles.text}>
        {c.name} <Text style={{ color: colors.inkSoft, fontSize: 13 }}>· ödeme güveni {stars}/5</Text>
      </Text>
      <Muted>
        Birim {formatTL(o.unitPrice)} · Toplam {formatTL(orderValue(o))} · Teslim {o.dueDay - s.day} gün
      </Muted>
      <Muted>
        {o.isFason ? 'Kumaş müşteriden, sadece işçilik.' : `Birim malzeme ~${formatTL(matCost)} → brüt marj ~${formatTL(margin)}/adet`}
      </Muted>
      <Muted>Teklif {Math.max(0, o.offerExpiresDay - s.day)} gün geçerli · Gecikme cezası günlük %{(o.latePenaltyRate * 100).toFixed(1)}</Muted>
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

function ActiveCard({ o }: { o: Order }) {
  const s = useGameState();
  const { dispatch } = useGame();
  const c = clientOf(s, o);
  const p = productById(o.productId);
  const ready = readyForOrder(s, o.id);
  const inLots = s.lots
    .filter((l) => l.orderId === o.id)
    .reduce((a, l) => a + l.queue.cutting + l.queue.sewing + l.queue.finishing, 0);
  const toStart = Math.max(0, Math.ceil((o.quantity - ready - inLots) * 1.05));
  const daysLeft = o.dueDay - s.day;
  const missing = toStart > 0 ? missingMaterials(s, p.id, toStart, o.isFason) : [];
  return (
    <Card title={`${o.quantity} × ${p.name}`} right={<Pill text={daysLeft >= 0 ? `${daysLeft} gün` : `${-daysLeft} gün gecikti`} tone={daysLeft < 0 ? 'bad' : daysLeft < 4 ? 'warn' : 'good'} />}>
      <Text style={styles.text}>{c.name}</Text>
      <Row style={{ marginTop: space(2) }}>
        <Bar value={ready / o.quantity} color={colors.good} height={10} />
        <Text style={[styles.muted, { width: 90, textAlign: 'right' }]}>
          {ready}/{o.quantity}
        </Text>
      </Row>
      <Muted>Hatta: {inLots} adet</Muted>
      {missing.length > 0 && (
        <Text style={{ color: colors.bad, fontSize: 13, fontFamily: fonts.medium }}>Eksik: {missing.map((m) => `${m.name} ${Math.ceil(m.missing)}`).join(', ')} (Depo sekmesi)</Text>
      )}
      <Row style={{ marginTop: space(3) }}>
        {toStart > 0 && (
          <View style={{ flex: 1 }}>
            <Button label={`Kesime ver (${toStart})`} onPress={() => dispatch({ type: 'startLot', productId: p.id, quantity: toStart, orderId: o.id })} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Button kind="good" label="Teslim et" disabled={ready < Math.ceil(o.quantity * 0.9)} onPress={() => dispatch({ type: 'deliverOrder', orderId: o.id })} />
        </View>
      </Row>
    </Card>
  );
}
