import { useCallback, useEffect, useRef, useState } from "react";

// Pan / zoom state and gestures for a `width` × `height` piece of content shown in a viewport.
//
// The view is { s, x, y }: scale relative to "fitted", and the translation in viewport pixels.
// Inline it never traps scrolling: a plain wheel or one-finger swipe still scrolls the page, and only
// pinch, ⌘/Ctrl + scroll, double-tap, the keyboard or the caller's buttons zoom. `immersive` (full screen)
// also pans with a plain scroll, like a design tool. Animated moves are tweened frame by frame so callers
// can redraw vector content crisply at every step instead of scaling a bitmap.

const TAP_SLOP = 6;
const DOUBLE_TAP_MS = 300;
const TWEEN_MS = 480;

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const easeOut = (t) => 1 - (1 - t) ** 3;

function geometry(width, height, w, h, maxScale) {
  const aspect = width / height;
  const baseW = Math.min(w, h * aspect);
  const baseH = baseW / aspect;
  return {
    w,
    h,
    baseW,
    baseH,
    k: baseW / width, // viewport px per content unit at the fitted size
    maxScale: maxScale ?? clamp((width / Math.max(baseW, 1)) * 1.5, 3, 8),
  };
}

// Keeps the content covering the viewport when zoomed in, and centred when it is smaller than it.
function clampView({ s, x, y }, geo) {
  const scale = clamp(s, 1, geo.maxScale);
  const width = geo.baseW * scale;
  const height = geo.baseH * scale;
  return {
    s: scale,
    x: width <= geo.w ? (geo.w - width) / 2 : clamp(x, geo.w - width, 0),
    y: height <= geo.h ? (geo.h - height) / 2 : clamp(y, geo.h - height, 0),
  };
}

// The view that frames `rect` ({ x, y, w, h } in content units); null frames everything.
function rectView(rect, geo, padding = 1.12) {
  if (!rect) return clampView({ s: 1, x: 0, y: 0 }, geo);
  const s = clamp(Math.min(geo.w / (rect.w * geo.k * padding), geo.h / (rect.h * geo.k * padding)), 1, geo.maxScale);
  return clampView({
    s,
    x: geo.w / 2 - (rect.x + rect.w / 2) * geo.k * s,
    y: geo.h / 2 - (rect.y + rect.h / 2) * geo.k * s,
  }, geo);
}

