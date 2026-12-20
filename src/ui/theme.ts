/**
 * Görsel kimlik: atölye defteri + eski sanayi makinesi.
 * Nötr kâğıt zemin, neredeyse siyah mürekkep, eski dikiş makinesi yeşili,
 * dikkat bandı sarısı ve sadece uyarılar için sinyal kırmızısı.
 */
export const colors = {
  bg: '#EEEDE8', // irsaliye kâğıdı
  card: '#FBFAF7',
  ink: '#1C1D1A',
  inkSoft: '#5E605A',
  line: '#D9D7CF',
  primary: '#1F4A3B', // eski makine yeşili
  primarySoft: '#DCE6DF',
  accent: '#E3B529', // dikkat bandı sarısı
  accentSoft: '#F6EBC4',
  good: '#2F6B4A',
  goodSoft: '#DCEBE1',
  bad: '#C23B2E',
  badSoft: '#F4DAD6',
  warn: '#A86A12',
  warnSoft: '#F5E6CC',
  stage: {
    cutting: '#6B5B4B', // kesim masası ahşabı
    sewing: '#1F4A3B',
    finishing: '#48627A', // buhar mavisi
  },
};

export const fonts = {
  body: 'Barlow_400Regular',
  medium: 'Barlow_500Medium',
  semi: 'Barlow_600SemiBold',
  title: 'BarlowCondensed_700Bold',
  titleSemi: 'BarlowCondensed_600SemiBold',
};

export const radius = 6;
export const space = (n: number) => n * 4;
