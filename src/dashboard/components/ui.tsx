import { Check, Copy, Globe2, Loader2, Monitor, Smartphone, Tablet, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { url } from "../lib/base";
import { flag, initials } from "../lib/format";

export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "ghost" | "danger" | "money";

export function Button({
  variant = "secondary",
  size = "md",
  loading,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md"; loading?: boolean }) {
  const styles: Record<Variant, string> = {
    primary: "bg-ink text-on-ink hover:opacity-85",
    money: "bg-action text-black hover:bg-action-hover",
    secondary: "border border-line bg-card text-ink hover:bg-raised",
    ghost: "text-muted hover:bg-raised hover:text-ink",
    danger: "bg-red-600 text-white hover:bg-red-700",
  };
  return (
    <button
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-[background-color,opacity] disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" ? "h-8 px-2.5 text-[13px]" : "h-9 px-3 text-sm",
        styles[variant],
        className,
      )}
      {...rest}
      disabled={loading || rest.disabled}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("card", className)}>{children}</div>;
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx("h-5 w-5 animate-spin text-muted", className)} />;
}

export function Loading({ className }: { className?: string }) {
  return (
    <div role="status" aria-label="Loading" className={cx("flex items-center justify-center py-10", className)}>
      <Spinner />
    </div>
  );
}

export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
      {icon && <div className="mb-3 text-muted">{icon}</div>}
      <div className="text-sm font-medium text-ink">{title}</div>
      {children && <div className="mt-1 max-w-sm text-sm text-muted">{children}</div>}
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
      {error instanceof Error ? error.message : String(error)}
    </div>
  );
}

