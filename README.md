# Konfeksiyon 🧵

Türkiye konfeksiyon sektörünü konu alan tek oyunculu bir mobil simülasyon (tycoon) oyunu.
Merdiven altı bir atölyede başlarsın; fason iş alır, kumaş alır, işçi tutar, çek tahsil etmeye
çalışırsın. Zamanla atölyeden fabrikaya, fabrikadan kendi markana büyürsün. Yol boyunca
kriz, kur şoku, batan müşteri, karşılıksız çek ve bozulan semaver gibi olaylar seni bekler.

## Çalıştırma

```bash
npm install
npm start          # Expo dev server (telefonda Expo Go ile QR okut)
npm run web        # Tarayıcıda dene
npm test           # Oyun motoru testleri (vitest)
npm run typecheck  # TypeScript kontrolü
```

Teknoloji: **Expo SDK 58 + React Native 0.88 + TypeScript**. iOS, Android ve web'de aynı kod çalışır.

## Mimari

```
src/
  engine/        ← Saf TypeScript oyun motoru (React'e bağımlı değil, %100 test edilebilir)
    types.ts       Tüm veri tipleri (GameState, Order, Lot, Worker, Action…)
    data/
      catalog.ts   Hammadde, ürün, makine, tesis seviyeleri — DENGE AYARLARI BURADA
      events.ts    Rastgele olaylar + mizahi metinler (yeni olay eklemek kolay)
      names.ts     Kurgusal isim/firma havuzları
    game.ts        newGame(), advanceDay(), applyAction() — motorun kalbi
    production.ts  Üretim hattı: Kesim → Dikim → Ütü & Paket, defo/kalite
    orders.ts      Müşteri, teklif üretimi, teslimat, gecikme cezası
    finance.ts     Ay sonu (kira, maaş, SGK, faiz), alacak tahsilatı, çek kırdırma, piyasa
    workers.ts     İşçi üretimi, kapasite, moral, istifa
    brand.ts       Kendi markanla perakende satış
    rng.ts         Tohumlu rastgele sayı üreteci (kayıtla birlikte saklanır → deterministik)
  persistence/   ← Kayıt katmanı (arayüz + yerel uygulama)
    SaveRepository.ts         Sözleşme: load / save / list / remove
    AsyncStorageRepository.ts Cihazda kayıt (bugün kullanılan)
    MemoryRepository.ts       Testler için
    migrations.ts             Kayıt sürüm geçişleri
  ui/            ← React Native arayüzü
    GameContext.tsx  Durum + otomatik kayıt
    GameShell.tsx    Üst bilgi çubuğu, sekmeler, olay penceresi, oyun sonu
    screens/         Atölye, Sipariş, Depo, Ekip, Finans, Haberler
```

**Temel kural:** Oyunun tüm mantığı `src/engine` içindedir ve saf fonksiyonlardan oluşur:

- `advanceDay(state) → yeni state` (bir gün geçir)
- `applyAction(state, action) → { state, ok, message }` (oyuncu eylemi)

Arayüz sadece bunları çağırır. İleride aynı motor bir sunucuda da çalışabilir (hile koruması, liderlik tablosu vb.).

## Oyun döngüsü (bir gün)

1. Piyasa oynar: sektör endeksi, dolar kuru, enflasyon, kumaş fiyat şokları, trendler
2. Takvim olayları (Ocak/Temmuz asgari ücret zammı, bayram ikramiyesi) ve rastgele olaylar
3. Üretim: her aşamanın kapasitesi = makinesi olan işçilerin beceri × moral × makine hızı; partiler teslim tarihine göre önceliklenir; son aşamada kalite kontrolü (defo)
4. Genel giderler (elektrik, yemek, servis), marka satışları
5. Vadesi gelen alacaklar: ödenir / ertelenir ("abi haftaya") / batar
6. Gecikmiş siparişler: telefon, ceza, 20 gün sonra iptal
7. Yeni sipariş teklifleri (itibar + sektör + seviyeye bağlı)
8. Ay sonu: kira, maaş + SGK, kredi faizi, makine aşınması
9. 30 gün üst üste eksi kasa → konkordato (oyun biter)

## Stratejik gerilimler

- **Fason mu, kendi kumaşınla mı?** Fason: sermaye gerekmez, marj düşük. Kendi kumaşın: marj yüksek ama kumaş parası peşin, tahsilat 90-120 gün vadeli çek.
- **Nakit akışı:** Çeki bankaya kırdırırsan bugün paran olur ama iskonto yersin. Kredi faizi var.
- **Sigortasız işçi:** Ucuz, ama SGK denetimi gelirse ceza ağır.
- **Darboğaz:** Dikimci almak yetmez; makine, kesimci ve ütücü dengesi lazım.
- **Moral:** Maaş gecikirse moral çöker, usta istifa eder, verim düşer, sipariş gecikir… sarmal.

## Veritabanı / backend (sonraki adım)

Şu an kayıtlar cihazda (`AsyncStorageRepository`). Bir backend'e geçmek için:

1. `SaveRepository` arayüzünü uygulayan bir sınıf yaz (ör. `SupabaseRepository`):
   - Tablo önerisi: `saves (user_id uuid, slot text, version int, state jsonb, company_name text, day int, cash bigint, updated_at timestamptz, primary key (user_id, slot))`
   - `state` alanına `GameState` JSON olarak yazılır; diğer kolonlar listeleme/liderlik tablosu için.
2. `App.tsx` içinde `new AsyncStorageRepository()` yerine yeni sınıfı ver.
3. Hesap sistemi (giriş) ve bulut senkronu bu katmanda çözülür; motor değişmez.

Kayıt şeması değişirse `SAVE_VERSION`'ı artır ve `persistence/migrations.ts`'e bir geçiş adımı ekle.

## Denge (balance)

`src/engine/__tests__/bot.ts` içinde basit bir "makul oyuncu" botu var. Duman testi botu 2 yıl
oynatır. Fiyat/maaş/olay sıklığı değişikliklerinden sonra botla simülasyon koşup gelir-gider
tablosuna (`state.stats.ledger`) bakmak dengeyi görmenin en hızlı yolu.

## Yol haritası (fikirler)

- Görsel atölye sahnesi (makinelerin, işçilerin olduğu izometrik/illüstrasyon görünüm)
- İşçiyi istasyona elle atama, mesai (fazla çalışma), vardiya
- Tedarikçi seçimi (ucuz ama riskli kumaşçı vs. pahalı ama güvenilir)
- Numune / model geliştirme, sezon koleksiyonu, moda trendi tahmini
- İhracat: döviz bazlı fiyat, gümrük, uluslararası denetim (sosyal uygunluk)
- Rakip atölyeler, fiyat savaşı
- Başarımlar, hikâye görevleri, ses efektleri
