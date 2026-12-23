import React from 'react';
import { View } from 'react-native';
import { Segments } from '../components';
import { useNav, type FirmaSection } from '../nav';
import { HaberScreen } from './HaberScreen';
import { ProfilScreen } from './ProfilScreen';

const SECTIONS: { id: FirmaSection; label: string }[] = [
  { id: 'hedefler', label: 'Hedefler' },
  { id: 'defter', label: 'Defter' },
  { id: 'ayarlar', label: 'Profil' },
];

/** Firma sekmesi: hedefler, olay defteri, firma kartı ve ayarlar */
export function FirmaScreen() {
  const { firma, setFirma } = useNav();
  return (
    <View style={{ flex: 1 }}>
      <Segments items={SECTIONS} value={firma} onChange={setFirma} />
      <View style={{ flex: 1 }}>{firma === 'ayarlar' ? <ProfilScreen /> : <HaberScreen only={firma} />}</View>
    </View>
  );
}