export function Field({ label, help, children }: { label: string; help?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <label className="label">{label}</label>
      {children}
      {help && <p className="help">{help}</p>}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  help,
  disabled,
  title,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  help?: ReactNode;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <label className={cx("flex items-start gap-3", disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer")} title={title}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx("relative mt-0.5 inline-flex h-5 w-9 shrink-0 rounded-full transition", checked ? "bg-action" : "bg-zinc-300 dark:bg-zinc-700")}
      >
        <span className={cx("absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition", checked ? "left-[18px]" : "left-0.5")} />
      </button>
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {help && <span className="block text-xs text-muted">{help}</span>}
      </span>
    </label>
  );
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  size = "sm",
}: {
  tabs: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className="scrollbar-thin flex max-w-full items-center overflow-x-auto rounded-[10px] bg-raised p-1" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={cx(
            "h-7 shrink-0 rounded-md font-medium whitespace-nowrap transition-colors",
            size === "sm" ? "px-2 text-[13px]" : "px-3 text-sm",
            value === t.value ? "bg-selected text-ink" : "text-muted hover:text-ink",
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const layers: object[] = [];

/** Keeps the keyboard inside an open dialog or drawer, closes the top one with Escape, and gives the focus back after. */
export function useLayer(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const layer = {};
    layers.push(layer);
    const before = document.activeElement as HTMLElement | null;
    const box = ref.current;
    if (box && !box.contains(document.activeElement)) (box.querySelector<HTMLElement>("[autofocus]") ?? box).focus({ preventScroll: true });
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (layers.at(-1) !== layer) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
      }
      if (e.key !== "Tab" || !ref.current) return;
      const all = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!all.length) return e.preventDefault();
      const [first, last] = [all[0], all[all.length - 1]];
      const at = document.activeElement;
      if (e.shiftKey ? at === first || at === ref.current : at === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (!ref.current.contains(at)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = scroll;
      before?.focus?.({ preventScroll: true });
    };
  }, [open]);
  return ref;
}

/** `head` sits in the title row, before the close button. `flush` leaves out the padding, for a table from edge to edge. */
export function Modal({ open, onClose, title, children, wide, head, flush }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean; head?: ReactNode; flush?: boolean }) {
  const ref = useLayer(open, onClose);
  const id = useId();
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-3 sm:p-4 sm:pt-[8vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} className={cx("card w-full shadow-xl outline-none", wide ? "max-w-4xl" : "max-w-lg")}>
        <div className="flex flex-wrap items-center gap-3 px-5 pt-4 pb-3 sm:px-6">
          <h2 id={id} className="mr-auto text-xl">
            {title}
          </h2>
          {head}
          <button type="button" onClick={onClose} className="-mr-2 rounded-lg p-2 text-muted hover:bg-raised hover:text-ink" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className={flush ? "pb-4" : "px-5 pb-5 sm:px-6"}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** A panel from the right side: the page behind it stays where it was. */
export function Drawer({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  const ref = useLayer(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/50" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className="drawer absolute inset-y-0 right-0 w-full max-w-[600px] overflow-y-auto border-l border-line bg-card p-5 shadow-xl outline-none sm:p-6">
        <button type="button" onClick={onClose} className="absolute top-5 right-4 z-10 rounded-lg p-2 text-muted hover:bg-raised hover:text-ink" aria-label="Close">
          <X className="h-4 w-4" />
        </button>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function CopyButton({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="secondary"
      className={className}
      onClick={() => {
        const done = () => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        };
        // navigator.clipboard only exists in secure contexts; self-hosted instances often run over plain HTTP.
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(text).then(done, () => {});
          return;
        }
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        try {
          if (document.execCommand("copy")) done();
        } finally {
          ta.remove();
        }
      }}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-money-600" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? "Copied" : label}
    </Button>
  );
}

export function CodeBlock({ code, className }: { code: string; className?: string }) {
  return (
    <div className={cx("group relative", className)}>
      <pre className="scrollbar-thin overflow-x-auto rounded-xl bg-zinc-950 p-4 pr-24 font-mono text-xs leading-relaxed text-zinc-100 dark:bg-black">
        <code>{code}</code>
      </pre>
      <CopyButton text={code} className="absolute top-2.5 right-2.5 !border-zinc-700 !bg-zinc-800 !text-zinc-100" />
    </div>
  );
}

export function Badge({ children, color = "zinc" }: { children: ReactNode; color?: "zinc" | "green" | "red" | "brand" | "amber" }) {
  const styles = {
    zinc: "bg-raised text-ink",
    green: "bg-money-50 text-money-700 dark:bg-money-500/10 dark:text-money-400",
    red: "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-400",
    brand: "bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300",
    amber: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400",
  };
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", styles[color])}>{children}</span>;
}

export function Delta({ value, invert }: { value: number | null; invert?: boolean }) {
  if (value === null || !Number.isFinite(value)) return null;
  const up = value >= 0;
  const good = invert ? !up : up;
  const by = Math.abs(value * 100);
  if (by < 0.05) return <span className="text-xs text-muted">0%</span>;
  return (
    <span className={cx("text-xs font-medium tabular", good ? "text-money" : "text-red-600 dark:text-red-400")}>
      {up ? "+" : "−"}
      {by >= 1000 ? ">999" : by.toFixed(by < 10 && by % 1 >= 0.05 ? 1 : 0)}%
    </span>
  );
}

/**
 * A visitor's initials on a colour of their own. The `image` a website sends with identify() is not loaded: it can be
 * any https address, and whoever sets one would see when a member opens the dashboard, and from which IP address.
 */
export function Avatar({ name, size = 32 }: { name: string; image?: string | null; size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-raised font-medium text-ink"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {initials(name) || "?"}
    </span>
  );
}

/** On white in dark mode: many icons are black on nothing (GitHub). */
export function Favicon({ domain, size = 16 }: { domain?: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (!domain || failed) return <Globe2 className="shrink-0 text-muted" style={{ width: size, height: size }} />;
  return <img src={url(`/api/favicon/${encodeURIComponent(domain)}`)} alt="" width={size} height={size} onError={() => setFailed(true)} className="shrink-0 rounded-sm dark:bg-white" loading="lazy" />;
}

export function Flag({ country, className }: { country?: string | null; className?: string }) {
  return <span className={cx("shrink-0 leading-none", className)}>{flag(country)}</span>;
}

export function DeviceIcon({ device, className = "h-4 w-4" }: { device?: string | null; className?: string }) {
  if (device === "mobile") return <Smartphone className={cx("shrink-0 text-muted", className)} />;
  if (device === "tablet") return <Tablet className={cx("shrink-0 text-muted", className)} />;
  return <Monitor className={cx("shrink-0 text-muted", className)} />;
}

/** Simple dropdown anchored to a button. */
export function Dropdown({ button, children, align = "left", up, className }: { up?: boolean; button: (open: boolean) => ReactNode; children: (close: () => void) => ReactNode; align?: "left" | "right"; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setOpen(false);
      ref.current?.querySelector<HTMLElement>("button")?.focus();
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <div onClick={() => setOpen((o) => !o)}>{button(open)}</div>
      {open && (
        <div className={cx("card absolute z-40 max-h-[70vh] min-w-[200px] max-w-[calc(100vw-24px)] overflow-y-auto p-1 shadow-lg shadow-black/10", up ? "bottom-full mb-1.5" : "mt-1.5", align === "right" ? "right-0" : "left-0", className)}>{children(() => setOpen(false))}</div>
      )}
    </div>
  );
}

export function MenuItem({ onClick, children, active, className }: { onClick?: () => void; children: ReactNode; active?: boolean; className?: string }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-raised",
        active && "bg-raised",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Section({ title, description, children, actions }: { title: string; description?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <Card className="p-6">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold">{title}</h3>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </Card>
  );
}
