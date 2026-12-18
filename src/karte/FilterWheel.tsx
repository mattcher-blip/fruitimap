"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import type { FilterKey, FilterValue } from "@/lib/filters";
import {
  wheelCategoryById,
  type WheelFineOption,
  type WheelMainId,
} from "./filter-wheel-config";
import "./filter-wheel.css";

type DialItem = {
  id: string;
  label: string;
  description: string;
  /** Dimension-Rahmenfarbe */
  frameColor: string;
  /** Feinwert-Signetfarbe */
  valueColor: string;
  glyph: string;
};

type FilterWheelProps = {
  /** Dimension aus dem Vorfilter-Akkordeon — steuert die Feinoptionen */
  categoryId: WheelMainId;
  activeFineId: string | null;
  onSelectFine: (payload: {
    category: WheelMainId;
    filterKey: FilterKey;
    value: FilterValue;
    fineId: string;
    label: string;
  }) => void;
  className?: string;
};

const DIAL_TICK_DEG = 4;
const DIAL_DRAG_PER_PX = 0.32;
const DIAL_VISIBLE_ARC = 96;

function dialReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

let dialAudio: AudioContext | null = null;

function playDialClick(strong: boolean) {
  try {
    if (typeof window === "undefined") return;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return;
    if (!dialAudio) dialAudio = new Ctor();
    if (dialAudio.state === "suspended") void dialAudio.resume();
    const ctx = dialAudio;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(strong ? 1040 : 1680, t);
    osc.frequency.exponentialRampToValueAtTime(
      strong ? 280 : 820,
      t + (strong ? 0.038 : 0.014),
    );
    const peak = strong ? 0.07 : 0.016;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + (strong ? 0.048 : 0.018));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);
  } catch {
    /* ignore */
  }
}

function dialHaptic() {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    try {
      navigator.vibrate(10);
    } catch {
      /* ignore */
    }
  }
}

/**
 * Halbrund-Drehrad (FloraSpotter-Größe/-Look).
 * Zeigt Feinfilter der im Akkordeon gewählten Dimension.
 */
