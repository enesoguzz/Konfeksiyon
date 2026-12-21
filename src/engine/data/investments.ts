import type { InvestmentDef } from '../types';

/**
 * Kalıcı yatırımlar: büyüdükçe biriken paranın gideceği yerler.
 * Her biri bir kez yapılır, aylık gideri vardır. Etkiler motorun ilgili
 * yerlerinde `hasInvestment` ile okunur. Bedeller TL taban (enflasyonla büyür).
 */
export const INVESTMENTS: InvestmentDef[] = [
  {
    id: 'erp', name: 'Üretim planlama yazılımı', minLevel: 2, cost: 900_000, monthlyCost: 25_000,
    description: 'Kareli defter emekli oluyor. Hangi iş hangi makinede, kim ne kadar dikmiş, hepsi ekranda.',
    effect: 'Hat kapasitesi %6 artar.',
  },
  {
    id: 'kalite', name: 'Kalite kontrol laboratuvarı', minLevel: 3, cost: 3_200_000, monthlyCost: 70_000,
    description: 'Işıklı masa, çekme testi, yıkama makinesi. Mal kapıdan çıkmadan hatası bulunuyor.',
    effect: 'Defo oranı %40 düşer, zamanında teslimin itibar katkısı artar.',
  },
  {
    id: 'modelhane', name: 'Modelhane ve tasarım ofisi', minLevel: 3, cost: 4_500_000, monthlyCost: 140_000,
    description: 'Modelist, stilist ve bir duvar dolusu kumaş kartelası. Artık koleksiyonu sen çiziyorsun.',
    effect: 'Marka satış fiyatı çarpanı +0,15, kendi malın siparişlerinde fiyat %4 daha iyi.',
  },
  {
    id: 'ges', name: 'Çatı güneş santrali', minLevel: 4, cost: 13_000_000, monthlyCost: 30_000,
    description: 'Fabrikanın çatısı panel doldu. Elektrik faturası gelince artık kimse susmuyor.',
    effect: 'Günlük genel gider %35 azalır, elektrik kesintisi üretimi durdurmaz.',
  },
  {
    id: 'kres', name: 'Kreş ve yemekhane', minLevel: 4, cost: 8_000_000, monthlyCost: 220_000,
    description: 'Çocuğunu yanında bilen makinacı işini bırakmıyor. Yemekhanede cuma günleri kuru fasulye.',
    effect: 'Çalışan morali kalıcı olarak yükselir, usta kaçırmak zorlaşır.',
  },
  {
    id: 'lojistik', name: 'Lojistik merkezi', minLevel: 5, cost: 60_000_000, monthlyCost: 600_000,
    description: 'Hadımköy\'de rampalı depo, kendi tır filon. Konteyner limanda beklemiyor.',
    effect: 'Şube fabrikalarından sevk süresi %40 kısalır, partici iki kat mal kaldırır.',
  },
  {
    id: 'arge', name: 'Ar-Ge ve tasarım merkezi', minLevel: 5, cost: 90_000_000, monthlyCost: 1_000_000,
    description: 'Bakanlık onaylı tasarım merkezi. Teknik kumaşlar, kalıp arşivi, bir de İtalyan danışman.',
    effect: 'Marka itibarı yarı hızda söner, marka fiyat çarpanı +0,2.',
  },
  {
    id: 'lise', name: 'Tekstil meslek lisesi', minLevel: 5, cost: 250_000_000, monthlyCost: 1_500_000,
    description: 'Merter\'de adını taşıyan bir okul. Mezunların ilk işi senin atölyende; sektör bunu unutmaz.',
    effect: 'İş arayan adaylar daha becerikli gelir, piyasa itibarı sönmez. Son hedefin şartıdır.',
  },
];

export const investmentById = (id: string) => INVESTMENTS.find((x) => x.id === id);
