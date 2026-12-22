import { Platform } from 'react-native';

/**
 * Oyun tarayıcıda açıldığında da telefon uygulaması gibi davransın:
 * kaydırma çubuğu, metin seçimi, çift dokunuşla yakınlaşma, uzun basınca çıkan
 * menü ve sayfanın lastik gibi esnemesi kapatılır. Yerel uygulamada etkisizdir.
 */
const CSS = `
* { scrollbar-width: none; -ms-overflow-style: none; -webkit-tap-highlight-color: transparent; }
*::-webkit-scrollbar { display: none; width: 0; height: 0; }
html, body { overscroll-behavior: none; touch-action: manipulation; background: #14151C; }
body { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
input, textarea { -webkit-user-select: text; user-select: text; outline: none; }
img, svg { -webkit-user-drag: none; }
`;

export function setupMobileWeb(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  if (document.getElementById('mobile-game-css')) return;
  const style = document.createElement('style');
  style.id = 'mobile-game-css';
  style.textContent = CSS;
  document.head.appendChild(style);

  let viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!viewport) {
    viewport = document.createElement('meta');
    viewport.name = 'viewport';
    document.head.appendChild(viewport);
  }
  viewport.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';

  // Uzun basınca ya da sağ tıkla açılan tarayıcı menüsü oyunda yer almaz
  document.addEventListener('contextmenu', (e) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    e.preventDefault();
  });
  // iOS Safari iki parmakla yakınlaştırmayı meta etiketine rağmen açar
  document.addEventListener('gesturestart', (e) => e.preventDefault());
}

/** Geniş ekranda (tablet, masaüstü tarayıcı) oyun telefon genişliğinde ortalanır */
export const PHONE_MAX_WIDTH = 480;
