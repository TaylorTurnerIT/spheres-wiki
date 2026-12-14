#!/usr/bin/env python3
"""Generate the README artwork in docs/assets/readme/.

All text is converted to outlined paths from the self-hosted Cinzel and
Crimson Text fonts, so the SVGs render identically on GitHub without web
fonts. Colors and geometry come from src/config/site.ts, DESIGN.md,
public/favicon.svg, and src/components/SVGSprite.astro.

Usage (after `bun install`, from the repository root):

    python3 -m venv /tmp/readme-venv && /tmp/readme-venv/bin/pip install fonttools brotli
    /tmp/readme-venv/bin/python docs/assets/readme/generate.py
"""

from __future__ import annotations

import math
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[3]
OUT = Path(__file__).resolve().parent
FONTS = ROOT / "node_modules/@fontsource"


def num(value: float) -> str:
    text = f"{value:.2f}".rstrip("0").rstrip(".")
    return "0" if text in ("-0", "") else text


# Glyph outlines used by the document being built. Each glyph is defined once
# in <defs> and placed with <use>, which keeps the files small.
GLYPHS: dict[str, str] = {}


class Face:
    """Outlines text with one font face. Kerning is not applied."""

    def __init__(self, path: Path, prefix: str):
        self.prefix = prefix
        self.font = TTFont(path)
        self.cmap = self.font.getBestCmap()
        self.glyphs = self.font.getGlyphSet()
        self.upm = self.font["head"].unitsPerEm
        self.hmtx = self.font["hmtx"]

    def _glyph(self, char: str) -> str:
        name = self.cmap.get(ord(char))
        if name is None:
            raise ValueError(f"glyph missing for {char!r}")
        return name

    def width(self, text: str, size: float, spacing: float = 0) -> float:
        scale = size / self.upm
        advance = sum(self.hmtx[self._glyph(c)][0] for c in text) * scale
        return advance + spacing * (len(text) - 1)

    def path(
        self,
        text: str,
        size: float,
        x: float,
        y: float,
        *,
        anchor: str = "start",
        spacing: float = 0,
        fill: str,
        opacity: float | None = None,
    ) -> str:
        width = self.width(text, size, spacing)
        if anchor == "middle":
            x -= width / 2
        elif anchor == "end":
            x -= width
        scale = size / self.upm
        cursor = x
        uses = []
        for char in text:
            name = self._glyph(char)
            if char != " ":
                gid = f"{self.prefix}-{name}"
                if gid not in GLYPHS:
                    pen = SVGPathPen(self.glyphs, ntos=num)
                    self.glyphs[name].draw(TransformPen(pen, (1, 0, 0, -1, 0, 0)))
                    GLYPHS[gid] = pen.getCommands()
                s = f"{scale:.5f}".rstrip("0")
                uses.append(f'<use href="#{gid}" transform="matrix({s} 0 0 {s} {num(cursor)} {num(y)})"/>')
            cursor += self.hmtx[name][0] * scale + spacing
        extra = f' fill-opacity="{opacity}"' if opacity is not None else ""
        return f'<g fill="{fill}"{extra}>{"".join(uses)}</g>'


CINZEL = Face(FONTS / "cinzel/files/cinzel-latin-700-normal.woff2", "cz")
CRIMSON = Face(FONTS / "crimson-text/files/crimson-text-latin-400-normal.woff2", "cr")
CRIMSON_ITALIC = Face(FONTS / "crimson-text/files/crimson-text-latin-400-italic.woff2", "ci")

SYSTEM_IDS = ("power", "might", "guile", "champions")

# Orb accents shared by favicon.svg and the SVGSprite system logos.
ORB = {
    "power": ("#a6e2ff", "#4cb8f7", "#1b6bb3"),
    "might": ("#ffd0a8", "#f0843f", "#9e3e0c"),
    "guile": ("#ebd0ff", "#b576ec", "#6632a6"),
    "champions": ("#b8f4ba", "#6cc870", "#29752e"),
}

