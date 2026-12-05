import PartnerLogos from './PartnerLogos';

export default function TrustHero() {
  return (
    <section className="bg-slate-50 py-10 md:py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto">

        {/* Бутон към аптеките и магазините (като на naturinokids.bg) */}
        <div className="flex justify-center mb-4">
          <a
            href="#physical-stores"
            className="inline-flex items-center gap-2 px-[18px] py-[11px] rounded-full bg-[#e8f4ec] border border-[#cfe3d6] text-[#0f3b2a] text-[15px] font-extrabold transition-colors hover:bg-[#d9ede0]"
          >
            📍 Купи и от аптеката до теб
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </a>
        </div>

        {/* Лента с логата на партньорите (списъкът е в PartnerLogos.tsx) */}
        <div className="bg-white border border-[#e3ece6] rounded-2xl py-2 sm:py-3">
          <PartnerLogos fade="white" />
        </div>

      </div>
    </section>
  );
}
