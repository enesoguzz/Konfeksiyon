/**
 * Oyunun tüm veri tipleri. Bu dosya React / React Native'e bağımlı DEĞİLDİR;
 * motor saf TypeScript'tir, böylece testlenebilir ve ileride sunucuya taşınabilir.
 */

// ---------- Sabit katalog tipleri (data/ altında tanımlı) ----------

export type StageId = 'cutting' | 'sewing' | 'finishing';
export const STAGES: StageId[] = ['cutting', 'sewing', 'finishing'];

export type MaterialId = string;
export type ProductId = string;
export type MachineId = string;

export interface MaterialDef {
  id: MaterialId;
  name: string;
  unit: 'metre' | 'adet' | 'kg';
  /** TL cinsinden taban fiyat (kur ve enflasyon ile çarpılır) */
  basePrice: number;
  /** Fiyatın dolara ne kadar bağlı olduğu (0..1) */
  usdExposure: number;
  kind: 'fabric' | 'trim';
  /** Sadece şube fabrikaları kullanır; ana depoda alınıp satılmaz */
  siteOnly?: boolean;
}

export interface ProductDef {
  id: ProductId;
  name: string;
  emoji: string;
  /** birim başına malzeme ihtiyacı */
  bom: { materialId: MaterialId; qty: number }[];
  /** her aşama için birim başına standart işçilik dakikası */
  minutes: Record<StageId, number>;
  /** TL cinsinden taban toptan satış fiyatı (birim) */
  basePrice: number;
  /** Bu ürünün açılması için gereken atölye seviyesi */
  minLevel: number;
  /** Mevsimsellik: yaz/kış talep çarpanı */
  season: { summer: number; winter: number };
  /** Ev tekstili (havlu, bornoz) sadece haritadaki ilgili fabrikada üretilir */
  category?: 'apparel' | 'home';
}

// ---------- Harita: şubeler (fabrika ve mağazalar) ----------

export type SiteId = string;
export type RegionId = 'istanbul' | 'turkiye' | 'dunya';

interface SiteDefBase {
  id: SiteId;
  name: string;
  /** Haritada kısa etiket */
  short: string;
  region: RegionId;
  description: string;
  /** Açılış bedeli (TL taban) */
  setupCost: number;
  /** Aylık sabit gider: kira, kadro, yönetim (TL taban) */
  monthlyCost: number;
  /** Giderler dolara mı bağlı? (yurt dışı) */
  fx: boolean;
  /** Ana atölyenin en az bu seviyede olması gerekir */
  minLevel: number;
}

/** Kendi kendine çalışan üretim tesisi: ürettiği mal sevkiyatla ana depoya gelir */
export interface FactorySiteDef extends SiteDefBase {
  kind: 'factory';
  /** Piyasa itibarı şartı (0..1) */
  minReputation: number;
  /** Günlük toplam kapasite (standart dakika, tüm aşamalar) */
  dailyMinutes: number;
  /** Dakika başına işçilik + genel gider (TL taban) */
  laborRate: number;
  /** Hammaddeyi yerinde kaça aldığı (1 = İstanbul fiyatı) */
  materialFactor: number;
  /** Birim başına navlun / nakliye (TL taban) */
  freightPerUnit: number;
  /** Malın depoya ulaşma süresi (gün) */
  shipDays: number;
  defectRate: number;
  /** Üretebildiği ürünler */
  products: ProductId[];
}

/** Markanın perakende mağazası */
export interface StoreSiteDef extends SiteDefBase {
  kind: 'store';
  /** Marka itibarı şartı (0..1) */
  minBrand: number;
  /** Marka itibarı tam iken günlük müşteri talebi (adet) */
  traffic: number;
  /** Semtin fiyat çarpanı */
  priceMul: number;
  /** Buradaki her satışın marka itibarına katkı çarpanı */
  prestige: number;
}

export type SiteDef = FactorySiteDef | StoreSiteDef;

/** Müdürün huyu: şubeyi nasıl yönettiğini ve sorunları nasıl çözdüğünü belirler */
export type ManagerTrait = 'hesapci' | 'titiz' | 'siki' | 'babacan';