THEMES = {
    "light": {
        "bg_center": "#f6f1e8",
        "bg_edge": "#e3ddd6",
        "card": "#f4efe6",
        "border": "#c0b9b0",
        "title": "#1c1c1c",
        "muted": "#6b5f58",
        "gold": "#9e8755",
        "gold_soft": "#c9b27a",
        "badge_text": "#ffffff",
        # src/config/site.ts SYSTEMS[*].color
        "accent": {
            "power": "#174B93",
            "might": "#8f2d00",
            "guile": "#5A2D96",
            "champions": "#165A1C",
        },
    },
    "dark": {
        "bg_center": "#2d211b",
        "bg_edge": "#140e0b",
        "card": "#241914",
        "border": "#53443d",
        "title": "#efe4ca",
        "muted": "#c1b3a9",
        "gold": "#c9b27a",
        "gold_soft": "#9e8755",
        "badge_text": "#1f1410",
        "accent": {s: ORB[s][1] for s in SYSTEM_IDS},
    },
}

STAR = (
    "M0,-29 C1.8,-6.5 6.5,-1.8 29,0 C6.5,1.8 1.8,6.5 0,29 "
    "C-1.8,6.5 -6.5,1.8 -29,0 C-6.5,-1.8 -1.8,-6.5 0,-29 Z"
)


def svg(width: int, height: int, title: str, body: str, view_box: str | None = None) -> str:
    box = view_box or f"0 0 {width} {height}"
    glyphs = "".join(f'<path id="{gid}" d="{d}"/>' for gid, d in sorted(GLYPHS.items()))
    GLYPHS.clear()
    glyph_defs = f"<defs>{glyphs}</defs>\n" if glyphs else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'viewBox="{box}" role="img" aria-labelledby="t">\n'
        f"<title id=\"t\">{title}</title>\n{glyph_defs}{body}\n</svg>\n"
    )


def orb_defs(prefix: str) -> str:
    parts = []
    for sid, (hi, mid, lo) in ORB.items():
        parts.append(
            f'<radialGradient id="{prefix}-orb-{sid}" cx="36%" cy="32%" r="68%">'
            f'<stop offset="0%" stop-color="{hi}"/><stop offset="45%" stop-color="{mid}"/>'
            f'<stop offset="100%" stop-color="{lo}"/></radialGradient>'
            f'<radialGradient id="{prefix}-halo-{sid}" cx="50%" cy="50%" r="50%">'
            f'<stop offset="0%" stop-color="{mid}" stop-opacity="0.72"/>'
            f'<stop offset="55%" stop-color="{mid}" stop-opacity="0.28"/>'
            f'<stop offset="100%" stop-color="{mid}" stop-opacity="0"/></radialGradient>'
        )
    parts.append(
        f'<radialGradient id="{prefix}-core" cx="36%" cy="32%" r="68%">'
        '<stop offset="0%" stop-color="#fff" stop-opacity="0.72"/>'
        '<stop offset="48%" stop-color="#fff" stop-opacity="0.16"/>'
        '<stop offset="100%" stop-color="#fff" stop-opacity="0"/></radialGradient>'
    )
    return "".join(parts)


def orb(prefix: str, sid: str, cx: float, cy: float, r: float) -> str:
    return (
        f'<circle cx="{num(cx)}" cy="{num(cy)}" r="{num(r * 1.6)}" fill="url(#{prefix}-halo-{sid})"/>'
        f'<circle cx="{num(cx)}" cy="{num(cy)}" r="{num(r)}" fill="url(#{prefix}-orb-{sid})"/>'
        f'<circle cx="{num(cx)}" cy="{num(cy)}" r="{num(r)}" fill="url(#{prefix}-core)"/>'
        f'<ellipse cx="{num(cx - r * 0.29)}" cy="{num(cy - r * 0.32)}" rx="{num(r * 0.32)}" '
        f'ry="{num(r * 0.26)}" fill="#fff" opacity="0.9"/>'
    )


