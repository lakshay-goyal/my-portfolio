#!/usr/bin/env python3
"""Render a .excalidraw file to a static SVG for the portfolio.

Handles the primitives the portfolio's diagrams use: rectangle, ellipse,
diamond, text, arrow and line (straight or curved). Elements with roughness 0
render as clean shapes; roughness > 0 gets a light hand-drawn double stroke
(an approximation of Excalidraw's rough.js look, not a pixel match).

--dark applies Excalidraw's dark-mode filter, invert(93%) hue-rotate(180deg),
to every colour, so a diagram stored in the light palette renders on #121212.

Usage: python3 scripts/excalidraw-to-svg.py <in.excalidraw> <out.svg>
                                            [--padding 40] [--crop x,y,w,h] [--dark]
--crop keeps only that region of the drawing (scene coordinates), for card covers.
"""
import argparse
import json
import math
import random
import re
from xml.sax.saxutils import escape

HAND = "Excalifont, Virgil, 'Chalkboard SE', 'Comic Sans MS', cursive"
FONTS = {
    1: HAND,
    2: "Helvetica, Arial, sans-serif",
    3: "'Cascadia Code', Menlo, Consolas, monospace",
    5: HAND,
    6: "Nunito, Helvetica, Arial, sans-serif",
    8: "'Comic Shanns', Menlo, monospace",
}
DARK = False


# --------------------------------------------------------------------------- colour
def _hue_rotate_180(r, g, b):
    c, s = -1.0, 0.0
    m = [
        [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928],
        [0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283],
        [0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072],
    ]
    return [min(1, max(0, row[0] * r + row[1] * g + row[2] * b)) for row in m]


def color(value):
    """Colour as written to the SVG, dark-mode filtered when --dark is set."""
    if not DARK or not value or value in ("transparent", "none"):
        return value
    m = re.fullmatch(r"#([0-9a-fA-F]{6})", value)
    if not m:
        return value
    r, g, b = (int(m.group(1)[i:i + 2], 16) / 255 for i in (0, 2, 4))
    r, g, b = (0.93 - 0.86 * v for v in (r, g, b))  # invert(93%)
    r, g, b = _hue_rotate_180(r, g, b)
    return "#" + "".join(f"{round(v * 255):02x}" for v in (r, g, b))


# --------------------------------------------------------------------------- styling
def dash(el):
    style = el.get("strokeStyle", "solid")
    w = el.get("strokeWidth", 1)
    if style == "dashed":
        return f' stroke-dasharray="{8 * w / 2 + 4} {6 * w / 2 + 4}"'
    if style == "dotted":
        return f' stroke-dasharray="1.5 {4 * w / 2 + 3}" stroke-linecap="round"'
    return ""


def stroke_attrs(el, width=None):
    stroke = el.get("strokeColor", "#1e1e1e")
    stroke = "none" if stroke == "transparent" else color(stroke)
    op = el.get("opacity", 100) / 100
    return (f'stroke="{stroke}" stroke-width="{width or el.get("strokeWidth", 1)}"'
            f' stroke-linecap="round" stroke-linejoin="round"{dash(el)}'
            + (f' opacity="{op}"' if op < 1 else ""))


def fill_of(el):
    fill = el.get("backgroundColor", "transparent")
    return "none" if fill in ("transparent", "") else color(fill)


def rotate(el):
    a = el.get("angle", 0)
    if not a:
        return ""
    cx = el["x"] + el["width"] / 2
    cy = el["y"] + el["height"] / 2
    return f' transform="rotate({math.degrees(a):.2f} {cx} {cy})"'


def corner_radius(el):
    if not el.get("roundness"):
        return 0
    # Excalidraw's adaptive radius: 32px cap, or 25% of the shorter side.
    return min(32, 0.25 * min(abs(el["width"]), abs(el["height"])))


# --------------------------------------------------------------------------- geometry
def rounded_rect_path(x, y, w, h, r, jitter=None):
    j = jitter or (lambda: 0)
    pts = lambda px, py: f"{px + j():.1f},{py + j():.1f}"  # noqa: E731
    if r <= 0:
        return f"M{pts(x, y)} L{pts(x + w, y)} L{pts(x + w, y + h)} L{pts(x, y + h)} Z"
    return (f"M{pts(x + r, y)} L{pts(x + w - r, y)} Q{pts(x + w, y)} {pts(x + w, y + r)} "
            f"L{pts(x + w, y + h - r)} Q{pts(x + w, y + h)} {pts(x + w - r, y + h)} "
            f"L{pts(x + r, y + h)} Q{pts(x, y + h)} {pts(x, y + h - r)} "
            f"L{pts(x, y + r)} Q{pts(x, y)} {pts(x + r, y)} Z")


