"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

type AuthorCard = {
  image: string;
  name: string;
  caption: string;
};

const AUTHORS: AuthorCard[] = [
  {
    image: "/dashboard/shakespeare.jpg",
    name: "William Shakespeare",
    caption: '"One must learn to speak truth! Without thy Book Mate, Hamlet had never been writin."',
  },
  {
    image: "/dashboard/virginia-woolf.jpg",
    name: "Virginia Woolf",
    caption: '"A room for thought, and a page for courage."',
  },
  {
    image: "/dashboard/classic-author.jpg",
    name: "Leo Tolstoy",
    caption: '"Write simply. Write truthfully. Then refine."',
  },
];

const SHOWCASE_INTERVAL_MS = 3200;

export default function AuthorShowcase() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(media.matches);
    sync();

    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const timer = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % AUTHORS.length);
    }, SHOWCASE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [reducedMotion]);

  return (
    <section className="app-ui">
      <div className="grid gap-4 md:grid-cols-3">
        {AUTHORS.map((author, index) => {
          const isActive = index === activeIndex;

          return (
            <article
              key={author.name}
              onMouseEnter={() => setActiveIndex(index)}
              className={`group overflow-hidden rounded-2xl border bg-white transition-all duration-700 ease-out ${
                isActive
                  ? "border-slate-300 opacity-100 shadow-[0_10px_28px_rgba(15,23,42,0.14)]"
                  : "border-slate-200 opacity-55 shadow-sm"
              }`}
            >
              <div className="relative h-64 w-full">
                <Image
                  src={author.image}
                  alt={author.name}
                  fill
                  className={`object-cover transition-all duration-700 ${
                    isActive ? "scale-100 saturate-100" : "scale-[1.015] saturate-75"
                  }`}
                />
              </div>
              <div className="p-4">
                <h2 className="app-display text-base font-semibold text-slate-900">{author.name}</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{author.caption}</p>
              </div>
            </article>
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-center gap-1.5" aria-hidden="true">
        {AUTHORS.map((author, index) => (
          <button
            key={author.name}
            type="button"
            onClick={() => setActiveIndex(index)}
            className={`h-1.5 rounded-full transition-all duration-500 ${
              index === activeIndex ? "w-6 bg-blue-500" : "w-2.5 bg-slate-300"
            }`}
            aria-label={`Show ${author.name}`}
          />
        ))}
      </div>
    </section>
  );
}