def crest(prefix: str, cx: float, cy: float, scale: float) -> str:
    """The favicon crest: four system quadrants, orbs, gilt rim, star."""
    quads = {
        "power": ("34%", "34%", "#286ec8", "#174b93", "#0d2c5a", 10, 10),
        "might": ("66%", "34%", "#bc5016", "#8f2d00", "#581a00", 64, 10),
        "guile": ("34%", "66%", "#7c47be", "#5a2d96", "#35185c", 10, 64),
        "champions": ("66%", "66%", "#2c8434", "#165a1c", "#0b3610", 64, 64),
    }
    defs = [orb_defs(prefix)]
    rects = []
    for sid, (gx, gy, a, b, c, x, y) in quads.items():
        defs.append(
            f'<radialGradient id="{prefix}-q-{sid}" cx="{gx}" cy="{gy}" r="72%">'
            f'<stop offset="0%" stop-color="{a}"/><stop offset="55%" stop-color="{b}"/>'
            f'<stop offset="100%" stop-color="{c}"/></radialGradient>'
        )
        rects.append(f'<rect x="{x}" y="{y}" width="54" height="54" fill="url(#{prefix}-q-{sid})"/>')
    defs.append(
        f'<clipPath id="{prefix}-clip"><circle cx="64" cy="64" r="54"/></clipPath>'
        f'<linearGradient id="{prefix}-rim" x1="16%" y1="12%" x2="84%" y2="88%">'
        '<stop offset="0%" stop-color="#e8d8ab"/><stop offset="35%" stop-color="#9e8755"/>'
        '<stop offset="65%" stop-color="#f2e4bc"/><stop offset="100%" stop-color="#6e5c38"/>'
        "</linearGradient>"
        f'<radialGradient id="{prefix}-gloss" cx="36%" cy="30%" r="66%">'
        '<stop offset="0%" stop-color="#fff" stop-opacity="0.24"/>'
        '<stop offset="52%" stop-color="#fff" stop-opacity="0.04"/>'
        '<stop offset="100%" stop-color="#000" stop-opacity="0.22"/></radialGradient>'
    )
    lines = "".join(
        f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{col}" stroke-opacity="{op}" stroke-width="{w}"/>'
        for col, op, w in (("#0d0a08", 0.45, 3.6), ("#e6cf98", 0.58, 1.8))
        for x1, y1, x2, y2 in ((64, 10, 64, 118), (10, 64, 118, 64))
    )
    orbs = "".join(
        orb(prefix, sid, x, y, 10.5)
        for sid, x, y in (("power", 40, 40), ("might", 88, 40), ("guile", 40, 88), ("champions", 88, 88))
    )
    tx, ty = cx - 64 * scale, cy - 64 * scale
    body = (
        f'<g transform="translate({num(tx)} {num(ty)}) scale({scale})" filter="url(#{prefix}-shadow)">'
        f'<g clip-path="url(#{prefix}-clip)">{"".join(rects)}{lines}{orbs}'
        f'<circle cx="64" cy="64" r="54" fill="url(#{prefix}-gloss)"/></g>'
        f'<circle cx="64" cy="64" r="55" fill="none" stroke="url(#{prefix}-rim)" stroke-width="4"/>'
        '<circle cx="64" cy="64" r="52.6" fill="none" stroke="#fff6df" stroke-opacity="0.22" stroke-width="0.9"/>'
        f'<g transform="translate(64 64)"><path d="{STAR}" fill="#efe4ca" stroke="#241910" '
        'stroke-width="1.8" stroke-linejoin="round"/><path d="M0,-5.5 L5.5,0 L0,5.5 L-5.5,0 Z" fill="#fffaf0"/></g>'
        "</g>"
    )
    defs.append(
        f'<filter id="{prefix}-shadow" x="-30%" y="-30%" width="160%" height="160%">'
        '<feDropShadow dx="0" dy="6" stdDeviation="7" flood-color="#000" flood-opacity="0.35"/></filter>'
    )
    return "".join(defs), body


def star(cx: float, cy: float, scale: float, fill: str, opacity: float = 1) -> str:
    return (
        f'<path transform="translate({num(cx)} {num(cy)}) scale({scale})" d="{STAR}" '
        f'fill="{fill}" fill-opacity="{opacity}"/>'
    )