export interface Manager {
  id: string;
  name: string;
  trait: ManagerTrait;
  /** 0..1: yüksekse sorunların çoğunu sana getirmeden çözer */
  skill: number;
  /** Maaşı: asgari ücretin katı (şubenin büyüklüğüyle de çarpılır) */
  wageMul: number;
  hiredDay: number;
  quip?: string;
}

export type WageTier = 'low' | 'mid' | 'high';
export type QualityTier = 'fast' | 'normal' | 'strict';

/** Bir şubenin çalışma düzeni: ücret, mesai, kalite. Şablon da aynı tiptedir. */
export interface SitePolicy {
  wage: WageTier;
  overtime: boolean;
  quality: QualityTier;
}

export interface SiteNote {
  day: number;
  text: string;
}

export interface Site {
  defId: SiteId;
  openedDay: number;
  /** Fabrika: üretilen ürün (yoksa hat duruyor) */
  productId?: ProductId;
  /** Fabrika: kapasite kullanım oranı 0..1 */
  rate: number;
  /** Şubenin müdürü (yoksa usta başı vekâleten idare eder, verim düşer) */
  manager?: Manager;
  /** Şubeye özel düzen; yoksa şube şablonu izler */
  policy?: SitePolicy;
  /** 0..1 kadronun huzuru: düşükse verim düşer, sorun çıkar */
  huzur: number;
  /** İş bırakma, arıza vb. ile şubenin durduğu son gün */
  haltedUntil?: number;
  /** Müdürün kendi çözdüğü işlerin kısa defteri (en yenisi başta) */
  notes: SiteNote[];
}

/** Yoldaki mal: şube fabrikasından ana depoya */
export interface Shipment {
  from: SiteId;
  productId: ProductId;
  qty: number;
  arriveDay: number;
}

export interface MachineDef {
  id: MachineId;
  name: string;
  stage: StageId;
  price: number;
  /** Aynı anda kaç işçiye istasyon sağlar */
  seats: number;
  /** Verim çarpanı (1 = standart) */
  speed: number;
  minLevel: number;
}

export interface FacilityLevelDef {
  level: number;
  name: string;
  /** Bir sonraki seviyeye geçiş bedeli (bu seviyeye geçmek için ödenen) */
  upgradeCost: number;
  monthlyRent: number;
  maxWorkers: number;
  maxMachines: number;
  /** Ürettiğin işlerin itibar etkisi vb. için genel kalite tavanı */
  description: string;
  /** Bu seviyede açılanlar */
  unlocks: string[];
}

// ---------- Dinamik oyun durumu ----------

export type WorkerRole = StageId;

export interface Worker {
  id: string;
  name: string;
  role: WorkerRole;
  /** 0..1 arası beceri */
  skill: number;
  /** 0..1 arası moral */
  morale: number;
  /** Aylık net maaş (TL) */
  wage: number;
  /** Sigortalı mı? (sigortasız çalıştırmak ucuz ama denetim riski) */
  insured: boolean;
  hiredDay: number;
}

export interface Machine {
  id: string;
  defId: MachineId;
  /** 0..1, düştükçe arıza riski artar */
  condition: number;
  brokenUntilDay?: number;
}

export interface Client {
  id: string;
  name: string;
  /** 0..1 ödeme güvenilirliği (iflas / gecikme olasılığını etkiler) */
  reliability: number;
  /** Bizimle ilişkisi 0..1 */
  relation: number;
  bankrupt: boolean;
  /** "toptancı", "marka", "ihracat" gibi segment */
  segment: 'wholesaler' | 'brand' | 'export';
}

export type OrderStatus =
  | 'offered'
  | 'accepted'
  | 'delivered'
  | 'cancelled'
  | 'expired';

