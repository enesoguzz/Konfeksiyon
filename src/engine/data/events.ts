import { clamp, formatTL, gainReputation, log, materialPrice, monthIndex, newId, productMarketPrice, spend } from '../helpers';
import type { Rng } from '../rng';
import type { GameState } from '../types';
import { chargeback, defaultReceivable } from '../finance';
import { makeWorker } from '../workers';
import { BASE_MIN_WAGE, MATERIALS, PRODUCTS, facilityByLevel, machineDefById, materialById, productById } from './catalog';

/**
 * Rastgele olay tanımları.
 * - weight(s): 0 dönerse olay o an uygun değildir.
 * - build(s, rng): olay bağlamını hazırlar (hangi müşteri, hangi işçi…). null => iptal.
 * - apply: seçimsiz olaylar için anında etki.
 * - choices: oyuncuya sorulan olaylar. apply bir sonuç metni döner.
 *
 * Mizah dozu: sektörden herkesin tanıyacağı durumlar, abartısız.
 */

export type Ctx = Record<string, string | number>;

export interface EventChoice {
  id: string;
  label: string;
  apply: (s: GameState, rng: Rng, ctx: Ctx) => string;
}

export interface EventDef {
  id: string;
  cooldown: number;
  weight: (s: GameState) => number;
  build: (s: GameState, rng: Rng) => { title: string; text: string; ctx: Ctx } | null;
  apply?: (s: GameState, rng: Rng, ctx: Ctx) => void;
  choices?: EventChoice[];
  /** Planlı olaylar rastgele havuzdan çekilmez */
  scheduled?: boolean;
}

const pl = (s: GameState) => s.market.priceLevel;