def hero(theme: str) -> str:
    t = THEMES[theme]
    w, h = 1280, 416
    cx, cy = 640, 136
    crest_defs, crest_body = crest("c", cx, cy, 1.3)

    rays = "".join(
        f'<line x1="{num(cx + 96 * math.cos(a))}" y1="{num(cy + 96 * math.sin(a))}" '
        f'x2="{num(cx + 720 * math.cos(a))}" y2="{num(cy + 720 * math.sin(a))}"/>'
        for a in (i * math.pi / 18 for i in range(36))
    )

    title = CINZEL.path("SPHERES WIKI", 78, cx, 326, anchor="middle", spacing=9, fill=t["title"])
    flourish = (
        f'<g stroke="{t["gold"]}" stroke-width="1.2" stroke-linecap="round">'
        f'<line x1="{cx - 210}" y1="352" x2="{cx - 22}" y2="352" stroke-opacity="0.75"/>'
        f'<line x1="{cx + 22}" y1="352" x2="{cx + 210}" y2="352" stroke-opacity="0.75"/></g>'
        + star(cx, 352, 0.34, t["gold"])
        + f'<circle cx="{cx - 214}" cy="352" r="2.2" fill="{t["gold"]}"/>'
        + f'<circle cx="{cx + 214}" cy="352" r="2.2" fill="{t["gold"]}"/>'
    )

    corners = "".join(
        star(px, py, 0.3, t["gold"], 0.85) for px, py in ((34, 34), (w - 34, 34), (34, h - 34), (w - 34, h - 34))
    )

    defs = (
        "<defs>"
        f'<radialGradient id="bg" cx="50%" cy="30%" r="75%"><stop offset="0%" stop-color="{t["bg_center"]}"/>'
        f'<stop offset="100%" stop-color="{t["bg_edge"]}"/></radialGradient>'
        f'<radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="{t["gold_soft"]}" '
        f'stop-opacity="0.45"/><stop offset="100%" stop-color="{t["gold_soft"]}" stop-opacity="0"/></radialGradient>'
        f'<linearGradient id="frame" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#e8d8ab"/>'
        '<stop offset="35%" stop-color="#9e8755"/><stop offset="65%" stop-color="#f2e4bc"/>'
        '<stop offset="100%" stop-color="#6e5c38"/></linearGradient>'
        f'<clipPath id="inner"><rect x="10" y="10" width="{w - 20}" height="{h - 20}" rx="14"/></clipPath>'
        f"{crest_defs}</defs>"
    )
    body = (
        f"{defs}"
        f'<rect x="1" y="1" width="{w - 2}" height="{h - 2}" rx="20" fill="url(#bg)"/>'
        f'<g clip-path="url(#inner)"><g stroke="{t["gold"]}" stroke-opacity="0.11" stroke-width="1">{rays}</g>'
        f'<ellipse cx="{cx}" cy="{cy}" rx="230" ry="150" fill="url(#glow)"/></g>'
        f'<circle cx="{cx}" cy="{cy}" r="94" fill="none" stroke="{t["gold"]}" stroke-opacity="0.35" '
        'stroke-width="1" stroke-dasharray="2 6"/>'
        f'<circle cx="{cx}" cy="{cy}" r="116" fill="none" stroke="{t["gold"]}" stroke-opacity="0.18" stroke-width="1"/>'
        f"{crest_body}{title}{flourish}"
        f'<rect x="1" y="1" width="{w - 2}" height="{h - 2}" rx="20" fill="none" stroke="url(#frame)" stroke-width="2"/>'
        f'<rect x="10" y="10" width="{w - 20}" height="{h - 20}" rx="14" fill="none" stroke="{t["gold"]}" '
        'stroke-opacity="0.4" stroke-width="0.8"/>'
        f"{corners}"
    )
    return svg(w, h, "Spheres Wiki", body)


def divider() -> str:
    w, h, cx, cy = 1280, 28, 640, 14
    gold = "#a89060"
    body = (
        '<defs><linearGradient id="l" x1="0" x2="1"><stop offset="0%" stop-color="#a89060" stop-opacity="0"/>'
        '<stop offset="100%" stop-color="#a89060" stop-opacity="0.9"/></linearGradient>'
        '<linearGradient id="r" x1="0" x2="1"><stop offset="0%" stop-color="#a89060" stop-opacity="0.9"/>'
        f'<stop offset="100%" stop-color="#a89060" stop-opacity="0"/></linearGradient>{orb_defs("d")}</defs>'
        f'<rect x="120" y="{cy - 0.6}" width="{cx - 72 - 120}" height="1.2" fill="url(#l)"/>'
        f'<rect x="{cx + 72}" y="{cy - 0.6}" width="{w - 120 - cx - 72}" height="1.2" fill="url(#r)"/>'
        + star(cx, cy, 0.38, gold)
        + "".join(
            orb("d", sid, cx + dx, cy, 4.6)
            for sid, dx in (("power", -52), ("might", -30), ("guile", 30), ("champions", 52))
        )
    )
    return svg(w, h, "Section divider", body)


