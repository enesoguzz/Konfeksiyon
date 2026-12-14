import { StatusBar } from 'expo-status-bar';
import React, { useMemo } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AsyncStorageRepository } from './src/persistence';
import { GameProvider } from './src/ui/GameContext';
import { GameShell } from './src/ui/GameShell';

export default function App() {
  // Kayıt deposu burada seçilir. İleride: new SupabaseRepository(...) vb.
  const repo = useMemo(() => new AsyncStorageRepository(), []);
  return (
    <SafeAreaProvider>
      <GameProvider repo={repo}>
        <StatusBar style="dark" />
        <GameShell />
      </GameProvider>
    </SafeAreaProvider>
  );
}
