"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Logo } from "./Logo";

const LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/hitl", label: "Approvals" },
  { href: "/documents", label: "Documents" },
];

export function Nav() {
  const pathname = usePathname();
  const [pending, setPending] = useState(0);
  const [live, setLive] = useState<Record<string, boolean> | null>(null);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const q = await api.hitlQueue();
        if (active) setPending(q.length);
      } catch {
        /* backend not up yet */
      }
    };
    poll();
    const t = setInterval(poll, 4000);
    api.health().then((h) => active && setLive(h.real_integrations)).catch(() => {});
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [pathname]);

  const realCount = live ? Object.values(live).filter(Boolean).length : null;

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-ink-900/80 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-[1400px] items-center justify-between px-6 py-3">
        <Link href="/" className="flex items-center gap-3 group">
          <Logo />
          <div className="leading-none">
            <span className="font-display text-xl tracking-tight text-ivory">
              Mesa
            </span>
            <span className="ml-2 hidden align-middle text-[0.6rem] uppercase tracking-[0.2em] text-muted sm:inline">
              Neutral Deliberation Layer
            </span>
          </div>
        </Link>

        <nav className="flex items-center gap-1">
          {LINKS.map((l) => {
            const active =
              l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`relative rounded-md px-3 py-1.5 text-sm transition-colors ${
                  active
                    ? "text-ivory"
                    : "text-muted hover:text-ivory-dim"
                }`}
              >
                {l.label}
                {l.href === "/hitl" && pending > 0 && (
                  <span className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-hitl px-1 text-[0.6rem] font-semibold text-ink-900">
                    {pending}
                  </span>
                )}
                {active && (
                  <span className="absolute inset-x-2 -bottom-[13px] h-px bg-brass" />
                )}
              </Link>
            );
          })}
          {realCount !== null && (
            <span
              className="ml-3 hidden items-center gap-1.5 rounded-full border border-line px-2.5 py-1 font-mono text-[0.62rem] text-muted md:flex"
              title="How many sponsor integrations are running live vs. mocked"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  realCount > 0 ? "bg-pass" : "bg-muted"
                }`}
              />
              {realCount}/6 live
            </span>
          )}
        </nav>
      </div>
    </header>
  );
}