MEDALLION_DEFS = """<defs>
<radialGradient id="bg-power" cx="42%" cy="38%" r="65%"><stop offset="0%" stop-color="#226cc9"/><stop offset="65%" stop-color="#1b5fb6"/><stop offset="100%" stop-color="#143d73"/></radialGradient>
<radialGradient id="bg-might" cx="42%" cy="38%" r="65%"><stop offset="0%" stop-color="#b55820"/><stop offset="65%" stop-color="#9a4a1a"/><stop offset="100%" stop-color="#6b2e0b"/></radialGradient>
<radialGradient id="bg-guile" cx="42%" cy="38%" r="65%"><stop offset="0%" stop-color="#704296"/><stop offset="65%" stop-color="#583379"/><stop offset="100%" stop-color="#3a1c55"/></radialGradient>
<radialGradient id="bg-champions" cx="42%" cy="38%" r="65%"><stop offset="0%" stop-color="#549655"/><stop offset="65%" stop-color="#447d45"/><stop offset="100%" stop-color="#284c2a"/></radialGradient>
<linearGradient id="ring-depth" gradientUnits="userSpaceOnUse" x1="0" y1="-14.4" x2="0" y2="14.4"><stop offset="0%" stop-color="#2f7fd8"/><stop offset="50%" stop-color="#5fb8fa"/><stop offset="100%" stop-color="#9fe0ff"/></linearGradient>
<linearGradient id="ring-sheen" gradientUnits="userSpaceOnUse" x1="-38.3" y1="0" x2="38.3" y2="0"><stop offset="0%" stop-color="#fff" stop-opacity="0"/><stop offset="30%" stop-color="#fff" stop-opacity="0.55"/><stop offset="55%" stop-color="#fff" stop-opacity="0"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/></linearGradient>
<clipPath id="ring-front"><rect x="-42.3" y="0" width="84.6" height="18.4"/></clipPath>
<radialGradient id="star-fill" cx="42%" cy="38%" r="65%"><stop offset="0%" stop-color="#86d889"/><stop offset="55%" stop-color="#5aa95e"/><stop offset="100%" stop-color="#3e8244"/></radialGradient>
<radialGradient id="sph-halo" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#fff" stop-opacity="0.34"/><stop offset="55%" stop-color="#fff" stop-opacity="0.12"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="sph-core" cx="36%" cy="32%" r="68%"><stop offset="0%" stop-color="#fff" stop-opacity="0.95"/><stop offset="42%" stop-color="#fff" stop-opacity="0.38"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/></radialGradient>
<radialGradient id="orb-gloss" cx="36%" cy="32%" r="68%"><stop offset="0%" stop-color="#000" stop-opacity="0"/><stop offset="62%" stop-color="#000" stop-opacity="0.06"/><stop offset="100%" stop-color="#000" stop-opacity="0.36"/></radialGradient>
<g id="halo"><circle r="1" fill="currentColor" opacity="0.06"/><circle r="0.88" fill="currentColor" opacity="0.08"/><circle r="0.76" fill="currentColor" opacity="0.10"/><circle r="0.64" fill="currentColor" opacity="0.13"/><circle r="0.52" fill="currentColor" opacity="0.15"/><circle r="1" fill="url(#sph-halo)"/></g>
<g id="sphere"><circle r="1.22" fill="currentColor" opacity="0.34"/><circle r="1" fill="currentColor"/><circle r="1" fill="url(#orb-gloss)"/><circle r="1" fill="url(#sph-core)"/><ellipse cx="-0.28" cy="-0.32" rx="0.32" ry="0.26" fill="#fff" opacity="0.88"/></g>
</defs>"""

MIGHT_BLADE = (
    '<path d="M3.8,-33.58 Q2.2,12 2.58,34.82 L3.48,36.42 C2.98,38.62 -3.78,39.72 -5.78,39.02 '
    'C-5.98,37.22 -3.78,36.42 -2.58,34.82 Q-2.2,12 -3.8,-33.58 Z" fill="#f2a571" stroke="#fcd3ad" '
    'stroke-width="0.7" stroke-linejoin="round"/>'
    '<path d="M8.4,-38.36 L7.15,-39.68 L-2.5,-39.68 L-13.04,-41.18 Q-15.54,-32.72 -11.26,-24.08 '
    'Q-7.32,-28.78 -2.32,-28.59 L8.4,-28.59 Z" fill="#e36b22"/>'
    '<path d="M8.4,-38.36 L7.15,-39.68 L2.86,-39.68 L2.86,-28.59 L8.4,-28.59 Z" fill="#c9561a"/>'
    '<path d="M-13.04,-41.18 Q-15.54,-32.72 -11.26,-24.08 L-10.18,-25.96 Q-13.4,-32.91 -11.08,-40.05 Z" '
    'fill="#f6965a"/>'
    '<path d="M8.4,-38.36 L7.15,-39.68 L-2.5,-39.68 L-13.04,-41.18 Q-15.54,-32.72 -11.26,-24.08 '
    'Q-7.32,-28.78 -2.32,-28.59 L8.4,-28.59 Z" fill="none" stroke="#fcd3ad" stroke-width="1.1" '
    'stroke-linejoin="round"/>'
)

