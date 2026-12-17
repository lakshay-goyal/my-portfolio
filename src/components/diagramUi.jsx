import { captionTone } from "./diagramTone.js";

// Controls shared by the image explorer and the SVG system diagram: zoom toolbar, tour pills and caption.

export function ToolIcon({ name }) {
  const paths = {
    in: "M8 3.5v9M3.5 8h9",
    out: "M3.5 8h9",
    fit: "M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10",
    expand: "M10 2.5h3.5V6M6 13.5H2.5V10M13.5 2.5 9 7M2.5 13.5 7 9",
    prev: "M10 3 5 8l5 5",
    next: "M6 3l5 5-5 5",
  };
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

// Bottom-right zoom controls inside the viewport.
export function ZoomToolbar({ zoom, canReset, onExpand }) {
  return (
    <div className="absolute bottom-3 right-3 flex gap-1.5">
      <button type="button" className="arch-tool" onClick={() => zoom.zoomBy(1 / 1.5)} disabled={!zoom.zoomed} aria-label="Zoom out" title="Zoom out (−)"><ToolIcon name="out" /></button>
      <button type="button" className="arch-tool" onClick={() => zoom.zoomBy(1.5)} disabled={zoom.atMax} aria-label="Zoom in" title="Zoom in (+)"><ToolIcon name="in" /></button>
      <button type="button" className="arch-tool" onClick={zoom.reset} disabled={!zoom.zoomed && !canReset} aria-label="Show the whole diagram" title="Whole diagram (0)"><ToolIcon name="fit" /></button>
      {onExpand && <button type="button" className="arch-tool" onClick={onExpand} aria-label="Open full screen" title="Full screen"><ToolIcon name="expand" /></button>}
    </div>
  );
}

// "Overview" plus one pill per step; `active` is the step index, -1 for the overview, null for neither.
export function TourPills({ steps, active, onSelect, label = "Architecture tour" }) {
  return (
    <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={label}>
      <button type="button" className="arch-pill" aria-pressed={active === -1} onClick={() => onSelect(-1)}>Overview</button>
      {steps.map((step, index) => (
        <button type="button" className="arch-pill" aria-pressed={index === active} key={step.title} onClick={() => onSelect(index)}>
          <span className="tabular-nums opacity-60">{index + 1}</span> {step.title}
        </button>
      ))}
    </div>
  );
}

// Caption under the diagram with previous / next arrows; `children` adds extra detail below the copy.
export function Caption({ immersive, meta, title, copy, onPrev, onNext, children }) {
  const tone = captionTone(immersive);
  return (
    <div className="mt-4 flex items-start justify-between gap-4">
      <div className="min-w-0 flex-1" aria-live="polite">
        <p className={`m-0 text-sm leading-6 tabular-nums ${tone.meta}`}>{meta}</p>
        <h4 className={`m-0 mt-0.5 text-base font-medium leading-6 ${tone.title}`}>{title}</h4>
        {copy && <p className={`m-0 mt-1 text-[15px] leading-[1.65] ${tone.body}`}>{copy}</p>}
        {children}
      </div>
      {(onPrev || onNext) && (
        <div className="flex shrink-0 gap-1.5">
          <button type="button" className="arch-pill arch-pill-icon" onClick={onPrev} disabled={!onPrev} aria-label="Previous step"><ToolIcon name="prev" /></button>
          <button type="button" className="arch-pill arch-pill-icon" onClick={onNext} disabled={!onNext} aria-label="Next step"><ToolIcon name="next" /></button>
        </div>
      )}
    </div>
  );
}