export interface Order {
  id: string;
  clientId: string;
  productId: ProductId;
  quantity: number;
  unitPrice: number;
  /** Teslim edilmesi gereken gün */
  dueDay: number;
  /** Teklifin geçerli olduğu son gün */
  offerExpiresDay: number;
  /** Teslimden sonra kaç gün vadeli ödeme */
  paymentTermDays: number;
  /** Fason: kumaşı müşteri verir, biz sadece işçilik alırız */
  isFason: boolean;
  status: OrderStatus;
  /** Gecikme başına günlük ceza oranı (fiyatın yüzdesi) */
  latePenaltyRate: number;
  deliveredDay?: number;
  /** Teslim edilen sağlam adet */
  deliveredQty?: number;
  /** "Sipariş hazır" uyarısı verildi mi? */
  readyNotified?: boolean;
}

/** Üretim partisi (iş emri). Aşamalar arası yarı mamul (WIP) burada tutulur. */
export interface Lot {
  id: string;
  productId: ProductId;
  /** Hedef adet */
  quantity: number;
  /** Bağlı olduğu sipariş (yoksa stok için üretim) */
  orderId?: string;
  isFason: boolean;
  /** Her aşamada bekleyen (işlenmeyi bekleyen) adet */
  queue: Record<StageId, number>;
  /** Tamamlanmış sağlam ürün */
  done: number;
  /** Defolu (2. kalite) ürün */
  defects: number;
  startedDay: number;
  /** Kesirli üretimi bir sonraki güne taşımak için */
  progress: Record<StageId, number>;
}

export interface Receivable {
  id: string;
  clientId: string;
  orderId?: string;
  amount: number;
  dueDay: number;
  /** Ödeme şekli: çek, havale, senet */
  instrument: 'cek' | 'havale' | 'senet';
  status: 'open' | 'paid' | 'defaulted';
  /** Kaç kez ertelendi ("abi haftaya") */
  postponed: number;
  /**
   * Bankaya kırdırıldıysa: hangi gün, kaça. Çek rüculudur; vadesinde ödenmezse
   * banka parayı senden geri alır ve alacak yeniden sana döner.
   */
  factored?: { day: number; paid: number };
}

export interface Loan {
  id: string;
  principal: number;
  /** Aylık faiz oranı */
  monthlyRate: number;
  remaining: number;
  takenDay: number;
}

export interface FinishedStock {
  /** ürün id -> sağlam adet */
  good: Record<ProductId, number>;
  /** ürün id -> defolu adet */
  defect: Record<ProductId, number>;
}

export interface Market {
  /** Sektör endeksi: 1 = normal. Talep ve fiyatları etkiler. */
  sectorIndex: number;
  /** USD/TRY kuru */
  usdTry: number;
  /** Kümülatif fiyat seviyesi (enflasyon), 1'den başlar */
  priceLevel: number;
  /** Aylık enflasyon oranı */
  monthlyInflation: number;
  /** Malzeme id -> geçici fiyat çarpanı (olaylarla değişir) */
  materialShock: Record<MaterialId, number>;
  /** Ürün id -> geçici talep çarpanı (trendler) */
  productTrend: Record<ProductId, number>;
}

export interface Brand {
  name: string;
  /** 0..1 marka itibarı (bilinirlik); sattıkça artar, satmayınca söner */
  awareness: number;
  /** Mağaza/e-ticaret satış fiyat çarpanı (toptana göre) */
  retailMarkup: number;
  launchedDay: number;
  /** Markanın bugüne kadar sattığı adet */
  unitsSold: number;
  /** Markanın bugüne kadar kazandırdığı net gelir */
  revenue: number;
  /** Son 30 günün net marka geliri (günlük hareketli toplam) */
  recentRevenue: number;
  /** Rafa konmayan ürünler (ürün id -> true ise mağazalarda satılmaz) */
  offShelf: Record<ProductId, boolean>;
  /** Fiyat politikası: ucuz çok satar, pahalı az satar ama markayı parlatır */
  priceTier: PriceTier;
}

export type PriceTier = 'low' | 'mid' | 'high';

/** Kalıcı yatırım (geç oyunun harcama yerleri) */
export interface InvestmentDef {
  id: string;
  name: string;
  description: string;
  /** Ne işe yaradığının kısa özeti */
  effect: string;
  cost: number;
  monthlyCost: number;
  minLevel: number;
}

