import { Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { globeDots, MAP_DOTS } from "../lib/world";
import { onThemeChange, themeColor } from "../lib/theme";
import { cx } from "./ui";

export interface GlobePoint {
  id: string;
  la: number;
  lo: number;
  /** Written in the circle: initials, or a number. */
  text: string;
  /** Half the width of the circle, in pixels. */
  r: number;
  green?: boolean;
  /** A full circle with light text, for customers. Otherwise a ring. */
  full?: boolean;
}

const D = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

interface Scene {
  lon: number;
  lat: number;
  zoom: number;
  panX: number;
  panY: number;
  goal: { la: number; lo: number } | null;
  drag: { x: number; y: number; moved: number } | null;
  rest: number;
  dirty: boolean;
  /** Where each circle was drawn last. */
  drawn: { id: string; x: number; y: number; r: number }[];
}

/**
 * A globe, or a flat map, with people or customers on it. Drag to turn, scroll to zoom, click a circle. It turns by itself
 * until someone touches it, and stays still for people who asked their device for less motion.
 */
export function LiveGlobe({ points, view, selected, onSelect, popup, onHidden, label, className }: {
  points: GlobePoint[];
  view: "globe" | "map";
  selected: string | null;
  onSelect: (id: string | null) => void;
  popup: (id: string) => ReactNode;
  /** How many circles are on the far side. */
  onHidden?: (n: number) => void;
  label: string;
  className?: string;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<string | null>(null);
  const scene = useRef<Scene>({ lon: -40, lat: 22, zoom: 1, panX: 0, panY: 0, goal: null, drag: null, rest: 0, dirty: true, drawn: [] });
  const now = useRef({ points, view, selected, hover, onHidden });
  now.current = { points, view, selected, hover, onHidden };
  scene.current.dirty = true;

  useEffect(() => {
    Object.assign(scene.current, { zoom: 1, panX: 0, panY: 0, goal: null, dirty: true });
  }, [view]);

  // Turn to whoever was picked, here or in a list.
  useEffect(() => {
    const p = now.current.points.find((q) => q.id === selected);
    if (p && view === "globe") scene.current.goal = { la: clamp(p.la, -60, 60), lo: p.lo };
  }, [selected, view]);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const s = scene.current;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let [W, H, last, frame, away] = [0, 0, 0, 0, -1];
    let c = { land: "", ball: "", line: "", ink: "", onInk: "", card: "", green: "" };
    const colors = () => {
      c = { land: themeColor("--muted"), ball: themeColor("--app"), line: themeColor("--line"), ink: themeColor("--ink"), onInk: themeColor("--on-ink"), card: themeColor("--card"), green: "#34d05e" };
      s.dirty = true;
    };
    colors();
    const off = onThemeChange(colors);
    const ro = new ResizeObserver(([e]) => {
      const ratio = window.devicePixelRatio || 1;
      [W, H] = [e.contentRect.width, e.contentRect.height];
      el.width = W * ratio;
      el.height = H * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      s.dirty = true;
    });
    ro.observe(stage.current!);

    const draw = () => {
      const { points, view, selected, hover, onHidden } = now.current;
      const globe = view === "globe";
      const R = Math.min(W, H) * 0.46 * s.zoom;
      const flat = Math.min(W / 366, H / 150) * s.zoom;
      const [ct, st] = [Math.cos(s.lat * D), Math.sin(s.lat * D)];
      const pos = (la: number, lo: number): [number, number, number] => {
        if (!globe) return [W / 2 + s.panX + lo * flat, H / 2 + s.panY - (la - 14) * flat, 1];
        const [a, b] = [la * D, (lo - s.lon) * D];
        const [ca, sa, cb] = [Math.cos(a), Math.sin(a), Math.cos(b)];
        return [W / 2 + ca * Math.sin(b) * R, H / 2 - (ct * sa - st * ca * cb) * R, st * sa + ct * ca * cb];
      };
      ctx.clearRect(0, 0, W, H);
      if (globe) {
        ctx.beginPath();
        ctx.arc(W / 2, H / 2, R, 0, 7);
        ctx.fillStyle = c.ball;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = c.line;
        ctx.stroke();
      }
      ctx.fillStyle = c.land;
      for (const d of globe ? globeDots() : MAP_DOTS) {
        const [x, y, z] = pos(d.la, d.lo);
        if (z <= 0.02 || x < 0 || y < 0 || x > W || y > H) continue;
        ctx.globalAlpha = globe ? 0.25 + 0.65 * z : 0.55;
        const r = globe ? (0.7 + 0.7 * z) * Math.sqrt(s.zoom) : flat * 0.62;
        ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
      ctx.globalAlpha = 1;

      s.drawn = [];
      let hidden = 0;
      for (const p of points) {
        const [x, y, z] = pos(p.la, p.lo);
        if (z <= 0.05) {
          hidden++;
          continue;
        }
        // People in the same city stand around each other.
        let [px, py] = [x, y];
        for (let k = 1; k < 25 && !p.full && s.drawn.some((q) => Math.hypot(q.x - px, q.y - py) < p.r * 1.5); k++) {
          const [turn, out] = [k * 2.4, p.r * 0.95 * Math.sqrt(k)];
          [px, py] = [x + Math.cos(turn) * out, y + Math.sin(turn) * out];
        }
        s.drawn.push({ id: p.id, x: px, y: py, r: p.r });
        const strong = p.id === selected || p.id === hover;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, 7);
        ctx.fillStyle = p.full ? (p.green ? c.green : c.ink) : c.card;
        ctx.fill();
        ctx.lineWidth = strong ? 4 : 2;
        ctx.strokeStyle = p.full ? (strong ? c.ink : c.card) : p.green ? c.green : c.ink;
        ctx.stroke();
        if (p.r > 10) {
          ctx.fillStyle = p.full ? (p.green ? "#08210f" : c.onInk) : c.ink;
          ctx.font = `500 ${p.full ? clamp(p.r * 0.55, 11, 16) : 11}px "Onest Variable", system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(p.text, px, py + 0.5);
        }
      }
      if (hidden !== away) {
        away = hidden;
        onHidden?.(hidden);
      }
      const box = tip.current;
      const p = s.drawn.find((q) => q.id === (hover ?? selected));
      if (box) {
        box.style.visibility = p ? "visible" : "hidden";
        if (p) {
          const left = p.x + p.r + 10 + box.offsetWidth > W ? p.x - p.r - 10 - box.offsetWidth : p.x + p.r + 10;
          box.style.left = `${clamp(left, 4, Math.max(4, W - box.offsetWidth - 4))}px`;
          box.style.top = `${clamp(p.y - 30, 4, Math.max(4, H - box.offsetHeight - 4))}px`;
        }
      }
    };

    const loop = (t: number) => {
      const dt = Math.min(50, t - last);
      last = t;
      const { selected, hover, view } = now.current;
      if (s.goal) {
        const x = ((s.goal.lo - s.lon + 540) % 360) - 180;
        const y = s.goal.la - s.lat;
        const k = motion.matches ? 1 : Math.min(1, dt / 160);
        s.lon += x * k;
        s.lat += y * k;
        if (Math.abs(x) + Math.abs(y) < 0.2) s.goal = null;
        s.dirty = true;
      } else if (!motion.matches && view === "globe" && !s.drag && !selected && !hover && t > s.rest) {
        s.lon = ((s.lon + dt * 0.004 + 540) % 360) - 180;
        s.dirty = true;
      }
      if (s.dirty && W) {
        s.dirty = false;
        draw();
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    // React listens to the wheel passively, and this one has to keep the page from scrolling.
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomTo(s.zoom * Math.exp(-e.deltaY * 0.0015));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      off();
      el.removeEventListener("wheel", wheel);
    };
  }, []);

  const zoomTo = (z: number) => {
    Object.assign(scene.current, { zoom: clamp(z, 0.7, 5), rest: performance.now() + 3000, dirty: true });
  };
  const turn = (x: number, y: number) => {
    const s = scene.current;
    if (now.current.view === "globe") {
      s.lon -= (x * 0.3) / s.zoom;
      s.lat = clamp(s.lat + (y * 0.3) / s.zoom, -80, 80);
    } else {
      s.panX += x;
      s.panY += y;
    }
    Object.assign(s, { goal: null, rest: performance.now() + 3000, dirty: true });
  };
  const hit = (e: { clientX: number; clientY: number }) => {
    const box = canvas.current!.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    const far = (p: { x: number; y: number }) => Math.hypot(p.x - x, p.y - y);
    return scene.current.drawn.filter((p) => far(p) < p.r + 5).sort((a, b) => far(a) - far(b))[0]?.id ?? null;
  };
  const shown = hover ?? selected;

  return (
    <div ref={stage} className={cx("relative overflow-hidden", className)}>
      <canvas
        ref={canvas}
        tabIndex={0}
        role="application"
        aria-label={`${label}. The arrow keys turn it, plus and minus zoom.`}
        className="absolute inset-0 h-full w-full cursor-grab touch-none rounded-lg active:cursor-grabbing"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          scene.current.drag = { x: e.clientX, y: e.clientY, moved: 0 };
        }}
        onPointerMove={(e) => {
          const d = scene.current.drag;
          if (!d) {
            const id = hit(e);
            e.currentTarget.style.cursor = id ? "pointer" : "";
            return setHover(id);
          }
          if (!e.isPrimary) return;
          const [x, y] = [e.clientX - d.x, e.clientY - d.y];
          scene.current.drag = { x: e.clientX, y: e.clientY, moved: d.moved + Math.abs(x) + Math.abs(y) };
          turn(x, y);
        }}
        onPointerUp={(e) => {
          if ((scene.current.drag?.moved ?? 9) < 5) {
            const id = hit(e);
            onSelect(id === selected ? null : id);
          }
          scene.current.drag = null;
        }}
        onPointerCancel={() => (scene.current.drag = null)}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(e) => {
          const by = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, 25], ArrowDown: [0, -25] }[e.key];
          if (by) turn(by[0], by[1]);
          else if (e.key === "+" || e.key === "=") zoomTo(scene.current.zoom * 1.3);
          else if (e.key === "-") zoomTo(scene.current.zoom / 1.3);
          else if (e.key === "Escape") onSelect(null);
          else return;
          e.preventDefault();
        }}
      />
      <div ref={tip} className={cx("card absolute z-10 w-max max-w-[240px] p-3 text-[13px] shadow-lg", hover && hover !== selected && "pointer-events-none")} style={{ visibility: "hidden" }}>
        {shown && popup(shown)}
      </div>
      <div className="absolute bottom-0 left-0 flex flex-col rounded-lg border border-line bg-card print:hidden">
        <button type="button" className="p-2 hover:bg-raised" onClick={() => zoomTo(scene.current.zoom * 1.3)} aria-label="Zoom in">
          <Plus className="h-4 w-4" />
        </button>
        <button type="button" className="border-t border-line p-2 hover:bg-raised" onClick={() => zoomTo(scene.current.zoom / 1.3)} aria-label="Zoom out">
          <Minus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
