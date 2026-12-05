"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Wordmark } from "@/components/brand";

/** Sticky landing header: clear at the top of the page, blurred with a hairline once scrolled. */
export function LandingHeader() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-30 border-b transition-[background-color,border-color] duration-200 ${
        scrolled ? "border-white/[0.06] bg-black/70 backdrop-blur-xl" : "border-transparent"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-[1120px] items-center px-5 sm:px-8">
        <Link href="/" aria-label="Thirdscan home" className="flex items-center">
          <Wordmark height={20} priority />
        </Link>
        <nav aria-label="Landing" className="mx-auto hidden items-center gap-8 text-[13px] text-muted sm:flex">
          <a href="#product" className="transition-colors hover:text-foreground">
            Product
          </a>
          <a href="#how" className="transition-colors hover:text-foreground">
            How it works
          </a>
          <Link href="/signals" className="transition-colors hover:text-foreground">
            Signals
          </Link>
        </nav>
        <Link
          href="/pulse"
          className="ml-auto rounded-[10px] bg-white px-3.5 py-2 text-[13px] font-medium text-black transition-colors hover:bg-[#e4e4e7] sm:ml-0"
        >
          Open app
        </Link>
      </div>
    </header>
  );
}
