import { Minus, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { countryName } from "../lib/format";
import { countryCenter, isTiny, MAP_DOTS } from "../lib/world";
import { onThemeChange, themeColor } from "../lib/theme";

const ZOOM = [1, 1.6, 2.6, 4];

/** The world as dots: the more visits a country has, the stronger its dots. Point at a country to read it, click to filter. */
export function DotMap({ values, card, onSelect, label }: { values: Map<string, number>; card: (country: string) => ReactNode; onSelect: (country: string) => void; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hover, setHover] = useState<{ code: string; x: number; y: number } | null>(null);
  const [theme, setTheme] = useState(0);
  const drag = useRef<{ x: number; y: number; moved: number } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    const off = onThemeChange(() => setTheme((t) => t + 1));
    return () => {
      ro.disconnect();
      off();
    };
  }, []);

  const scale = Math.min(size.w / 362, size.h / 142) * ZOOM[zoom];
  const place = useMemo(() => {
    const [cx, cy] = [size.w / 2 + pan.x, size.h / 2 + pan.y];
    return { x: (lo: number) => cx + lo * scale, y: (la: number) => cy - (la - 14) * scale };
  }, [size, pan, scale]);
  const tiny = useMemo(() => [...values.keys()].filter(isTiny), [values]);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx || !size.w) return;
    const ratio = window.devicePixelRatio || 1;
    el.width = size.w * ratio;
    el.height = size.h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    const [plain, ink] = [themeColor("--dot"), themeColor("--ink")];
    const max = Math.max(1, ...values.values());
    const strength = (code: string) => {
      const v = values.get(code) ?? 0;
      return v > 0 ? 0.35 + 0.65 * Math.sqrt(v / max) : 0;
    };
    const r = Math.max(0.8, scale * 0.68);
    const dot = (x: number, y: number, code: string, size: number) => {
      const s = strength(code);
      ctx.beginPath();
      ctx.arc(x, y, size, 0, 7);
      ctx.fillStyle = s ? ink : plain;
      ctx.globalAlpha = s ? (hover && hover.code !== code ? s * 0.75 : s) : 1;
      ctx.fill();
    };
    for (const d of MAP_DOTS) dot(place.x(d.lo), place.y(d.la), d.code, r);
    for (const code of tiny) {
      const [la, lo] = countryCenter(code)!;
      dot(place.x(lo), place.y(la), code, r + 1.5);
    }
    ctx.globalAlpha = 1;
  }, [size, place, scale, values, tiny, hover?.code, theme]);

  const at = (e: { clientX: number; clientY: number }) => {
    const rect = box.current!.getBoundingClientRect();
    const [x, y] = [e.clientX - rect.left, e.clientY - rect.top];
    let best = "";
    let near = Math.max(7, scale * 2.4);
    const look = (code: string, la: number, lo: number, bonus = 0) => {
      const d = Math.hypot(place.x(lo) - x, place.y(la) - y) - bonus;
      if (d < near && code) [near, best] = [d, code];
    };
    for (const d of MAP_DOTS) look(d.code, d.la, d.lo);
    for (const code of tiny) look(code, ...countryCenter(code)!, 3);
    return best ? { code: best, x, y } : null;
  };
  const move = (by: number) => {
    const next = Math.max(0, Math.min(ZOOM.length - 1, zoom + by));
    const k = ZOOM[next] / ZOOM[zoom];
    setZoom(next);
    setPan(next ? { x: pan.x * k, y: pan.y * k } : { x: 0, y: 0 });
  };

  return (
    <div className="relative h-[260px]">
      <div
        ref={box}
        role="img"
        aria-label={label}
        className={`absolute inset-0 overflow-hidden ${hover ? "cursor-pointer" : zoom ? "cursor-grab" : ""} ${zoom ? "touch-none" : ""}`}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, moved: 0 };
          if (zoom) e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d && zoom) {
            const [x, y] = [e.clientX - d.x, e.clientY - d.y];
            drag.current = { x: e.clientX, y: e.clientY, moved: d.moved + Math.abs(x) + Math.abs(y) };
            const [mx, my] = [(size.w * ZOOM[zoom]) / 2, (size.h * ZOOM[zoom]) / 2];
            setPan((p) => ({ x: Math.max(-mx, Math.min(mx, p.x + x)), y: Math.max(-my, Math.min(my, p.y + y)) }));
          } else setHover(at(e));
        }}
        onPointerUp={(e) => {
          const moved = drag.current?.moved ?? 0;
          drag.current = null;
          const hit = moved < 5 ? at(e) : null;
          // A finger can't point first: the first tap shows the card, the second one filters.
          if (hit && (e.pointerType === "mouse" || hover?.code === hit.code)) {
            if (values.get(hit.code)) onSelect(hit.code);
          } else setHover(hit);
        }}
        onPointerCancel={() => (drag.current = null)}
        onPointerLeave={(e) => e.pointerType === "mouse" && setHover(null)}
      >
        <canvas ref={canvas} className="h-full w-full" />
      </div>
      {hover && (
        <div
          className="card pointer-events-none absolute z-10 w-44 p-3 text-[13px] shadow-lg"
          style={{ left: Math.max(0, hover.x + 190 > size.w ? hover.x - 188 : hover.x + 14), top: Math.max(-20, Math.min(hover.y - 40, size.h - 150)) }}
        >
          <div className="mb-2 border-b border-line pb-2 text-sm">{countryName(hover.code)}</div>
          {card(hover.code)}
        </div>
      )}
      <div className="absolute bottom-0 left-0 flex rounded-lg border border-line bg-card print:hidden">
        <button type="button" className="p-2 text-ink hover:bg-raised disabled:text-muted disabled:opacity-50" disabled={zoom === 0} onClick={() => move(-1)} aria-label="Zoom out">
          <Minus className="h-4 w-4" />
        </button>
        <button type="button" className="border-l border-line p-2 text-ink hover:bg-raised disabled:text-muted disabled:opacity-50" disabled={zoom === ZOOM.length - 1} onClick={() => move(1)} aria-label="Zoom in">
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
