import type { Profile } from '../types';

/** Atölye duvarının alt yarısındaki yağlı boya. `trim` süpürgelik çizgisi ve çatlaklar. */
export const WALL_PAINTS = [
  { id: 'turkuaz', name: 'Turkuaz', color: '#2BB3A8', trim: '#1E948B' },
  { id: 'cini', name: 'Çini mavisi', color: '#3C7FD6', trim: '#2A62AE' },
  { id: 'fistik', name: 'Fıstık yeşili', color: '#8CC152', trim: '#6C9C3A' },
  { id: 'kiremit', name: 'Kiremit', color: '#E0674A', trim: '#B94A31' },
  { id: 'hardal', name: 'Hardal', color: '#E9B030', trim: '#BF8A17' },
  { id: 'erguvan', name: 'Erguvan', color: '#B565B8', trim: '#8E4692' },
] as const;

/** Duvardaki levhanın zemin rengi (yazı hep koyu mürekkep) */
export const SIGN_COLORS = [
  { id: 'sari', name: 'Sarı', color: '#FFC21A' },
  { id: 'beyaz', name: 'Beyaz', color: '#FFFFFF' },
  { id: 'mavi', name: 'Açık mavi', color: '#9FD3F5' },
  { id: 'pembe', name: 'Pembe', color: '#F7A8C4' },
  { id: 'yesil', name: 'Açık yeşil', color: '#A8E0A0' },
] as const;

export const DEFAULT_MOTTO = 'ÖNCE KALİTE, SONRA SEVKİYAT';

/** Hazır levha yazıları; oyuncu kendi yazısını da yazabilir */
export const MOTTOS = [DEFAULT_MOTTO, 'VERESİYE YOK, ÇAY VAR', 'İŞİNİ SEVEN DİKİŞİNİ ŞAŞMAZ', 'BUGÜN SEVKİYAT VAR', 'SABREDEN TERZİ MURADINA ERMİŞ'];

export const NAME_MAX = 28;
export const OWNER_MAX = 20;
export const MOTTO_MAX = 30;

export const DEFAULT_PROFILE: Profile = { ownerName: '', wall: 'turkuaz', sign: 'sari', motto: DEFAULT_MOTTO };

export function wallPaint(id: string) {
  return WALL_PAINTS.find((w) => w.id === id) ?? WALL_PAINTS[0];
}
export function signColor(id: string) {
  return SIGN_COLORS.find((c) => c.id === id) ?? SIGN_COLORS[0];
}