def diamond_path(x, y, w, h, rounded, jitter=None):
    j = jitter or (lambda: 0)
    top, right, bottom, left = (x + w / 2, y), (x + w, y + h / 2), (x + w / 2, y + h), (x, y + h / 2)
    p = lambda pt: f"{pt[0] + j():.1f},{pt[1] + j():.1f}"  # noqa: E731
    if not rounded:
        return f"M{p(top)} L{p(right)} L{p(bottom)} L{p(left)} Z"
    k = 0.18  # how far along each edge the corner rounding starts

    def lerp(a, b, t):
        return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)

    corners = [top, right, bottom, left]
    d = f"M{p(lerp(top, right, k))}"
    for i in range(4):
        a, b, c = corners[i], corners[(i + 1) % 4], corners[(i + 2) % 4]
        d += f" L{p(lerp(a, b, 1 - k))} Q{p(b)} {p(lerp(b, c, k))}"
    return d + " Z"


def curve_path(pts):
    """Smooth curve through all points (Catmull-Rom → cubic Bézier), like Excalidraw's curved arrows."""
    if len(pts) < 3:
        return "M" + " L".join(f"{x:.1f},{y:.1f}" for x, y in pts)
    d = f"M{pts[0][0]:.1f},{pts[0][1]:.1f}"
    for i in range(len(pts) - 1):
        p0 = pts[i - 1] if i > 0 else pts[i]
        p1, p2 = pts[i], pts[i + 1]
        p3 = pts[i + 2] if i + 2 < len(pts) else p2
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        d += f" C{c1[0]:.1f},{c1[1]:.1f} {c2[0]:.1f},{c2[1]:.1f} {p2[0]:.1f},{p2[1]:.1f}"
    return d


def end_tangent(pts, curved, at_start=False):
    """The two points that set an arrowhead's direction."""
    if at_start:
        pts = pts[::-1]
    if curved and len(pts) >= 3:
        p0, p1, p2 = pts[-3], pts[-2], pts[-1]
        c2 = (p2[0] - (p2[0] - p1[0]) / 6 - (p2[0] - p0[0]) / 12, p2[1] - (p2[1] - p1[1]) / 6 - (p2[1] - p0[1]) / 12)
        return c2, p2
    return pts[-2], pts[-1]


def arrowhead(x1, y1, x2, y2, kind, stroke, width):
    """Head drawn at (x2, y2) pointing away from (x1, y1)."""
    ang = math.atan2(y2 - y1, x2 - x1)
    size = 10 + width * 2.5
    spread = math.radians(25)
    pts = [(x2 - size * math.cos(ang - spread), y2 - size * math.sin(ang - spread)),
           (x2, y2),
           (x2 - size * math.cos(ang + spread), y2 - size * math.sin(ang + spread))]
    if kind == "triangle":
        d = " ".join(f"{px:.1f},{py:.1f}" for px, py in pts)
        return f'<polygon points="{d}" fill="{stroke}" stroke="{stroke}" stroke-width="{width}"/>'
    if kind == "dot":
        return f'<circle cx="{x2}" cy="{y2}" r="{size / 3:.1f}" fill="{stroke}"/>'
    if kind == "bar":
        px, py = math.cos(ang + math.pi / 2) * size / 2, math.sin(ang + math.pi / 2) * size / 2
        return f'<line x1="{x2 - px}" y1="{y2 - py}" x2="{x2 + px}" y2="{y2 + py}" stroke="{stroke}" stroke-width="{width}"/>'
    d = f"M{pts[0][0]:.1f},{pts[0][1]:.1f} L{x2},{y2} L{pts[2][0]:.1f},{pts[2][1]:.1f}"
    return (f'<path d="{d}" fill="none" stroke="{stroke}" stroke-width="{width}" '
            'stroke-linecap="round" stroke-linejoin="round"/>')


# --------------------------------------------------------------------------- elements
def sketch(el, make_path):
    """One clean fill, then 1 stroke (roughness 0) or 2 jittered strokes (hand-drawn)."""
    rough = el.get("roughness", 0)
    out = []
    fill = fill_of(el)
    if fill != "none":
        out.append(f'<path d="{make_path(None)}" fill="{fill}" stroke="none"{rotate(el)}/>')
    if rough <= 0:
        out.append(f'<path d="{make_path(None)}" fill="none" {stroke_attrs(el)}{rotate(el)}/>')
        return "".join(out)
    rng = random.Random(el.get("seed", 1))
    amp = 1.4 * rough
    for _ in range(2):
        out.append(f'<path d="{make_path(lambda: rng.uniform(-amp, amp))}" fill="none" '
                   f'{stroke_attrs(el, el.get("strokeWidth", 1) * 0.8)}{rotate(el)}/>')
    return "".join(out)


