import { Barlow_400Regular } from '@expo-google-fonts/barlow/400Regular';
import { Barlow_500Medium } from '@expo-google-fonts/barlow/500Medium';
import { Barlow_600SemiBold } from '@expo-google-fonts/barlow/600SemiBold';
import { BarlowCondensed_600SemiBold } from '@expo-google-fonts/barlow-condensed/600SemiBold';
import { BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed/700Bold';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import React, { useMemo } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AsyncStorageRepository } from './src/persistence';
import { GameProvider } from './src/ui/GameContext';
import { GameShell } from './src/ui/GameShell';
import { PHONE_MAX_WIDTH, setupMobileWeb } from './src/ui/mobileWeb';

setupMobileWeb();

export default function App() {
  // Kayıt deposu burada seçilir. İleride: new SupabaseRepository(...) vb.
  const repo = useMemo(() => new AsyncStorageRepository(), []);
  const [fontsLoaded, fontError] = useFonts({
    Barlow_400Regular,
    Barlow_500Medium,
    Barlow_600SemiBold,
    BarlowCondensed_600SemiBold,
    BarlowCondensed_700Bold,
  });
  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: '#17181A' }} />;
  return (
    <SafeAreaProvider>
      <GameProvider repo={repo}>
        <StatusBar style="dark" />
        <View style={{ flex: 1, backgroundColor: '#14151C', alignItems: 'center' }}>
          <View style={{ flex: 1, width: '100%', maxWidth: PHONE_MAX_WIDTH }}>
            <GameShell />
          </View>
        </View>
      </GameProvider>
    </SafeAreaProvider>
  );
}
