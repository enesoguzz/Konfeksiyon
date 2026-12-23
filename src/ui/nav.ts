import { createContext, useContext } from 'react';

/** Alt çubuktaki beş sekme */
export type TabId = 'atolye' | 'siparis' | 'harita' | 'finans' | 'firma';
export type AtolyeSection = 'uretim' | 'ekip' | 'depo' | 'yatirim';
export type FirmaSection = 'hedefler' | 'defter' | 'ayarlar';

export interface Nav {
  atolye: AtolyeSection;
  firma: FirmaSection;
  setAtolye: (s: AtolyeSection) => void;
  setFirma: (s: FirmaSection) => void;
}

export const NavContext = createContext<Nav>({ atolye: 'uretim', firma: 'hedefler', setAtolye: () => {}, setFirma: () => {} });
export const useNav = () => useContext(NavContext);