def render(el):
    t = el["type"]
    x, y, w, h = el["x"], el["y"], el.get("width", 0), el.get("height", 0)
    if t == "rectangle":
        return sketch(el, lambda j: rounded_rect_path(x, y, w, h, corner_radius(el), j))
    if t == "diamond":
        return sketch(el, lambda j: diamond_path(x, y, w, h, bool(el.get("roundness")), j))
    if t == "ellipse":
        def ellipse(j):
            j = j or (lambda: 0)
            cx, cy, rx, ry = x + w / 2 + j(), y + h / 2 + j(), w / 2 + j(), h / 2 + j()
            return (f"M{cx - rx:.1f},{cy:.1f} A{rx:.1f},{ry:.1f} 0 1 0 {cx + rx:.1f},{cy:.1f} "
                    f"A{rx:.1f},{ry:.1f} 0 1 0 {cx - rx:.1f},{cy:.1f} Z")
        return sketch(el, ellipse)
    if t in ("arrow", "line"):
        pts = [(x + px, y + py) for px, py in el["points"]]
        curved = bool(el.get("roundness")) and len(pts) > 2
        d = curve_path(pts) if curved else "M" + " L".join(f"{px:.1f},{py:.1f}" for px, py in pts)
        stroke = color(el.get("strokeColor", "#1e1e1e"))
        sw = el.get("strokeWidth", 1)
        out = [f'<path d="{d}" fill="none" {stroke_attrs(el)}/>']
        if t == "arrow" and len(pts) > 1:
            if el.get("endArrowhead"):
                out.append(arrowhead(*end_tangent(pts, curved)[0], *pts[-1], el["endArrowhead"], stroke, sw))
            if el.get("startArrowhead"):
                out.append(arrowhead(*end_tangent(pts, curved, True)[0], *pts[0], el["startArrowhead"], stroke, sw))
        return "".join(out)
    if t == "text":
        size = el.get("fontSize", 20)
        lh = el.get("lineHeight", 1.25) * size
        align = el.get("textAlign", "left")
        anchor = {"left": "start", "center": "middle", "right": "end"}[align]
        tx = x if align == "left" else x + w / 2 if align == "center" else x + w
        lines = el.get("text", "").split("\n")
        valign = el.get("verticalAlign", "top")
        block = lh * len(lines)
        top = y if valign == "top" else y + (h - block) / 2 if valign == "middle" else y + h - block
        family = FONTS.get(el.get("fontFamily", 2), FONTS[2])
        weight = ' font-weight="bold"' if el.get("fontWeight") == "bold" else ""
        tspans = "".join(
            f'<tspan x="{tx}" y="{top + lh * i + lh / 2:.1f}">{escape(line) or " "}</tspan>'
            for i, line in enumerate(lines))
        return (f'<text font-family="{family}" font-size="{size}" fill="{color(el.get("strokeColor", "#1e1e1e"))}" '
                f'text-anchor="{anchor}" dominant-baseline="central"{weight}{rotate(el)}>{tspans}</text>')
    return ""


def bounds(els):
    xs, ys = [], []
    for el in els:
        if el["type"] in ("arrow", "line"):
            for px, py in el["points"]:
                xs.append(el["x"] + px)
                ys.append(el["y"] + py)
        else:
            xs += [el["x"], el["x"] + el.get("width", 0)]
            ys += [el["y"], el["y"] + el.get("height", 0)]
    return min(xs), min(ys), max(xs), max(ys)


def main():
    global DARK
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("dst")
    ap.add_argument("--padding", type=int, default=40)
    ap.add_argument("--crop", help="x,y,w,h in scene coordinates")
    ap.add_argument("--dark", action="store_true", help="render with Excalidraw's dark-mode colours")
    args = ap.parse_args()
    DARK = args.dark

    with open(args.src) as f:
        doc = json.load(f)
    els = [e for e in doc["elements"] if not e.get("isDeleted")]
    x0, y0, x1, y1 = bounds(els)
    p = args.padding
    if args.crop:
        cx, cy, cw, ch = (float(v) for v in args.crop.split(","))
        x0, y0, x1, y1, p = cx, cy, cx + cw, cy + ch, 0
    bg = color(doc.get("appState", {}).get("viewBackgroundColor", "#ffffff"))
    vb = f"{x0 - p} {y0 - p} {x1 - x0 + 2 * p} {y1 - y0 + 2 * p}"
    body = "\n".join(render(e) for e in els)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" '
           f'width="{x1 - x0 + 2 * p:.0f}" height="{y1 - y0 + 2 * p:.0f}">\n'
           f'<rect x="{x0 - p}" y="{y0 - p}" width="{x1 - x0 + 2 * p}" height="{y1 - y0 + 2 * p}" fill="{bg}"/>\n'
           f'{body}\n</svg>\n')
    with open(args.dst, "w") as f:
        f.write(svg)


if __name__ == "__main__":
    main()
