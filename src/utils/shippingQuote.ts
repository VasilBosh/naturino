// ==========================================================
// 🚚 ЦЕНА НА ДОСТАВКАТА ОТ КУРИЕРА (Спиди / Еконт)
// Пита воркъра naturino-couriers → /price (той пита куриера по твоя договор,
// като „Пресмята се автоматично“ в Maxcart).
// Ако куриерът не отговори навреме или върне странна цена — ползваме
// РЕЗЕРВНИТЕ цени по-долу, така че поръчката НИКОГА не спира.
// ⚠️ Резервните цени са същите като в Apps Script (SHIPPING_...) и в
//    Cloudflare воркъра за Tradefy (CONFIG.SHIPPING_...).
// ==========================================================
import type { CourierSelection } from '../components/CourierPicker';

const COURIERS_WORKER = 'https://naturino-couriers.bulgariaherbal.workers.dev';

/** Резервни цени — ползват се САМО ако куриерът не отговори. */
export const SHIPPING_FALLBACK = { automat: 2.5, office: 3.75, address: 4.5 } as const;

/** Разумни граници — цена извън тях се смята за грешка (същите като в Apps Script). */
export const SHIPPING_FEE_MIN = 1.5;
export const SHIPPING_FEE_MAX = 15;

/** Колко чакаме куриера, преди да минем на резервната цена. */
const QUOTE_TIMEOUT_MS = 4000;

export type ShipKind = 'automat' | 'office' | 'address';

export const SHIP_LABEL: Record<ShipKind, string> = {
  automat: 'Доставка до автомат',
  office: 'Доставка до офис',
  address: 'Доставка до адрес',
};

/** Какъв вид е доставката. null = още не е избрано докрай (няма офис / няма град). */
export function shipKindOf(d: CourierSelection | null): ShipKind | null {
  if (!d || !d.courier) return null;
  if (d.deliveryType === 'address') return d.cityId != null && String(d.cityId) !== '' ? 'address' : null;
  if (d.deliveryType === 'office' && d.officeId != null && String(d.officeId) !== '') {
    return d.isAutomat ? 'automat' : 'office';
  }
  return null;
}

/** Ключ на заявката — при същия ключ не питаме куриера наново. */
export function quoteKeyOf(d: CourierSelection | null, productsTotal: number, quantity: number): string | null {
  const kind = shipKindOf(d);
  if (!d || !kind) return null;
  return [
    d.courier,
    kind,
    kind === 'address' ? '' : String(d.officeId),
    String(d.cityId ?? ''),
    Math.round(productsTotal),   // наложеният платеж — закръглен до евро (таксата почти не се мени)
    Math.min(50, Math.max(1, quantity)),
  ].join('|');
}

const isOkFee = (n: unknown): n is number =>
  typeof n === 'number' && isFinite(n) && n >= SHIPPING_FEE_MIN && n <= SHIPPING_FEE_MAX;

const quoteCache = new Map<string, Promise<number | null>>();

/**
 * Цената от куриера (в евро) или null, ако не е наличен / не отговори навреме.
 * Една и съща заявка се пита само веднъж (кеш в паметта на страницата).
 */
export function fetchShippingQuote(
  d: CourierSelection,
  productsTotal: number,
  quantity: number,
): Promise<number | null> {
  const key = quoteKeyOf(d, productsTotal, quantity);
  if (!key) return Promise.resolve(null);
  const cached = quoteCache.get(key);
  if (cached) return cached;

  const kind = shipKindOf(d);
  const body = {
    courier: d.courier,
    type: kind === 'address' ? 'address' : 'office',
    officeId: kind === 'address' ? '' : String(d.officeId ?? ''),
    cityId: String(d.cityId ?? ''),
    postCode: d.postCode || '',
    cityName: d.cityName || '',
    street: d.streetName || '',
    num: d.streetNo || '',
    isAutomat: kind === 'automat',
    cod: Math.round(productsTotal * 100) / 100,
    qty: quantity,
  };

  const p = (async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), QUOTE_TIMEOUT_MS);
    try {
      const r = await fetch(`${COURIERS_WORKER}/price`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      const data = await r.json();
      const price = data && data.ok ? Math.round(Number(data.price) * 100) / 100 : NaN;
      return isOkFee(price) ? price : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  })();

  quoteCache.set(key, p);
  // неуспешен отговор не се пази — следващия път питаме пак
  p.then((v) => { if (v == null) quoteCache.delete(key); });
  return p;
}