/** Hedef / kilometre taşı */
export interface GoalDef {
  id: string;
  title: string;
  text: string;
  /** [şu an, hedef] */
  progress: (s: GameState) => [number, number];
  /** İlerleme para ise kısa TL gösterimi kullanılır */
  money?: boolean;
}

export type LogKind = 'info' | 'good' | 'bad' | 'event' | 'money';

export interface LogEntry {
  day: number;
  kind: LogKind;
  text: string;
}

export interface EventChoiceDef {
  id: string;
  label: string;
}

/** Oyuncudan seçim bekleyen olay */
export interface PendingEvent {
  instanceId: string;
  eventId: string;
  title: string;
  text: string;
  choices: EventChoiceDef[];
  /** Olaya özgü bağlam (hangi müşteri, hangi işçi vb.) */
  ctx: Record<string, string | number>;
  day: number;
}

export interface Stats {
  totalRevenue: number;
  totalExpenses: number;
  unitsProduced: number;
  ordersDelivered: number;
  ordersLate: number;
  badDebt: number;
  /** Teslim edilen ihracat siparişi sayısı */
  exportDelivered: number;
  /** Bugüne kadar ödenen kurumlar vergisi */
  taxPaid: number;
  /** Kategori bazında kümülatif gelir (+) / gider (-) */
  ledger: Record<string, number>;
}

/** Oyuncunun kişiselleştirdiği şeyler; oyunun dengesini etkilemez */
export interface Profile {
  /** Patronun adı (boş olabilir) */
  ownerName: string;
  /** Atölye duvarının boyası (`WALL_PAINTS` id) */
  wall: string;
  /** Duvardaki levhanın rengi (`SIGN_COLORS` id) */
  sign: string;
  /** Levhada yazan söz */
  motto: string;
}

export interface GameState {
  version: number;
  seed: number;
  /** Mulberry32 rng'nin iç durumu; kayda dahil edilir, böylece oyun deterministik kalır */
  rngState: number;
  day: number;
  companyName: string;
  profile: Profile;
  cash: number;
  reputation: number; // 0..1
  facilityLevel: number;
  materials: Record<MaterialId, number>;
  stock: FinishedStock;
  workers: Worker[];
  /** İş arayan adaylar (haftada bir yenilenir) */
  candidates: Worker[];
  machines: Machine[];
  clients: Client[];
  orders: Order[];
  lots: Lot[];
  receivables: Receivable[];
  loans: Loan[];
  market: Market;
  brand?: Brand;
  /** Haritada açılmış şubeler (fabrikalar ve mağazalar) */
  sites: Site[];
  /** Şube fabrikalarından yolda olan mallar */
  shipments: Shipment[];
  /** Şube şablonu: yeni şube bu düzenle açılır, kendi düzeni olmayan şubeler bunu izler */
  sitePolicy: SitePolicy;
  /** Şablon bir kez Merter'deki düzenden alındı mı? (ilk şubede kendiliğinden alınır) */
  sitePolicySet: boolean;
  /** İş arayan müdür adayları (iki haftada bir yenilenir) */
  managerPool: Manager[];
  /** Bir şube sorununun en son senin önüne geldiği gün */
  siteIssueDay: number;
  /** Sahaya inilen şube: geçici olarak verimi ve huzuru artar */
  visit?: { siteId: SiteId; untilDay: number };
  /** Particiye son günlerde dökülen mal (adet); fiyatı kırar, zamanla erir */
  particiGlut: number;
  pendingEvents: PendingEvent[];
  /** Olay id -> en son tetiklendiği gün (tekrar sıklığını sınırlamak için) */
  eventCooldowns: Record<string, number>;
  /** Elektrik kesintisi vb. ile üretimin durduğu gün */
  productionHaltedUntil?: number;
  /** Ödenmemiş maaş borcu */
  unpaidWages: number;
  /** Arka arkaya negatif kasa ile geçen gün */
  daysInRed: number;
  gameOver?: { day: number; reason: string };
  /** Tamamlanan hedefler */
  goalsDone: string[];
  /** Bütün hedefler tamamlandıysa: oyunun kazanıldığı gün (oyun devam eder) */
  won?: { day: number; seen: boolean };
  /** Yapılan kalıcı yatırımlar */
  investments: string[];
  /** Fazla mesai açık mı? (kapasite artar, maliyet ve yorgunluk da) */
  overtime: boolean;
  /** Son vergi döneminde hesaba katılan kümülatif net (gelir - gider) */
  taxMark: number;
  /** İlk adımlar rehberi */
  tutorial: { dismissed: boolean };
  /** Oyuncunun dikkatini isteyen gelişmelerin sayacı (arayüz hızlı ilerlemeyi durdurur) */
  alertSeq: number;
  lastAlert?: string;
  log: LogEntry[];
  stats: Stats;
  nextId: number;
}