export default function usePanZoom({ width, height, immersive = false, maxScale, getTarget, onReset }) {
  const viewportRef = useRef(null);
  const [geo, setGeo] = useState(null);
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const live = useRef({ geo: null, view: { s: 1, x: 0, y: 0 } });
  const callbacks = useRef({ getTarget, onReset });
  useEffect(() => {
    callbacks.current = { getTarget, onReset };
  });
  const tween = useRef(0);
  useEffect(() => () => cancelAnimationFrame(tween.current), []);

  const show = useCallback((next) => {
    live.current.view = next;
    setView(next);
  }, []);

  const commit = useCallback((next, animate = false) => {
    const g = live.current.geo;
    if (!g) return;
    const target = clampView(next, g);
    cancelAnimationFrame(tween.current);
    if (!animate || prefersReducedMotion()) {
      show(target);
      return;
    }
    const from = live.current.view;
    const start = performance.now();
    const frame = (now) => {
      const t = easeOut(Math.min(1, (now - start) / TWEEN_MS));
      show({ s: from.s + (target.s - from.s) * t, x: from.x + (target.x - from.x) * t, y: from.y + (target.y - from.y) * t });
      if (t < 1) tween.current = requestAnimationFrame(frame);
    };
    tween.current = requestAnimationFrame(frame);
  }, [show]);

  const focus = useCallback((rect, animate = true) => {
    const g = live.current.geo;
    if (g) commit(rectView(rect, g), animate);
  }, [commit]);

  const zoomAt = useCallback((factor, px, py, animate = false) => {
    const { view: current, geo: g } = live.current;
    if (!g) return;
    const s = clamp(current.s * factor, 1, g.maxScale);
    const ratio = s / current.s;
    commit({ s, x: px - (px - current.x) * ratio, y: py - (py - current.y) * ratio }, animate);
  }, [commit]);

  const zoomBy = useCallback((factor) => {
    const g = live.current.geo;
    if (g) zoomAt(factor, g.w / 2, g.h / 2, true);
  }, [zoomAt]);

  const reset = useCallback(() => {
    if (callbacks.current.onReset) callbacks.current.onReset();
    else focus(null);
  }, [focus]);

  // Measure the viewport and refit to the caller's current target whenever its size changes.
  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect;
      if (!w || !h) return;
      const next = geometry(width, height, w, h, maxScale);
      live.current.geo = next;
      setGeo(next);
      cancelAnimationFrame(tween.current);
      show(rectView(callbacks.current.getTarget?.() ?? null, next));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [width, height, maxScale, show]);

  // Wheel: ⌘/Ctrl + scroll and trackpad pinch zoom; a plain scroll pans only when immersive.
  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return undefined;
    const onWheel = (event) => {
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node.clientHeight : 1;
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        const rect = node.getBoundingClientRect();
        zoomAt(Math.exp(-event.deltaY * unit * 0.0022), event.clientX - rect.left, event.clientY - rect.top);
      } else if (immersive) {
        event.preventDefault();
        const current = live.current.view;
        cancelAnimationFrame(tween.current);
        commit({ ...current, x: current.x - event.deltaX * unit, y: current.y - event.deltaY * unit });
      }
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [commit, immersive, zoomAt]);

  // Pointer gestures: drag to pan (once zoomed), two fingers to pinch, double-tap / double-click to zoom.
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const lastTap = useRef({ time: 0, x: 0, y: 0 });
  const moved = useRef(false);

  const localPoint = (event) => {
    const rect = viewportRef.current.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const startGesture = () => {
    const points = [...pointers.current.values()];
    const view0 = live.current.view;
    if (points.length >= 2) {
      const [a, b] = points;
      gesture.current = { type: "pinch", view0, distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      moved.current = true;
    } else if (points.length === 1) {
      gesture.current = { type: "pan", view0, start: points[0], moved: false };
    } else {
      gesture.current = null;
    }
  };

  const onPointerDown = (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.target.closest("button")) return;
    if (pointers.current.size === 0) moved.current = false;
    pointers.current.set(event.pointerId, localPoint(event));
    startGesture();
  };

  const onPointerMove = (event) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, localPoint(event));
    const current = gesture.current;
    if (!current) return;

    if (current.type === "pinch") {
      const [a, b] = [...pointers.current.values()];
      if (!b) return;
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const s = current.view0.s * (distance / current.distance);
      const anchorX = (current.mid.x - current.view0.x) / current.view0.s;
      const anchorY = (current.mid.y - current.view0.y) / current.view0.s;
      commit({ s, x: mid.x - anchorX * s, y: mid.y - anchorY * s });
      return;
    }

    const point = pointers.current.get(event.pointerId);
    const dx = point.x - current.start.x;
    const dy = point.y - current.start.y;
    if (!current.moved) {
      if (Math.hypot(dx, dy) < TAP_SLOP) return;
      current.moved = true;
      moved.current = true;
      // At the fitted size there is nothing to pan: leave the gesture to the page.
      if (current.view0.s <= 1.001) {
        gesture.current = null;
        return;
      }
      viewportRef.current.setPointerCapture?.(event.pointerId);
      setDragging(true);
    }
    commit({ s: current.view0.s, x: current.view0.x + dx, y: current.view0.y + dy });
  };

  const onPointerUp = (event) => {
    if (!pointers.current.has(event.pointerId)) return;
    const current = gesture.current;
    const point = pointers.current.get(event.pointerId);
    pointers.current.delete(event.pointerId);
    setDragging(false);

    if (event.type === "pointerup" && current?.type === "pan" && !current.moved) {
      const last = lastTap.current;
      if (event.timeStamp - last.time < DOUBLE_TAP_MS && Math.hypot(point.x - last.x, point.y - last.y) < 30) {
        lastTap.current = { time: 0, x: 0, y: 0 };
        if (live.current.view.s < 1.8) zoomAt(2.5 / live.current.view.s, point.x, point.y, true);
        else reset();
      } else {
        lastTap.current = { time: event.timeStamp, x: point.x, y: point.y };
      }
    }
    // Continue smoothly with a finger that is still down.
    startGesture();
  };

  const onKeyDown = (event) => {
    const g = live.current.geo;
    if (!g || event.target !== event.currentTarget) return;
    const current = live.current.view;
    const zoomed = current.s > 1.001;
    const pan = 80;
    const actions = {
      "+": () => zoomBy(1.4),
      "=": () => zoomBy(1.4),
      "-": () => zoomBy(1 / 1.4),
      _: () => zoomBy(1 / 1.4),
      0: reset,
      ArrowLeft: zoomed && (() => commit({ ...current, x: current.x + pan }, true)),
      ArrowRight: zoomed && (() => commit({ ...current, x: current.x - pan }, true)),
      ArrowUp: zoomed && (() => commit({ ...current, y: current.y + pan }, true)),
      ArrowDown: zoomed && (() => commit({ ...current, y: current.y - pan }, true)),
    };
    const action = actions[event.key];
    if (action) {
      event.preventDefault();
      action();
    }
  };

  const zoomed = view.s > 1.001;

  return {
    geo,
    view,
    zoomed,
    atMax: geo ? view.s >= geo.maxScale - 0.01 : true,
    focus,
    zoomBy,
    reset,
    // True when the gesture that just ended panned or pinched, so a click at its end is not a selection.
    wasDrag: () => moved.current,
    viewportProps: {
      ref: viewportRef,
      tabIndex: 0,
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel: onPointerUp,
      onKeyDown,
      style: { touchAction: zoomed ? "none" : "pan-y", cursor: dragging ? "grabbing" : zoomed ? "grab" : "zoom-in" },
    },
  };
}
