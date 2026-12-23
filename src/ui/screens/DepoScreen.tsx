import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { MATERIALS, PRODUCTS, formatTL, formatTLShort, freeStock, inTransit, materialPrice, particiCapacity, productMarketPrice, reservedStock } from '../../engine';
import { Button, Card, Muted, Row, styles } from '../components';
import { useGame, useGameState } from '../GameContext';
import { space } from '../theme';

export function DepoScreen() {
  const s = useGameState();
  const { dispatch } = useGame();
  // Henüz dikemediğin ürünlerin kumaşı listeyi kalabalık etmesin
  const usable = new Set(PRODUCTS.filter((p) => p.minLevel <= s.facilityLevel).flatMap((p) => p.bom.map((b) => b.materialId)));
  const stocked = PRODUCTS.filter((p) => (s.stock.good[p.id] ?? 0) > 0 || (s.stock.defect[p.id] ?? 0) > 0);

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: space(4) }}>
      <Card icon="roll" title="Hammadde" info="Kumaşçı fiyatları kura ve piyasaya göre her gün değişir. Sipariş için gerekeni Sipariş sekmesindeki tek düğme kendisi alır; burası stok yapmak için.">
        {MATERIALS.filter((m) => !m.siteOnly && (usable.has(m.id) || (s.materials[m.id] ?? 0) >= 1)).map((m) => {
          // Alım adetleri tesisle büyür: fabrikada kimse 100 metre kumaş almaz
          const mult = [1, 1, 5, 10, 50, 100][s.facilityLevel] ?? 100;
          const step = (m.kind === 'fabric' ? [100, 500] : m.id === 'iplik' ? [20, 100] : [500, 2000]).map((q) => q * mult);
          const price = materialPrice(s, m.id);
          return (
            <View key={m.id} style={{ marginBottom: space(3) }}>
              <Text style={styles.h} numberOfLines={1}>
                {m.name}
              </Text>
              <Row style={{ justifyContent: 'space-between', marginTop: 2 }}>
                <Text style={[styles.muted, { flexShrink: 1 }]}>
                  {Math.floor(s.materials[m.id] ?? 0).toLocaleString('tr-TR')} {m.unit} · {formatTL(price)}/{m.unit}
                </Text>
                <Row>
                  {step.map((q) => (
                    <Button key={q} small kind="ghost" label={`+${q.toLocaleString('tr-TR')} · ${formatTLShort(q * price)}`} onPress={() => dispatch({ type: 'buyMaterial', materialId: m.id, qty: q })} />
                  ))}
                </Row>
              </Row>
            </View>
          );
        })}
      </Card>

      <Card icon="box" title="Mamul stok" info={`Partici toptan alır ama fiyatı kırar; çok mal getirirsen daha da kırar. Şu an piyasa ${Math.round(s.particiGlut)} adet malını sindiriyor, ${particiCapacity(s)} adette fiyat dibe vurur. Siparişe ayrılmış mal satılmaz.`}>
        {stocked.length === 0 && <Muted>Depo boş.</Muted>}
        {stocked.map((p) => {
          const good = s.stock.good[p.id] ?? 0;
          const bad = s.stock.defect[p.id] ?? 0;
          const reserved = reservedStock(s, p.id);
          const free = freeStock(s, p.id);
          return (
            <Row key={p.id} style={{ justifyContent: 'space-between', marginBottom: space(3) }}>
              <Text style={[styles.text, { flex: 1 }]}>
                {p.name}
                {'\n'}
                <Text style={styles.muted}>
                  Sağlam {good}{reserved > 0 ? ` (${reserved} siparişe ayrılı)` : ''} · Defolu {bad} · Piyasa {formatTL(productMarketPrice(s, p.id))}
                </Text>
              </Text>
              <Row>
                {free > 0 && <Button small kind="ghost" label={`Sat (${free})`} onPress={() => dispatch({ type: 'sellStock', productId: p.id, qty: free, quality: 'good' })} />}
                {bad > 0 && <Button small kind="ghost" label="Defoyu sat" onPress={() => dispatch({ type: 'sellStock', productId: p.id, qty: bad, quality: 'defect' })} />}
              </Row>
            </Row>
          );
        })}
        {inTransit(s) > 0 && <Muted>Yolda {inTransit(s)} adet mal var (şube fabrikası ya da fasoncudan).</Muted>}
      </Card>
    </ScrollView>
  );
}