// ---------- Oyuncu eylemleri ----------

export type Action =
  | { type: 'buyMaterial'; materialId: MaterialId; qty: number }
  /** Siparişin kalan adedi için eksik malzemeyi al ve kesime ver */
  | { type: 'buyForOrder'; orderId: string }
  | { type: 'raiseWage'; workerId: string }
  | { type: 'trainWorker'; workerId: string }
  | { type: 'giveBonus' }
  | { type: 'setOvertime'; on: boolean }
  | { type: 'setShelf'; productId: ProductId; on: boolean }
  | { type: 'setPriceTier'; tier: PriceTier }
  | { type: 'invest'; investmentId: string }
  /** Fason ver: başka atölyeye diktir, mal birkaç gün sonra depoya gelir */
  | { type: 'outsource'; productId: ProductId; qty: number }
  | { type: 'dismissTutorial' }
  /** Firma adı, patron adı ve atölyenin görünüşü; verilmeyen alan değişmez */
  | { type: 'setProfile'; companyName?: string; ownerName?: string; wall?: string; sign?: string; motto?: string }
  | { type: 'ackWin' }
  | { type: 'hireWorker'; candidateIndex: number }
  | { type: 'fireWorker'; workerId: string }
  | { type: 'setInsured'; workerId: string; insured: boolean }
  | { type: 'buyMachine'; machineDefId: MachineId }
  | { type: 'sellMachine'; machineId: string }
  | { type: 'repairMachine'; machineId: string }
  | { type: 'acceptOrder'; orderId: string }
  | { type: 'declineOrder'; orderId: string }
  | { type: 'startLot'; productId: ProductId; quantity: number; orderId?: string; autoBuy?: boolean }
  | { type: 'deliverOrder'; orderId: string }
  | { type: 'sellStock'; productId: ProductId; qty: number; quality: 'good' | 'defect' }
  | { type: 'takeLoan'; amount: number }
  | { type: 'repayLoan'; loanId: string; amount: number }
  | { type: 'upgradeFacility' }
  | { type: 'launchBrand'; name: string }
  | { type: 'runCampaign'; budget: number }
  | { type: 'openSite'; siteId: SiteId }
  | { type: 'closeSite'; siteId: SiteId }
  | { type: 'setSiteProduction'; siteId: SiteId; productId?: ProductId; rate: number }
  | { type: 'assignManager'; siteId: SiteId; candidateId: string }
  | { type: 'dismissManager'; siteId: SiteId }
  /** Şablonu değiştir: kendi düzeni olmayan bütün şubeler aynı anda değişir */
  | { type: 'setTemplate'; policy: SitePolicy }
  /** Merter'deki ücret, mesai ve kalite düzenini şablon yap */
  | { type: 'templateFromHq' }
  /** Şubeye özel düzen; policy verilmezse şube şablona döner */
  | { type: 'setSitePolicy'; siteId: SiteId; policy?: SitePolicy }
  | { type: 'visitSite'; siteId: SiteId }
  | { type: 'resolveEvent'; instanceId: string; choiceId: string }
  | { type: 'factorReceivable'; receivableId: string };

export interface ActionResult {
  state: GameState;
  ok: boolean;
  message?: string;
}
