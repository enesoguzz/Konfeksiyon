/** Kurgusal isimler. Gerçek kişi ve firmalarla benzerlik tesadüfidir (ve komiktir). */

export const FIRST_NAMES = [
  'Ayşe', 'Fatma', 'Emine', 'Hatice', 'Zeynep', 'Elif', 'Meryem', 'Şerife', 'Sultan', 'Hacer',
  'Mehmet', 'Mustafa', 'Ahmet', 'Ali', 'Hüseyin', 'Hasan', 'İbrahim', 'Yusuf', 'Murat', 'Ramazan',
  'Gülsüm', 'Nurcan', 'Sevim', 'Kader', 'Songül', 'Bayram', 'Cemal', 'Erkan', 'Kenan', 'Selami',
];

export const LAST_NAMES = [
  'Yılmaz', 'Kaya', 'Demir', 'Çelik', 'Şahin', 'Yıldız', 'Öztürk', 'Aydın', 'Arslan', 'Doğan',
  'Kılıç', 'Aslan', 'Çetin', 'Kara', 'Koç', 'Kurt', 'Özdemir', 'Polat', 'Erdem', 'Güneş',
];

/** Müşteri adı parçaları: "<önek> <sonek>" */
export const CLIENT_PREFIX = [
  'Merterli', 'Laleli', 'Osmanbey', 'Zeytinburnu', 'Güneşli', 'Bağcılar', 'Bursa', 'Denizli',
  'Kuzey', 'Altın', 'Yıldız', 'Moda', 'Trend', 'Efsane', 'Şık', 'Asil', 'Mavi Ay', 'Kartal',
];
export const CLIENT_SUFFIX: Record<'wholesaler' | 'brand' | 'export', string[]> = {
  wholesaler: ['Tekstil', 'Toptan Giyim', 'Konfeksiyon', 'Moda Evi', 'Kardeşler Tekstil'],
  brand: ['Fashion', 'Collection', 'Style Co.', 'Wear', 'Atelier'],
  export: ['Export GmbH', 'Trading Ltd.', 'Import BV', 'Garments SRL'],
};

/** Aday işçi tanıtım repliği */
export const CANDIDATE_QUIPS = [
  '"20 yıllık makinacıyım, overloku gözü kapalı çalıştırırım."',
  '"Karşı atölyede çalışıyordum, orası kapandı abi."',
  '"Maaş önemli değil… ama yemek önemli."',
  '"Sigortamı yatırırsanız gece de gelirim."',
  '"Ben ütüde ustayım, kumaş benden korkar."',
  '"Daha önce Bursa\'da fabrikada çalıştım, disiplinliyim."',
  '"Yeni başladım ama çabuk öğrenirim, söz."',
  '"Pazar günleri çalışmam, damat var."',
];
