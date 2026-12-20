import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { factoringQuote, formatTL, maxLoan, monthlyPayroll, totalDebt } from '../../engine';
import { Button, Card, Muted, Pill, Row, styles } from '../components';
import { useGame, useGameState } from '../GameContext';
import { colors, fonts, space } from '../theme';

const LEDGER_NAMES: Record<string, string> = {
  orderSales: 'Sipariş tahsilatı',
  stockSales: 'Parti satışı',
  brandSales: 'Marka satışı',
  assetSales: 'Makine satışı',
  materials: 'Hammadde',
  wages: 'Maaş + SGK',
  rent: 'Kira',
  overhead: 'Elektrik, yemek, servis',
  interest: 'Kredi faizi',
  machines: 'Makine & bakım',
  facility: 'Taşınma / büyüme',
  marketing: 'Reklam & fuar',
  fines: 'Cezalar',
  other: 'Diğer',
};

export function FinansScreen() {
  const s = useGameState();
  const { dispatch } = useGame();
  const [brandName, setBrandName] = useState('');
  const open = s.receivables.filter((r) => r.status === 'open').sort((a, b) => a.dueDay - b.dueDay);
  const limit = Math.max(0, maxLoan(s) - totalDebt(s));

  return (
    <ScrollView contentContainerStyle={{ padding: space(4) }}>
      <Card icon="chart" title="Gelir – gider (başlangıçtan beri)">
        {Object.entries(s.stats.ledger)
          .sort((a, b) => b[1] - a[1])
          .map(([k, v]) => (
            <Row key={k} style={{ justifyContent: 'space-between' }}>
              <Text style={styles.text}>{LEDGER_NAMES[k] ?? k}</Text>
              <Text style={{ color: v >= 0 ? colors.good : colors.bad, fontFamily: fonts.semi, fontSize: 15 }}>{formatTL(v)}</Text>
            </Row>
          ))}
        <Muted>Aylık maaş yükü: {formatTL(monthlyPayroll(s))} · Batık alacak: {formatTL(s.stats.badDebt)}</Muted>
      </Card>

      <Card icon="cheque" title={`Alacaklar (${open.length})`}>
        {open.length === 0 && <Muted>Açık alacak yok.</Muted>}
        {open.map((r) => {
          const c = s.clients.find((x) => x.id === r.clientId)!;
          const q = factoringQuote(s, r);
          return (
            <View key={r.id} style={{ marginTop: space(2) }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={styles.h}>{c.name}</Text>
                <Row>
                  {r.postponed > 0 && <Pill text={`${r.postponed}× ertelendi`} tone="warn" />}
                  <Pill text={r.instrument === 'cek' ? 'Çek' : 'Havale'} />
                </Row>
              </Row>
              <Row style={{ justifyContent: 'space-between' }}>
                <Muted>
                  {formatTL(r.amount)} · vade {r.dueDay - s.day} gün
                </Muted>
                <Button small kind="ghost" label={`Kırdır: ${formatTL(q)}`} onPress={() => dispatch({ type: 'factorReceivable', receivableId: r.id })} />
              </Row>
            </View>
          );
        })}
      </Card>

      <Card icon="bank" title="Banka">
        <Muted>Kredi limiti: {formatTL(limit)} · Toplam borç: {formatTL(totalDebt(s))}</Muted>
        <Row style={{ marginTop: space(2) }}>
          {[100_000, 500_000, 2_000_000].map((a) => (
            <Button key={a} small kind="ghost" label={`+${formatTL(a)}`} disabled={a > limit} onPress={() => dispatch({ type: 'takeLoan', amount: a })} />
          ))}
        </Row>
        {s.loans.map((l) => (
          <Row key={l.id} style={{ justifyContent: 'space-between', marginTop: space(2) }}>
            <Muted>
              Kalan {formatTL(l.remaining)} · aylık %{(l.monthlyRate * 100).toFixed(1)}
            </Muted>
            <Button small label="Öde" onPress={() => dispatch({ type: 'repayLoan', loanId: l.id, amount: l.remaining })} />
          </Row>
        ))}
      </Card>

      <Card icon="tag" title="Kendi markan">
        {s.brand ? (
          <>
            <Text style={styles.h}>{s.brand.name}</Text>
            <Muted>Bilinirlik %{(s.brand.awareness * 100).toFixed(1)} · Depodaki sağlam ürünler mağazada satılır.</Muted>
            <Row style={{ marginTop: space(2) }}>
              {[250_000, 1_000_000].map((b) => (
                <Button key={b} small kind="ghost" label={`Reklam ${formatTL(b)}`} onPress={() => dispatch({ type: 'runCampaign', budget: b })} />
              ))}
            </Row>
          </>
        ) : (
          <>
            <Muted>Fabrika seviyesinde kendi markanı kurabilirsin. Artık başkasının etiketini değil, kendininkini dikersin.</Muted>
            <TextInput
              value={brandName}
              onChangeText={setBrandName}
              placeholder="Marka adı"
              placeholderTextColor={colors.inkSoft}
              style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 4, padding: space(3), marginVertical: space(2), color: colors.ink, fontFamily: fonts.body, fontSize: 16 }}
            />
            <Button label="Markayı kur" disabled={s.facilityLevel < 4} onPress={() => dispatch({ type: 'launchBrand', name: brandName })} />
          </>
        )}
      </Card>
    </ScrollView>
  );
}
