import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { DEFAULT_COMPANY_NAME } from '../engine';
import { Button, Muted } from './components';
import { useGame } from './GameContext';
import { colors, fonts, space } from './theme';

const SUGGESTIONS = ['Kardeşler Konfeksiyon', 'Öz Merter Tekstil', 'Yıldız Triko', 'Bereket Giyim'];

/** Yeni oyun: tabelaya ne yazılacağını sorar */
export function SetupScreen() {
  const { startNew } = useGame();
  const [name, setName] = useState('');
  const final = name.trim() || DEFAULT_COMPANY_NAME;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: space(6) }} keyboardShouldPersistTaps="handled">
          <View style={{ backgroundColor: colors.card, borderWidth: 1.5, borderBottomWidth: 5, borderColor: colors.ink, borderRadius: 12, padding: space(5), paddingTop: space(7), overflow: 'hidden' }}>
            <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 12, backgroundColor: colors.accent, borderBottomWidth: 1.5, borderColor: colors.ink }} />
            <Text style={{ fontFamily: fonts.medium, color: colors.inkSoft, fontSize: 13, marginTop: space(2) }}>Merter, arka sokak · 1 Mart</Text>
            <Text style={{ fontFamily: fonts.title, fontSize: 34, lineHeight: 36, color: colors.ink, marginTop: space(1) }}>Tabelaya ne yazalım?</Text>
            <Text style={{ fontFamily: fonts.body, fontSize: 16, lineHeight: 23, color: colors.ink, marginTop: space(2) }}>
              Bodrum katta beş makine, beş çalışan ve kasada 750 bin lira var; yarısı enişteden borç. Tabelacı kapıda bekliyor.
            </Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={DEFAULT_COMPANY_NAME}
              placeholderTextColor={colors.inkSoft}
              maxLength={28}
              autoCapitalize="words"
              style={{ borderWidth: 1, borderColor: colors.ink, borderRadius: 4, padding: space(3), marginTop: space(4), color: colors.ink, fontFamily: fonts.semi, fontSize: 18, backgroundColor: '#fff' }}
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(2) }}>
              {SUGGESTIONS.map((sug) => (
                <Button key={sug} small kind="ghost" label={sug} onPress={() => setName(sug)} />
              ))}
            </View>
            <View style={{ marginTop: space(5) }}>
              <Button label={`${final} · Atölyeyi aç`} onPress={() => startNew(final)} />
            </View>
            <View style={{ marginTop: space(3) }}>
              <Muted>Hedef: merdiven altından başlayıp kendi markası, mağazaları ve fabrikaları olan bir tekstil firması kurmak. Kasa 30 gün ekside kalırsa atölye kapanır.</Muted>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