POWER_RING = (
    '<ellipse rx="38.3" ry="14.4" fill="none" stroke="url(#ring-depth)" stroke-width="2.8"/>'
    '<ellipse rx="38.3" ry="14.4" fill="none" stroke="url(#ring-sheen)" stroke-width="2.8"/>'
)

# Ported from the si-system-* symbols in src/components/SVGSprite.astro.
MEDALLIONS = {
    "power": (
        '<circle r="55" fill="#194d84"/><circle r="48.6" fill="url(#bg-power)"/>'
        '<circle r="49.7" fill="none" stroke="#86c8f8" stroke-width="3.6"/>'
        '<circle cx="1" cy="1.5" r="31" fill="#1d62bf" opacity="0.55"/>'
        f'<g transform="translate(0.4 0.32) rotate(-35)">{POWER_RING}</g>'
        '<use href="#halo" color="#4cb8f7" transform="scale(20.4)"/>'
        '<use href="#sphere" color="#4cb8f7" transform="scale(12.69)"/>'
        f'<g transform="translate(0.4 0.32) rotate(-35)" clip-path="url(#ring-front)">{POWER_RING}</g>'
    ),
    "might": (
        '<circle r="55" fill="#863c0e"/><circle r="48.6" fill="url(#bg-might)"/>'
        '<circle r="49.7" fill="none" stroke="#f9bd92" stroke-width="3.6"/>'
        f'<g transform="translate(0 3.5) rotate(-40)">{MIGHT_BLADE}</g>'
        f'<g transform="translate(0 3.5) scale(-1 1) rotate(-40)">{MIGHT_BLADE}</g>'
        '<use href="#halo" color="#f0843f" transform="scale(14.2)"/>'
        '<use href="#sphere" color="#f0843f" transform="scale(8.84)"/>'
    ),
    "guile": (
        '<circle r="55" fill="#47256a"/><circle r="48.6" fill="url(#bg-guile)"/>'
        '<circle r="49.7" fill="none" stroke="#d6afee" stroke-width="3.6"/>'
        '<g stroke="#b991de" stroke-width="0.6" opacity="0.38">'
        '<line x1="0" y1="-37" x2="0" y2="-46.8"/><line x1="0" y1="35" x2="0" y2="46.8"/>'
        '<line x1="41" y1="0" x2="46.8" y2="0"/><line x1="-41" y1="0" x2="-46.8" y2="0"/>'
        '<line x1="-16.97" y1="-16.97" x2="-33.09" y2="-33.09"/><line x1="16.97" y1="-16.97" x2="33.09" y2="-33.09"/>'
        '<line x1="16.97" y1="16.97" x2="33.09" y2="33.09"/><line x1="-16.97" y1="16.97" x2="-33.09" y2="33.09"/></g>'
        '<path d="M0,-37 Q10,-10 41,0 Q10,10 0,35 Q-10,10 -41,0 Q-10,-10 0,-37 Z" fill="#8a4dcc"/>'
        '<path d="M0,-37 L0,35 Q-10,10 -41,0 Q-10,-10 0,-37 Z" fill="#9d61dd"/>'
        '<path d="M0,-37 Q10,-10 41,0 Q10,10 0,35 Q-10,10 -41,0 Q-10,-10 0,-37 Z" fill="none" '
        'stroke="#efdcff" stroke-width="1.6"/>'
        '<path d="M-30,0 C-24,-12.5 -13.5,-19 0,-19 C13.5,-19 24,-12.5 30,0 C24,12.5 13.5,19 0,19 '
        'C-13.5,19 -24,12.5 -30,0 Z" fill="#4a2a6b" stroke="#f6e8ff" stroke-width="2.1"/>'
        '<use href="#halo" color="#b576ec" transform="scale(12.4)"/>'
        '<use href="#sphere" color="#b576ec" transform="scale(7.72)"/>'
    ),
    "champions": (
        '<circle r="55" fill="#335f34"/><circle r="48.6" fill="url(#bg-champions)"/>'
        '<circle r="49.7" fill="none" stroke="#b0f0ae" stroke-width="3.6"/>'
        '<circle r="31" fill="#4f9452" opacity="0.38"/>'
        '<polygon points="0,-42.5 10.4,-14.4 40.3,-13.3 16.7,5.2 24.8,34.0 0,17.2 -24.8,34.0 -16.7,5.2 '
        '-40.3,-13.3 -10.4,-14.4" fill="url(#star-fill)" stroke="#cdf8c8" stroke-width="2.1" '
        'stroke-miterlimit="10"/>'
        '<use href="#halo" color="#6cc870" transform="scale(13.5)"/>'
        '<circle r="13.5" fill="none" stroke="#cdf8c8" stroke-width="1" opacity="0.55"/>'
        '<use href="#sphere" color="#6cc870" transform="scale(8.4)"/>'
    ),
}

