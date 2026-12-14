import { clamp, formatTL, log, monthIndex, spend } from '../helpers';
import type { Rng } from '../rng';
import type { GameState } from '../types';
import { defaultReceivable } from '../finance';
import { makeWorker } from '../workers';
import { BASE_MIN_WAGE, MATERIALS, PRODUCTS, productById } from './catalog';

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
      return exposed ? 0.6 * (1.7 - s.market.sectorIndex) : 0;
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
        // Bazen konkordatodan bir kısım geri gelir
        if (rng.chance(0.25)) {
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
      s.productionHaltedUntil = s.day;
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
    weight: (s) => (s.workers.some((w) => w.skill > 0.6) ? 0.8 : 0),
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
    weight: (s) => (s.receivables.some((r) => r.status === 'open' && r.dueDay - s.day > 20) ? 0.6 : 0),
    build: (s, rng) => {
      const r = rng.pick(s.receivables.filter((x) => x.status === 'open' && x.dueDay - s.day > 20));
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
      s.reputation = clamp(s.reputation + 0.03, 0, 1);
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
          s.reputation = clamp(s.reputation + 0.08, 0, 1);
          if (s.brand) s.brand.awareness = clamp(s.brand.awareness + 0.05, 0, 1);
          return 'Fuar güzel geçti. 200 kartvizit, 3 ciddi alıcı ve bir de ayak ağrısı kazandın.';
        },
      },
      { id: 'skip', label: 'Bu sene pas', apply: () => 'Bu sene pas geçtin. Rakip stant açmış, fotoğrafları gördün…' },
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
