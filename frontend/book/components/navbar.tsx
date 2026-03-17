"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";

export default function Navbar() {
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const updateTopNavHeight = () => {
      const height = navRef.current?.offsetHeight ?? 56;
      document.documentElement.style.setProperty("--top-nav-height", `${height}px`);
    };

    updateTopNavHeight();

    const resizeObserver = new ResizeObserver(updateTopNavHeight);
    if (navRef.current) {
      resizeObserver.observe(navRef.current);
    }
    window.addEventListener("resize", updateTopNavHeight);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", updateTopNavHeight);
    };
  }, []);

  return (
    <header ref={navRef} className="app-ui fixed inset-x-0 top-0 z-40 px-3 pt-3">
      <div className="mx-auto flex h-18 w-full items-center rounded-2xl border border-slate-300 bg-white/95 px-5 shadow-[0_8px_24px_rgba(15,23,42,0.06)] backdrop-blur ">
        <div className="relative h-24 w-[440px] max-w-[78vw] shrink-0 overflow-hidden rounded-lg ">
          <Image
            src="/logo_book_wordmark_tight.png"
            alt="Book Mate"
            fill
            priority
            unoptimized
            className="object-cover object-center"
          />
        </div>
      </div>
    </header>
  );
}