SYSTEM_TITLES = {
    "power": "Spheres of Power",
    "might": "Spheres of Might",
    "guile": "Spheres of Guile",
    "champions": "Champions of the Spheres",
}


SYSTEM_CARDS = {
    "power": (
        "Power",
        "MAGIC SPHERES",
        (
            "Build custom spellcasters",
            "from magical spheres —",
            "talents over spell slots.",
        ),
    ),
    "might": (
        "Might",
        "COMBAT SPHERES",
        (
            "Craft fighters, archers, and",
            "commanders with talents,",
            "not rigid feat trees.",
        ),
    ),
    "guile": (
        "Guile",
        "SKILL SPHERES",
        (
            "Run organizations, craft",
            "masterworks, and infiltrate",
            "networks with real weight.",
        ),
    ),
    "champions": (
        "Champions",
        "MULTI-SYSTEM",
        (
            "Blend magic and martial",
            "training to fight and cast",
            "in equal measure.",
        ),
    ),
}


def system_card(sid: str, theme: str) -> str:
    t = THEMES[theme]
    name, eyebrow, lines = SYSTEM_CARDS[sid]
    accent = t["accent"][sid]
    orb_mid = ORB[sid][1]
    w, h = 304, 348
    pad_x, top, cw, ch = 6, 2, 292, 344
    cx = w / 2

    # Keep all description lines safely inside the card with generous side margins.
    for line in lines:
        if CRIMSON.width(line, 20.5) > cw - 34:
            raise ValueError(f"system_card({sid}) line too wide: {line!r}")

    glow_op = "0.22" if theme == "dark" else "0.14"
    defs = (
        "<defs>"
        f'<linearGradient id="cbg" x1="0" y1="0" x2="0" y2="1">'
        f'<stop offset="0%" stop-color="{t["bg_center"]}"/>'
        f'<stop offset="100%" stop-color="{t["card"]}"/></linearGradient>'
        f'<radialGradient id="sglow" cx="50%" cy="28%" r="48%">'
        f'<stop offset="0%" stop-color="{orb_mid}" stop-opacity="{glow_op}"/>'
        f'<stop offset="100%" stop-color="{orb_mid}" stop-opacity="0"/></radialGradient>'
        f'<clipPath id="cclip"><rect x="{pad_x}" y="{top}" width="{cw}" height="{ch}" rx="16"/></clipPath>'
        f'<filter id="mshadow" x="-30%" y="-30%" width="160%" height="160%">'
        '<feDropShadow dx="0" dy="5" stdDeviation="6" flood-color="#000" flood-opacity="0.32"/></filter>'
        f"{MEDALLION_DEFS.removeprefix('<defs>').removesuffix('</defs>')}"
        "</defs>"
    )

    title = CINZEL.path(name.upper(), 25, cx, 180, anchor="middle", spacing=2.2, fill=t["title"])
    sub = CINZEL.path(eyebrow, 13, cx, 205, anchor="middle", spacing=2.4, fill=accent)
    rule = (
        f'<line x1="{num(cx - 46)}" y1="224" x2="{num(cx - 8)}" y2="224" '
        f'stroke="{t["gold"]}" stroke-opacity="0.55" stroke-width="1"/>'
        f'<line x1="{num(cx + 8)}" y1="224" x2="{num(cx + 46)}" y2="224" '
        f'stroke="{t["gold"]}" stroke-opacity="0.55" stroke-width="1"/>'
        f'<path transform="translate({num(cx)} 224)" d="M0,-3.5 L3.5,0 L0,3.5 L-3.5,0 Z" fill="{accent}"/>'
    )
    desc = "".join(
        CRIMSON.path(line, 20.5, cx, 257 + i * 27, anchor="middle", fill=t["title"], opacity=0.88)
        for i, line in enumerate(lines)
    )

    body = (
        f"{defs}"
        f'<g clip-path="url(#cclip)">'
        f'<rect x="{pad_x}" y="{top}" width="{cw}" height="{ch}" fill="url(#cbg)"/>'
        f'<rect x="{pad_x}" y="{top}" width="{cw}" height="{ch}" fill="url(#sglow)"/>'
        f'<rect x="{pad_x}" y="{top}" width="{cw}" height="5" fill="{accent}"/>'
        "</g>"
        f'<g transform="translate({num(cx)} 88) scale(0.92)" filter="url(#mshadow)">{MEDALLIONS[sid]}</g>'
        f"{title}{sub}{rule}{desc}"
        f'<rect x="{pad_x + 0.5}" y="{top + 0.5}" width="{cw - 1}" height="{ch - 1}" rx="16" '
        f'fill="none" stroke="{t["border"]}" stroke-width="1.2"/>'
    )
    return svg(w, h, f"{SYSTEM_TITLES[sid]} — {eyebrow.title()}", body)


