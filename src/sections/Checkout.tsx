import ReactPixel from 'react-facebook-pixel';
import { useEffect, useRef, useState } from 'react';
import { ShoppingCart, Phone, User, Check, Truck, Shield, Mail, Package, ArrowRight, RotateCcw, Minus, Plus } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { UpsellFlow, type OrderSnapshot } from './UpsellFlow';
import { CourierPicker, type CourierSelection } from '../components/CourierPicker';
import { trackGoogleAdsPurchase } from '../utils/googleAds';
// 🚚 Цената на доставката идва от куриера (Спиди/Еконт) — виж utils/shippingQuote.ts
import {
  SHIPPING_FALLBACK,
  SHIP_LABEL,
  shipKindOf,
  quoteKeyOf,
  fetchShippingQuote,
} from '../utils/shippingQuote';
// 💶 Пакетни цени — единственото място с цените е utils/pricing.ts
// (там е и MAX_QUANTITY — максимално количество в една поръчка)
import {
  MAX_QUANTITY,
  FREE_SHIPPING_FROM_QTY,
  priceFor,
  regularPriceFor,
  savingFor,
  hasFreeShipping,
  breakdownLabel,
  SELECT_PACKAGE_EVENT,
  nextQty,
  prevQty,
  normalizeQty,
  isPromoActive,
  PROMO_PACK,
} from '../utils/pricing';

// ==========================================================
// 🚚 ЦЕНА ЗА ДОСТАВКА — пита се куриерът (Спиди/Еконт) по твоя договор,
// както „Пресмята се автоматично“ в Maxcart. Виж utils/shippingQuote.ts.
// Ако куриерът не отговори — резервните цени SHIPPING_FALLBACK (2,50 / 3,75 / 4,50).
// Цената отива към скрипта (shippingFee) → Таблица 2, колона „Shipping Fee“ → Tradefy.
// ==========================================================

// 23.9 -> "23,90 €"
const eur = (n: number) => n.toFixed(2).replace('.', ',') + ' €';

// Доставката за показване. null = още не е избрано докрай (няма офис / няма град).
// fee = null → цената още се изчислява.
type ShippingView = { fee: number | null; label: string };
const getShipping = (
  d: CourierSelection | null,
  key: string | null,
  quote: { key: string; fee: number | null } | null,
): ShippingView | null => {
  const kind = shipKindOf(d);
  if (!kind || !key) return null;
  if (!quote || quote.key !== key) return { fee: null, label: SHIP_LABEL[kind] };   // изчислява се
  return { fee: quote.fee ?? SHIPPING_FALLBACK[kind], label: SHIP_LABEL[kind] };    // от куриера или резервна
};

// Google Apps Script адреси (същите като досега)
const GOOGLE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzOwqXeF_u9MKXtJVkYDnTKHCDfuzZLIEs45dwAiFdcv4YJFJ6UsBeRlzsVo5GlUSUU/exec';
const BACKUP_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbzKKvDPfL63m5k8XdrA9gwwI6Bp93i4YZAo_8sLIO1hqCwagTBWQssymHlwkZBun9zQsg/exec';

const newLeadId = () => 'lead_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);


// Чете бисквитка по име (за Facebook CAPI: _fbp и _fbc). Никога не хвърля грешка.
const readCookie = (name: string): string => {
  try {
    const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  } catch {
    return '';
  }
};

// IP адресът на клиента (за Facebook CAPI — Meta го иска заедно с браузъра).
// Взима се предварително от Cloudflare, докато човекът попълва формата. Ако не успее —
// остава празно и поръчката минава както винаги: никога не я бави и не хвърля грешка.
let clientIp = '';
let clientIpAsked = false;
const loadClientIp = () => {
  if (clientIpAsked) return;
  clientIpAsked = true;
  try {
    fetch('https://naturino-couriers.bulgariaherbal.workers.dev/cdn-cgi/trace', { cache: 'no-store' })
      .then((r) => (r.ok ? r.text() : ''))
      .then((t) => {
        const m = t.match(/^ip=([0-9a-f.:]{3,45})$/im);
        if (m) clientIp = m[1];
      })
      .catch(() => { clientIpAsked = false; });
  } catch {
    /* без IP — поръчката не зависи от него */
  }
};


// ==========================================================
// 🛡️ CLOUDFLARE TURNSTILE — проверка „човек ли е“
// Site Key е ПУБЛИЧЕН ключ — безопасно е да стои в кода.
// Тайният ключ (Secret Key) стои САМО в Apps Script → Script Properties.
// ==========================================================
const TURNSTILE_SITE_KEY = '0x4AAAAAAFLYMAc0Y4RS644E';
const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

// Зарежда скрипта на Cloudflare само веднъж за цялата страница
let turnstileScriptPromise: Promise<void> | null = null;
const loadTurnstile = (): Promise<void> => {
  if ((window as any).turnstile) return Promise.resolve();
  if (turnstileScriptPromise) return turnstileScriptPromise;
  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = TURNSTILE_SCRIPT_SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => {
      turnstileScriptPromise = null;
      reject(new Error('Turnstile script failed to load'));
    };
    document.head.appendChild(s);
  });
  return turnstileScriptPromise;
};

