/**
 * Görsel kimlik: atölyenin kendi renkleri.
 * Yağlı boya duvar turkuazı, mezura sarısı, çay tabağı kırmızısı; beyaz kâğıt
 * üstünde koyu mürekkep. Renkler doygun tutulur, soluk krem tonlardan kaçınılır.
 */
export const colors = {
  bg: '#E9F0EF',
  card: '#FFFFFF',
  ink: '#1B1C24',
  inkSoft: '#565A68',
  line: '#CBD5D6',
  primary: '#0E7F7A', // duvar turkuazının koyusu
  primarySoft: '#D2F0EC',
  accent: '#FFC21A', // mezura sarısı
  accentSoft: '#FFF0B8',
  good: '#15935A',
  goodSoft: '#D5F3E2',
  bad: '#DC3A26', // çay tabağı kırmızısı
  badSoft: '#FDDDD6',
  warn: '#B86200',
  warnSoft: '#FFE7BF',
  stage: {
    cutting: '#E5482D',
    sewing: '#0E7F7A',
    finishing: '#2F6FDB', // buhar mavisi
  },
};

export const fonts = {
  body: 'Barlow_400Regular',
  medium: 'Barlow_500Medium',
  semi: 'Barlow_600SemiBold',
  title: 'BarlowCondensed_700Bold',
  titleSemi: 'BarlowCondensed_600SemiBold',
};

export const radius = 10;
export const space = (n: number) => n * 4;
