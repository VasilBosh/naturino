/**
 * Naturino Kids — „Партньорство с Naturino Kids“ (за аптеки и магазини)
 * Бутон в горната лента + изскачащ прозорец с форма. Човекът НЕ напуска страницата.
 * Запитването отива в Apps Script (action: 'partner') → имейл до niki_2025@yahoo.com
 * + потвърждение до човека + ред в листа „🤝 Партньори“.
 */
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Handshake, X, CheckCircle2, Phone, Mail, Loader2 } from 'lucide-react';

const GOOGLE_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbzOwqXeF_u9MKXtJVkYDnTKHCDfuzZLIEs45dwAiFdcv4YJFJ6UsBeRlzsVo5GlUSUU/exec';

const SHOP_TYPES = ['Аптека', 'Верига аптеки', 'Дрогерия', 'Билков / био магазин', 'Дистрибутор', 'Друго'];

type Status = 'idle' | 'sending' | 'ok' | 'error';

const emptyForm = {
  name: '',
  shop: '',
  shopType: '',
  city: '',
  phone: '',
  email: '',
  outlets: '',
  message: '',
  website: '', // капан за ботове — човек не го вижда
};

export function PartnerButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 sm:gap-2 rounded-xl border border-white/30 bg-white/10 px-2 py-2 sm:px-4 text-white text-xs sm:text-sm font-semibold transition hover:bg-white/20 whitespace-nowrap"
        aria-haspopup="dialog"
        aria-label="Партньорство с Naturino Kids"
        title="Партньорство с Naturino Kids"
      >
        <Handshake className="w-4 h-4 sm:w-5 sm:h-5 flex-shrink-0" />
        <span className="sm:hidden max-[374px]:hidden">Партньори</span>
        <span className="hidden sm:inline">Партньорство с Naturino Kids</span>
      </button>
      {open && createPortal(<PartnerModal onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function PartnerModal({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState(emptyForm);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const openedAt = useRef(Date.now());
  const firstField = useRef<HTMLInputElement>(null);

  // Заключваме скрола отдолу, Esc затваря, фокус в първото поле
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const t = window.setTimeout(() => firstField.current?.focus(), 50);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(t);
    };
  }, [onClose]);

  const set = (k: keyof typeof emptyForm) => (
    e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const email = form.email.trim();
    const phoneDigits = form.phone.replace(/\D/g, '');
    if (!form.name.trim() || !form.shop.trim() || !form.shopType || !form.city.trim()) {
      setError('Моля, попълнете всички полета със звездичка.');
      return;
    }
    if (phoneDigits.length < 9) {
      setError('Моля, въведете валиден телефон.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,24}$/i.test(email)) {
      setError('Моля, въведете валиден имейл.');
      return;
    }
    // Бот: попълнил скритото поле или изпратил за под 3 секунди → тихо „успех“
    if (form.website || Date.now() - openedAt.current < 3000) {
      setStatus('ok');
      return;
    }

    setStatus('sending');
    try {
      const res = await fetch(GOOGLE_SCRIPT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          SK: 'id:9307307573',
          action: 'partner',
          name: form.name.trim(),
          shop: form.shop.trim(),
          shopType: form.shopType,
          city: form.city.trim(),
          phone: form.phone.trim(),
          email,
          outlets: form.outlets.trim(),
          message: form.message.trim(),
          website: form.website,
          page: window.location.href,
        }),
      });
      let result: { result?: string } | null = null;
      try {
        result = await res.json();
      } catch {
        result = null;
      }
      if (result && result.result !== 'success') throw new Error('script');
      setStatus('ok');
    } catch {
      setStatus('error');
    }
  };

  const input =
    'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-slate-900 outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20';
  const label = 'mb-1 block text-sm font-semibold text-slate-700';

  return (
    <div
      className="fixed inset-0 z-[2147483000] flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="partner-title"
    >
      <div className="relative w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white p-5 sm:p-7 shadow-2xl text-left">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 rounded-full p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
          aria-label="Затвори"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 pr-8">
          <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl bg-emerald-100">
            <Handshake className="w-6 h-6 text-emerald-700" />
          </div>
          <h2 id="partner-title" className="text-xl sm:text-2xl font-black text-slate-900 leading-tight">
            Партньорство с Naturino Kids
          </h2>
        </div>

        {status === 'ok' ? (
          <div className="mt-6 text-center">
            <CheckCircle2 className="mx-auto w-14 h-14 text-emerald-600" />
            <p className="mt-3 text-lg font-bold text-slate-900">Благодарим ви! Получихме запитването.</p>
            <p className="mt-2 text-slate-600">
              Ще се свържем с вас в най-кратък срок. Изпратихме ви и потвърждение на имейла, който въведохте.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-6 w-full rounded-2xl bg-emerald-600 py-3 font-bold text-white transition hover:bg-emerald-700"
            >
              Затвори
            </button>
          </div>
        ) : (
          <>
            <p className="mt-3 text-sm sm:text-base text-slate-600">
              За аптеки, дрогерии и билкови магазини, които искат да предлагат Naturino Kids. Попълнете формата и ще се
              свържем с вас, за да обсъдим условията за партньорство и доставка.
            </p>

            <form onSubmit={submit} className="mt-5 space-y-3.5" noValidate>
              <div>
                <label className={label} htmlFor="pk-name">Име и фамилия *</label>
                <input id="pk-name" ref={firstField} className={input} value={form.name} onChange={set('name')} autoComplete="name" maxLength={100} />
              </div>
              <div>
                <label className={label} htmlFor="pk-shop">Име на аптеката / магазина *</label>
                <input id="pk-shop" className={input} value={form.shop} onChange={set('shop')} autoComplete="organization" maxLength={150} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={label} htmlFor="pk-type">Вид на обекта *</label>
                  <select id="pk-type" className={input} value={form.shopType} onChange={set('shopType')}>
                    <option value="">Изберете</option>
                    {SHOP_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={label} htmlFor="pk-city">Град *</label>
                  <input id="pk-city" className={input} value={form.city} onChange={set('city')} autoComplete="address-level2" maxLength={80} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={label} htmlFor="pk-phone">Телефон *</label>
                  <input id="pk-phone" type="tel" inputMode="tel" className={input} value={form.phone} onChange={set('phone')} autoComplete="tel" maxLength={30} />
                </div>
                <div>
                  <label className={label} htmlFor="pk-email">Имейл *</label>
                  <input id="pk-email" type="email" inputMode="email" className={input} value={form.email} onChange={set('email')} autoComplete="email" maxLength={120} />
                </div>
              </div>
              <div>
                <label className={label} htmlFor="pk-outlets">Брой обекти (по желание)</label>
                <input id="pk-outlets" className={input} value={form.outlets} onChange={set('outlets')} maxLength={20} />
              </div>
              <div>
                <label className={label} htmlFor="pk-msg">Съобщение (по желание)</label>
                <textarea id="pk-msg" rows={3} className={input} value={form.message} onChange={set('message')} maxLength={2000} />
              </div>
              {/* капан за ботове */}
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={form.website}
                onChange={set('website')}
                className="absolute -left-[9999px] h-0 w-0 opacity-0"
                aria-hidden="true"
              />

              {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
              {status === 'error' && (
                <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
                  Запитването не можа да се изпрати. Моля, опитайте пак или ни се обадете на 0896 783 751.
                </p>
              )}

              <button
                type="submit"
                disabled={status === 'sending'}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3.5 text-base font-extrabold text-white transition hover:bg-emerald-700 disabled:opacity-70"
              >
                {status === 'sending' && <Loader2 className="w-5 h-5 animate-spin" />}
                {status === 'sending' ? 'Изпращане…' : 'Изпрати запитване'}
              </button>
            </form>
          </>
        )}

        <div className="mt-6 rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">
          <p className="font-bold text-slate-900">„НИКИ-2025“ ЕООД</p>
          <p>ЕИК: 208228805</p>
          <p>Офис: гр. Казанлък, бул. „Княз Александър Батенберг“ 43</p>
          <p className="mt-2 flex items-center gap-2">
            <Mail className="w-4 h-4 text-emerald-700" />
            <a className="font-semibold text-emerald-700 underline" href="mailto:niki_2025@yahoo.com">niki_2025@yahoo.com</a>
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <Phone className="w-4 h-4 text-emerald-700" />
            <a className="font-semibold text-emerald-700 underline" href="tel:+359896783751">0896 783 751</a>
            <span>и</span>
            <a className="font-semibold text-emerald-700 underline" href="tel:+359892644748">0892 644 748</a>
          </p>
        </div>
      </div>
    </div>
  );
}