export function Checkout() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const [quantity, setQuantity] = useState(1);
  // 📦 НОВО: размер на избрания пакет (2, 3 или 5 = 4+1) → поле „Брой пакети“ (3 пакета 4+1 = 15 бр.)
  const [packSize, setPackSize] = useState<number | null>(null);
  const [packInput, setPackInput] = useState('1');
  const [delivery, setDelivery] = useState<CourierSelection | null>(null);
  // 🚚 Последната цена от куриера: за кой избор (key) и колко е (null = куриерът не отговори → резервна)
  const [shipQuote, setShipQuote] = useState<{ key: string; fee: number | null } | null>(null);

  // 🔧 ПРОМЯНА 1: беше useState(false) — сега пази КОНКРЕТНОТО съобщение за грешка,
  // за да казваме на клиента точно кое поле липсва, вместо общо "изберете доставка".
  const [deliveryError, setDeliveryError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [validPopupCode, setValidPopupCode] = useState<string | null>(null);

  // Бележка под имейла: 'fixed' = поправихме го автоматично, 'warn' = изглежда съмнителен.
  // И двете са само информация — никога не спират поръчката.
  const [emailNote, setEmailNote] = useState<{ kind: 'fixed' | 'warn'; text: string } | null>(null);

  // Непълен телефон — червено съобщение, спира поръчката
  const [phoneNote, setPhoneNote] = useState<{ text: string } | null>(null);

  // Червено обрамчване на празните задължителни полета (пали се от браузърната проверка)
  const [fieldErrors, setFieldErrors] = useState({ fullName: false, phone: false, email: false });
  const markInvalid = (field: 'fullName' | 'phone' | 'email') =>
    setFieldErrors((prev) => ({ ...prev, [field]: true }));

  const [formData, setFormData] = useState({
    fullName: '',
    phone: '',
    email: '',
    promoCode: '',
  });

  const [flowOrder, setFlowOrder] = useState<OrderSnapshot | null>(null);

  // Ключ за CourierPicker — сменя се след поръчка, за да се изчисти и изборът на доставка
  // (преди формата се чистеше, но куриерът/градът оставаха видимо избрани, а реално празни).
  const [pickerKey, setPickerKey] = useState(0);

  // Изоставени колички: уникален номер на тази "количка" + какво вече сме пратили
  const leadIdRef = useRef(newLeadId());
  useEffect(() => { loadClientIp(); }, []);
  const lastAbandonSigRef = useRef('');

  // Рефове — държат стойност веднага, без да чакат React да прерисува
  const addToCartFiredRef = useRef(false);
  const touchedCountRef = useRef(0);
  const isSubmittingRef = useRef(false);
  const submitLockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const PIXEL_ID = import.meta.env.VITE_FB_PIXEL_ID;

  
  // ==========================================================
  // 🛡️ TURNSTILE — „билетът“ за всяка поръчка
  // Обикновено е НЕВИДИМ. Показва се само ако Cloudflare поиска потвърждение.
  // Нищо тук не може да спре поръчката — ако няма билет, сървърът решава.
  // ==========================================================
    const turnstileBoxRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const turnstileTokenRef = useRef('');
  const startTurnstileRef = useRef<() => void>(() => {});

  // ⚡ Turnstile НЕ се зарежда веднага, за да не бави отварянето на страницата.
  // Тръгва при първото от трите:
  //   1) 2,5 сек след като страницата е напълно заредена
  //   2) когато посетителят наближи формата за поръчка
  //   3) при натискане на „Поръчай“ (за всеки случай)
  useEffect(() => {
    let cancelled = false;
    let started = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const start = () => {
      if (started || cancelled) return;
      started = true;
      loadTurnstile()
        .then(() => {
          const ts = (window as any).turnstile;
          if (cancelled || !ts || !turnstileBoxRef.current || turnstileWidgetIdRef.current) return;
          turnstileWidgetIdRef.current = ts.render(turnstileBoxRef.current, {
            sitekey: TURNSTILE_SITE_KEY,
            appearance: 'interaction-only', // невидим, освен ако е нужно кликване
            language: 'bg',
            'refresh-expired': 'auto',      // билетът се подновява сам (важи 5 мин.)
            callback: (token: string) => {
              turnstileTokenRef.current = token;
            },
            'expired-callback': () => {
              turnstileTokenRef.current = '';
            },
          });
        })
        .catch(() => {
          /* без Turnstile поръчката пак тръгва — сървърът решава какво да прави */
        });
    };
    startTurnstileRef.current = start;

    // 1) 2,5 сек след пълното зареждане на страницата
    const schedule = () => {
      timer = setTimeout(start, 2500);
    };
    if (document.readyState === 'complete') schedule();
    else window.addEventListener('load', schedule, { once: true });

    // 2) или щом посетителят наближи формата (600px преди да се види)
    let observer: IntersectionObserver | null = null;
    if ('IntersectionObserver' in window && sectionRef.current) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((en) => en.isIntersecting)) start();
        },
        { rootMargin: '600px 0px' }
      );
      observer.observe(sectionRef.current);
    }

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener('load', schedule);
      if (observer) observer.disconnect();
      const ts = (window as any).turnstile;
      if (ts && turnstileWidgetIdRef.current) {
        try { ts.remove(turnstileWidgetIdRef.current); } catch { /* нищо */ }
      }
      turnstileWidgetIdRef.current = null;
      turnstileTokenRef.current = '';
    };
  }, []);

  // Взима билета. Ако още не е готов — чака до 5 сек. Никога не спира поръчката.
  const getTurnstileToken = async (maxWaitMs = 5000): Promise<string> => {
        startTurnstileRef.current(); // 3) ако още не е тръгнал — пускаме го сега
    const started = Date.now();
    while (Date.now() - started < maxWaitMs) {
      let t = turnstileTokenRef.current;
      const ts = (window as any).turnstile;
      if (!t && ts && turnstileWidgetIdRef.current) {
        try { t = ts.getResponse(turnstileWidgetIdRef.current) || ''; } catch { t = ''; }
      }
      if (t) return t;
      await new Promise((r) => setTimeout(r, 250));
    }
    return '';
  };

  // След всяка поръчка — НОВ билет (за клиенти, които поръчват втори път)
  const resetTurnstile = () => {
    turnstileTokenRef.current = '';
    const ts = (window as any).turnstile;
    if (ts && turnstileWidgetIdRef.current) {
      try { ts.reset(turnstileWidgetIdRef.current); } catch { /* нищо */ }
    }
  };

  // ==========================================================
  // ТЕЛЕФОН
  // ==========================================================

  // Пипаме номера САМО когато е сигурно, че липсва нещо. Иначе го оставяме както е.
  //
  //   0894748101      -> 0894748101   10 цифри = готов, НЕ пипаме
  //   0987654321      -> 0987654321   10 цифри с 09 = НЕ пипаме
  //   029876543       -> 029876543    стационарен с 0 = НЕ пипаме
  //   894748101       -> 0894748101   9 цифри без 0 -> добавяме само 0
  //   94748101        -> 0894748101   8 цифри без 08 -> добавяме 08
  //   +359894748101   -> 0894748101   български международен -> национален
  //   +3590894748101  -> 0894748101
  //   00359894748101  -> 0894748101
  //   +44 7946 095812 -> НЕ ПИПАМЕ    чуждестранен номер
  const normalizePhone = (raw: string) => {
    const input = String(raw || '').trim();
    if (!input) return '';

    const hasPlus = input.startsWith('+');
    let d = input.replace(/\D/g, '');
    if (!d) return input;

    // --- Чуждестранен номер: връщаме го точно както е въведен ---
    if (hasPlus && !d.startsWith('359')) return input;
    if (!hasPlus && d.startsWith('00') && !d.startsWith('00359')) return input;

    // --- Български международен формат -> национален ---
    let hadCountryCode = false;
    if (d.startsWith('00359')) { d = d.slice(5); hadCountryCode = true; }
    else if (d.startsWith('359')) { d = d.slice(3); hadCountryCode = true; }

    // --- Оттук d е националната част ---
    if (d.startsWith('0')) return d;                 // вече започва с 0 -> НЕ пипаме
    if (d.length === 9) return '0' + d;              // липсва само водещата нула

    // "08" се добавя САМО ако номерът е въведен БЕЗ код на държава.
    // При +359 националната част вече е пълна — там нищо не се измисля.
    if (!hadCountryCode && d.length === 8 && /^[789]/.test(d)) {
      return '08' + d;                               // липсва 08 отпред (087/088/089)
    }
    return d;                                        // всичко друго — не гадаем
  };

  // Показва номера като 0894 748 101. Пипа само пълен 10-цифрен български номер.
  const prettyPhone = (raw: string) => {
    const p = normalizePhone(raw);
    if (/^0\d{9}$/.test(p)) return p.slice(0, 4) + ' ' + p.slice(4, 7) + ' ' + p.slice(7);
    return String(raw || '').trim(); // непълен или чужд номер — оставяме както е написан
  };

  // Номерът е непълен, ако е под 10 цифри. Чуждестранните не проверяваме.
  const reviewPhone = (raw: string): { text: string } | null => {
    const input = String(raw || '').trim();
    if (!input) return null;

    const digits = input.replace(/\D/g, '');
    if (!digits) return null;

    if (input.startsWith('+') && !digits.startsWith('359')) return null;
    if (!input.startsWith('+') && digits.startsWith('00') && !digits.startsWith('00359')) return null;

    return normalizePhone(input).length < 10 ? { text: 'Номерът е непълен' } : null;
  };

  // ==========================================================
  // ИМЕЙЛ — автоматична поправка, НИКОГА не спира поръчка
  // ==========================================================

  // Домейните, които реално използват българските клиенти
  const KNOWN_DOMAINS = [
    'abv.bg', 'mail.bg', 'dir.bg', 'mbox.bg',
    'gmail.com', 'googlemail.com', 'yahoo.com', 'hotmail.com', 'outlook.com',
    'icloud.com', 'live.com', 'msn.com', 'me.com', 'aol.com',
    'proton.me', 'protonmail.com',
  ];

  // Изрично известни грешки, които разстоянието не хваща
  const DOMAIN_TYPOS: Record<string, string> = {
    'gmai.com': 'gmail.com', 'gmial.com': 'gmail.com', 'gamil.com': 'gmail.com',
    'gmaill.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmaul.com': 'gmail.com',
    'gmail.bg': 'gmail.com', 'gmail.cpm': 'gmail.com',
    'avb.bg': 'abv.bg', 'adv.bg': 'abv.bg', 'abvv.bg': 'abv.bg', 'abv.com': 'abv.bg',
    'mial.bg': 'mail.bg', 'dirr.bg': 'dir.bg', 'dir.com': 'dir.bg',
    'yaho.com': 'yahoo.com', 'yahho.com': 'yahoo.com', 'yahoo.bg': 'yahoo.com',
    'hotmai.com': 'hotmail.com', 'hotmial.com': 'hotmail.com', 'hotmail.bg': 'hotmail.com',
    'outlok.com': 'outlook.com', 'outlook.bg': 'outlook.com',
    'iclod.com': 'icloud.com', 'icloud.bg': 'icloud.com',
  };

  // Окончания, които не съществуват — за предупреждение при непознат домейн
  const BAD_TLDS = [
    'con', 'conm', 'comm', 'cpm', 'cmo', 'ccom', 'xom', 'vom', 'cim', 'clm',
    'om', 'cm', 'ner', 'nte', 'ogr', 'orgg', 'bgg', 'bh', 'gb', 'bv', 'bt', 'vg',
  ];

  // Броят разлики между две думи. Хваща сгрешена, липсваща, излишна
  // И РАЗМЕСТЕНА буква (abv.gb -> abv.bg). Интересува ни само 0 или 1.
  const editDistance = (a: string, b: string) => {
    if (Math.abs(a.length - b.length) > 1) return 9;
    const m = a.length;
    const n = b.length;
    const dp: number[][] = [];
    for (let i = 0; i <= m; i++) dp.push(new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1)
        );
        // разместени съседни букви струват 1, а не 2
        if (
          i > 1 && j > 1 &&
          a.charAt(i - 1) === b.charAt(j - 2) &&
          a.charAt(i - 2) === b.charAt(j - 1)
        ) {
          dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
        }
      }
    }
    return dp[m][n];
  };

  // Поправя домейна САМО когато има точно един очевиден кандидат.
  //   ivan@abv.b    -> ivan@abv.bg    (незавършен)
  //   ivan@abv.     -> ivan@abv.bg
  //   ivan@gmail    -> ivan@gmail.com
  //   ivan@abv.bh   -> ivan@abv.bg    (една сгрешена буква)
  //   ivan@gmail.con-> ivan@gmail.com
  //   ivan@moja-firma.bg -> НЕ пипаме (непознат домейн, но валиден)
  const autoFixEmail = (raw: string): { email: string; changed: boolean } => {
    const email = String(raw || '').trim().toLowerCase();
    const at = email.lastIndexOf('@');
    if (at < 1 || at === email.length - 1) return { email, changed: false };

    const local = email.slice(0, at);
    const domain = email
      .slice(at + 1)
      .replace(/\.{2,}/g, '.')
      .replace(/^\.+/, '')
      .replace(/\.+$/, '');

    if (!domain) return { email, changed: false };

    const done = (d: string) => {
      const fixed = local + '@' + d;
      return { email: fixed, changed: fixed !== email };
    };

    // 1) вече е познат и правилен
    if (KNOWN_DOMAINS.indexOf(domain) !== -1) return done(domain);

    // 2) изрично известна грешка
    if (DOMAIN_TYPOS[domain]) return done(DOMAIN_TYPOS[domain]);

    // 3) недописан домейн: "abv.b" води само до "abv.bg"
    const byPrefix = KNOWN_DOMAINS.filter((d) => d.indexOf(domain) === 0);
    if (byPrefix.length === 1) return done(byPrefix[0]);

    // 4) една сгрешена буква: "abv.bh" -> "abv.bg"
    const byDistance = KNOWN_DOMAINS.filter((d) => editDistance(domain, d) <= 1);
    if (byDistance.length === 1) return done(byDistance[0]);

    // 5) непознат домейн — не гадаем
    return { email, changed: false };
  };

  // Какво да покажем под полето след като клиентът излезе от него
  const reviewEmail = (raw: string): { kind: 'fixed' | 'warn'; text: string } | null => {
    if (!String(raw || '').trim()) return null;

    const { email, changed } = autoFixEmail(raw);
    if (changed) return { kind: 'fixed', text: 'Поправихме имейла на ' + email };

    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,24}$/.test(email)) {
      return { kind: 'warn', text: 'Имейлът изглежда непълен — проверете го. Пример: ivan@abv.bg' };
    }

    const tld = (email.split('@')[1] || '').split('.').pop() || '';
    if (BAD_TLDS.indexOf(tld) !== -1) {
      return { kind: 'warn', text: 'Окончание „.' + tld + '“ не съществува — проверете имейла.' };
    }

    return null;
  };

  // ==========================================================
  // FACEBOOK — помощни
  // ==========================================================

  const buildAdvancedMatching = (email: string, phone: string, name: string) => {
    const am: Record<string, string> = {};
    if (email) am.em = email.toLowerCase().trim();
    if (phone) {
      let ph = phone.replace(/\D/g, '');
      if (ph.startsWith('0')) ph = '359' + ph.slice(1);
      am.ph = ph;
    }
    if (name) {
      const parts = name.trim().toLowerCase().split(/\s+/);
      am.fn = parts[0] || '';
      if (parts.length > 1) am.ln = parts.slice(1).join(' ');
    }
    return am;
  };

  // Чете стойностите на живо от самите полета (хваща и autofill)
  const readLiveFields = () => ({
    email: (document.getElementById('email') as HTMLInputElement)?.value || formData.email,
    phone: (document.getElementById('phone') as HTMLInputElement)?.value || formData.phone,
    name: (document.getElementById('fullName') as HTMLInputElement)?.value || formData.fullName,
  });

  const applyAdvancedMatching = () => {
    const live = readLiveFields();
    const am = buildAdvancedMatching(live.email, live.phone, live.name);
    if (Object.keys(am).length > 0 && PIXEL_ID) {
      ReactPixel.init(PIXEL_ID, am as any, { autoConfig: true, debug: false });
      return true;
    }
    return false;
  };

  // ==========================================================
  // ТРАКИНГ ПРИ ВЗАИМОДЕЙСТВИЕ С ФОРМАТА
  // ==========================================================

  const handleFocus = () => {
    if (touchedCountRef.current === 0) {
      touchedCountRef.current = 1;
      // Подгряваме снимките от ъпсела, за да се покажат мигновено след поръчката
      ['/images/product-main.webp', '/upsell/kids-3pack.webp', '/upsell/adult.webp'].forEach((src) => {
        const img = new Image();
        img.src = src;
      });
      ReactPixel.track('InitiateCheckout', {
        content_name: 'Naturino Kids',
        content_type: 'product',
        value: pricePerUnit,
        currency: 'EUR',
        num_items: quantity,
      });
    }
  };

  // Приема ВЕЧЕ обновените данни, за да не чете стара стойност от state
  const handleFieldTouch = (data: { email: string; phone: string }) => {
    if (addToCartFiredRef.current) return;

    // Палим AddToCart едва когато реално има имейл ИЛИ телефон (работи и при autofill)
    const hasData = data.email.trim() !== '' || data.phone.trim() !== '';
    if (!hasData) return;

    addToCartFiredRef.current = true;

    // Малко изчакване, за да се напълнят полетата от autofill преди да четем
    setTimeout(() => {
      applyAdvancedMatching();
      ReactPixel.track('AddToCart', {
        content_name: 'Naturino Kids',
        content_type: 'product',
        value: pricePerUnit,
        currency: 'EUR',
        num_items: quantity,
      });
    }, 800);
  };

  // Едно място за обновяване на полетата — винаги с пресни стойности
  const updateField = (field: 'fullName' | 'phone' | 'email', value: string) => {
    const next = { ...formData, [field]: value };
    setFormData(next);
    if (field === 'email') setEmailNote(null); // бележката се показва чак при излизане от полето
    if (field === 'phone') setPhoneNote(null);
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: false } : prev));
    handleFieldTouch(next);
  };

  // ==========================================================
  // ЕФЕКТИ
  // ==========================================================

  useEffect(() => {
    ReactPixel.track('ViewContent', {
      content_name: 'Naturino Kids',
      content_type: 'product',
      value: 23.90,
      currency: 'EUR',
    });
  }, []);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('animate-fadeInUp');
          }
        });
      },
      { threshold: 0.1 }
    );

    const elements = sectionRef.current?.querySelectorAll('.reveal');
    elements?.forEach((el) => observer.observe(el));

    return () => observer.disconnect();
  }, []);

  // Слушател за автоматично попълване на кода от попъпа
  useEffect(() => {
    const handleAutoDiscount = (e: Event) => {
      const customEvent = e as CustomEvent;
      const popupCode = customEvent.detail;
      if (popupCode) {
        const cleanCode = String(popupCode).trim().toUpperCase();
        setValidPopupCode(cleanCode); // Запаметяваме истинския код (напр. NAT7-YVYV)
        setFormData((prev) => ({ ...prev, promoCode: cleanCode }));
      }
    };

    window.addEventListener('NaturinoApplyDiscount', handleAutoDiscount);
    return () => window.removeEventListener('NaturinoApplyDiscount', handleAutoDiscount);
  }, []);

  // 📦 НОВО: избор на пакет от секциите „Пакетни предложения“ → слагаме броя тук.
  // Клиентът после може да добавя/маха шишенца с +/− (цената се смята наново).
  useEffect(() => {
    const handleSelectPackage = (e: Event) => {
      const qty = Math.floor(Number((e as CustomEvent).detail));
      if (!Number.isFinite(qty) || qty < 1) return;
      const q = normalizeQty(qty); // 🎄 по време на офертата 4 → 5 (подаръкът се добавя сам)
      setQuantity(q);
      setPackSize(q);
      setPackInput('1');
    };
    window.addEventListener(SELECT_PACKAGE_EVENT, handleSelectPackage);
    return () => window.removeEventListener(SELECT_PACKAGE_EVENT, handleSelectPackage);
  }, []);

  // Чистим таймера за отключване на бутона, ако компонентът се маха
  useEffect(() => {
    return () => {
      if (submitLockTimerRef.current) clearTimeout(submitLockTimerRef.current);
    };
  }, []);

  // ==========================================================
  // ЛОГИКА ЗА ЦЕНАТА И ПРОМО КОДА
  // ==========================================================

  const cleanPromoInput = formData.promoCode.trim().toUpperCase();
  const isStaticPromo = cleanPromoInput === 'PROMO9307307573'; // Сравняваме с фиксирания код
  // Проверяваме дали написаното съвпада ТОЧНО с кода, дошъл от попъпа
  const isDynamicPromo = validPopupCode ? cleanPromoInput === validPopupCode : false;
  const isPromoValid = isStaticPromo || isDynamicPromo;

  const pricePerUnit = isPromoValid ? 22.23 : 23.90; // 7% отстъпка от 23.90 е 22.23

  // 📦 НОВО: пакетни цени — 1 = 23,90 | 2 = 45,90 | 3 = 68,80 | 4 = 86,90 | 5 = 86,90 + 23,90 ...
  // (промо кодът, ако някога се ползва, остава по старата цена на брой)
  const totalPrice = isPromoValid
    ? (pricePerUnit * quantity).toFixed(2)
    : priceFor(quantity).toFixed(2);
  const packSaving = isPromoValid ? 0 : savingFor(quantity);

  // 🚚 Безплатна доставка от 3 шишенца нагоре
  const freeShipping = hasFreeShipping(quantity);

  // 🚚 НОВО: доставка + общо дължимо — САМО за показване.
  // Към таблицата, Tradefy и Facebook продължава да отива totalPrice (само продуктите).
  const shipQuoteKey = quoteKeyOf(delivery, Number(totalPrice), quantity);
  const shipping = getShipping(delivery, shipQuoteKey, shipQuote);
  const shipKnown = freeShipping || (shipping != null && shipping.fee != null);
  const grandTotal = Number(totalPrice) + (shipping && shipping.fee != null && !freeShipping ? shipping.fee : 0);

  // 🚚 Питаме куриера за цената, щом изборът се смени (с малко изчакване, докато клиентът пише)
  const shipLatestRef = useRef({ delivery, total: Number(totalPrice), quantity });
  useEffect(() => {
    shipLatestRef.current = { delivery, total: Number(totalPrice), quantity };
  });
  useEffect(() => {
    if (!shipQuoteKey) return;
    let alive = true;
    const timer = setTimeout(() => {
      const { delivery: d, total, quantity: q } = shipLatestRef.current;
      if (!d) return;
      fetchShippingQuote(d, total, q).then((fee) => {
        if (alive) setShipQuote({ key: shipQuoteKey, fee });
      });
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
  }, [shipQuoteKey]);

  // ==========================================================
  // ИЗОСТАВЕНИ КОЛИЧКИ (НОВО)
  // Щом клиентът е написал поне валиден телефон или имейл, пазим какво е попълнил
  // в отделен лист "Изоставени колички". Ако после поръча — скриптът го маха оттам.
  // Нищо тук не може да спре или забави поръчката.
  // ==========================================================

  const sendAbandon = () => {
    if (isSubmittingRef.current) return; // поръчката вече тръгва — не е изоставена
    try {
      const live = readLiveFields();
      const phone = normalizePhone(live.phone);
      const email = autoFixEmail(live.email).email;
      const phoneOk = !reviewPhone(live.phone) && phone.replace(/\D/g, '').length >= 9;
      const emailOk = /^[^\s@]+@[^\s@]+\.[a-z]{2,24}$/.test(email);
      if (!phoneOk && !emailOk) return;

      const body = JSON.stringify({
        SK: 'id:9307307573',
        action: 'abandon',
        leadId: leadIdRef.current,
        fullName: String(live.name || '').trim(),
        phone: phoneOk ? phone : String(live.phone || '').trim(),
        email: emailOk ? email : '',
        courier: delivery?.courier === 'econt' ? 'ЕКОНТ' : 'Speedy',
        city: delivery?.cityName || '',
        officeAddress: delivery?.fullAddress || '',
        quantity,
        total: Number(totalPrice),
      });
      if (body === lastAbandonSigRef.current) return; // нищо ново — не пращаме
      lastAbandonSigRef.current = body;

      fetch(GOOGLE_SCRIPT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body,
        keepalive: true,
      }).catch(() => {});
    } catch {
      /* тихо — изоставената количка никога не пречи на нищо */
    }
  };

  // Винаги пазим най-новата версия на функцията (за слушателите по-долу)
  const sendAbandonRef = useRef(sendAbandon);
  sendAbandonRef.current = sendAbandon;

  // 5 сек след последната промяна във формата
  useEffect(() => {
    const t = setTimeout(() => sendAbandonRef.current(), 5000);
    return () => clearTimeout(t);
  }, [formData.fullName, formData.phone, formData.email, delivery, quantity]);

  // При излизане / скриване на страницата — пращаме веднага
  useEffect(() => {
    const flush = () => sendAbandonRef.current();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // ==========================================================
  // ИЗПРАЩАНЕ НА ПОРЪЧКАТА
  // ==========================================================

  const unlockSubmit = () => {
    if (submitLockTimerRef.current) {
      clearTimeout(submitLockTimerRef.current);
      submitLockTimerRef.current = null;
    }
    isSubmittingRef.current = false;
    setIsSubmitting(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // ЗАЩИТА: ако вече изпращаме — игнорираме второто натискане напълно
    if (isSubmittingRef.current) return;

    // Четем полетата НА ЖИВО (хваща и autofill, който не минава през onChange).
    // Тези три стойности са единственият източник на истина оттук нататък —
    // и за таблицата, и за Facebook. Така двете никога не се разминават.
    const live = readLiveFields();
    const finalName = String(live.name || '').trim();
    const finalPhone = normalizePhone(live.phone);
    const finalEmail = autoFixEmail(live.email).email;

    // 1) Непълен телефон — спираме. Без телефон поръчката не може да се потвърди.
    //    Проверява се ПЪРВО, защото полето е най-горе във формата.
    if (reviewPhone(live.phone)) {
      setPhoneNote({ text: 'Номерът е непълен' });
      document.getElementById('phone')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (document.getElementById('phone') as HTMLInputElement)?.focus();
      return;
    }

    // 2) Доставката трябва да е напълно избрана (куриер + тип + град + офис/адрес)
    //
    // 🔧 ПРОМЯНА 2: вместо едно общо съобщение казваме ТОЧНО кое липсва
    // и завеждаме клиента (скрол + курсор) право в проблемното поле.
    if (!delivery || !delivery.isComplete) {
      const msg =
        !delivery?.cityId
          ? 'Моля, изберете населено място от списъка.'
          : delivery.deliveryType === 'office'
            ? 'Моля, изберете офис/кутия от списъка.'
            : !delivery.streetName
              ? 'Моля, изберете улица или квартал от падащия списък.'
              : 'Моля, попълнете № / блок / вход / ап.';

      const targetId =
        !delivery?.cityId || delivery.deliveryType === 'office'
          ? 'delivery-block'
          : !delivery.streetName
            ? 'street-input'
            : 'street-no';

      setDeliveryError(msg);
      setTimeout(() => setDeliveryError(null), 8000);
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => (document.getElementById(targetId) as HTMLInputElement)?.focus?.(), 400);
      return;
    }

    // ⚠️ ИМЕЙЛЪТ НЕ СПИРА НИЩО — само се подрежда (finalEmail по-горе).

    // Заключваме бутона ВЕДНАГА (реф-ът важи в същия момент, не чака прерисуване)
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    // Аварийно отключване, ако нещо съвсем се обърка
    submitLockTimerRef.current = setTimeout(unlockSubmit, 15000);

    // 🛡️ Билетът от Cloudflare (обикновено е готов веднага; иначе чакаме до 5 сек.)
    const turnstileToken = await getTurnstileToken();

    const currentTotal = Number(totalPrice);
    const currentQuantity = quantity;
    // 🚚 Доставката към момента на поръчката: цената от куриера (обикновено вече е готова;
    //    иначе чакаме до 4 сек.), а ако не отговори — резервната цена.
    const shipKind = shipKindOf(delivery);
    let currentShipping: { fee: number; label: string; source: string } | null = null;
    if (shipKind && delivery) {
      const courierFee = await fetchShippingQuote(delivery, currentTotal, currentQuantity);
      currentShipping = {
        fee: courierFee ?? SHIPPING_FALLBACK[shipKind],
        label: SHIP_LABEL[shipKind],
        source: courierFee != null ? String(delivery.courier) : 'fixed',
      };
    }
    const eventId = 'order_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);

    const isTestOrder = finalName.toLowerCase().includes('test');

    // ----- Данни за таблицата (същите ключове и същият ред както преди) -----
    // ⚠️ total е САМО цената на продуктите — доставката НЕ влиза тук (иначе скриптът
    //    ще отчете грешна сума и ще прати поръчката в „Карантина“).
    const orderData = {
      fullName: finalName,
      // Подрежда се само ако е разпознат; иначе влиза точно каквото е въведено.
      phone: finalPhone,
      email: finalEmail,
      // Стари полета — пълним ги от новия избор, за да е таблицата съвместима:
      city: delivery.cityName,
      officeAddress: delivery.fullAddress,
      notes: delivery.note,
      promoCode: formData.promoCode,
      quantity: currentQuantity,
      total: currentTotal,
      courier: delivery.courier === 'speedy' ? 'Speedy' : 'ЕКОНТ',
      currency: 'EUR',
      eventId: eventId,
      SK: 'id:9307307573',
      promoApplied: isPromoValid ? 'YES (PROMO9307307573)' : 'NO',
      // НОВИ структурирани полета (за пощ. код и точност):
      deliveryType: delivery.deliveryType === 'office' ? 'До офис' : 'До адрес',
      postCode: delivery.postCode,
      region: delivery.region,
      officeName: delivery.officeName,
      officeId: String(delivery.officeId ?? ''),
      streetName: delivery.streetName,
      streetNo: delivery.streetNo,
      isAutomat: delivery.isAutomat ? 'Да' : 'Не',
      // 🚚 Цената на доставката (от куриера или резервната) — скриптът я проверява и записва в Таблица 2
      shippingFee: currentShipping ? currentShipping.fee : '',
      shippingSource: currentShipping ? currentShipping.source : '',
       // НОВО: връзка с изоставената количка (скриптът я маха, щом поръчката мине)
      leadId: leadIdRef.current,
      turnstileToken,
      // НОВО: за Facebook CAPI — браузърът и бисквитките на пиксела (по-добро съвпадение в Meta)
      ua: navigator.userAgent,
      ip: clientIp,
      fbp: readCookie('_fbp'),
      fbc: readCookie('_fbc'),
    };

    const payload = JSON.stringify(orderData);

    // keepalive: заявката оцелява, дори ако страницата се затвори/презареди веднага
    const sendOrder = (url: string) =>
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: payload,
        keepalive: true,
      });

    // ----- 1) ПЪРВО записваме поръчката (основен + независим бекъп) -----
    // НОВО: основният запис проверява отговора на скрипта и при грешка опитва пак
    // (до 3 пъти). Скриптът не дублира редове по eventId, затова повторният опит е безопасен.
    const mainSave = (async () => {
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt > 0) await new Promise((r) => setTimeout(r, attempt * 2500));
        try {
          const res = await sendOrder(GOOGLE_SCRIPT_URL);
          let result: { result?: string } | null = null;
          try { result = await res.json(); } catch { result = null; }
          // Ако отговорът не се чете (рядко) — приемаме, че е минало; ако е изрична грешка — пак.
          if (!result || result.result === 'success') return res;
          lastError = new Error(JSON.stringify(result));
        } catch (error) {
          lastError = error;
        }
        console.error('Background sync error (опит ' + (attempt + 1) + '):', lastError);
      }
      throw lastError;
    })();

    const backupSave = sendOrder(BACKUP_SCRIPT_URL).catch((error) => {
      console.error('Backup sync error:', error);
      throw error;
    });

    // localStorage може да хвърли (Safari частен режим, блокирани бисквитки).
    // Затова е СЛЕД изпращането и е обвит — да не може да спре поръчка.
    try {
      localStorage.setItem('naturino_buyer', 'true');
    } catch (storageError) {
      console.warn('localStorage недостъпен:', storageError);
    }

    // ----- 2) Purchase се праща СЛЕД опита за запис -----
    const firePurchase = () => {
      if (typeof window === 'undefined' || !(window as any).fbq) return;

      if (isTestOrder) {
        console.log('⚠️ Тестова поръчка засечена в Checkout! Прескачаме браузърния Facebook Pixel Event за Purchase.');
        return;
      }

      // Същите стойности, които отидоха в таблицата — без разминаване.
      try {
        const am = buildAdvancedMatching(finalEmail, finalPhone, finalName);
        if (Object.keys(am).length > 0 && PIXEL_ID) {
          ReactPixel.init(PIXEL_ID, am as any, { autoConfig: true, debug: false });
        }

        (window as any).fbq('track', 'Purchase', {
          value: currentTotal,
          currency: 'EUR',
          content_name: 'Naturino Kids',
          content_type: 'product',
          num_items: currentQuantity,
        }, { eventID: eventId });
      } catch (pixelError) {
        console.warn('Facebook Purchase грешка:', pixelError);
      }
    };

    const settled = Promise.allSettled([mainSave, backupSave]);
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000));

    Promise.race([settled, timeout]).then((result) => {
      if (Array.isArray(result)) {
        const anyOk = result.some((r) => r.status === 'fulfilled');
        if (!anyOk) {
          console.error('⚠️ ВНИМАНИЕ: нито основният, нито бекъп записът бяха потвърдени!', eventId);
        }
      } else {
        console.warn('⏱️ Записът се бави — Purchase се праща без потвърждение.', eventId);
      }
        firePurchase();
      
        // Google Ads — същата покупка, същият eventId (без тестови поръчки)
      if (!isTestOrder) {
        trackGoogleAdsPurchase({
          value: currentTotal,
          transactionId: eventId,
          email: finalEmail,
          phone: finalPhone,
        });
      }
    });

    // ----- 3) Отваряме Upsell веднага (не караме клиента да чака) -----
    // НОВО: подаваме и пълните данни на поръчката — ако първият запис се изгуби по пътя,
    // скриптът ще я възстанови от ъпсел/финализиращата заявка.
    // 🚚 НОВО: подаваме и доставката — само за показване в ъпсела („спестявате X €“).
    setFlowOrder({
      eventId: eventId,
      quantity: currentQuantity,
      total: currentTotal,
      base: orderData,
      shippingFee: currentShipping ? currentShipping.fee : 0,
      shippingLabel: currentShipping ? currentShipping.label : '',
    });

    // Количката вече е поръчка — следващата е нова
    leadIdRef.current = newLeadId();
    lastAbandonSigRef.current = '';

    // 🛡️ Билетът е използван → искаме нов за следваща поръчка
    resetTurnstile();

    // ----- 4) Чистим формата -----
    setFormData({
      fullName: '',
      phone: '',
      email: '',
      promoCode: '',
    });
    setDelivery(null);
    setPickerKey((k) => k + 1);
    setQuantity(1);
    setPackSize(null);
    setEmailNote(null);
    setPhoneNote(null);
    setDeliveryError(null);
    setFieldErrors({ fullName: false, phone: false, email: false });
  };

  // ==========================================================
  // ИЗГЛЕД
  // ==========================================================

  return (
    <section
      ref={sectionRef}
      id="checkout"
      className="section-padding bg-white relative"
    >
      <div className="container-custom">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-10 md:mb-16">
          <div className="reveal opacity-0 inline-flex items-center gap-2 bg-emerald-100 text-emerald-700 px-4 py-2 rounded-full text-sm font-semibold mb-4 md:mb-6">
            <ShoppingCart className="w-4 h-4" />
            <span>Поръчай сега</span>
          </div>
          <h2 className="reveal opacity-0 text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-black text-slate-900 mb-4 md:mb-6 leading-tight">
            Готови ли сте да помогнете на <span className="text-emerald-600">детето си</span>?
          </h2>
          <div className="reveal opacity-0 text-base md:text-lg text-slate-600 leading-relaxed text-center max-w-3xl mx-auto">

            {/* =========================================================
    ДВОЕН БОНУС — PREMIUM / ATTENTION SECTION
========================================================= */}

<style>{`
  @keyframes bonusFloat {
    0%, 100% { transform: translateY(0px) rotate(-5deg); }
    50% { transform: translateY(-10px) rotate(5deg); }
  }

  @keyframes bonusFloatAlt {
    0%, 100% { transform: translateY(0px) rotate(6deg); }
    50% { transform: translateY(-12px) rotate(-6deg); }
  }

  @keyframes bonusGlow {
    0%, 100% {
      box-shadow:
        0 0 0 rgba(16,185,129,0),
        0 15px 40px rgba(16,185,129,.10);
    }
    50% {
      box-shadow:
        0 0 28px rgba(16,185,129,.28),
        0 20px 50px rgba(16,185,129,.18);
    }
  }

  @keyframes bonusGlowBlue {
    0%, 100% {
      box-shadow:
        0 0 0 rgba(59,130,246,0),
        0 15px 40px rgba(59,130,246,.10);
    }
    50% {
      box-shadow:
        0 0 28px rgba(59,130,246,.28),
        0 20px 50px rgba(59,130,246,.18);
    }
  }

  @keyframes sparkleBlink {
    0%, 100% { opacity: .25; transform: scale(.8); }
    50% { opacity: 1; transform: scale(1.25); }
  }

  @keyframes giftWiggle {
    0%, 100% { transform: rotate(0deg) scale(1); }
    25% { transform: rotate(-7deg) scale(1.05); }
    75% { transform: rotate(7deg) scale(1.05); }
  }

  @keyframes shineSweep {
    0% { transform: translateX(-160%) skewX(-20deg); }
    55%, 100% { transform: translateX(260%) skewX(-20deg); }
  }

  @media (prefers-reduced-motion: reduce) {
    .bonus-motion {
      animation: none !important;
    }
  }
`}</style>

<div className="relative mt-3 sm:mt-4">

  {/* ДЕКОРАТИВНИ ПОДАРЪЦИ / КОНФЕТИ */}
  <div
    className="bonus-motion hidden sm:block absolute -left-3 md:-left-8 top-12 text-4xl md:text-5xl z-20 pointer-events-none"
    style={{ animation: 'bonusFloat 2.8s ease-in-out infinite' }}
  >
    🎁
  </div>

  <div
    className="bonus-motion hidden sm:block absolute -right-3 md:-right-8 top-20 text-4xl md:text-5xl z-20 pointer-events-none"
    style={{ animation: 'bonusFloatAlt 3.2s ease-in-out infinite' }}
  >
    🎉
  </div>

  <div
    className="bonus-motion absolute left-[6%] top-[19%] text-xl pointer-events-none"
    style={{ animation: 'sparkleBlink 1.7s ease-in-out infinite' }}
  >
    ✨
  </div>

  <div
    className="bonus-motion absolute right-[7%] top-[43%] text-lg pointer-events-none"
    style={{ animation: 'sparkleBlink 2.1s ease-in-out infinite .4s' }}
  >
    ✨
  </div>

  <div
    className="bonus-motion absolute left-[4%] bottom-[15%] text-lg pointer-events-none"
    style={{ animation: 'sparkleBlink 1.9s ease-in-out infinite .8s' }}
  >
    🎊
  </div>

  {/* ОСНОВНА РАМКА */}
  <div className="relative overflow-hidden rounded-[28px] border-2 border-rose-200 bg-gradient-to-b from-rose-50 via-white to-amber-50 p-3 sm:p-5 md:p-7 shadow-2xl">

    {/* декоративни светлини */}
    <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-72 bg-amber-200/30 rounded-full blur-3xl pointer-events-none"></div>

    <div className="absolute -bottom-28 -left-20 w-64 h-64 bg-rose-200/20 rounded-full blur-3xl pointer-events-none"></div>

    {/* ГОРЕН БАНЕР */}
    <div className="relative text-center mb-5 sm:mb-6">

      <div
        className="bonus-motion inline-block text-3xl sm:text-4xl mb-2"
        style={{ animation: 'giftWiggle 2.4s ease-in-out infinite' }}
      >
        🎁
      </div>

      <div className="relative overflow-hidden inline-flex items-center justify-center gap-2 sm:gap-3 bg-gradient-to-r from-red-500 via-rose-500 to-orange-500 text-white px-4 sm:px-7 py-2.5 sm:py-3 rounded-full shadow-xl border border-white/50">

        {/* движещ се shine */}
        <span
          className="bonus-motion absolute top-0 bottom-0 w-10 bg-white/30 blur-sm"
          style={{ animation: 'shineSweep 3.2s ease-in-out infinite' }}
        ></span>

        <span className="relative z-10 text-sm sm:text-base md:text-lg font-black tracking-wide">
          🎉 ДВОЕН БОНУС КЪМ ПОРЪЧКАТА
        </span>

      </div>

      <p className="mt-3 text-sm sm:text-base font-bold text-slate-700">
        Получавате и двата бонуса
        <span className="text-rose-600 font-black"> напълно БЕЗПЛАТНО</span>
      </p>

    </div>

    {/* =====================================================
        БОНУС №1
    ===================================================== */}
    <div
      className="relative overflow-hidden rounded-3xl border-2 border-emerald-300 bg-gradient-to-br from-emerald-50 via-white to-teal-50 p-4 sm:p-5 md:p-6 mb-4 sm:mb-5"
      style={{ animation: 'bonusGlow 2.8s ease-in-out infinite' }}
    >

      <div className="absolute -top-16 -right-12 w-40 h-40 rounded-full bg-emerald-200/30 blur-3xl pointer-events-none"></div>

      <div className="relative z-10">

        {/* БАДЖОВЕ */}
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 mb-4">

          <span className="inline-flex items-center justify-center bg-emerald-600 text-white px-3.5 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-black shadow-md">
            🎁 БОНУС №1
          </span>

          <span className="inline-flex items-center justify-center bg-white border-2 border-emerald-200 text-emerald-700 px-3.5 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-black shadow-md">
            БЕЗПЛАТНО
          </span>

        </div>

        {/* ЗАГЛАВИЕ */}
        <h4 className="text-center font-black text-lg sm:text-xl md:text-2xl text-emerald-800 leading-tight">
          🎥 Безценният видео пакет на Пламена
        </h4>

        <p className="text-center text-slate-600 text-sm sm:text-base leading-relaxed mt-3 max-w-2xl mx-auto">
          Най-важното от личните ми разговори и консултации с родители —
          събрано в кратки практически видеа с
          <strong className="text-slate-800"> безсрочен достъп.</strong>
        </p>

        {/* ТОЧКИ */}
        <div className="mt-5 max-w-xl mx-auto">
          <div className="flex flex-col items-start gap-2.5 text-left text-sm sm:text-base font-semibold text-slate-700">

            <p className="flex gap-2">
              <span className="text-emerald-600 font-black">✓</span>
              <span>Как да реагирате още при първите симптоми</span>
            </p>

            <p className="flex gap-2">
              <span className="text-emerald-600 font-black">✓</span>
              <span>5 грешки, които родителите често допускат</span>
            </p>

            <p className="flex gap-2">
              <span className="text-emerald-600 font-black">✓</span>
              <span>Защо детето боледува отново и отново</span>
            </p>

            <p className="flex gap-2">
              <span className="text-emerald-600 font-black">✓</span>
              <span>Третата сливица, храненето и още практически теми</span>
            </p>

          </div>
        </div>

        {/* ДОЛЕН РЕД */}
        <div className="mt-5 pt-4 border-t border-emerald-200 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs sm:text-sm font-black text-emerald-700">
          <span>♾️ Безсрочен достъп</span>
          <span>🔒 Само за клиенти</span>
        </div>

      </div>
    </div>


    {/* =====================================================
        БОНУС №2
    ===================================================== */}
    <div
      className="relative overflow-hidden rounded-3xl border-2 border-blue-300 bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-4 sm:p-5 md:p-6"
      style={{ animation: 'bonusGlowBlue 3.2s ease-in-out infinite' }}
    >

      <div className="absolute -top-16 -left-12 w-40 h-40 rounded-full bg-blue-200/30 blur-3xl pointer-events-none"></div>

      <div className="relative z-10">

        {/* БАДЖОВЕ */}
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 mb-4">

          <span className="inline-flex items-center justify-center bg-blue-600 text-white px-3.5 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-black shadow-md">
            🎁 БОНУС №2
          </span>

          <span className="inline-flex items-center justify-center bg-white border-2 border-blue-200 text-blue-700 px-3.5 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-black shadow-md">
            БЕЗПЛАТНО
          </span>

        </div>

        {/* ЗАГЛАВИЕ */}
        <h4 className="text-center font-black text-lg sm:text-xl md:text-2xl text-blue-700 leading-tight">
          👩‍👩‍👧 Затворена общност за родители
        </h4>

        <p className="text-center text-slate-600 text-sm sm:text-base leading-relaxed mt-3 max-w-2xl mx-auto">
          Получавате достъп до затворената общност на Naturino —
          място за реални въпроси, опит и полезни теми за родителите.
        </p>

        {/* ТОЧКИ */}
        <div className="mt-5 max-w-xl mx-auto">
          <div className="flex flex-col items-start gap-2.5 text-left text-sm sm:text-base font-semibold text-slate-700">

            <p className="flex gap-2">
              <span className="text-blue-600 font-black">✓</span>
              <span>Съвети и опит от други майки</span>
            </p>

            <p className="flex gap-2">
              <span className="text-blue-600 font-black">✓</span>
              <span>Полезни теми при вируси и боледуване</span>
            </p>

            <p className="flex gap-2">
              <span className="text-blue-600 font-black">✓</span>
              <span>Идеи за хранене, ясла, градина и ежедневието</span>
            </p>

            <p className="flex gap-2">
              <span className="text-blue-600 font-black">✓</span>
              <span>Лична помощ от Пламена при въпроси</span>
            </p>

          </div>
        </div>

        {/* ДОЛЕН РЕД */}
        <div className="mt-5 pt-4 border-t border-blue-200 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs sm:text-sm font-black text-blue-700">
          <span>👩‍👩‍👧 Затворена група</span>
          <span>🔒 Само за клиенти</span>
        </div>

      </div>
    </div>


    {/* =====================================================
        КАК СЕ ПОЛУЧАВАТ
    ===================================================== */}
    <div className="relative mt-5 overflow-hidden rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-amber-50 via-yellow-50 to-amber-50 p-4 sm:p-5 shadow-lg">

      <div
        className="bonus-motion absolute top-2 left-3 text-xl"
        style={{ animation: 'sparkleBlink 1.6s ease-in-out infinite' }}
      >
        ✨
      </div>

      <div
        className="bonus-motion absolute bottom-2 right-3 text-xl"
        style={{ animation: 'sparkleBlink 1.8s ease-in-out infinite .5s' }}
      >
        ✨
      </div>

      <div className="relative z-10 text-center">

        <p className="text-base sm:text-lg font-black text-amber-900">
          🎁 И двата бонуса са подарък към поръчката ви
        </p>

        <p className="mt-2 text-sm sm:text-base text-slate-700 font-semibold leading-relaxed">
          След като получите своя Naturino Kids, ще получите
          <strong> достъп до видео пакета</strong> и
          <strong> покана за затворената група</strong> на имейла,
          посочен при поръчката.
        </p>

      </div>
    </div>

  </div>
</div>

            {/* 3. Финалният призив за действие */}
            <p className="mt-8 text-base md:text-lg font-bold text-green-700 animate-pulse border-t border-slate-100 pt-6 transition-all duration-10000">
              Попълнете формата по-долу, за да завършите поръчката си 👇
              <span className="block">Ще се свържем с вас за потвърждение ✅</span>
            </p>

            <p className="mt-8 text-base md:text-lg font-bold text-[#3A83F7] animate-pulse border-t border-slate-100 pt-6 transition-all duration-10000">
              Ако срещате трудност с попълването на формата за поръчка, можете да поръчате и по телефона на номер:
              <span> <strong>📞0896 783 751</strong> </span>
            </p>

          </div>
        </div>

        <div className="grid lg:grid-cols-2 gap-6 md:gap-8 lg:gap-12 max-w-5xl mx-auto min-w-0">
          {/* Order Form */}
          <div className="reveal opacity-0 min-w-0">
            <form
              id="order-form"
              onSubmit={handleSubmit}
              className="bg-amber-50/50 rounded-3xl p-6 md:p-8 border-2 border-amber-200 shadow-2xl shadow-amber-900/10 relative overflow-hidden min-w-0"
            >
              <div className="absolute top-0 right-0 w-24 h-24 bg-amber-200/20 rounded-bl-full -mr-12 -mt-12"></div>

              <h3 className="text-xl md:text-2xl font-black text-amber-900 text-center mb-6 uppercase tracking-tight relative z-10">
                Детайли за доставка
              </h3>

              <div className="space-y-4 md:space-y-5 relative z-10">
                {/* Full Name */}
                <div>
                  <Label htmlFor="fullName" className="text-amber-900 text-sm font-bold mb-1.5 flex items-center gap-1.5">
                    <User className="w-4 h-4 text-amber-600" />
                    Име и Фамилия <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="fullName"
                    type="text"
                    required
                    autoComplete="name"
                    placeholder="Име и фамилия"
                    value={formData.fullName}
                    onChange={(e) => updateField('fullName', e.target.value)}
                    onInvalid={() => markInvalid('fullName')}
                    className={`bg-white h-12 text-base rounded-xl focus:ring-amber-500 focus:border-amber-500 transition-all shadow-sm ${
                      fieldErrors.fullName ? 'border-red-400 ring-2 ring-red-200 bg-red-50/40' : 'border-amber-200'
                    }`}
                    onFocus={handleFocus}
                  />
                  {fieldErrors.fullName && (
                    <p className="text-[11px] text-red-500 font-bold mt-1 ml-1">Моля, попълнете име и фамилия.</p>
                  )}
                </div>

                {/* Phone & Email */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="phone" className="text-amber-900 text-sm font-bold mb-1.5 flex items-center gap-1.5">
                      <Phone className="w-4 h-4 text-amber-600" />
                      Телефон <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="phone"
                      type="tel"
                      required
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="08хх ххх ххх"
                      value={formData.phone}
                      onChange={(e) => updateField('phone', e.target.value)}
                      onBlur={(e) => {
                        // Показваме номера в стандартен вид: 0894 748 101
                        const nice = prettyPhone(e.target.value);
                        if (nice && nice !== e.target.value) {
                          setFormData((prev) => ({ ...prev, phone: nice }));
                        }
                        setPhoneNote(reviewPhone(e.target.value));
                      }}
                      onInvalid={() => markInvalid('phone')}
                      className={`bg-white h-12 text-base rounded-xl focus:ring-amber-500 focus:border-amber-500 shadow-sm ${
                        fieldErrors.phone || phoneNote
                          ? 'border-red-400 ring-2 ring-red-200 bg-red-50/40'
                          : 'border-amber-200'
                      }`}
                      onFocus={handleFocus}
                    />
                    {fieldErrors.phone ? (
                      <p className="text-[11px] text-red-500 font-bold mt-1 ml-1">Моля, попълнете телефон.</p>
                    ) : phoneNote ? (
                      <p className="text-[11px] text-red-500 font-bold mt-1 ml-1">{phoneNote.text}</p>
                    ) : null}
                  </div>

                  <div>
                    <Label htmlFor="email" className="text-amber-900 text-sm font-bold mb-1.5 flex items-center gap-1.5">
                      <Mail className="w-4 h-4 text-amber-600" />
                      Имейл <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="email"
                      type="email"
                      required
                      inputMode="email"
                      autoComplete="email"
                      placeholder="example@mail.com"
                      value={formData.email}
                      onChange={(e) => updateField('email', e.target.value)}
                      onInvalid={() => markInvalid('email')}
                      onBlur={(e) => {
                        // Тиха автопоправка: ivan@abv.b -> ivan@abv.bg
                        const fixed = autoFixEmail(e.target.value);
                        if (fixed.changed) {
                          setFormData((prev) => ({ ...prev, email: fixed.email }));
                        }
                        setEmailNote(reviewEmail(e.target.value));
                      }}
                      className={`bg-white h-12 text-base rounded-xl focus:ring-amber-500 focus:border-amber-500 shadow-sm ${
                        fieldErrors.email
                          ? 'border-red-400 ring-2 ring-red-200 bg-red-50/40'
                          : emailNote?.kind === 'warn'
                          ? 'border-amber-400 ring-2 ring-amber-200'
                          : emailNote?.kind === 'fixed'
                          ? 'border-emerald-400 ring-2 ring-emerald-200'
                          : 'border-amber-200'
                      }`}
                      onFocus={handleFocus}
                    />
                    {fieldErrors.email ? (
                      <p className="text-[11px] text-red-500 font-bold mt-1 ml-1">Моля, попълнете имейл.</p>
                    ) : emailNote ? (
                      <p
                        className={`text-[11px] font-bold mt-1 ml-1 leading-snug ${
                          emailNote.kind === 'fixed' ? 'text-emerald-600' : 'text-amber-700'
                        }`}
                      >
                        {emailNote.kind === 'fixed' ? '✓ ' : ''}
                        {emailNote.text}
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-400 font-normal italic mt-1 ml-1 leading-tight">
                        За промоции и статус на поръчката
                      </p>
                    )}
                  </div>
                </div>

                {/* НОВ БЛОК: избор на куриер + доставка (CourierPicker) */}
                <div
                  id="delivery-block"
                  className={`min-w-0 rounded-2xl transition-all duration-300 ${
                    deliveryError ? 'ring-2 ring-red-400 ring-offset-2 bg-red-50/40 p-3 -m-0.5' : ''
                  }`}
                >
                  <CourierPicker key={pickerKey} onChange={setDelivery} />

                  {/* 🔧 ПРОМЯНА 3: показваме конкретното съобщение, а не фиксиран текст */}
                  {deliveryError && (
                    <p className="text-[11px] text-red-500 font-bold mt-2 ml-1 animate-bounce">
                      {deliveryError}
                    </p>
                  )}
                </div>

                {/* QUANTITY SELECTOR */}
                <div className="flex flex-col gap-3 p-4 bg-white/60 rounded-2xl border border-amber-100 mt-2">
                  <Label className="text-amber-900 text-sm font-bold flex items-center gap-2">
                    <Package className="w-4 h-4 text-amber-600" /> Изберете количество:
                  </Label>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4 bg-white rounded-xl border border-amber-200 p-1 shadow-sm">
                      <button
                        type="button"
                        aria-label="Намали количеството"
                        disabled={quantity <= 1}
                        onClick={() => {
                          // 🎄 по време на офертата „−“ от 5 връща на 3 (4 се прескача)
                          const q = prevQty(quantity);
                          setQuantity(q);
                          setPackInput(packSize ? String(Math.max(1, Math.floor(q / packSize))) : '1');
                        }}
                        className="w-10 h-10 rounded-lg flex items-center justify-center hover:bg-amber-50 text-amber-600 transition-colors active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        <Minus className="w-5 h-5" />
                      </button>
                      <span className="font-black text-xl text-slate-800 w-8 text-center">{quantity}</span>
                      <button
                        type="button"
                        aria-label="Увеличи количеството"
                        disabled={quantity >= MAX_QUANTITY}
                        onClick={() => {
                          // 🎄 по време на офертата „+“ от 3 скача на 5 (4+1 подарък)
                          const q = nextQty(quantity);
                          setQuantity(q);
                          if (isPromoActive() && q === PROMO_PACK) setPackSize(PROMO_PACK);
                          setPackInput(packSize ? String(Math.max(1, Math.floor(q / packSize))) : '1');
                        }}
                        className="w-10 h-10 rounded-lg flex items-center justify-center hover:bg-amber-50 text-amber-600 transition-colors active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        <Plus className="w-5 h-5" />
                      </button>
                    </div>
                    {isPromoValid ? (
                      <div className="text-right">
                        <p className="text-[10px] text-slate-400 uppercase font-bold">Цена за брой</p>
                        <p className="font-bold text-emerald-600">
                          <span className="line-through text-slate-300 mr-1 text-xs">23,90</span>
                          {eur(pricePerUnit)}
                        </p>
                      </div>
                    ) : (
                      <div className="text-right min-w-0">
                        <p className="text-[10px] text-slate-400 uppercase font-bold">Цена</p>
                        {packSaving > 0 && (
                          <p className="line-through text-slate-400 text-xs font-bold leading-tight whitespace-nowrap">{eur(regularPriceFor(quantity))}</p>
                        )}
                        <p className="font-black text-amber-600 text-lg leading-tight whitespace-nowrap">
                          {eur(Number(totalPrice))}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* 📦 НОВО: брой пакети — напр. 3 × 4+1 = 15 шишенца (показва се, ако е избран пакет) */}
                  {!isPromoValid && packSize && packSize > 1 && quantity % packSize === 0 && (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-white border border-amber-200 px-3 py-2">
                      <span className="text-[13px] font-bold text-slate-700 leading-tight">
                        Брой пакети{' '}
                        <b className="text-amber-700 whitespace-nowrap">
                          {packSize === PROMO_PACK && isPromoActive() ? '4+1 🎁' : `по ${packSize} бр.`}
                        </b>
                        :
                      </span>
                      <div className="flex items-center gap-1 flex-shrink-0">
                        <button
                          type="button"
                          aria-label="По-малко пакети"
                          disabled={quantity <= packSize}
                          onClick={() => {
                            const n = Math.max(1, Math.floor(quantity / packSize) - 1);
                            setQuantity(normalizeQty(packSize * n));
                            setPackInput(String(n));
                          }}
                          className="w-8 h-8 rounded-lg flex items-center justify-center bg-amber-50 hover:bg-amber-100 text-amber-700 disabled:opacity-30"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={Math.floor(MAX_QUANTITY / packSize)}
                          value={packInput}
                          onChange={(e) => {
                            setPackInput(e.target.value);
                            const n = Math.floor(Number(e.target.value));
                            if (Number.isFinite(n) && n >= 1) {
                              setQuantity(normalizeQty(packSize * Math.min(n, Math.floor(MAX_QUANTITY / packSize))));
                            }
                          }}
                          onBlur={() => setPackInput(String(Math.floor(quantity / packSize)))}
                          aria-label="Брой пакети"
                          className="w-12 h-8 rounded-lg border border-amber-200 text-center font-black text-slate-800 text-base"
                        />
                        <button
                          type="button"
                          aria-label="Повече пакети"
                          disabled={quantity + packSize > MAX_QUANTITY}
                          onClick={() => {
                            const n = Math.min(Math.floor(MAX_QUANTITY / packSize), Math.floor(quantity / packSize) + 1);
                            setQuantity(normalizeQty(packSize * n));
                            setPackInput(String(n));
                          }}
                          className="w-8 h-8 rounded-lg flex items-center justify-center bg-amber-50 hover:bg-amber-100 text-amber-700 disabled:opacity-30"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 📦 НОВО: какъв пакет е избран и колко спестява */}
                  {!isPromoValid && quantity > 1 && (
                    <p className="text-[12px] font-bold text-slate-600 leading-snug">
                      {breakdownLabel(quantity)}
                      {packSaving > 0 && <span className="text-emerald-600"> • спестявате {eur(packSaving)}</span>}
                    </p>
                  )}

                  {/* 🚚 НОВО: безплатна доставка от 3 шишенца */}
                  {freeShipping ? (
                    <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-emerald-700 text-sm font-black">
                      <Truck className="w-4 h-4 flex-shrink-0" />
                      🎉 Отключихте БЕЗПЛАТНА доставка!
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setQuantity(FREE_SHIPPING_FROM_QTY)}
                      className="flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-amber-800 text-[13px] font-bold text-left hover:bg-amber-100 transition-colors"
                    >
                      <Truck className="w-4 h-4 flex-shrink-0" />
                      <span>
                        Добавете още {FREE_SHIPPING_FROM_QTY - quantity} {FREE_SHIPPING_FROM_QTY - quantity === 1 ? 'опаковка' : 'опаковки'} и
                        доставката е <strong>БЕЗПЛАТНА</strong> (общо {eur(priceFor(FREE_SHIPPING_FROM_QTY))})
                      </span>
                    </button>
                  )}
                </div>

                {/* 🚚 НОВО: Обобщение — продукт + доставка + общо дължимо */}
                <div className="bg-white/90 backdrop-blur-sm rounded-2xl p-4 border border-amber-200 shadow-inner mt-2">
                  <div className="space-y-2 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-slate-600 font-medium">
                        Naturino Kids × {quantity}
                      </span>
                      <span className="font-bold text-slate-800 whitespace-nowrap">{eur(Number(totalPrice))}</span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-1.5 text-slate-600 font-medium">
                        <Truck className="w-4 h-4 text-amber-600 flex-shrink-0" />
                        {shipping ? shipping.label : 'Доставка'}
                      </span>
                      {freeShipping ? (
                        <span className="font-black text-emerald-600 whitespace-nowrap">
                          {shipping && shipping.fee != null && <span className="line-through text-slate-400 font-semibold mr-1.5">{eur(shipping.fee)}</span>}
                          Безплатна
                        </span>
                      ) : shipping && shipping.fee != null ? (
                        <span className="font-bold text-slate-800 whitespace-nowrap">{eur(shipping.fee)}</span>
                      ) : shipping ? (
                        <span className="text-slate-400 font-semibold whitespace-nowrap animate-pulse">изчислява се…</span>
                      ) : (
                        <span className="text-slate-400 font-semibold text-xs text-right leading-tight">цената се изчислява след избор на адрес</span>
                      )}
                    </div>
                  </div>

                  <div className="border-t border-dashed border-amber-200 mt-3 pt-3 flex items-center justify-between gap-3">
                    <span className="text-slate-800 font-black">
                      {shipKnown ? 'Общо дължимо:' : 'Общо без доставка:'}
                    </span>
                    <span className={`text-2xl font-black whitespace-nowrap ${isPromoValid ? 'text-emerald-600' : 'text-amber-600'}`}>
                      {eur(grandTotal)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] text-emerald-600 font-bold uppercase tracking-wider mt-1">
                    <Check className="w-3 h-3" /> Наложен платеж (при преглед)
                  </div>
                </div>

                {/* 🛡️ Cloudflare Turnstile — обикновено е невидим; показва се само ако Cloudflare поиска потвърждение */}
                <div ref={turnstileBoxRef} className="flex justify-center min-w-0" />

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full min-h-16 px-4 md:px-6 py-3 bg-emerald-500 hover:bg-emerald-600 text-white rounded-2xl font-black shadow-xl shadow-emerald-200 transition-all hover:scale-[1.02] active:scale-[0.98] flex items-center justify-center gap-2 md:gap-3 group mt-4 disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:scale-100 disabled:hover:bg-emerald-500"
                >
                  <ShoppingCart className="w-6 h-6 md:w-8 md:h-8 flex-shrink-0" />

                  <span className="flex flex-col items-center justify-center leading-tight text-center">
                    <span className="text-base md:text-xl tracking-tight">
                      {isSubmitting ? 'ИЗПРАЩАМЕ...' : 'ПОРЪЧАЙ СЕГА'}
                    </span>
                    <span className="text-xs md:text-sm font-bold opacity-95">
                      {/* 🚚 НОВО: щом доставката е избрана — показваме точната сума */}
                      {shipKnown ? `плащаш ${eur(grandTotal)} при получаване` : 'плащаш при получаване'}
                    </span>
                  </span>

                  <ArrowRight className="w-6 h-6 md:w-8 md:h-8 flex-shrink-0 group-hover:translate-x-1 transition-transform" />
                </button>

                <p className="text-center text-[12px] md:text-xs text-slate-500 font-semibold leading-relaxed mt-2">
                  Преглед преди плащане • Всяка пратка е застрахована!
                </p>

              </div>
            </form>
          </div>

          {/* Right Side - Benefits & Product Info */}
          <div className="reveal opacity-0 space-y-4 md:space-y-6">

            {/* ⬇️ КУРИЕР ЛОГА ⬇️ */}
            <div className="bg-white rounded-3xl p-6 md:p-8 border border-slate-100 shadow-sm">
              <div className="flex items-center justify-center gap-4 md:gap-6">
                <img src="/logo/speedy-logo.webp" alt="Speedy" width={300} height={109} loading="lazy" className="h-12 md:h-16 w-auto object-contain" />
                <img src="/logo/ekont-logo.webp" alt="Еконт" width={300} height={109} loading="lazy" className="h-11 md:h-16 w-auto object-contain" />
              </div>
            </div>
            {/* ⬆️ КРАЙ ⬆️ */}

            <div className="bg-gradient-to-br from-emerald-50 to-teal-50 rounded-3xl p-6 md:p-8 border border-emerald-100 shadow-sm">
              <h3 className="text-emerald-900 font-bold mb-6 flex items-center gap-2">
                <Shield className="w-5 h-5" /> Защо да ни се доверите?
              </h3>
              <div className="space-y-5">
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 bg-emerald-500 rounded-xl flex items-center justify-center flex-shrink-0 shadow-lg shadow-emerald-200">
                    <Truck className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <p className="font-bold text-slate-900">Експресна доставка</p>
                    <p className="text-slate-600 text-sm">Доставяме с Еконт и Спиди в рамките на 1-2 работни дни.</p>
                  </div>
                </div>
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 bg-emerald-500 rounded-xl flex items-center justify-center flex-shrink-0 shadow-lg shadow-emerald-200">
                    <RotateCcw className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <p className="font-bold text-slate-900">Сигурност</p>
                    <p className="text-slate-600 text-sm">Всяка пратка тръгва със застраховка и преглед. ВАЖНО!!! Моля проверявайте всяка пратка пред куриера!</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-3xl p-6 border border-slate-100 shadow-sm flex items-center gap-5">
              <div className="w-20 h-20 bg-emerald-50 rounded-2xl flex items-center justify-center border border-emerald-100 flex-shrink-0 shadow-inner">
                <Package className="w-10 h-10 text-emerald-600" />
              </div>
              <div>
                <h4 className="font-black text-slate-900 text-lg uppercase tracking-tight">Naturino Kids</h4>
                <p className="text-slate-500 text-sm italic">100% Натурален билков екстракт</p>
                <p className="text-emerald-600 font-bold text-xl mt-1">23,90 €</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* UPSELL / DOWNSELL / БЛАГОДАРЯ */}
      {flowOrder && (
        <UpsellFlow
          order={flowOrder}
          onClose={() => {
            setFlowOrder(null);
            unlockSubmit();
          }}
        />
      )}
    </section>
  );
}
