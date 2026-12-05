import { useCallback, useEffect, useRef, useState } from 'react';
import { SLIDER_REVIEWS } from '../data/reviews';

// Плъзгач с реалните отзиви (скрийншоти от Facebook и Viber).
// Направен по същия начин като на naturinokids.bg: етикет + заглавие + подзаглавие,
// ред „🔍 Натисни отзив…“ със стрелки, хоризонтален плъзгач (с пръст или стрелките)
// и увеличаване на отзив при натискане.
// Самите отзиви НЕ се пипат тук — списъкът идва от data/reviews.ts.
const reviews = SLIDER_REVIEWS;

export function ReviewsSlider() {
  const trackRef = useRef<HTMLDivElement>(null);
  const [zoomed, setZoomed] = useState<number | null>(null);

  // Стрелките местят с по една карта (ширината на картата + разстоянието между тях)
  const scrollByCard = (dir: 1 | -1) => {
    const track = trackRef.current;
    if (!track) return;
    const card = track.querySelector<HTMLElement>('[data-review-card]');
    const step = card ? card.offsetWidth + 16 : track.clientWidth * 0.8;
    track.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  const close = useCallback(() => setZoomed(null), []);

  // Затваряне на увеличения отзив с Esc
  useEffect(() => {
    if (zoomed === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomed, close]);

  return (
    <section id="reviews-slider" className="bg-[#fff8e8] text-[#14281d] py-10 md:py-20">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-5">
        {/* Заглавие */}
        <div className="text-center max-w-[820px] mx-auto">
          <span className="inline-flex items-center gap-2 px-3.5 py-[7px] rounded-full bg-[#0f3b2a] text-white text-[12.5px] font-extrabold uppercase tracking-[0.08em] mb-4">
            💬 Реални отзиви
          </span>
          <h2 className="text-[26px] sm:text-[32px] lg:text-[40px] leading-[1.2] font-extrabold tracking-[-0.01em] text-[#14281d]">
            Родителите вече виждат разликата
          </h2>
          <p className="mt-3 text-base sm:text-lg leading-relaxed text-[#3f5247]">
            Отзиви и коментари от родители във Facebook и Viber
          </p>
        </div>

        {/* Ред с подсказка и стрелки */}
        <div className="flex items-center justify-between gap-3 mt-7 mb-3.5">
          <span className="text-[15px] sm:text-base font-extrabold text-[#0f3b2a]">
            🔍 Натисни отзив, за да го увеличиш
          </span>
          <div className="flex gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollByCard(-1)}
              aria-label="Предишен отзив"
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-full border-2 border-[#0f3b2a] text-[#0f3b2a] flex items-center justify-center transition-colors hover:bg-[#ffd54a] hover:border-[#ffd54a]"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 12H5M11 6l-6 6 6 6" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => scrollByCard(1)}
              aria-label="Следващ отзив"
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-full border-2 border-[#0f3b2a] text-[#0f3b2a] flex items-center justify-center transition-colors hover:bg-[#ffd54a] hover:border-[#ffd54a]"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          </div>
        </div>

        {/* Плъзгачът */}
        <div
          ref={trackRef}
          className="flex items-stretch gap-4 overflow-x-auto snap-x snap-mandatory scroll-smooth pt-1.5 pb-4 px-0.5 [scrollbar-width:thin]"
        >
          {reviews.map((review, index) => (
            <button
              key={review.src}
              type="button"
              data-review-card
              onClick={() => setZoomed(index)}
              aria-label={`Увеличи отзив ${index + 1}`}
              className="group snap-start shrink-0 basis-[78vw] sm:basis-[clamp(250px,26vw,300px)] flex items-start justify-center cursor-zoom-in"
            >
              <img
                src={review.src}
                width={review.width}
                height={review.height}
                alt={`Отзив от родител ${index + 1}`}
                loading="lazy"
                decoding="async"
                className="block w-auto max-w-full h-auto max-h-[68vh] sm:max-h-[560px] bg-white border border-[#dcdcdc] shadow-[0_4px_14px_rgba(0,0,0,0.10)] transition-shadow group-hover:shadow-[0_10px_26px_rgba(0,0,0,0.18)]"
              />
            </button>
          ))}
        </div>
      </div>

      {/* Увеличен отзив */}
      {zoomed !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Увеличен отзив"
          onClick={close}
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-[rgba(7,42,28,0.92)] px-[3vw] py-[4vh] cursor-zoom-out"
        >
          <button
            type="button"
            onClick={close}
            className="absolute top-3 right-3 sm:top-4 sm:right-4 px-3.5 py-2 rounded-full bg-[#ffd54a] text-[#0f3b2a] text-sm font-extrabold shadow-lg"
          >
            ✕ Затвори
          </button>
          <img
            src={reviews[zoomed].src}
            width={reviews[zoomed].width}
            height={reviews[zoomed].height}
            alt={`Отзив от родител ${zoomed + 1}`}
            className="w-auto h-auto max-w-[min(94vw,1000px)] max-h-[88vh] object-contain bg-white rounded-[14px] shadow-[0_24px_70px_rgba(0,0,0,0.5)]"
          />
        </div>
      )}
    </section>
  );
}