export function FilterWheel({
  categoryId,
  activeFineId,
  onSelectFine,
  className,
}: FilterWheelProps) {
  const category = wheelCategoryById(categoryId);
  const [angle, setAngle] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [coasting, setCoasting] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const items: DialItem[] = useMemo(
    () =>
      category.fine.map((f) => ({
        id: f.id,
        label: f.label,
        description: `${category.label}: ${f.label}`,
        frameColor: category.color,
        valueColor: f.valueColor,
        glyph: f.label.replace(/[^A-Za-zÄÖÜäöüß0-9]/g, "").slice(0, 2) || "·",
      })),
    [category],
  );

  const step = 180 / Math.max(1, items.length - 1);
  const dialMin = -(items.length - 1) * step;
  const dialMax = 0;

  const angleRef = useRef(angle);
  const dragRef = useRef({ active: false, x: 0, angle: 0, moved: false });
  const samplesRef = useRef<{ t: number; angle: number }[]>([]);
  const coastRef = useRef(0);
  const draggingRef = useRef(false);
  const suppressClickRef = useRef(false);
  const wheelLockRef = useRef(0);
  const detentAtRef = useRef<{ index: number; at: number } | null>(null);
  angleRef.current = angle;
  draggingRef.current = dragging;

  function setDialAngle(next: number) {
    angleRef.current = next;
    setAngle(next);
  }

  function cancelCoast() {
    if (coastRef.current) cancelAnimationFrame(coastRef.current);
    coastRef.current = 0;
    setCoasting(false);
  }

  useEffect(() => () => cancelCoast(), []);

  /** Immer mittleren Eintrag oben zentrieren (z. B. Farbe → Blau), sofern kein Chip aktiv. */
  function middleIndex() {
    if (items.length <= 1) return 0;
    return Math.floor((items.length - 1) / 2);
  }

  useEffect(() => {
    cancelCoast();
    const fromChip = activeFineId
      ? items.findIndex((i) => i.id === activeFineId)
      : -1;
    const startIndex = fromChip >= 0 ? fromChip : middleIndex();
    setDialAngle(-startIndex * step);
    setDragging(false);
    draggingRef.current = false;

    const item = items[startIndex];
    const fine = item
      ? category.fine.find((f) => f.id === item.id)
      : undefined;
    if (fine) {
      onSelectFine({
        category: categoryId,
        filterKey: category.filterKey,
        value: fine.value,
        fineId: fine.id,
        label: fine.label,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryId, items.length]);

  function clampDialAngle(a: number, slack: number) {
    return Math.max(dialMin - slack, Math.min(dialMax + slack, a));
  }

  function indexAtAngle(a: number) {
    const index = Math.round(-a / step);
    return Math.max(0, Math.min(items.length - 1, index));
  }

  function angleForIndex(index: number) {
    return -index * step;
  }

  function snapDialAngle(a: number) {
    return angleForIndex(indexAtAngle(a));
  }

  function liveItem() {
    return items[indexAtAngle(angle)] ?? items[0];
  }

  function feedbackForCrown(prev: number, next: number) {
    const from = -prev;
    const to = -next;
    if (Math.abs(to - from) < 0.05) return;
    const dir = to > from ? 1 : -1;
    let cursor =
      dir > 0
        ? Math.ceil((from + 0.001) / DIAL_TICK_DEG) * DIAL_TICK_DEG
        : Math.floor((from - 0.001) / DIAL_TICK_DEG) * DIAL_TICK_DEG;
    let minor = 0;
    const majors: number[] = [];
    let guard = 0;
    while ((dir > 0 ? cursor <= to + 0.001 : cursor >= to - 0.001) && guard < 40) {
      const modeIndex = items.findIndex(
        (_, index) => Math.abs(cursor - index * step) < 0.8,
      );
      if (modeIndex >= 0) majors.push(modeIndex);
      else minor += 1;
      cursor += dir * DIAL_TICK_DEG;
      guard += 1;
    }
    for (let i = 0; i < Math.min(minor, 4); i += 1) playDialClick(false);
    const now = performance.now();
    for (const modeIndex of majors) {
      const recent = detentAtRef.current;
      if (recent && recent.index === modeIndex && now - recent.at < 140) continue;
      detentAtRef.current = { index: modeIndex, at: now };
      playDialClick(true);
      if (!dialReducedMotion()) dialHaptic();
    }
  }

  function applyAngle(next: number) {
    feedbackForCrown(angleRef.current, next);
    setDialAngle(next);
  }

  function commitIndex(index: number) {
    const item = items[index];
    if (!item) return;
    const fine = category.fine.find((f) => f.id === item.id) as
      | WheelFineOption
      | undefined;
    if (!fine) return;
    onSelectFine({
      category: categoryId,
      filterKey: category.filterKey,
      value: fine.value,
      fineId: fine.id,
      label: fine.label,
    });
  }

  function settleFrom(from: number) {
    const index = indexAtAngle(from);
    const target = angleForIndex(index);
    const reduced = dialReducedMotion();
    if (reduced || Math.abs(target - from) < 0.2) {
      setDialAngle(target);
      setCoasting(false);
      setDragging(false);
      draggingRef.current = false;
      playDialClick(true);
      commitIndex(index);
      return;
    }
    setCoasting(true);
    const start = from;
    const startT = performance.now();
    const duration = Math.min(160, 90 + Math.abs(target - from) * 2.2);
    const run = (t: number) => {
      const p = Math.min(1, (t - startT) / duration);
      const eased = 1 - (1 - p) ** 4;
      applyAngle(start + (target - start) * eased);
      if (p < 1) {
        coastRef.current = requestAnimationFrame(run);
        return;
      }
      setDialAngle(target);
      setCoasting(false);
      setDragging(false);
      draggingRef.current = false;
      playDialClick(true);
      commitIndex(index);
    };
    coastRef.current = requestAnimationFrame(run);
  }

  function selectIndex(index: number) {
    cancelCoast();
    const target = angleForIndex(index);
    const start = angleRef.current;
    setDragging(false);
    draggingRef.current = false;
    if (dialReducedMotion() || Math.abs(target - start) < 0.2) {
      setDialAngle(target);
      playDialClick(true);
      commitIndex(index);
      return;
    }
    setCoasting(true);
    const startT = performance.now();
    const duration = Math.min(420, 140 + Math.abs(target - start) * 3.5);
    const run = (t: number) => {
      const p = Math.min(1, (t - startT) / duration);
      const eased = 1 - (1 - p) ** 4;
      applyAngle(start + (target - start) * eased);
      if (p < 1) {
        coastRef.current = requestAnimationFrame(run);
        return;
      }
      setDialAngle(target);
      setCoasting(false);
      playDialClick(true);
      commitIndex(index);
    };
    coastRef.current = requestAnimationFrame(run);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    cancelCoast();
    suppressClickRef.current = false;
    dragRef.current = {
      active: true,
      x: event.clientX,
      angle: angleRef.current,
      moved: false,
    };
    samplesRef.current = [{ t: performance.now(), angle: angleRef.current }];
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current.active) return;
    const dx = event.clientX - dragRef.current.x;
    if (!dragRef.current.moved) {
      if (Math.abs(dx) < 4) return;
      dragRef.current.moved = true;
      draggingRef.current = true;
      setDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    let next = clampDialAngle(dragRef.current.angle + dx * DIAL_DRAG_PER_PX, 8);
    const snapped = snapDialAngle(next);
    const delta = snapped - next;
    if (Math.abs(delta) < step * 0.28) next += delta * 0.35;
    samplesRef.current.push({ t: performance.now(), angle: next });
    if (samplesRef.current.length > 8) samplesRef.current.shift();
    applyAngle(next);
  }

  function finishDrag() {
    if (!dragRef.current.active) return;
    const moved = dragRef.current.moved;
    dragRef.current.active = false;
    if (!moved) return;
    suppressClickRef.current = true;
    draggingRef.current = false;
    setDragging(false);
    const now = performance.now();
    const recent = samplesRef.current.filter((s) => now - s.t < 80);
    const first = recent[0];
    const last = recent[recent.length - 1];
    let velocity = 0;
    if (first && last && last.t - first.t > 16) {
      velocity = (last.angle - first.angle) / (last.t - first.t);
    }
    velocity = Math.max(-0.9, Math.min(0.9, velocity));
    if (dialReducedMotion() || Math.abs(velocity) < 0.05) {
      settleFrom(angleRef.current);
      return;
    }
    setCoasting(true);
    let lastT = now;
    const stepFrame = (t: number) => {
      const dt = Math.min(34, t - lastT);
      lastT = t;
      velocity *= Math.exp(-dt / 150);
      const raw = angleRef.current + velocity * dt;
      const next = clampDialAngle(raw, 0);
      if (next !== raw) velocity = 0;
      applyAngle(next);
      if (Math.abs(velocity) < 0.02) {
        settleFrom(angleRef.current);
        return;
      }
      coastRef.current = requestAnimationFrame(stepFrame);
    };
    coastRef.current = requestAnimationFrame(stepFrame);
  }

  function onWheel(event: ReactWheelEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    const now = performance.now();
    if (now - wheelLockRef.current < 90) return;
    wheelLockRef.current = now;
    const index = indexAtAngle(angleRef.current);
    const dir = event.deltaY > 0 || event.deltaX > 0 ? 1 : -1;
    selectIndex(Math.max(0, Math.min(items.length - 1, index + dir)));
  }

  const live = liveItem();
  const liveIndex = indexAtAngle(angle);

  const ticks = useMemo(() => {
    const start = -DIAL_VISIBLE_ARC - angle;
    const end = DIAL_VISIBLE_ARC - angle;
    const marks: { deg: number; kind: "minor" | "mid" | "major" }[] = [];
    const first = Math.ceil(start / DIAL_TICK_DEG) * DIAL_TICK_DEG;
    for (let deg = first; deg <= end; deg += DIAL_TICK_DEG) {
      const onMode = items.some((_, index) => Math.abs(deg - index * step) < 2);
      if (onMode) continue;
      marks.push({
        deg,
        kind: deg % (DIAL_TICK_DEG * 3) === 0 ? "mid" : "minor",
      });
    }
    items.forEach((_, index) => {
      const deg = index * step;
      if (deg < start || deg > end) return;
      marks.push({ deg, kind: "major" });
    });
    return marks;
  }, [angle, items, step]);

  const hostClass = ["fruit-filter-wheel-host", className].filter(Boolean).join(" ");
  const frameColor = category.color;
  const liveValueColor = live?.valueColor ?? frameColor;

  return (
    <div
      className={hostClass}
      style={{ ["--dial-frame" as string]: frameColor }}
    >
      <div
        className={
          collapsed ? "fruit-filter-dial is-collapsed" : "fruit-filter-dial"
        }
      >
        <button
          type="button"
          className="fruit-filter-dial-collapse"
          aria-expanded={!collapsed}
          aria-controls="fruit-filter-dial-shell"
          title={collapsed ? "Filterrad ausklappen" : "Filterrad einklappen"}
          onClick={(e) => {
            e.stopPropagation();
            setCollapsed((v) => !v);
          }}
        >
          {collapsed ? "↑" : "↓"}
        </button>

        <div id="fruit-filter-dial-shell" className="fruit-filter-dial-shell">
          <div className="fruit-filter-dial-glass" aria-hidden />

          <p
            className="fruit-filter-dial-label"
            style={{ color: liveValueColor }}
            aria-live="polite"
          >
            {live?.label}
          </p>

          <div className="fruit-filter-dial-pips" aria-hidden>
            {items.map((item, index) => (
              <span
                key={item.id}
                className={
                  index === liveIndex
                    ? "fruit-filter-dial-pip is-active"
                    : "fruit-filter-dial-pip"
                }
                style={
                  index === liveIndex
                    ? {
                        background: item.valueColor,
                        boxShadow: `0 0 0 3px ${item.valueColor}33`,
                      }
                    : undefined
                }
              />
            ))}
          </div>

          <div className="fruit-filter-dial-copy">
            <p className="fruit-filter-dial-mode" style={{ color: frameColor }}>
              {category.label}
            </p>
            <p className="fruit-filter-dial-desc">{live?.description}</p>
          </div>

          <div
            className={
              dragging || coasting
                ? "fruit-filter-dial-viewport is-dragging"
                : "fruit-filter-dial-viewport"
            }
            role="listbox"
            aria-label={`${category.label}-Feinfilter`}
            aria-orientation="horizontal"
            aria-hidden={collapsed || undefined}
            tabIndex={collapsed ? -1 : 0}
            onPointerDown={collapsed ? undefined : onPointerDown}
            onPointerMove={collapsed ? undefined : onPointerMove}
            onPointerUp={collapsed ? undefined : finishDrag}
            onPointerCancel={collapsed ? undefined : finishDrag}
            onWheel={collapsed ? undefined : onWheel}
            onKeyDown={(event) => {
              if (collapsed) return;
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              event.preventDefault();
              const dir = event.key === "ArrowRight" ? 1 : -1;
              selectIndex(
                Math.max(0, Math.min(items.length - 1, liveIndex + dir)),
              );
            }}
          >
            <div className="fruit-filter-dial-hit" />
            <div
              className="fruit-filter-dial-rotor"
              style={{ transform: `rotate(${angle}deg)` }}
            >
              {ticks.map((tick) => (
                <span
                  key={`${tick.kind}-${tick.deg}`}
                  className={`fruit-filter-dial-tick fruit-filter-dial-tick--${tick.kind}`}
                  style={{ transform: `rotate(${tick.deg}deg)` }}
                  aria-hidden
                />
              ))}
              {items.map((item, index) => {
                const active =
                  index === liveIndex || activeFineId === item.id;
                const deg = index * step;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    aria-label={item.label}
                    tabIndex={collapsed ? -1 : 0}
                    className={
                      active
                        ? "fruit-filter-dial-dot is-active"
                        : "fruit-filter-dial-dot"
                    }
                    style={{
                      transform: `rotate(${deg}deg) translateY(calc(-1 * var(--fruit-dial-dot))) rotate(${-(deg + angle)}deg)`,
                      ["--dial-frame" as string]: item.frameColor,
                      ["--dial-color" as string]: item.valueColor,
                    }}
                    onClick={(event) => {
                      if (collapsed) return;
                      if (suppressClickRef.current) {
                        suppressClickRef.current = false;
                        event.preventDefault();
                        event.stopPropagation();
                        return;
                      }
                      event.stopPropagation();
                      selectIndex(index);
                    }}
                  >
                    <span className="fruit-filter-dial-dot-core">{item.glyph}</span>
                  </button>
                );
              })}
            </div>
            <span className="fruit-filter-dial-needle" aria-hidden />
          </div>
        </div>
      </div>
    </div>
  );
}
