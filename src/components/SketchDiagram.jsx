import { useEffect, useMemo, useRef, useState } from "react";
import usePanZoom, { clamp } from "./usePanZoom.js";
import { Caption, TourPills, ZoomToolbar } from "./diagramUi.jsx";
import { captionTone } from "./diagramTone.js";

// The original hand-drawn architecture, redrawn as SVG (public/diagrams/<id>.svg, made with rough.js + Excalifont)
// and made interactive with its metadata (src/store/data/sketches/<id>.meta.json):
//
// - Click a component: the view zooms to it and what it connects to; everything else fades out.
// - Pick a flow: its arrows stay lit in order, with numbered steps and a packet travelling along them.
// - The drawing is inlined and its viewBox redrawn at every zoom step, so lines and text stay sharp.
//
// The drawing itself is never re-rendered by React: focus is applied by toggling attributes on its
// `g[data-el]` groups. Hit areas, step badges and packets live in a transparent overlay SVG on top.

const FADED_ATTR = "data-dim";

// Smooth path through points (Catmull-Rom as cubic Béziers), matching how curved arrows are drawn.
function curvePath(points, scale) {
  const p = points.map(([x, y]) => [x * scale, y * scale]);
  if (p.length < 3) return `M${p[0][0]},${p[0][1]} L${p[1][0]},${p[1][1]}`;
  let d = `M${p[0][0]},${p[0][1]}`;
  for (let i = 0; i < p.length - 1; i += 1) {
    const p0 = p[i - 1] ?? p[i];
    const p1 = p[i];
    const p2 = p[i + 1];
    const p3 = p[i + 2] ?? p2;
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  return d;
}

function union(boxes) {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

const pad = (box, amount) => box && { x: box.x - amount, y: box.y - amount, w: box.w + amount * 2, h: box.h + amount * 2 };

export default function SketchDiagram({ meta, immersive = false, initialMode = { type: "overview" }, onExpand }) {
  const U = meta.unit;
  const artRef = useRef(null);
  const [svgText, setSvgText] = useState(null);
  const [mode, setMode] = useState(initialMode);
  const [hover, setHover] = useState(null);
  const reducedMotion = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);

  // Lookups: components, which component an element belongs to, and the arrows touching each component.
  const model = useMemo(() => {
    const components = new Map(meta.components.map((c) => [c.id, c]));
    const parentOf = new Map();
    for (const c of meta.components) for (const child of c.children ?? []) parentOf.set(child, c.id);
    const arrows = Object.entries(meta.elements).filter(([, el]) => el.type === "arrow").map(([id, el]) => ({ id, ...el }));
    const boxOf = (id) => union((components.get(id)?.elements ?? []).map((el) => meta.elements[el]?.bbox).filter(Boolean));
    return { components, parentOf, arrows, boxOf };
  }, [meta]);

  // Everything a component brings with it: its own elements, its children's, and its container's frame.
  const componentElements = (id, { withChildren = true, withParent = true } = {}) => {
    const c = model.components.get(id);
    if (!c) return [];
    const own = [...c.elements];
    if (withChildren) for (const child of c.children ?? []) own.push(...componentElements(child, { withParent: false }));
    const parent = model.parentOf.get(id);
    if (withParent && parent) own.push(...model.components.get(parent).elements);
    return own;
  };

  // Which drawing elements stay visible for a mode (null = all), and the box to zoom to.
  const focusOf = (target) => {
    if (target.type === "component") {
      const c = model.components.get(target.id);
      if (!c) return null;
      const members = new Set([target.id, ...(c.children ?? [])]);
      const arrows = model.arrows.filter((a) => members.has(a.from) || members.has(a.to));
      const ends = new Set(arrows.flatMap((a) => [a.from, a.to]).filter(Boolean));
      const elements = new Set([...componentElements(target.id), ...arrows.map((a) => a.id), ...[...ends].flatMap((id) => componentElements(id, { withChildren: false }))]);
      const box = union([model.boxOf(target.id), ...[...ends].map(model.boxOf)].filter(Boolean));
      return { elements, arrows: arrows.map((a) => a.id), order: null, box };
    }
    if (target.type === "flow") {
      const flow = meta.flows[target.index];
      const steps = flow.steps.filter((id) => meta.elements[id]);
      const ends = new Set(steps.flatMap((id) => [meta.elements[id].from, meta.elements[id].to]).filter(Boolean));
      const elements = new Set([...steps, ...[...ends].flatMap((id) => componentElements(id, { withChildren: false }))]);
      const box = union([...steps.map((id) => meta.elements[id].bbox), ...[...ends].map(model.boxOf)].filter(Boolean));
      return { elements, arrows: steps, order: new Map(steps.map((id, index) => [id, index])), box };
    }
    return null;
  };

  const zoom = usePanZoom({
    width: meta.width * U,
    height: meta.height * U,
    immersive,
    maxScale: 6,
    getTarget: () => {
      const box = focusOf(mode)?.box;
      return box ? pad({ x: box.x * U, y: box.y * U, w: box.w * U, h: box.h * U }, 24 * U) : null;
    },
    onReset: () => select({ type: "overview" }),
  });

  function select(target) {
    setMode(target);
    setHover(null);
    const box = focusOf(target)?.box;
    zoom.focus(box ? pad({ x: box.x * U, y: box.y * U, w: box.w * U, h: box.h * U }, 24 * U) : null);
  }

  // Load the drawing (only once it is needed) and inline it.
  useEffect(() => {
    let alive = true;
    fetch(meta.src).then((response) => response.text()).then((text) => { if (alive) setSvgText(text); });
    return () => { alive = false; };
  }, [meta.src]);

  useEffect(() => {
    const host = artRef.current;
    if (!host || !svgText) return;
    host.innerHTML = svgText;
    const svg = host.querySelector("svg");
    svg.setAttribute("aria-hidden", "true");
    svg.style.display = "block";
  }, [svgText]);

  const { geo, view } = zoom;
  const ppu = geo ? geo.k * view.s : 1; // screen px per drawing unit
  const viewBox = geo ? `${-view.x / ppu} ${-view.y / ppu} ${geo.w / ppu} ${geo.h / ppu}` : "0 0 1 1";

  // Keep the inlined drawing's viewport and viewBox in step with the pan / zoom.
  useEffect(() => {
    const svg = artRef.current?.querySelector("svg");
    if (!svg || !geo) return;
    svg.setAttribute("width", geo.w);
    svg.setAttribute("height", geo.h);
    svg.setAttribute("viewBox", viewBox);
  }, [geo, viewBox, svgText]);

  const focus = focusOf(mode) ?? (hover ? focusOf({ type: "component", id: hover }) : null);
  const focusKey = focus ? [...focus.elements].sort().join(",") : "";

  // Fade everything outside the focus.
  useEffect(() => {
    const host = artRef.current;
    if (!host || !svgText) return;
    const keep = focusKey ? new Set(focusKey.split(",")) : null;
    host.querySelectorAll("g[data-el]").forEach((g) => {
      if (keep && !keep.has(g.getAttribute("data-el"))) g.setAttribute(FADED_ATTR, "");
      else g.removeAttribute(FADED_ATTR);
    });
  }, [focusKey, svgText]);

  const activeComponent = mode.type === "component" ? model.components.get(mode.id) : null;
  const activeFlow = mode.type === "flow" ? meta.flows[mode.index] : null;
  const flowCount = meta.flows.length;
  const tone = captionTone(immersive);
  const titleOf = (id) => model.components.get(id)?.title ?? id;

  // Hit areas, largest first, so whatever sits inside a group (even a nested one) is on top and wins the click.
  const hitAreas = useMemo(() => meta.components
    .map((c) => ({ id: c.id, title: c.title, box: model.boxOf(c.id), container: Boolean(c.children?.length) }))
    .filter((c) => c.box)
    .sort((a, b) => b.box.w * b.box.h - a.box.w * a.box.h), [meta, model]);

  const aspect = meta.width / meta.height;
  const sizeStyle = immersive
    ? { height: `min(calc(100dvh - 17rem), calc(min(100vw - 2rem, 1400px) / ${aspect}))`, minHeight: 260 }
    : { aspectRatio: `${meta.width} / ${meta.height}` };

  const connections = activeComponent
    ? model.arrows.filter((a) => a.from === activeComponent.id || a.to === activeComponent.id)
    : [];

  return (
    <div className={`arch ${immersive ? "arch-dark" : ""}`}>
      <div
        {...zoom.viewportProps}
        className="arch-viewport sk relative overflow-hidden rounded-lg border border-zinc-200 outline-none"
        style={{ ...sizeStyle, ...zoom.viewportProps.style }}
        role="group"
        aria-roledescription="interactive diagram"
        aria-label={`${meta.title}. Use Tab to reach each component, plus and minus to zoom, arrow keys to pan and 0 to reset.`}
      >
        <div ref={artRef} className="sk-art pointer-events-none absolute inset-0" />
        {!svgText && <p className="arch-loading absolute inset-0 m-0 grid place-items-center text-sm">Loading diagram…</p>}

        {geo && (
          <svg className="absolute inset-0 block" width={geo.w} height={geo.h} viewBox={viewBox}>
            {/* Clicking empty space goes back to the overview. */}
            <rect
              x={-meta.width * U}
              y={-meta.height * U}
              width={meta.width * U * 3}
              height={meta.height * U * 3}
              fill="transparent"
              onClick={() => { if (!zoom.wasDrag() && mode.type !== "overview") select({ type: "overview" }); }}
            />
            {hitAreas.map(({ id, title, box, container }) => {
              const selected = activeComponent?.id === id;
              return (
                <rect
                  key={id}
                  className="sk-hit"
                  data-selected={selected || undefined}
                  x={(box.x - 4) * U}
                  y={(box.y - 4) * U}
                  width={(box.w + 8) * U}
                  height={(box.h + 8) * U}
                  rx={10 * U}
                  fill="transparent"
                  strokeWidth={2 / ppu}
                  role="button"
                  tabIndex={0}
                  aria-label={`${title}${container ? " (group)" : ""}`}
                  aria-pressed={selected}
                  onClick={() => { if (!zoom.wasDrag()) select({ type: "component", id }); }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      select({ type: "component", id });
                    }
                  }}
                  onPointerEnter={(event) => { if (event.pointerType === "mouse" && mode.type === "overview" && !container) setHover(id); }}
                  onPointerLeave={() => setHover((current) => (current === id ? null : current))}
                />
              );
            })}

            {/* Numbered steps of the active flow. */}
            {focus?.order && [...focus.order.entries()].map(([id, index]) => {
              const [mx, my] = meta.elements[id].mid;
              const r = clamp(9 / ppu, 9 * U * 0.5, 22 * U);
              return (
                <g key={id} pointerEvents="none">
                  <circle cx={mx * U} cy={my * U - r * 2.1} r={r} fill="#fafafa" stroke="#121212" strokeWidth={r * 0.15} />
                  <text x={mx * U} y={my * U - r * 2.1 + r * 0.4} textAnchor="middle" fontSize={r * 1.1} fontWeight="600" fill="#18181b" fontFamily="Geist, sans-serif">{index + 1}</text>
                </g>
              );
            })}

            {/* A packet travelling the flow in order. */}
            {activeFlow && !reducedMotion && (
              <g key={`packets-${mode.index}`} pointerEvents="none">
                {[...focus.order.entries()].map(([id, index]) => {
                  const el = meta.elements[id];
                  const total = focus.order.size;
                  const duration = `${Math.max(2.4, total * 1.1)}s`;
                  const start = index / total;
                  const end = (index + 1) / total;
                  return (
                    <circle key={id} r={clamp(4.5 / ppu, 3 * U, 10 * U)} fill="#fafafa" opacity="0">
                      <animateMotion dur={duration} repeatCount="indefinite" path={curvePath(el.points, U)} keyPoints="0;0;1;1" keyTimes={`0;${start};${end};1`} calcMode="linear" />
                      <animate attributeName="opacity" dur={duration} repeatCount="indefinite" values="0;1;0" keyTimes={`0;${start};${end}`} calcMode="discrete" />
                    </circle>
                  );
                })}
              </g>
            )}
          </svg>
        )}

        <ZoomToolbar zoom={zoom} canReset={mode.type !== "overview"} onExpand={onExpand && (() => onExpand(mode))} />
      </div>

      <TourPills steps={meta.flows} active={mode.type === "flow" ? mode.index : mode.type === "overview" ? -1 : null} onSelect={(index) => select(index < 0 ? { type: "overview" } : { type: "flow", index })} label="Architecture flows" />

      {activeComponent ? (
        <Caption immersive={immersive} meta={activeComponent.children?.length ? "Group" : "Component"} title={activeComponent.title} copy={activeComponent.description} onPrev={() => select({ type: "overview" })}>
          {activeComponent.children?.length > 0 && (
            <p className={`m-0 mt-2 text-sm leading-6 ${tone.meta}`}>
              Contains:{" "}
              {activeComponent.children.map((child, index) => (
                <span key={child}>
                  {index > 0 && ", "}
                  <button type="button" className={`sd-link ${tone.title}`} onClick={() => select({ type: "component", id: child })}>{titleOf(child)}</button>
                </span>
              ))}
            </p>
          )}
          {connections.length > 0 && (
            <ul className="m-0 mt-3 flex list-none flex-col gap-1 p-0">
              {connections.map((arrow) => {
                const outgoing = arrow.from === activeComponent.id;
                const other = outgoing ? arrow.to : arrow.from;
                return (
                  <li key={arrow.id} className={`text-sm leading-6 ${tone.body}`}>
                    {outgoing ? "→ " : "← "}
                    {other ? <button type="button" className={`sd-link ${tone.title}`} onClick={() => select({ type: "component", id: other })}>{titleOf(other)}</button> : "—"}
                    {arrow.label && <span className={tone.meta}> · {arrow.label}</span>}
                  </li>
                );
              })}
            </ul>
          )}
        </Caption>
      ) : activeFlow ? (
        <Caption
          immersive={immersive}
          meta={`Flow ${mode.index + 1} of ${flowCount}`}
          title={activeFlow.title}
          copy={activeFlow.description}
          onPrev={() => select(mode.index > 0 ? { type: "flow", index: mode.index - 1 } : { type: "overview" })}
          onNext={mode.index < flowCount - 1 ? () => select({ type: "flow", index: mode.index + 1 }) : undefined}
        >
          <ol className="m-0 mt-3 flex list-none flex-col gap-1 p-0">
            {[...focus.order.keys()].map((id, index) => {
              const el = meta.elements[id];
              return (
                <li key={id} className={`text-sm leading-6 ${tone.body}`}>
                  <span className={`tabular-nums ${tone.meta}`}>{index + 1}.</span> {titleOf(el.from)} → {titleOf(el.to)}
                  {el.label && <span className={tone.meta}> · {el.label}</span>}
                </li>
              );
            })}
          </ol>
        </Caption>
      ) : (
        <Caption
          immersive={immersive}
          meta="Overview"
          title="Walk through the architecture"
          copy={immersive
            ? "Click any component to focus on it, or pick a flow to follow it step by step. Scroll or drag to pan, pinch or ⌘ / Ctrl + scroll to zoom."
            : "Click any component to focus on it, or pick a flow to follow it step by step. Pinch or ⌘ / Ctrl + scroll to zoom, drag to pan."}
          onNext={flowCount ? () => select({ type: "flow", index: 0 }) : undefined}
        />
      )}
    </div>
  );
}
