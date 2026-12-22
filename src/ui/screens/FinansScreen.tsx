import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import {
  CORPORATE_TAX_RATE,
  TAX_PERIOD_DAYS,
  factoredOutstanding,
  factoringBlocker,
  factoringLimit,
  factoringQuote,
  formatTL,
  formatTLShort,
  investmentsMonthlyCost,
  maxLoan,
  monthlyPayroll,
  taxableProfit,
  totalDebt,
} from '../../engine';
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
  facility: 'Taşınma / büyüme / şube açılışı',
  sites: 'Şube kira ve kadro',
  siteProduction: 'Şube üretim maliyeti',
  marketing: 'Reklam & fuar',
  fines: 'Cezalar',
  other: 'Diğer',
  chargeback: 'Bankanın geri aldığı çekler',
  tax: 'Kurumlar vergisi',
  investments: 'Yatırımlar',
  outsourcing: 'Fasona verilen iş',
};

export function FinansScreen() {
  const s = useGameState();
  const { dispatch } = useGame();
  const open = s.receivables.filter((r) => r.status === 'open').sort((a, b) => a.dueDay - b.dueDay);
  const limit = Math.max(0, maxLoan(s) - totalDebt(s));
  const mine = open.filter((r) => !r.factored);
  const atBank = open.filter((r) => r.factored);
  const fLimit = factoringLimit(s);
  const fUsed = factoredOutstanding(s);
  const profit = taxableProfit(s);
  const taxIn = TAX_PERIOD_DAYS - (s.day % TAX_PERIOD_DAYS);

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: space(4) }}>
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
        {investmentsMonthlyCost(s) > 0 && <Muted>Yatırımların aylık gideri: {formatTL(investmentsMonthlyCost(s))}</Muted>}
      </Card>

      <Card icon="clipboard" title="Vergi">
        <Muted>
          Üç ayda bir, dönemin nakit kârının %{Math.round(CORPORATE_TAX_RATE * 100)}'i kurumlar vergisi olarak kesilir. Zarar bir sonraki döneme devreder.
        </Muted>
        <Row style={{ justifyContent: 'space-between', marginTop: space(2) }}>
          <Text style={styles.text}>Bu dönemin kârı</Text>
          <Text style={{ color: profit >= 0 ? colors.ink : colors.bad, fontFamily: fonts.semi, fontSize: 15 }}>{formatTL(profit)}</Text>
        </Row>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={styles.text}>{taxIn} gün sonra çıkacak vergi</Text>
          <Text style={{ color: colors.warn, fontFamily: fonts.semi, fontSize: 15 }}>{formatTL(Math.max(0, profit) * CORPORATE_TAX_RATE)}</Text>
        </Row>
      </Card>

      <Card icon="cheque" title={`Alacaklar (${mine.length})`}>
        <Muted>
          Çek kırdırma limiti {formatTLShort(fLimit)}, kullanılan {formatTLShort(fUsed)}. Limit tesis ve itibarla büyür. Kırdırdığın çek vadesinde ödenmezse banka gecikme faizi keser; çek batarsa paranın tamamını geri alır.
        </Muted>
        {mine.length === 0 && <Muted>Elinde açık alacak yok.</Muted>}
        {mine.map((r) => {
          const c = s.clients.find((x) => x.id === r.clientId)!;
          const q = factoringQuote(s, r);
          const blocker = factoringBlocker(s, r);
          return (
            <View key={r.id} style={{ marginTop: space(3) }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={[styles.h, { flex: 1 }]} numberOfLines={1}>
                  {c.name}
                </Text>
                <Row>
                  {r.postponed > 0 && <Pill text={`${r.postponed}× ertelendi`} tone="warn" />}
                  <Pill text={`Güven ${Math.round(c.reliability * 5)}/5`} tone={c.reliability < 0.62 ? 'bad' : 'ink'} />
                  <Pill text={r.instrument === 'cek' ? 'Çek' : 'Havale'} />
                </Row>
              </Row>
              <Row style={{ justifyContent: 'space-between' }}>
                <Muted>
                  {formatTL(r.amount)} · vade {r.dueDay - s.day} gün
                </Muted>
                {!blocker && (
                  <Button small kind="ghost" label={`Kırdır: ${formatTLShort(q)} (-%${Math.round((1 - q / r.amount) * 100)})`} onPress={() => dispatch({ type: 'factorReceivable', receivableId: r.id })} />
                )}
              </Row>
              {blocker && <Muted>{blocker}</Muted>}
            </View>
          );
        })}
        {atBank.length > 0 && <Text style={[styles.h, { marginTop: space(4) }]}>Bankadaki çekler ({atBank.length})</Text>}
        {atBank.map((r) => {
          const c = s.clients.find((x) => x.id === r.clientId)!;
          return (
            <Row key={r.id} style={{ justifyContent: 'space-between', marginTop: space(2) }}>
              <Text style={[styles.text, { flex: 1 }]} numberOfLines={1}>
                {c.name}
              </Text>
              <Muted>
                {formatTLShort(r.amount)} · {r.dueDay - s.day} gün{r.postponed > 0 ? ' · gecikti' : ''}
              </Muted>
            </Row>
          );
        })}
        {atBank.length > 0 && <Muted>Parasını aldın; müşteri vadesinde öderse limit açılır, ödemezse banka sana döner.</Muted>}
      </Card>

      <Card icon="bank" title="Banka">
        <Muted>Kredi limiti: {formatTL(limit)} · Toplam borç: {formatTL(totalDebt(s))}</Muted>
        <Row style={{ marginTop: space(2) }}>
          {[100_000, 500_000, 2_000_000, 10_000_000].filter((a, i) => i < 3 || limit >= a).slice(limit >= 10_000_000 ? 1 : 0).map((a) => (
            <Button key={a} small kind="ghost" label={`+${formatTLShort(a)}`} disabled={a > limit} onPress={() => dispatch({ type: 'takeLoan', amount: a })} />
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

    </ScrollView>
  );
}