export const EVENTS: EventDef[] = [
  // ---------------- Kriz / ekonomi ----------------
  {
    id: 'client_bankrupt',
    cooldown: 100,
    weight: (s) => {
      const exposed = s.receivables.some((r) => r.status === 'open');
      return exposed ? 0.5 * (1.7 - s.market.sectorIndex) : 0;
    },
    build: (s, rng) => {
      const open = s.receivables.filter((r) => r.status === 'open');
      const clientIds = [...new Set(open.map((r) => r.clientId))];
      const weights = clientIds.map((id) => {
        const c = s.clients.find((x) => x.id === id)!;
        return { item: c, weight: 1.2 - c.reliability };
      });
      const c = rng.weighted(weights);
      if (!c) return null;
      const total = open.filter((r) => r.clientId === c.id).reduce((a, r) => a + r.amount, 0);
      return {
        title: 'Müşteri battı!',
        text: `${c.name} konkordato ilan etti. Patronun Dubai'ye "kısa bir tatile" gittiği söyleniyor, telefonlar kapalı. ${formatTL(total)} alacağın risk altında.`,
        ctx: { clientId: c.id },
      };
    },
    apply: (s, rng, ctx) => {
      const c = s.clients.find((x) => x.id === ctx.clientId)!;
      c.bankrupt = true;
      for (const r of s.receivables.filter((x) => x.clientId === c.id && x.status === 'open')) {
        // Kırdırılmış çek de kurtarmaz: banka parasını geri alır
        if (r.factored) chargeback(s, r, `${c.name} battı`);
        // Bazen konkordatodan bir kısım geri gelir
        if (rng.chance(0.4)) {
          r.amount = Math.round(r.amount * 0.3);
          r.dueDay = s.day + 180;
          log(s, 'info', `⚖️ ${c.name} konkordato planı: alacağın %30'u 6 ay sonra ödenecek (belki).`);
        } else {
          defaultReceivable(s, r, `${c.name} iflas etti.`);
        }
      }
      for (const o of s.orders.filter((x) => x.clientId === c.id && (x.status === 'offered' || x.status === 'accepted'))) {
        o.status = 'cancelled';
        for (const l of s.lots.filter((x) => x.orderId === o.id)) {
          if (o.isFason) l.queue = { cutting: 0, sewing: 0, finishing: 0 };
          else s.stock.good[l.productId] = (s.stock.good[l.productId] ?? 0) + l.done;
          l.done = 0;
          l.orderId = undefined;
        }
      }
      s.lots = s.lots.filter((l) => l.orderId || l.queue.cutting + l.queue.sewing + l.queue.finishing > 0);
    },
  },
  {
    id: 'sector_crisis',
    cooldown: 120,
    weight: (s) => (s.market.sectorIndex > 0.7 ? 0.6 : 0),
    build: (_s, rng) => ({
      title: 'Tekstilde kriz',
      text: rng.pick([
        'Avrupa\'dan siparişler kesildi, ihracatçılar fason işleri iptal ediyor. Merter\'de esnaf kahvede "2001\'i hatırlattı" diyor.',
        'Maliyetler arttı, alıcı yok. Türkiye\'de tekstil ihracatı üst üste üçüncü ay düştü. Toptancılar "mal var, müşteri yok" diyor.',
        'Rekabet sertleşti, fiyatlar dibe vurdu. Komşu atölye "maliyetine" satıyormuş, hatta altına.',
      ]),
      ctx: {},
    }),
    apply: (s) => {
      s.market.sectorIndex = clamp(s.market.sectorIndex - 0.3, 0.4, 1.6);
    },
  },
  {
    id: 'sector_boom',
    cooldown: 120,
    weight: (s) => (s.market.sectorIndex < 1.3 ? 0.5 : 0),
    build: (_s, rng) => ({
      title: 'Sipariş yağıyor',
      text: rng.pick([
        'Büyük markalar üretimi Asya\'dan yakına çekiyor. Herkes "Türkiye\'de üretim" diyor, telefonlar susmuyor.',
        'Sezon erken açıldı, mağazalar raf dolduramıyor. Toptancılar "ne varsa al" modunda.',
      ]),
      ctx: {},
    }),
    apply: (s) => {
      s.market.sectorIndex = clamp(s.market.sectorIndex + 0.25, 0.4, 1.6);
    },
  },
  {
    id: 'usd_spike',
    cooldown: 90,
    weight: () => 0.5,
    build: () => ({
      title: 'Kur fırladı',
      text: 'Dolar sabah "günaydın" demeden %8 yükseldi. Kumaşçı fiyat listesini kurşun kalemle yazmaya başladı.',
      ctx: {},
    }),
    apply: (s) => {
      s.market.usdTry *= 1.08;
    },
  },
  {
    id: 'cotton_price',
    cooldown: 80,
    weight: () => 0.6,
    build: (_s, rng) => ({
      title: 'Pamuk fiyatı arttı',
      text: rng.pick([
        'Pamuk rekoltesi düşük geldi, iplik ve kumaş fiyatları %25 zamlandı. Kumaşçı "valla benim elimde değil" diyor, elinde.',
        'İplikçiler stokları tuttu, kumaş fiyatları uçtu. Örmeci "yarın daha da artar" diye tüyo verdi.',
      ]),
      ctx: {},
    }),
    apply: (s) => {
      for (const m of MATERIALS.filter((x) => x.kind === 'fabric' || x.id === 'iplik')) {
        s.market.materialShock[m.id] = (s.market.materialShock[m.id] ?? 1) * 1.25;
      }
    },
  },
  {
    id: 'viral_trend',
    cooldown: 60,
    weight: () => 0.7,
    build: (s, rng) => {
      const avail = PRODUCTS.filter((p) => p.minLevel <= s.facilityLevel + 1);
      const p = rng.pick(avail);
      return {
        title: 'Viral trend',
        text: `Popüler bir dizinin başrolü ${p.name.toLowerCase()} giydi, sosyal medya karıştı. Toptancılar "aynısından var mı?" diye arıyor.`,
        ctx: { productId: p.id },
      };
    },
    apply: (s, _rng, ctx) => {
      const id = String(ctx.productId);
      s.market.productTrend[id] = (s.market.productTrend[id] ?? 1) * 1.6;
    },
  },

  // ---------------- Atölye hayatı ----------------
  {
    id: 'power_outage',
    cooldown: 25,
    weight: (s) => (s.workers.length > 0 ? 0.8 : 0),
    build: (_s, rng) => ({
      title: 'Elektrik kesintisi',
      text: rng.pick([
        'Trafo yine patladı. Usta "ben demiştim" diyor, kimse ona ne dediğini hatırlamıyor. Bugün üretim yok.',
        'Belediye kazı yaparken kabloyu kesti. Makinacılar çay içip ütücüyle dedikodu yapıyor. Bugün üretim yok.',
      ]),
      ctx: {},
    }),
    apply: (s) => {
      if (s.investments.includes('ges')) log(s, 'good', 'Çatıdaki paneller ve akü devreye girdi, makineler durmadı.');
      else s.productionHaltedUntil = s.day;
    },
  },
  {
    id: 'machine_breakdown',
    cooldown: 15,
    weight: (s) => (s.machines.length > 0 ? 0.9 * (1.3 - avgCondition(s)) : 0),
    build: (s, rng) => {
      const m = rng.pick(s.machines);
      return {
        title: 'Makine arızası',
        text: `${machineName(m.defId)} "tık" dedi ve sustu. Servisçi "parça Bursa'dan gelecek" dedi. 3 gün yokuz.`,
        ctx: { machineId: m.id },
      };
    },
    apply: (s, _rng, ctx) => {
      const m = s.machines.find((x) => x.id === ctx.machineId);
      if (m) m.brokenUntilDay = s.day + 3;
    },
  },
  {
    id: 'fabric_defect',
    cooldown: 40,
    weight: (s) => (MATERIALS.some((m) => m.kind === 'fabric' && (s.materials[m.id] ?? 0) > 50) ? 0.6 : 0),
    build: (s, rng) => {
      const fabrics = MATERIALS.filter((m) => m.kind === 'fabric' && (s.materials[m.id] ?? 0) > 50);
      const f = rng.pick(fabrics);
      return {
        title: 'Kumaşta en farkı',
        text: `Gelen ${f.name.toLowerCase()} topunda en farkı ve boya hatası çıktı. Kumaşçı "bizde öyle bir şey olmaz" diyor. %20'si kullanılamaz.`,
        ctx: { materialId: f.id },
      };
    },
    apply: (s, _r, ctx) => {
      const id = String(ctx.materialId);
      s.materials[id] = Math.round((s.materials[id] ?? 0) * 0.8 * 100) / 100;
    },
  },
  {
    id: 'sgk_inspection',
    cooldown: 90,
    weight: (s) => (s.workers.some((w) => !w.insured) ? 0.9 : 0.15),
    build: (s) => {
      const n = s.workers.filter((w) => !w.insured).length;
      return {
        title: 'SGK denetimi',
        text:
          n > 0
            ? `Kapıda denetim var! ${n} sigortasız çalışan tespit edildi. Selami abi tuvalete saklanmayı denedi, olmadı.`
            : 'Denetim geldi, her şey kayıtlı çıktı. Müfettiş çayını içip "helal olsun" dedi.',
        ctx: { n },
      };
    },
    apply: (s, _r, ctx) => {
      const n = Number(ctx.n);
      if (n > 0) {
        const fine = Math.round(n * BASE_MIN_WAGE * pl(s) * 2.5);
        spend(s, fine, 'fines');
        log(s, 'bad', `🧾 SGK cezası: ${formatTL(fine)}. Hepsi sigortalı yapıldı.`);
        for (const w of s.workers) w.insured = true;
      } else {
        s.reputation = clamp(s.reputation + 0.01, 0, 1);
      }
    },
  },
  {
    id: 'worker_poached',
    cooldown: 30,
    weight: (s) => (s.workers.some((w) => w.skill > 0.6) ? (s.investments.includes('kres') ? 0.3 : 0.8) : 0),
    build: (s, rng) => {
      const good = s.workers.filter((w) => w.skill > 0.6);
      const w = rng.pick(good);
      return {
        title: 'Karşı atölye transfer peşinde',
        text: `Karşı atölye ${w.name}'a ayda ₺${Math.round(w.wage * 0.15).toLocaleString('tr-TR')} fazla teklif etmiş. "${w.name.split(' ')[0]} usta olmazsa bant durur" diyor ortacı.`,
        ctx: { workerId: w.id },
      };
    },
    choices: [
      {
        id: 'raise',
        label: 'Zam yap (%15)',
        apply: (s, _r, ctx) => {
          const w = s.workers.find((x) => x.id === ctx.workerId);
          if (!w) return 'İşçi zaten ayrılmış.';
          w.wage = Math.round(w.wage * 1.15);
          w.morale = clamp(w.morale + 0.2, 0, 1);
          for (const o of s.workers) if (o.id !== w.id) o.morale = clamp(o.morale - 0.03, 0, 1);
          return `${w.name} kaldı. Diğerleri de duydu tabii, çay ocağında "bize ne zaman" muhabbeti başladı.`;
        },
      },
      {
        id: 'let_go',
        label: 'Gitsin, yenisi bulunur',
        apply: (s, _r, ctx) => {
          const w = s.workers.find((x) => x.id === ctx.workerId);
          if (!w) return 'İşçi zaten ayrılmış.';
          s.workers = s.workers.filter((x) => x.id !== w.id);
          return `${w.name} vedalaştı, giderken makinesinin ayağını da (kendi aldığı) söküp götürdü.`;
        },
      },
    ],
  },
  {
    id: 'relative_job',
    cooldown: 50,
    weight: (s) => (s.workers.length > 0 ? 0.5 : 0),
    build: () => ({
      title: 'Eniştenin yeğeni',
      text: 'Eniştenin yeğeni iş arıyormuş. "Çok akıllı çocuk, sadece biraz yavaş" diyor enişte. Reddedersen bayramda masada konuşulacağın kesin.',
      ctx: {},
    }),
    choices: [
      {
        id: 'hire',
        label: 'İşe al',
        apply: (s, rng) => {
          const w = makeWorker(s, rng, 'finishing', 0.12);
          delete (w as { quip?: string }).quip;
          s.workers.push(w);
          for (const o of s.workers) o.morale = clamp(o.morale + 0.02, 0, 1);
          return `${w.name} paketlemede başladı. İlk gün 3 koli yanlış etiketledi ama çok sevimli.`;
        },
      },
      {
        id: 'refuse',
        label: 'Kibarca reddet',
        apply: (s) => {
          s.reputation = clamp(s.reputation - 0.005, 0, 1);
          return 'Enişte "tamam tamam" dedi. Bayramda baklavalar sana son gelecek.';
        },
      },
    ],
  },
  {
    id: 'tea_crisis',
    cooldown: 60,
    weight: (s) => (s.workers.length >= 3 ? 0.5 : 0),
    build: () => ({
      title: 'Çay ocağı krizi',
      text: 'Semaver bozuldu. Atölyede sessizlik… Verim düşüyor, bakışlar sende.',
      ctx: {},
    }),
    choices: [
      {
        id: 'buy',
        label: 'Yeni semaver al',
        apply: (s) => {
          spend(s, Math.round(6_000 * pl(s)), 'other');
          for (const w of s.workers) w.morale = clamp(w.morale + 0.08, 0, 1);
          return 'Yeni semaver geldi. Moral tavan, Hüseyin abi demleme üzerine nutuk attı.';
        },
      },
      {
        id: 'skip',
        label: 'Herkes termosunu getirsin',
        apply: (s) => {
          for (const w of s.workers) w.morale = clamp(w.morale - 0.12, 0, 1);
          return 'Termos çayı… Kimse bir şey demiyor ama herkes bir şey düşünüyor.';
        },
      },
    ],
  },
  {
    id: 'early_pay_discount',
    cooldown: 30,
    weight: (s) => (s.receivables.some((r) => r.status === 'open' && !r.factored && r.dueDay - s.day > 20) ? 0.6 : 0),
    build: (s, rng) => {
      const r = rng.pick(s.receivables.filter((x) => x.status === 'open' && !x.factored && x.dueDay - s.day > 20));
      const c = s.clients.find((x) => x.id === r.clientId)!;
      return {
        title: 'Erken ödeme teklifi',
        text: `${c.name} arıyor: "Abi ${formatTL(r.amount)}'nin %12'sini kırarsan yarın hesabında." Vadeye ${r.dueDay - s.day} gün var.`,
        ctx: { receivableId: r.id },
      };
    },
    choices: [
      {
        id: 'accept',
        label: 'Kabul (%12 iskonto)',
        apply: (s, _r, ctx) => {
          const r = s.receivables.find((x) => x.id === ctx.receivableId);
          if (!r || r.status !== 'open') return 'Alacak artık açık değil.';
          r.amount = Math.round(r.amount * 0.88);
          r.dueDay = s.day + 1;
          return 'Anlaştınız. "Nakit kraldır" dedin, kimse itiraz etmedi.';
        },
      },
      {
        id: 'wait',
        label: 'Vadesini bekle',
        apply: () => 'Bekliyoruz. Umarım vadede hâlâ ayaktadır…',
      },
    ],
  },
  {
    id: 'happy_client',
    cooldown: 40,
    weight: (s) => (s.stats.ordersDelivered > 0 ? 0.5 * (0.5 + s.reputation) : 0),
    build: (s, rng) => {
      const delivered = s.orders.filter((o) => o.status === 'delivered');
      if (delivered.length === 0) return null;
      const o = rng.pick(delivered);
      const c = s.clients.find((x) => x.id === o.clientId)!;
      return {
        title: 'Müşteri memnun',
        text: `${c.name} ${productById(o.productId).name.toLowerCase()} işini çok beğenmiş, seni başka toptancılara da tavsiye etti. "Dikişler pırıl pırıl" demiş.`,
        ctx: { clientId: c.id },
      };
    },
    apply: (s, _r, ctx) => {
      const c = s.clients.find((x) => x.id === ctx.clientId);
      if (c) c.relation = clamp(c.relation + 0.1, 0, 1);
      gainReputation(s, 0.05);
    },
  },
  {
    id: 'trade_fair',
    cooldown: 150,
    weight: (s) => (s.facilityLevel >= 3 ? 0.4 : 0),
    build: (s) => ({
      title: 'Fuar daveti',
      text: `Uluslararası tekstil fuarına stant teklifi geldi: ${formatTL(Math.round(250_000 * pl(s)))}. Yabancı alıcılarla tanışma fırsatı… ve fuar sandviçi.`,
      ctx: {},
    }),
    choices: [
      {
        id: 'go',
        label: 'Stant aç',
        apply: (s) => {
          spend(s, Math.round(250_000 * pl(s)), 'marketing');
          gainReputation(s, 0.15);
          if (s.brand) s.brand.awareness = clamp(s.brand.awareness + 0.05, 0, 1);
          return 'Fuar güzel geçti. 200 kartvizit, 3 ciddi alıcı ve bir de ayak ağrısı kazandın.';
        },
      },
      { id: 'skip', label: 'Bu sene pas', apply: () => 'Bu sene pas geçtin. Rakip stant açmış, fotoğrafları gördün…' },
    ],
  },

  // ---------------- Ticaret: cevabı belli olmayan pazarlıklar ----------------
  {
    id: 'vade_uzatma',
    cooldown: 35,
    weight: (s) => (s.receivables.some((r) => r.status === 'open' && !r.factored && r.dueDay - s.day > 5) ? 0.7 : 0),
    build: (s, rng) => {
      const r = rng.pick(s.receivables.filter((x) => x.status === 'open' && !x.factored && x.dueDay - s.day > 5));
      const c = s.clients.find((x) => x.id === r.clientId)!;
      return {
        title: 'Vade uzatma ricası',
        text: `${c.name} arıyor: "Abi piyasa malum, ${formatTL(r.amount)} ödemeyi 45 gün öteleyelim, sana da iş veririz." Ödeme güveni ${Math.round(c.reliability * 5)}/5. Vadeye ${r.dueDay - s.day} gün var.`,
        ctx: { receivableId: r.id, clientId: c.id },
      };
    },
    choices: [
      {
        id: 'ok',
        label: 'Tamam, 45 gün bekleriz',
        apply: (s, _r, ctx) => {
          const r = s.receivables.find((x) => x.id === ctx.receivableId);
          const c = s.clients.find((x) => x.id === ctx.clientId);
          if (r && r.status === 'open') r.dueDay += 45;
          if (c) c.relation = clamp(c.relation + 0.15, 0, 1);
          return 'Anlaştınız. Seni "esnaf adam" diye anıyorlar; bundan sonra işleri önce sana soracaklar. Para ise 45 gün daha yolda.';
        },
      },
      {
        id: 'fark',
        label: '%8 vade farkıyla olur',
        apply: (s, rng, ctx) => {
          const r = s.receivables.find((x) => x.id === ctx.receivableId);
          const c = s.clients.find((x) => x.id === ctx.clientId);
          if (!r || r.status !== 'open' || !c) return 'Alacak artık açık değil.';
          if (rng.chance(0.55)) {
            r.amount = Math.round(r.amount * 1.08);
            r.dueDay += 45;
            return 'Biraz homurdandı ama kabul etti. Alacağın %8 büyüdü, vadesi 45 gün uzadı.';
          }
          c.relation = clamp(c.relation - 0.08, 0, 1);
          return '"Tefeci misin kardeşim" dedi, telefonu kapattı. Vade yerinde duruyor ama aranız soğudu.';
        },
      },
      {
        id: 'no',
        label: 'Olmaz, vadesinde isterim',
        apply: (s, _r, ctx) => {
          const c = s.clients.find((x) => x.id === ctx.clientId);
          if (c) c.relation = clamp(c.relation - 0.12, 0, 1);
          return 'Vade yerinde. Karşı taraf bozuldu; ödeyip ödemeyeceğini vadesinde göreceksin.';
        },
      },
    ],
  },
  {
    id: 'fiyat_pazarligi',
    cooldown: 40,
    weight: (s) => (s.orders.some((o) => o.status === 'accepted' && o.dueDay - s.day > 3) ? 0.7 : 0),
    build: (s, rng) => {
      const o = rng.pick(s.orders.filter((x) => x.status === 'accepted' && x.dueDay - s.day > 3));
      const c = s.clients.find((x) => x.id === o.clientId)!;
      return {
        title: 'Müşteri fiyat kırıyor',
        text: `${c.name}, kabul ettiğin ${o.quantity} adet ${productById(o.productId).name.toLowerCase()} işi için arıyor: "Karşı atölye %7 aşağı veriyor, sen de in yoksa işi çekeriz." Blöf mü, bilemiyorsun.`,
        ctx: { orderId: o.id, clientId: c.id },
      };
    },
    choices: [
      {
        id: 'indir',
        label: '%7 indir',
        apply: (s, _r, ctx) => {
          const o = s.orders.find((x) => x.id === ctx.orderId);
          const c = s.clients.find((x) => x.id === ctx.clientId);
          if (o && o.status === 'accepted') o.unitPrice = Math.round(o.unitPrice * 0.93 * 100) / 100;
          if (c) c.relation = clamp(c.relation + 0.04, 0, 1);
          return 'İndirdin. İş sende kaldı, kâr inceldi. Bir dahaki sefere yine deneyecekler.';
        },
      },
      {
        id: 'pesin',
        label: 'İnerim ama peşin ödersen',
        apply: (s, rng, ctx) => {
          const o = s.orders.find((x) => x.id === ctx.orderId);
          if (!o || o.status !== 'accepted') return 'Sipariş artık aktif değil.';
          if (o.paymentTermDays > 0 && rng.chance(0.45)) {
            o.unitPrice = Math.round(o.unitPrice * 0.93 * 100) / 100;
            o.paymentTermDays = 0;
            return '"Tamam, teslimde nakit" dedi. Fiyat %7 düştü ama çek derdi kalmadı.';
          }
          return '"Peşin param olsa sana mı gelirdim" dedi. Fiyat da vade de eskisi gibi kaldı.';
        },
      },
      {
        id: 'diren',
        label: 'Fiyat belli, inmem',
        apply: (s, rng, ctx) => {
          const o = s.orders.find((x) => x.id === ctx.orderId);
          const c = s.clients.find((x) => x.id === ctx.clientId);
          if (!o || o.status !== 'accepted' || !c) return 'Sipariş artık aktif değil.';
          if (rng.chance(0.3)) {
            o.status = 'cancelled';
            c.relation = clamp(c.relation - 0.15, 0, 1);
            for (const l of s.lots.filter((x) => x.orderId === o.id)) {
              if (o.isFason) l.queue = { cutting: 0, sewing: 0, finishing: 0 };
              else s.stock.good[l.productId] = (s.stock.good[l.productId] ?? 0) + l.done;
              l.done = 0;
              l.orderId = undefined;
            }
            s.lots = s.lots.filter((l) => l.orderId || l.queue.cutting + l.queue.sewing + l.queue.finishing > 0);
            return 'Blöf değilmiş: işi çektiler. Hattaki mal sana kaldı, stok olarak dikilecek.';
          }
          c.relation = clamp(c.relation - 0.03, 0, 1);
          return 'Blöfmüş. "Tamam tamam, devam" dediler. Fiyat yerinde.';
        },
      },
    ],
  },
  {
    id: 'kumas_firsati',
    cooldown: 45,
    weight: () => 0.6,
    build: (s, rng) => {
      const fabricIds = [...new Set(PRODUCTS.filter((p) => p.minLevel <= s.facilityLevel).map((p) => p.bom[0].materialId))];
      const f = materialById(rng.pick(fabricIds));
      const qty = 600 * ([0, 1, 3, 8, 20, 50][s.facilityLevel] ?? 50);
      const price = Math.round(materialPrice(s, f.id) * 0.76 * 100) / 100;
      return {
        title: 'Kumaşçı nakde sıkışmış',
        text: `Kumaşçının çeki dönmüş, elindeki ${f.name.toLowerCase()} partisini bugünkü fiyatın %24 altına, ${f.unit} başı ${formatTL(price)}'ye veriyor. Ama parti bütün: ${qty} ${f.unit}, peşin ${formatTL(Math.round(price * qty))}. O kumaşa iş gelmezse depoda yatar.`,
        ctx: { materialId: f.id, qty, price },
      };
    },
    choices: [
      {
        id: 'al',
        label: 'Partinin hepsini al',
        apply: (s, _r, ctx) => {
          const cost = Math.round(Number(ctx.price) * Number(ctx.qty));
          if (s.cash < cost) return 'Kasada o kadar nakit yok. Kumaşçı partiyi yan atölyeye sattı.';
          spend(s, cost, 'materials');
          s.materials[String(ctx.materialId)] = (s.materials[String(ctx.materialId)] ?? 0) + Number(ctx.qty);
          return `Toplar depoya indi (${formatTL(cost)}). Şimdi bu kumaşa iş bulmak lazım.`;
        },
      },
      {
        id: 'yari',
        label: 'Yarısını al (%12 indirimle)',
        apply: (s, _r, ctx) => {
          const qty = Math.round(Number(ctx.qty) / 2);
          const cost = Math.round((Number(ctx.price) / 0.76) * 0.88 * qty);
          if (s.cash < cost) return 'Kasada o kadar nakit yok.';
          spend(s, cost, 'materials');
          s.materials[String(ctx.materialId)] = (s.materials[String(ctx.materialId)] ?? 0) + qty;
          return `Parti bölününce indirim küçüldü ama risk de küçüldü (${formatTL(cost)}).`;
        },
      },
      { id: 'gec', label: 'İhtiyacım yok', apply: () => 'Geçtin. Nakit kasada, kumaş başkasının deposunda.' },
    ],
  },
  {
    id: 'acil_is',
    cooldown: 30,
    weight: (s) => (s.clients.some((c) => !c.bankrupt && c.relation > 0.55) ? 0.7 : 0),
    build: (s, rng) => {
      const c = rng.pick(s.clients.filter((x) => !x.bankrupt && x.relation > 0.55));
      const p = rng.pick(PRODUCTS.filter((x) => x.minLevel <= s.facilityLevel));
      const qty = Math.round((150 * ([0, 1, 3, 8, 20, 50][s.facilityLevel] ?? 50)) / 50) * 50;
      const price = Math.round(productMarketPrice(s, p.id) * 1.38);
      const days = rng.int(4, 6);
      return {
        title: 'Dün lazımdı',
        text: `${c.name}: "Abi başka atölye bizi yüzüstü bıraktı. ${qty} adet ${p.name.toLowerCase()}, ${days} güne lazım. Kumaş senden, adedi ${formatTL(price)}, teslimde nakit." Normal fiyatın %38 üstü. Yetişmezse günlük %4 ceza var ve araya girdiği işler bekler.`,
        ctx: { clientId: c.id, productId: p.id, qty, price, days },
      };
    },
    choices: [
      {
        id: 'al',
        label: 'Al, yetiştiririz',
        apply: (s, _r, ctx) => {
          s.orders.push({
            id: newId(s, 'o'),
            clientId: String(ctx.clientId),
            productId: String(ctx.productId),
            quantity: Number(ctx.qty),
            unitPrice: Number(ctx.price),
            dueDay: s.day + Number(ctx.days),
            offerExpiresDay: s.day,
            paymentTermDays: 0,
            isFason: false,
            status: 'accepted',
            latePenaltyRate: 0.04,
          });
          return 'İşi aldın. Sipariş sekmesinde seni bekliyor; kumaşı al, kesime ver. Saat işliyor.';
        },
      },
      {
        id: 'red',
        label: 'Hat dolu, alamam',
        apply: (s, _r, ctx) => {
          const c = s.clients.find((x) => x.id === ctx.clientId);
          if (c) c.relation = clamp(c.relation - 0.04, 0, 1);
          return '"Anladım abi" dedi. Başkasını arayacak.';
        },
      },
    ],
  },
  {
    id: 'rakip_kapaniyor',
    cooldown: 120,
    weight: (s) => (s.market.sectorIndex < 1.05 ? 0.5 : 0.2),
    build: (s) => ({
      title: 'Komşu atölye kapanıyor',
      text: `Üst kattaki atölye kepenk indiriyor. Patronu kapına geldi: "Makineleri yok pahasına veririm, ustalarım da açıkta kalmasın." İki elektronik makine ${formatTL(Math.round(70_000 * pl(s)))}, ya da baş makinacısı piyasanın %15 üstünde maaşla.`,
      ctx: {},
    }),
    choices: [
      {
        id: 'makine',
        label: 'İki makineyi al',
        apply: (s) => {
          const cost = Math.round(70_000 * pl(s));
          const room = facilityByLevel(s.facilityLevel).maxMachines - s.machines.length;
          if (room < 2) return 'Atölyede iki makinelik yer yok. Makineler hurdacıya gitti.';
          if (s.cash < cost) return 'Kasada o kadar nakit yok.';
          spend(s, cost, 'machines');
          const defId = machineDefById('elektronikDuz').minLevel <= s.facilityLevel ? 'elektronikDuz' : 'duzMakine';
          for (let i = 0; i < 2; i++) s.machines.push({ id: newId(s, 'm'), defId, condition: 0.55 });
          return `İki ${machineDefById(defId).name.toLowerCase()} geldi (${formatTL(cost)}). Biraz yorgunlar, bakım isteyecekler.`;
        },
      },
      {
        id: 'usta',
        label: 'Baş makinacıyı al',
        apply: (s, rng) => {
          if (s.workers.length >= facilityByLevel(s.facilityLevel).maxWorkers) return 'Kadro dolu, alacak yerin yok.';
          const w = makeWorker(s, rng, 'sewing', 0.82);
          delete (w as { quip?: string }).quip;
          w.wage = Math.round((w.wage * 1.15) / 500) * 500;
          w.morale = 0.8;
          s.workers.push(w);
          for (const o of s.workers) if (o.id !== w.id) o.morale = clamp(o.morale - 0.02, 0, 1);
          return `${w.name} ertesi sabah makinesinin başındaydı (${formatTL(w.wage)}/ay). Eski ustalar maaşını duyunca kaş kaldırdı.`;
        },
      },
      { id: 'karisma', label: 'Karışma', apply: () => 'Geçmiş olsun dedin, çay ısmarladın. Bir gün sıra kimde, belli olmaz.' },
    ],
  },

  // ---------------- Ekip ----------------
  {
    id: 'toplu_zam',
    cooldown: 75,
    weight: (s) => {
      if (s.workers.length < 4) return 0;
      const ratio = s.workers.reduce((a, w) => a + w.wage / (BASE_MIN_WAGE * pl(s) * (1 + w.skill * 0.45)), 0) / s.workers.length;
      return ratio < 1.03 ? 0.9 : 0.15;
    },
    build: (s) => {
      const payroll = s.workers.reduce((a, w) => a + w.wage, 0);
      return {
        title: 'Ustalar zam istiyor',
        text: `Ortacı sözcü olmuş: "Abi kira arttı, pazar arttı, maaş yerinde sayıyor. Herkes %8 istiyor." Zam aylık ${formatTL(Math.round(payroll * 0.08))} demek. Bir kerelik prim ${formatTL(Math.round(s.workers.length * 6_000 * pl(s)))}.`,
        ctx: {},
      };
    },
    choices: [
      {
        id: 'zam',
        label: 'Herkese %8 zam',
        apply: (s) => {
          for (const w of s.workers) {
            w.wage = Math.round((w.wage * 1.08) / 500) * 500;
            w.morale = clamp(w.morale + 0.15, 0, 1);
          }
          return 'Zam yapıldı. Maaş yükü kalıcı olarak arttı, atölyenin havası değişti.';
        },
      },
      {
        id: 'prim',
        label: 'Şimdilik prim vereyim',
        apply: (s) => {
          const cost = Math.round(s.workers.length * 6_000 * pl(s));
          if (s.cash < cost) {
            for (const w of s.workers) w.morale = clamp(w.morale - 0.15, 0, 1);
            return 'Prim dedin ama kasada para yok. Söz verip tutmamak, hiç söz vermemekten kötü oldu.';
          }
          spend(s, cost, 'wages');
          for (const w of s.workers) w.morale = clamp(w.morale + 0.1, 0, 1);
          return 'Prim dağıtıldı. Bir süre idare eder; maaşlar piyasanın altında kaldıkça konu yine açılacak.';
        },
      },
      {
        id: 'red',
        label: 'Şu an imkân yok',
        apply: (s, rng) => {
          for (const w of s.workers) w.morale = clamp(w.morale - 0.14, 0, 1);
          const best = [...s.workers].sort((a, b) => b.skill - a.skill)[0];
          if (best && rng.chance(0.35)) {
            s.workers = s.workers.filter((w) => w.id !== best.id);
            return `Kimse bir şey demedi. Ertesi sabah ${best.name} gelmedi; karşı atölyede işe başlamış.`;
          }
          return 'Kimse bir şey demedi. Öğle yemeğinde sesler kısık, verim de öyle.';
        },
      },
    ],
  },
  {
    id: 'avans',
    cooldown: 50,
    weight: (s) => (s.workers.length > 0 ? 0.5 : 0),
    build: (s, rng) => {
      const w = rng.pick(s.workers);
      return {
        title: 'Avans ricası',
        text: `${w.name} odana geldi, gözleri yerde: "Abi kızın düğünü var, bir maaş avans verir misin? Altı ayda keserim." ${formatTL(w.wage)}.`,
        ctx: { workerId: w.id },
      };
    },
    choices: [
      {
        id: 'ver',
        label: 'Ver, altı ayda kesilir',
        apply: (s, rng, ctx) => {
          const w = s.workers.find((x) => x.id === ctx.workerId);
          if (!w) return 'İşçi zaten ayrılmış.';
          if (s.cash < w.wage) return 'Kasada verecek para yok; durumu anlattın, anladı.';
          // Çoğu geri öder; arada parayı alıp ortadan kaybolan da çıkar
          if (rng.chance(0.12)) {
            spend(s, w.wage, 'wages');
            s.workers = s.workers.filter((x) => x.id !== w.id);
            return `${w.name} avansı aldı, düğünden sonra bir daha gelmedi. Telefonu kapalı.`;
          }
          spend(s, Math.round(w.wage * 0.15), 'wages');
          w.morale = clamp(w.morale + 0.3, 0, 1);
          for (const o of s.workers) o.morale = clamp(o.morale + 0.02, 0, 1);
          return `${w.name} elini öpmeye kalktı. Avans maaşından kesilecek; sana maliyeti parayı altı ay bağlamak oldu. Düğüne de davetlisin.`;
        },
      },
      {
        id: 'verme',
        label: 'Veremem',
        apply: (s, _r, ctx) => {
          const w = s.workers.find((x) => x.id === ctx.workerId);
          if (w) w.morale = clamp(w.morale - 0.25, 0, 1);
          return '"Tamam abi" dedi, çıktı. Makinesinin başında ama aklı başka yerde.';
        },
      },
    ],
  },
  {
    id: 'cirak',
    cooldown: 90,
    weight: (s) => (s.workers.length < facilityByLevel(s.facilityLevel).maxWorkers ? 0.4 : 0),
    build: () => ({
      title: 'Meslek lisesinden stajyer',
      text: 'Okulun atölye şefi aradı: "Elinden iş gelen bir öğrencim var, yanına alır mısın?" Asgari ücretle çalışır, başta yavaştır, iki yıla usta olur. O arada bir makineyi meşgul eder.',
      ctx: {},
    }),
    choices: [
      {
        id: 'al',
        label: 'Gelsin, yetiştiririz',
        apply: (s, rng) => {
          if (s.workers.length >= facilityByLevel(s.facilityLevel).maxWorkers) return 'Kadro dolmuş, yer yok.';
          const w = makeWorker(s, rng, 'sewing', 0.22);
          delete (w as { quip?: string }).quip;
          w.morale = 0.85;
          s.workers.push(w);
          return `${w.name} başladı. İlk hafta üç iğne kırdı, dördüncüde öğrendi.`;
        },
      },
      { id: 'alma', label: 'Öğretecek vaktim yok', apply: () => 'Şef "olsun" dedi. Öğrenci yan atölyeye gitti.' },
    ],
  },
  {
    id: 'is_guvenligi',
    cooldown: 150,
    weight: (s) => (s.workers.length >= 5 ? 0.45 : 0),
    build: (s) => {
      const cost = Math.round(22_000 * s.facilityLevel * s.facilityLevel * pl(s));
      return {
        title: 'İş güvenliği raporu',
        text: `İş güvenliği uzmanı raporu bıraktı: yangın tüpleri dolmamış, kesimde çelik eldiven yok, ütü tarafında kablolar açıkta. Hepsini kapatmak ${formatTL(cost)}. Kapatmazsan belki bir şey olmaz. Belki.`,
        ctx: { cost },
      };
    },
    choices: [
      {
        id: 'kapat',
        label: 'Eksikleri kapat',
        apply: (s, _r, ctx) => {
          spend(s, Number(ctx.cost), 'other');
          for (const w of s.workers) w.morale = clamp(w.morale + 0.04, 0, 1);
          return 'Tüpler doldu, eldivenler geldi, kablolar kanala girdi. Kimse teşekkür etmedi ama herkes fark etti.';
        },
      },
      {
        id: 'sonra',
        label: 'Sonra bakarız',
        apply: (s, rng, ctx) => {
          if (rng.chance(0.3)) {
            const fine = Number(ctx.cost) * 4;
            spend(s, fine, 'fines');
            s.productionHaltedUntil = s.day + 2;
            for (const w of s.workers) w.morale = clamp(w.morale - 0.1, 0, 1);
            s.reputation = clamp(s.reputation - 0.02, 0, 1);
            return `İki hafta sonra ütü tarafında kablo tutuştu. Kimseye bir şey olmadı ama itfaiye, tutanak, ${formatTL(fine)} ceza ve iki gün kapalı atölye.`;
          }
          return 'Rapor çekmeceye girdi. Şimdilik bir şey olmadı.';
        },
      },
    ],
  },

  // ---------------- Marka ----------------
  {
    id: 'taklit',
    cooldown: 120,
    weight: (s) => (s.brand && s.brand.awareness > 0.12 ? 0.5 : 0),
    build: (s) => ({
      title: 'Tezgâhta sahtesi çıktı',
      text: `Mahmutpaşa'da bir tezgâhta ${s.brand!.name} etiketli mallar satılıyor. Etiket seninki, dikiş değil. Avukat ${formatTL(Math.round(180_000 * pl(s)))} istiyor, sonuç garanti değil.`,
      ctx: {},
    }),
    choices: [
      {
        id: 'dava',
        label: 'Dava aç',
        apply: (s, rng) => {
          const cost = Math.round(180_000 * pl(s));
          if (s.cash < cost) return 'Avukata verecek para yok.';
          spend(s, cost, 'other');
          if (rng.chance(0.6)) {
            if (s.brand) s.brand.awareness = clamp(s.brand.awareness + 0.04, 0, 1);
            return 'Toplatma kararı çıktı, haber oldu. "Taklidi yapılan marka" olmak fena reklam değilmiş.';
          }
          return 'Tezgâh ertesi gün başka sokağa taşındı. Dava sürüyor, avukat faturası da.';
        },
      },
      {
        id: 'duyur',
        label: 'Sosyal medyada duyur',
        apply: (s, rng) => {
          if (!s.brand) return '';
          if (rng.chance(0.5)) {
            s.brand.awareness = clamp(s.brand.awareness + 0.025, 0, 1);
            return '"Orijinalini nasıl anlarsınız" videosu tuttu. Müşteri etikete bakmayı öğrendi.';
          }
          s.brand.awareness = clamp(s.brand.awareness - 0.02, 0, 1);
          return 'Yorumlar "sahtesi yarı fiyatına, aynısı" diye doldu. Keşke hiç açmasaydın.';
        },
      },
      {
        id: 'bosver',
        label: 'Uğraşmaya değmez',
        apply: (s) => {
          if (s.brand) s.brand.awareness = clamp(s.brand.awareness - 0.025, 0, 1);
          return 'Sahteler çoğaldı. Kötü dikişi gören müşteri markayı senden biliyor.';
        },
      },
    ],
  },
  {
    id: 'fenomen',
    cooldown: 90,
    weight: (s) => (s.brand ? 0.5 : 0),
    build: (s) => ({
      title: 'Fenomen iş birliği',
      text: `Yarım milyon takipçili bir fenomenin menajeri yazdı: ya ${formatTL(Math.round(300_000 * pl(s)))} sabit ücret, ya da önümüzdeki ayın marka gelirinin yaklaşık yarısı kadar bir pay (şu anki gelirle ${formatTL(Math.round((s.brand?.recentRevenue ?? 0) * 0.5))}). Etkisi takipçinin o gün ne yediğine bağlı.`,
      ctx: {},
    }),
    choices: [
      {
        id: 'sabit',
        label: 'Sabit ücret öde',
        apply: (s, rng) => {
          const cost = Math.round(300_000 * pl(s));
          if (!s.brand) return '';
          if (s.cash < cost) return 'Kasada o kadar nakit yok.';
          spend(s, cost, 'marketing');
          const gain = rng.range(0.01, 0.07) * (1 - s.brand.awareness);
          s.brand.awareness = clamp(s.brand.awareness + gain, 0, 1);
          return gain > 0.03 ? `Video patladı, marka itibarı +%${(gain * 100).toFixed(1)}. Site bir saat çöktü.` : `Video sessiz geçti, marka itibarı +%${(gain * 100).toFixed(1)}. Fenomen o gün üç markayı daha paylaşmış.`;
        },
      },
      {
        id: 'pay',
        label: 'Satıştan pay ver',
        apply: (s, rng) => {
          if (!s.brand) return '';
          const cost = Math.round(s.brand.recentRevenue * 0.5);
          spend(s, cost, 'marketing');
          const gain = rng.range(0.02, 0.06) * (1 - s.brand.awareness);
          s.brand.awareness = clamp(s.brand.awareness + gain, 0, 1);
          return `Pay karşılığı anlaştınız (${formatTL(cost)}). Kendi kazancı da buna bağlı olunca daha çok paylaştı: marka itibarı +%${(gain * 100).toFixed(1)}.`;
        },
      },
      { id: 'yok', label: 'İstemez', apply: () => 'Geçtin. Menajer aynı mesajı rakibine de atmıştı zaten.' },
    ],
  },

  // ---------------- Planlı olaylar ----------------
  {
    id: 'min_wage_hike',
    cooldown: 150,
    scheduled: true,
    weight: () => 0,
    build: (s) => ({
      title: 'Asgari ücrete zam',
      text: `Asgari ücrete zam geldi. Maaşlar enflasyon kadar artıyor. Muhasebeci derin bir nefes aldı.`,
      ctx: { month: monthIndex(s.day) },
    }),
    apply: (s) => {
      // Son altı ayın enflasyonu kadar zam; kimse asgarinin altında kalamaz
      const hike = 1 + 6 * s.market.monthlyInflation;
      const minWage = Math.round(BASE_MIN_WAGE * pl(s));
      for (const w of s.workers) w.wage = Math.max(minWage, Math.round(w.wage * hike));
    },
  },
  {
    id: 'bayram_bonus',
    cooldown: 100,
    scheduled: true,
    weight: () => 0,
    build: (s) => ({
      title: 'Bayram geliyor',
      text: `Bayram yaklaşıyor. Çalışanlar ikramiye bekliyor, ortacı "abi geçen sene de vermemiştik" diye hatırlattı. Kişi başı ${formatTL(Math.round(5_000 * pl(s)))}.`,
      ctx: {},
    }),
    choices: [
      {
        id: 'pay',
        label: 'İkramiye ver',
        apply: (s) => {
          spend(s, Math.round(5_000 * pl(s)) * s.workers.length, 'wages');
          for (const w of s.workers) w.morale = clamp(w.morale + 0.25, 0, 1);
          return 'İkramiyeler dağıtıldı, bayram mesajlarına kalp emojisi gelmeye başladı.';
        },
      },
      {
        id: 'skip',
        label: 'Bu sefer olmaz',
        apply: (s) => {
          for (const w of s.workers) w.morale = clamp(w.morale - 0.2, 0, 1);
          return 'İkramiye yok. Bayram mesajın "görüldü"de kaldı.';
        },
      },
    ],
  },
];

function avgCondition(s: GameState): number {
  if (s.machines.length === 0) return 1;
  return s.machines.reduce((a, m) => a + m.condition, 0) / s.machines.length;
}

function machineName(defId: string): string {
  const names: Record<string, string> = {
    kesimMasasi: 'Kesim bıçağı',
    otomatikKesim: 'Otomatik kesim makinesi',
    duzMakine: 'Düz makine',
    overlok: 'Overlok makinesi',
    elektronikDuz: 'Elektronik düz makine',
    utuMasasi: 'Ütü',
    buharliUtu: 'Buhar kazanı',
  };
  return names[defId] ?? 'Makine';
}

export const eventById = (id: string) => EVENTS.find((e) => e.id === id);