PIPELINE = (
    ("power", "Test", "bun run test", ("Vitest unit suite", "Content audit tests", "Book metadata tests")),
    ("might", "Static", "bun run check:static", ("Biome lint & format", "Idiom guard", "Fallow audit", "Astro type check")),
    ("guile", "Content", "bun run check:content", ("Schema & tag validation", "Cross-sphere links", "Identity collisions", "Base-ability markers")),
    ("champions", "Site", "bun run build:site", ("Astro static build", "Pagefind search index", "Route, link & TOC audits", "Performance budgets")),
)


def pipeline(theme: str) -> str:
    t = THEMES[theme]
    w, h = 1280, 262
    card_w, card_h, gap, top = 272, 222, 44, 20
    left = (w - (4 * card_w + 3 * gap)) / 2
    parts = []
    for i, (sid, title, command, items) in enumerate(PIPELINE):
        x = left + i * (card_w + gap)
        accent = t["accent"][sid]
        parts.append(
            f'<rect x="{num(x)}" y="{top}" width="{card_w}" height="{card_h}" rx="12" fill="{t["card"]}" '
            f'stroke="{t["border"]}" stroke-width="1"/>'
            f'<clipPath id="card{i}"><rect x="{num(x)}" y="{top}" width="{card_w}" height="{card_h}" rx="12"/></clipPath>'
            f'<rect x="{num(x)}" y="{top}" width="{card_w}" height="5" fill="{accent}" clip-path="url(#card{i})"/>'
            f'<circle cx="{num(x + 34)}" cy="{top + 46}" r="17" fill="{accent}"/>'
            + CINZEL.path(str(i + 1), 18, x + 34, top + 52.5, anchor="middle", fill=t["badge_text"])
            + CINZEL.path(title.upper(), 19, x + 62, top + 46, spacing=2, fill=t["title"])
            + CRIMSON_ITALIC.path(command, 15.5, x + 62, top + 66, fill=t["muted"])
            + f'<line x1="{num(x + 20)}" y1="{top + 84}" x2="{num(x + card_w - 20)}" y2="{top + 84}" '
            f'stroke="{t["border"]}" stroke-width="1"/>'
        )
        for j, item in enumerate(items):
            iy = top + 114 + j * 27
            parts.append(
                f'<path transform="translate({num(x + 30)} {iy - 5.5})" d="M0,-4.5 L4.5,0 L0,4.5 L-4.5,0 Z" '
                f'fill="{accent}"/>'
                + CRIMSON.path(item, 18, x + 44, iy, fill=t["title"], opacity=0.88)
            )
        if i < 3:
            ax = x + card_w + gap / 2
            ay = top + card_h / 2
            parts.append(
                f'<path d="M{num(ax - 6)},{num(ay - 10)} L{num(ax + 5)},{num(ay)} L{num(ax - 6)},{num(ay + 10)}" '
                f'fill="none" stroke="{t["gold"]}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'
            )
    return svg(w, h, "Build pipeline: test, static checks, content validation, site build and audits", "".join(parts))


def main() -> None:
    files = {
        "hero-light.svg": hero("light"),
        "hero-dark.svg": hero("dark"),
        "pipeline-light.svg": pipeline("light"),
        "pipeline-dark.svg": pipeline("dark"),
        "divider.svg": divider(),
    }
    for sid in SYSTEM_IDS:
        files[f"system-{sid}-light.svg"] = system_card(sid, "light")
        files[f"system-{sid}-dark.svg"] = system_card(sid, "dark")
    for name, content in files.items():
        (OUT / name).write_text(content, encoding="utf-8")
        print(f"wrote {name} ({len(content.encode()) / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
