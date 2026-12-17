import { useState } from "react";
import usePanZoom from "./usePanZoom.js";
import { Caption, TourPills, ZoomToolbar } from "./diagramUi.jsx";

// Interactive architecture *image*: pan, zoom and a guided tour of numbered steps.
// `diagram` comes from architectures.json: { title, src, width, height, steps: [{ title, copy, region }] },
// where `region` is [x, y, width, height] as fractions of the image.

const regionRect = (diagram, index) => {
  const step = diagram.steps[index];
  if (!step) return null;
  const [x, y, w, h] = step.region;
  return { x: x * diagram.width, y: y * diagram.height, w: w * diagram.width, h: h * diagram.height };
};

export default function ArchitectureExplorer({ diagram, immersive = false, initialStep = -1, onExpand }) {
  const [step, setStep] = useState(initialStep);
  const [loaded, setLoaded] = useState(false);

  const zoom = usePanZoom({
    width: diagram.width,
    height: diagram.height,
    immersive,
    getTarget: () => regionRect(diagram, step),
    onReset: () => goTo(-1),
  });

  function goTo(index) {
    setStep(index);
    zoom.focus(regionRect(diagram, index));
  }

  const { geo, view } = zoom;
  const scale = geo ? geo.k * view.s : 1; // screen px per image px
  const active = step >= 0 ? diagram.steps[step] : null;
  const total = diagram.steps.length;
  const aspect = diagram.width / diagram.height;
  const sizeStyle = immersive
    ? { height: `min(calc(100dvh - 17rem), calc(min(100vw - 2rem, 1400px) / ${aspect}))`, minHeight: 240 }
    : { aspectRatio: `${diagram.width} / ${diagram.height}` };

  return (
    <div className={`arch ${immersive ? "arch-dark" : ""}`}>
      <div
        {...zoom.viewportProps}
        className="arch-viewport relative overflow-hidden rounded-lg border border-zinc-200 outline-none"
        style={{ ...sizeStyle, ...zoom.viewportProps.style }}
        role="group"
        aria-roledescription="interactive diagram"
        aria-label={`${diagram.title}. Use plus and minus to zoom, arrow keys to pan and 0 to reset.`}
      >
        {geo && (
          <div
            className="absolute left-0 top-0 origin-top-left"
            style={{ width: diagram.width, height: diagram.height, transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${scale})` }}
          >
            <img
              className={`block h-full w-full select-none transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"}`}
              src={diagram.src}
              alt={diagram.title}
              draggable={false}
              decoding="async"
              loading={immersive ? "eager" : "lazy"}
              onLoad={() => setLoaded(true)}
            />

            {/* Spotlight on the active step: dims the rest of the diagram. */}
            {diagram.steps.map((item, index) => {
              const rect = regionRect(diagram, index);
              return (
                <div
                  key={item.title}
                  aria-hidden="true"
                  className="arch-spotlight pointer-events-none absolute"
                  style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, opacity: index === step ? 1 : 0, borderRadius: 10 / scale, outlineWidth: 2 / scale }}
                />
              );
            })}

            {/* Numbered markers: click one to jump to that step. They keep the same size at every zoom. */}
            {diagram.steps.map((item, index) => {
              const rect = regionRect(diagram, index);
              return (
                <button
                  type="button"
                  key={item.title}
                  className="arch-marker absolute grid place-items-center rounded-full font-medium tabular-nums"
                  data-active={index === step || undefined}
                  style={{ left: rect.x, top: rect.y, transform: `translate(-35%, -35%) scale(${1 / scale})`, transformOrigin: "top left" }}
                  onClick={() => goTo(index === step ? -1 : index)}
                  aria-label={`Step ${index + 1}: ${item.title}`}
                >
                  {index + 1}
                </button>
              );
            })}
          </div>
        )}

        {!loaded && <p className="arch-loading absolute inset-0 m-0 grid place-items-center text-sm">Loading diagram…</p>}
        <ZoomToolbar zoom={zoom} canReset={step >= 0} onExpand={onExpand && (() => onExpand(step))} />
      </div>

      <TourPills steps={diagram.steps} active={step} onSelect={goTo} />
      <Caption
        immersive={immersive}
        meta={active ? `Step ${step + 1} of ${total}` : "Overview"}
        title={active ? active.title : "Walk through the architecture"}
        copy={active
          ? active.copy
          : immersive
            ? "Pick a step, or explore freely: scroll or drag to pan, pinch or ⌘ / Ctrl + scroll to zoom."
            : "Pick a step, or explore freely: pinch or ⌘ / Ctrl + scroll to zoom, drag to pan, double-click to zoom in."}
        onPrev={step >= 0 ? () => goTo(step - 1) : undefined}
        onNext={step < total - 1 ? () => goTo(step + 1) : undefined}
      />
    </div>
  );
}
