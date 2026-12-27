import { Link, useLocation } from "wouter";
import { url } from "../lib/base";
import { useSite } from "../lib/context";
import { cx } from "./ui";

/** Screens that belong together share one menu item and these tabs. */
const SECTIONS = {
  money: [
    { to: "/money", label: "Money" },
    { to: "/money/payments", label: "Payments" },
  ],
  pages: [
    { to: "/pages", label: "Pages" },
    // Loaded anew: it has a content policy of its own (lib/page-policy.ts).
    { to: "/heatmaps", label: "Heatmaps", reload: true },
    { to: "/speed", label: "Speed and errors" },
  ],
  visitors: [
    { to: "/visitors", label: "Visitors" },
    { to: "/recordings", label: "Recordings" },
  ],
  funnels: [
    { to: "/funnels", label: "Funnels" },
    { to: "/goals", label: "Goals" },
    { to: "/journeys", label: "Journeys" },
    { to: "/returning", label: "Returning" },
  ],
} as const;

export function SectionTabs({ section, className }: { section: keyof typeof SECTIONS; className?: string }) {
  const [location] = useLocation();
  const { site, isPublic } = useSite();
  // A share link has a menu of its own, with only the screens it shares.
  if (isPublic) return null;
  const items: readonly { to: string; label: string; reload?: boolean }[] = SECTIONS[section];
  // The longest address that fits, so "Money" isn't marked while Payments is open.
  const open = [...items].sort((a, b) => b.to.length - a.to.length).find((t) => location === t.to || location.startsWith(`${t.to}/`));
  return (
    <nav aria-label="Section" className={cx("scrollbar-thin inline-flex max-w-full items-center overflow-x-auto rounded-[10px] bg-raised p-1 print:hidden", className)}>
      {items.map((t) => {
        const look = cx("flex h-7 shrink-0 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors", t === open ? "bg-selected text-ink" : "text-muted hover:text-ink");
        const current = t === open ? "page" : undefined;
        return t.reload && site ? (
          <a key={t.to} href={url(`/sites/${site.id}${t.to}`)} className={look} aria-current={current}>
            {t.label}
          </a>
        ) : (
          <Link key={t.to} href={t.to} className={look} aria-current={current}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
