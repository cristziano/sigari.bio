"use client";
// Short questions and answers. Only things already decided (price, limits, account): nothing made up.
import { useT } from "@/lib/i18n";

export default function Faq() {
  const { t } = useT();
  const qa = t("faqList").split("\n").map(s => s.split("|"));
  return (
    <section id="faq" aria-labelledby="faq-t" className="px-4 pb-16 pt-10 sm:px-[clamp(16px,6vw,96px)] md:pb-24">
      <div className="mx-auto max-w-[760px]">
        <h2 id="faq-t" className="text-center text-[clamp(32px,4.4vw,48px)] font-bold tracking-[-.045em]">{t("faqT")}</h2>
        <div className="mt-8 divide-y divide-white/10 border-y border-white/10">
          {qa.map(([q, a]) => (
            <details key={q} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[16px] font-medium [&::-webkit-details-marker]:hidden">
                {q}
                <span aria-hidden className="text-xl leading-none text-[#9a9a9a] transition-transform duration-200 group-open:rotate-45">+</span>
              </summary>
              <p className="pb-5 pr-8 text-[15px] leading-[1.6] text-[#b8b8b8]">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
