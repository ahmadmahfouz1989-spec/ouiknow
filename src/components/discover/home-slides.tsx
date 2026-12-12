"use client";

import { useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { LOOK } from "@/components/category-look";
import { ProviderIcon } from "@/components/home-icons";

export type HomeSlide = {
  key: "delivery" | "nanny" | "earn";
  title: string;
  body: string;
  cta: string;
  href: string;
};

// Each slide's colours: the same in light and dark (text is set for them).
const LOOKS: Record<HomeSlide["key"], { card: string; text: string; sub: string; button: string; badge: string; Icon: (p: { className?: string }) => React.ReactNode }> = {
  delivery: { card: "bg-accent", text: "text-[#241d15]", sub: "text-[#241d15]/75", button: "bg-[#241d15] text-white", badge: "bg-white/55 text-[#241d15]", Icon: LOOK.errands.Icon },
  nanny: { card: "bg-primary-soft", text: "text-[#241d15]", sub: "text-[#241d15]/70", button: "bg-primary text-white", badge: "bg-white/70 text-primary", Icon: LOOK.nanny.Icon },
  earn: { card: "bg-secondary", text: "text-white", sub: "text-white/80", button: "bg-white text-secondary", badge: "bg-white/15 text-white", Icon: ProviderIcon },
};

const EVERY_MS = 5000;

/** Scrolls the track itself (never the page) to card `i`; Arabic scrolls the other way. */
function scrollToCard(el: HTMLElement, i: number) {
  const rtl = getComputedStyle(el).direction === "rtl";
  el.scrollTo({ left: (rtl ? -1 : 1) * i * el.clientWidth, behavior: "smooth" });
}

/**
 * The swipeable cards at the top of Home: Delivery first (what people need
 * most days), then a nanny tonight, then earning with your skills. They
 * move on by themselves until someone touches them.
 */
export default function HomeSlides({ slides }: { slides: HomeSlide[] }) {
  const track = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState(0);
  const [touched, setTouched] = useState(false);

  // Which card is showing, from the scroll position.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => {
      const width = el.clientWidth || 1;
      setCurrent(Math.round(Math.abs(el.scrollLeft) / width));
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (touched || slides.length < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => {
      const el = track.current;
      // Held still while the guided tour points at the Delivery card.
      if (!el || document.hidden || document.documentElement.hasAttribute("data-tour-active")) return;
      const next = (Math.round(Math.abs(el.scrollLeft) / (el.clientWidth || 1)) + 1) % slides.length;
      scrollToCard(el, next);
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [touched, slides.length]);

  const go = (i: number) => {
    setTouched(true);
    if (track.current) scrollToCard(track.current, i);
  };

  return (
    <section aria-roledescription="carousel" className="-mx-4 sm:mx-0">
      <ul
        ref={track}
        onPointerDown={() => setTouched(true)}
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {slides.map((s, i) => {
          const look = LOOKS[s.key];
          return (
            <li key={s.key} className="w-full shrink-0 snap-start px-4 sm:px-0" aria-roledescription="slide" aria-label={`${i + 1} / ${slides.length}`}>
              <Link href={s.href} data-tour={s.key === "delivery" ? "delivery" : undefined} className={`relative flex min-h-40 overflow-hidden rounded-3xl p-5 transition active:scale-[0.99] ${look.card}`}>
                <span className="relative z-10 flex max-w-[68%] flex-col items-start gap-1.5">
                  <span className={`font-display text-2xl font-extrabold leading-tight ${look.text}`}>{s.title}</span>
                  <span className={`text-sm ${look.sub}`}>{s.body}</span>
                  <span className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold ${look.button}`}>
                    {s.cta}
                    <span aria-hidden className="rtl:-scale-x-100">→</span>
                  </span>
                </span>
                <span aria-hidden className={`absolute -bottom-6 -end-6 grid size-40 place-items-center rounded-full ${look.badge}`}>
                  <look.Icon className="size-20" />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {slides.length > 1 && (
        <div className="mt-2.5 flex justify-center gap-1.5">
          {slides.map((s, i) => (
            <button
              key={s.key}
              type="button"
              onClick={() => go(i)}
              aria-label={s.title}
              aria-current={i === current}
              className={`h-2 rounded-full transition-all ${i === current ? "w-6 bg-primary" : "w-2 bg-border-strong"}`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
