"""
Ionx document -> PDF engine.

Public API (unchanged):
    build_document_html(title, content, generated_at=None) -> str
    build_document_pdf(title, content)                      -> bytes
"""
from __future__ import annotations

import base64
import html
import io
import json
import logging
import math
import re
import textwrap
import threading
from datetime import datetime, timezone
from functools import lru_cache
from typing import Any, Dict, List, Optional, Tuple

import markdown
import weasyprint
from pygments.formatters import HtmlFormatter

try:  # optional but strongly recommended: pip install matplotlib
    import matplotlib
    from matplotlib.backends.backend_svg import FigureCanvasSVG
    from matplotlib.figure import Figure
    from matplotlib.font_manager import FontProperties
    from matplotlib.mathtext import MathTextParser
    from matplotlib.patches import Ellipse, FancyBboxPatch, PathPatch, Polygon
    from matplotlib.path import Path as MplPath

    _HAS_MPL = True
except Exception:  # pragma: no cover
    _HAS_MPL = False

log = logging.getLogger(__name__)

__all__ = ["build_document_html", "build_document_pdf"]

# --------------------------------------------------------------------------- #
# Configuration
# --------------------------------------------------------------------------- #

PAGE_SIZE = "letter"  # change to "A4" if you prefer
_PAGE_DIMS_IN = {"letter": (8.5, 11.0), "A4": (8.27, 11.69)}
_MARGIN_X_IN = 20 / 25.4
_MARGIN_Y_IN = 24 / 25.4
_TEXT_W_IN = _PAGE_DIMS_IN[PAGE_SIZE][0] - 2 * _MARGIN_X_IN
_TEXT_H_IN = _PAGE_DIMS_IN[PAGE_SIZE][1] - 2 * _MARGIN_Y_IN - 0.4

INK = "#1E293B"
HEAD = "#0F172A"
MUTED = "#64748B"
GRID = "#E2E8F0"
AXIS = "#CBD5E1"
PALETTE = ["#0D7A73", "#F59E0B", "#2563EB", "#DB5275", "#7C3AED", "#0EA5E9", "#84CC16", "#64748B"]

_MPL_LOCK = threading.RLock()
_RC_MATH = {"svg.fonttype": "path", "mathtext.fontset": "stix", "font.family": "STIXGeneral"}
_RC_CHART = {"svg.fonttype": "path", "mathtext.fontset": "stix", "font.family": "DejaVu Sans"}

_PYGMENTS_CSS = HtmlFormatter(style="friendly", nobackground=True).get_style_defs(".codehilite")

_UNFENCED_CHART_PATTERN = re.compile(
    r"(?:^|\n)(?:%%\{[^\n\r]*\}%%\s*\n)?((?:pie|bar|xychart-beta|xychart)\b[^\n]*\n(?:[ \t]*(?:title|xAxis|yAxis|x-axis|y-axis|series|line|bar|[\"'\w][^:\n]*:[ \t]*[0-9])[^\n]*\n*)+)",
    re.IGNORECASE,
)

_CHART_LANGS = {"chart", "chartjs", "chart.js", "json-chart", "ionx-chart"}
_MATH_LANGS = {"math", "katex", "latex", "tex", "tex-math"}


# --------------------------------------------------------------------------- #
# Stash: protect generated HTML / code from the Markdown engine
# --------------------------------------------------------------------------- #

class _Stash:
    def __init__(self, prefix: str):
        self.prefix = prefix
        self.items: List[str] = []
        self.blocks: set = set()
        self._re = re.compile(rf"ZZ{prefix}(\d+)ZZ")

    def add(self, value: str, block: bool = False) -> str:
        self.items.append(value)
        idx = len(self.items) - 1
        if block:
            self.blocks.add(idx)
        return f"ZZ{self.prefix}{idx}ZZ"

    def restore(self, text: str) -> str:
        for _ in range(4):
            new = self._re.sub(lambda m: self.items[int(m.group(1))], text)
            if new == text:
                break
            text = new
        return text

    def unwrap_paragraphs(self, text: str) -> str:
        def repl(m: re.Match) -> str:
            return m.group(1) if int(m.group(2)) in self.blocks else m.group(0)

        return re.sub(rf"<p>\s*(ZZ{self.prefix}(\d+)ZZ)\s*</p>", repl, text)


# --------------------------------------------------------------------------- #
# Generic helpers
# --------------------------------------------------------------------------- #

def _fmt(v: Any) -> str:
    try:
        v = float(v)
    except (TypeError, ValueError):
        return str(v)
    if not math.isfinite(v):
        return ""
    if v == int(v):
        return f"{int(v):,}" if abs(v) >= 10000 else str(int(v))
    return f"{v:,.2f}".rstrip("0").rstrip(".")


def _t(s: Any) -> str:
    """Escape text for matplotlib so '$' is not treated as math."""
    return str(s).replace("$", r"\$")


def _svg_dims_in(svg: bytes) -> Tuple[float, float]:
    m = re.search(rb'<svg\b[^>]*?\swidth="([\d.]+)(?:pt|px)?"[^>]*?\sheight="([\d.]+)(?:pt|px)?"', svg[:3000], re.S)
    if not m:
        return 6.5, 3.5
    return float(m.group(1)) / 72.0, float(m.group(2)) / 72.0


def _data_uri(svg: bytes) -> str:
    return "data:image/svg+xml;base64," + base64.b64encode(svg).decode("ascii")


def _img_block(svg: bytes, alt: str, upscale: bool, max_h: Optional[float] = None) -> str:
    w, h = _svg_dims_in(svg)
    scale = min(_TEXT_W_IN / w, (max_h or _TEXT_H_IN) / h)
    if not upscale:
        scale = min(scale, 1.0)
    pct = max(5.0, min(100.0, w * scale / _TEXT_W_IN * 100))
    return (
        '<span class="document-chart"><img alt="%s" src="%s" style="width:%.1f%%"/></span>'
        % (html.escape(alt, quote=True), _data_uri(svg), pct)
    )


def _fig_bytes(fig: Any, tight: bool = False) -> bytes:
    buf = io.BytesIO()
    kwargs: Dict[str, Any] = {"format": "svg", "transparent": True, "metadata": {"Date": None}}
    if tight:
        kwargs.update(bbox_inches="tight", pad_inches=0.06)
    fig.savefig(buf, **kwargs)
    return buf.getvalue()


# --------------------------------------------------------------------------- #
# MATH
# --------------------------------------------------------------------------- #

_TEX_MAP = {
    "dfrac": r"\frac", "tfrac": r"\frac", "cfrac": r"\frac",
    "le": r"\leq", "ge": r"\geq", "ne": r"\neq", "to": r"\rightarrow", "gets": r"\leftarrow",
    "implies": r"\Rightarrow", "iff": r"\Leftrightarrow", "impliedby": r"\Leftarrow",
    "land": r"\wedge", "lor": r"\vee", "lnot": r"\neg",
    "mid": "|", "lvert": "|", "rvert": "|", "lVert": r"\|", "rVert": r"\|",
    "displaystyle": "", "textstyle": "", "scriptstyle": "", "limits": "", "nolimits": "",
    "boldsymbol": r"\mathbf", "bm": r"\mathbf", "textit": r"\mathit", "textbf": r"\mathbf",
    "dots": r"\ldots", "dotsc": r"\ldots", "dotsb": r"\cdots", "dotsm": r"\cdots",
    "quad": r"\ \ ", "qquad": r"\ \ \ \ ", "degree": r"^{\circ}", "hline": "",
    "argmax": r"\mathrm{argmax}", "argmin": r"\mathrm{argmin}", "sgn": r"\mathrm{sgn}",
    "Pr": r"\mathrm{Pr}", "E": r"\mathbb{E}",
}
_TEX_MAP_RE = re.compile(r"\\(" + "|".join(sorted(_TEX_MAP, key=len, reverse=True)) + r")(?![A-Za-z])")
_TEXT_CMD_RE = re.compile(r"\\(?:text|textrm|mbox|operatorname)\s*\{([^{}]*)\}")
_OVER_RE = re.compile(r"\{([^{}]*?)\\over\s*([^{}]*?)\}")


def _prep_tex(tex: str) -> str:
    s = tex.replace("\r", " ").replace("\n", " ").strip()
    s = re.sub(r"\\(?:label|nonumber|notag)\s*(\{[^}]*\})?", "", s)
    s = _TEXT_CMD_RE.sub(lambda m: r"\mathrm{" + m.group(1).replace(" ", r"\ ") + "}", s)
    s = _OVER_RE.sub(r"\\frac{\1}{\2}", s)
    s = re.sub(r"\\[;:]", r"\\ ", s)
    s = s.replace(r"\!", "")
    s = _TEX_MAP_RE.sub(lambda m: _TEX_MAP[m.group(1)], s)
    return s.strip()


@lru_cache(maxsize=4096)
def _mt_size(prepped: str, fs: float) -> Tuple[float, float, float]:
    """(width, height, depth) in pt of a mathtext expression. Caller holds rc ctx."""
    parsed = MathTextParser("path").parse(f"${prepped}$", dpi=72, prop=FontProperties(size=fs))
    return float(parsed[0]), float(parsed[1]), float(parsed[2])


_ENV_RE = re.compile(r"^\s*\\begin\{([A-Za-z]+\*?)\}(.*)\\end\{\1\}\s*$", re.S)
_ROW_SPLIT = re.compile(r"\\\\(?:\s*\[[^\]]*\])?")
_MATRIX_ENVS = {
    "matrix": (None, None), "pmatrix": ("(", ")"), "bmatrix": ("[", "]"), "Bmatrix": ("{", "}"),
    "vmatrix": ("|", "|"), "Vmatrix": ("||", "||"), "smallmatrix": (None, None),
    "array": (None, None), "subarray": (None, None),
}
_ALIGN_ENVS = {
    "aligned", "align", "align*", "split", "eqnarray", "eqnarray*", "alignat", "alignat*",
    "flalign", "flalign*", "alignedat",
}
_CENTER_ENVS = {"gather", "gather*", "gathered", "multline", "multline*"}


def _split_rows(body: str) -> List[List[str]]:
    rows = [r.strip() for r in _ROW_SPLIT.split(body)]
    while rows and not rows[-1]:
        rows.pop()
    return [[c.strip() for c in re.split(r"(?<!\\)&", r)] for r in rows]


def _draw_bracket(ax: Any, kind: str, x: float, top: float, bot: float, d: int) -> None:
    mid = (top + bot) / 2
    kw = dict(fill=False, ec=INK, lw=0.9, capstyle="round", joinstyle="round")
    if kind == "(":
        path = MplPath([(x + 4 * d, top), (x - 2 * d, mid), (x + 4 * d, bot)],
                       [MplPath.MOVETO, MplPath.CURVE3, MplPath.CURVE3])
    elif kind == "[":
        path = MplPath([(x + 4 * d, top), (x, top), (x, bot), (x + 4 * d, bot)],
                       [MplPath.MOVETO, MplPath.LINETO, MplPath.LINETO, MplPath.LINETO])
    elif kind == "{":
        pts = [(x + 6 * d, top), (x + 3 * d, top), (x + 3 * d, top - 5), (x + 3 * d, mid + 5),
               (x + 3 * d, mid), (x, mid), (x + 3 * d, mid), (x + 3 * d, mid - 5),
               (x + 3 * d, bot + 5), (x + 3 * d, bot), (x + 6 * d, bot)]
        codes = [MplPath.MOVETO, MplPath.CURVE3, MplPath.CURVE3, MplPath.LINETO, MplPath.CURVE3,
                 MplPath.CURVE3, MplPath.CURVE3, MplPath.CURVE3, MplPath.LINETO, MplPath.CURVE3,
                 MplPath.CURVE3]
        path = MplPath(pts, codes)
    elif kind in ("|", "||"):
        ax.plot([x, x], [bot, top], color=INK, lw=0.9, solid_capstyle="butt")
        if kind == "||":
            ax.plot([x + 2.6 * d, x + 2.6 * d], [bot, top], color=INK, lw=0.9, solid_capstyle="butt")
        return
    else:
        return
    ax.add_patch(PathPatch(path, **kw))


def _grid_svg(rows: List[List[str]], aligns: List[str], left: Optional[str], right: Optional[str],
              fs: float, col_gap: Any, row_gap: float, pad_x: float = 1.5, pad_y: float = 1.5
              ) -> Tuple[bytes, float, float, float]:
    ncols = max(len(r) for r in rows)
    rows = [r + [""] * (ncols - len(r)) for r in rows]
    nrows = len(rows)
    met = [[_mt_size(_prep_tex(c), fs) if c.strip() else (0.0, 0.0, 0.0) for c in r] for r in rows]

    asc, desc = [], []
    for mr in met:
        filled = [m for m in mr if m[0] > 0]
        asc.append(max([h - d for _, h, d in filled] or [fs * 0.7]))
        desc.append(max([d for _, _, d in filled] or [fs * 0.25]))
    cw = [max(met[i][j][0] for i in range(nrows)) for j in range(ncols)]
    gaps = [col_gap(j) if callable(col_gap) else col_gap for j in range(ncols - 1)]

    br_w = 9.0
    brackets = bool(left or right)
    py = 3.0 if brackets else pad_y
    lpad = pad_x + (br_w if left else 0)
    rpad = pad_x + (br_w if right else 0)
    W = lpad + sum(cw) + sum(gaps) + rpad
    H = sum(a + d for a, d in zip(asc, desc)) + row_gap * (nrows - 1) + 2 * py

    fig = Figure(figsize=(W / 72, H / 72), dpi=72)
    FigureCanvasSVG(fig)
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, W)
    ax.set_ylim(0, H)
    ax.axis("off")

    xs = [lpad + sum(cw[:j]) + sum(gaps[:j]) for j in range(ncols)]
    y_top = H - py
    for i, r in enumerate(rows):
        base = y_top - asc[i]
        for j, c in enumerate(r):
            if not c.strip():
                continue
            a = aligns[j] if j < len(aligns) else "c"
            if a == "l":
                x, ha = xs[j], "left"
            elif a == "r":
                x, ha = xs[j] + cw[j], "right"
            else:
                x, ha = xs[j] + cw[j] / 2, "center"
            ax.text(x, base, f"${_prep_tex(c)}$", fontsize=fs, color=INK, ha=ha, va="baseline")
        y_top -= asc[i] + desc[i] + row_gap
    if left:
        _draw_bracket(ax, left, pad_x + 0.5, H - py + 1, py - 1, +1)
    if right:
        _draw_bracket(ax, right, W - pad_x - 0.5, H - py + 1, py - 1, -1)

    depth = desc[0] + py if nrows == 1 else H / 2 - fs * 0.3
    return _fig_bytes(fig), W, H, depth


@lru_cache(maxsize=1024)
def _math_svg(tex: str, display: bool) -> Tuple[bytes, float, float, float]:
    if not _HAS_MPL:
        raise RuntimeError("matplotlib unavailable")
    if len(tex) > 4000:
        raise ValueError("expression too long")
    fs = 13.0 if display else 11.0
    with _MPL_LOCK, matplotlib.rc_context(_RC_MATH):
        env_m = _ENV_RE.match(tex)
        while env_m and env_m.group(1) in ("equation", "equation*", "displaymath", "math"):
            tex = env_m.group(2).strip()
            env_m = _ENV_RE.match(tex)
        if env_m:
            env, body = env_m.group(1), env_m.group(2)
            body = body.replace(r"\hline", "")
            if env in ("array", "subarray", "alignat", "alignat*", "alignedat", "flalign", "flalign*"):
                body = re.sub(r"^\s*\{[^{}]*\}", "", body)
            rows = _split_rows(body)
            if not rows:
                raise ValueError("empty environment")
            ncols = max(len(r) for r in rows)
            if env in _MATRIX_ENVS:
                lb, rb = _MATRIX_ENVS[env]
                return _grid_svg(rows, ["c"] * ncols, lb, rb, fs + (-1 if env == "smallmatrix" else 0),
                                 14.0, 6.0)
            if env == "cases":
                return _grid_svg(rows, ["l"] * ncols, "{", None, fs, 14.0, 6.0)
            if env in _ALIGN_ENVS:
                aligns = ["r" if j % 2 == 0 else "l" for j in range(ncols)]
                return _grid_svg(rows, aligns, None, None, fs, lambda j: 2.0 if j % 2 == 0 else 26.0, 7.0)
            if env in _CENTER_ENVS:
                return _grid_svg([[" ".join(r)] for r in rows], ["c"], None, None, fs, 0, 7.0)
            raise ValueError(f"unsupported environment {env}")
        if _ROW_SPLIT.search(tex):
            rows = _split_rows(tex)
            return _grid_svg([[" ".join(r)] for r in rows], ["c"], None, None, fs, 0, 7.0)
        return _grid_svg([[tex]], ["l"], None, None, fs, 0, 0.0)


_GREEK = {
    "alpha": "α", "beta": "β", "gamma": "γ", "delta": "δ", "epsilon": "ε", "varepsilon": "ε", "zeta": "ζ",
    "eta": "η", "theta": "θ", "vartheta": "ϑ", "iota": "ι", "kappa": "κ", "lambda": "λ", "mu": "μ", "nu": "ν",
    "xi": "ξ", "pi": "π", "rho": "ρ", "sigma": "σ", "tau": "τ", "upsilon": "υ", "phi": "φ", "varphi": "φ",
    "chi": "χ", "psi": "ψ", "omega": "ω", "Gamma": "Γ", "Delta": "Δ", "Theta": "Θ", "Lambda": "Λ",
    "Xi": "Ξ", "Pi": "Π", "Sigma": "Σ", "Phi": "Φ", "Psi": "Ψ", "Omega": "Ω",
}
_SYMBOLS = {
    "times": "×", "cdot": "·", "pm": "±", "mp": "∓", "leq": "≤", "geq": "≥", "neq": "≠", "approx": "≈",
    "equiv": "≡", "infty": "∞", "partial": "∂", "nabla": "∇", "sum": "∑", "prod": "∏", "int": "∫",
    "sqrt": "√", "rightarrow": "→", "leftarrow": "←", "Rightarrow": "⇒", "Leftrightarrow": "⇔",
    "in": "∈", "notin": "∉", "subset": "⊂", "cup": "∪", "cap": "∩", "forall": "∀", "exists": "∃",
    "ldots": "…", "cdots": "⋯", "div": "÷", "propto": "∝", "sim": "∼", "circ": "∘", "left": "", "right": "",
    "to": "→", "le": "≤", "ge": "≥", "ne": "≠", "lim": "lim", "log": "log", "ln": "ln", "sin": "sin",
    "cos": "cos", "tan": "tan", "exp": "exp", "max": "max", "min": "min",
}
_SUP = dict(zip("0123456789+-=()ni", "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ"))
_SUB = dict(zip("0123456789+-=()aehklmnopstx", "₀₁₂₃⁴⁵⁶⁷⁸⁹₊₋₌₍₎ₐₑₕₖₗₘₙₒₚₛₜₓ"))


def _script(text: str, table: Dict[str, str], marker: str) -> str:
    if text and all(c in table for c in text):
        return "".join(table[c] for c in text)
    return f"{marker}({text})" if len(text) > 1 else f"{marker}{text}"


def _tex_to_unicode(tex: str) -> str:
    s = tex
    for _ in range(6):
        s = re.sub(r"\\[dtc]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}", r"(\1)/(\2)", s)
    s = re.sub(r"\\sqrt\s*\{([^{}]*)\}", r"√(\1)", s)
    s = re.sub(r"\\(?:text|mathrm|mathbf|mathit|mathbb|mathcal|operatorname|boldsymbol)\s*\{([^{}]*)\}", r"\1", s)
    s = re.sub(r"\\([A-Za-z]+)", lambda m: _GREEK.get(m.group(1)) or _SYMBOLS.get(m.group(1), m.group(1)), s)
    s = re.sub(r"\^\{([^{}]*)\}", lambda m: _script(m.group(1), _SUP, "^"), s)
    s = re.sub(r"\^(\w)", lambda m: _script(m.group(1), _SUP, "^"), s)
    s = re.sub(r"_\{([^{}]*)\}", lambda m: _script(m.group(1), _SUB, "_"), s)
    s = re.sub(r"_(\w)", lambda m: _script(m.group(1), _SUB, "_"), s)
    s = re.sub(r"\\[,;:! ]", " ", s).replace("\\\\", "; ")
    return s.replace("{", "").replace("}", "").replace("&", " ").strip()


_ENV_ANY = re.compile(r"\\begin\{(\w+\*?)\}.*?\\end\{\1\}", re.S)


def _math_segments(tex: str, display: bool) -> Optional[str]:
    """Render 'A = \\begin{pmatrix}..\\end{pmatrix}, f = \\begin{cases}..' piecewise, side by side."""
    pieces, pos = [], 0
    for m in _ENV_ANY.finditer(tex):
        pieces += [tex[pos:m.start()], m.group(0)]
        pos = m.end()
    pieces.append(tex[pos:])
    pieces = [s.strip() for s in pieces if s.strip()]
    if len(pieces) < 2:
        return None
    out = []
    try:
        for seg in pieces:
            _svg, w, h, d = _math_svg(seg, display)
            out.append(f'<img class="math-inline" alt="" src="{_data_uri(_svg)}" '
                       f'style="width:{w:.1f}pt;height:{h:.1f}pt;vertical-align:-{d:.1f}pt"/>')
    except Exception:
        return None
    return "&nbsp;".join(out)


def _math_html(tex: str, display: bool) -> str:
    tex = tex.strip()
    tag = ""
    m = re.search(r"\\tag\*?\{([^}]*)\}", tex)
    if m:
        tag = m.group(1)
        tex = tex.replace(m.group(0), "")
    alt = html.escape(re.sub(r"\s+", " ", tex)[:300], quote=True)
    try:
        _svg, w, h, d = _math_svg(tex.strip(), display)
        uri = _data_uri(_svg)
        if display:
            img = f'<img class="math-img" alt="{alt}" src="{uri}" style="width:{w:.1f}pt;height:auto;max-width:100%"/>'
        else:
            img = (f'<img class="math-inline" alt="{alt}" src="{uri}" '
                   f'style="width:{w:.1f}pt;height:{h:.1f}pt;vertical-align:-{d:.1f}pt"/>')
    except Exception as exc:
        log.debug("math fallback for %r: %s", tex[:80], exc)
        img = _math_segments(tex, display)
        if img is None:
            img = f'<span class="math-fallback">{html.escape(_tex_to_unicode(tex))}</span>'
    if display:
        label = f'<span class="eq-tag">({html.escape(tag)})</span>' if tag else ""
        return f'<span class="math-display">{label}{img}</span>'
    return img


def _math_block(body: str) -> Optional[str]:
    if r"\documentclass" in body or r"\begin{document}" in body:
        return None
    return _math_html(body, True)


_DISPLAY_PATTERNS = [
    (re.compile(r"\$\$(.+?)\$\$", re.S), False),
    (re.compile(r"(?<!\\)\\\[(.+?)(?<!\\)\\\]", re.S), False),
    (re.compile(r"\\begin\{(equation|align|gather|multline|eqnarray|alignat|flalign)(\*?)\}.+?\\end\{\1\2\}", re.S), True),
]
_INLINE_PAREN = re.compile(r"(?<!\\)\\\((.+?)(?<!\\)\\\)", re.S)
_INLINE_DOLLAR = re.compile(r"(?<![\\$\w])\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<![\s\\])\$(?![\w$])")


def _extract_math(text: str, out: _Stash) -> str:
    for pattern, whole in _DISPLAY_PATTERNS:
        text = pattern.sub(
            lambda m, whole=whole: "\n\n" + out.add(_math_html(m.group(0) if whole else m.group(1), True), True) + "\n\n",
            text,
        )
    text = _INLINE_PAREN.sub(lambda m: out.add(_math_html(m.group(1), False)), text)
    text = _INLINE_DOLLAR.sub(lambda m: out.add(_math_html(m.group(1), False)), text)
    return text


# --------------------------------------------------------------------------- #
# CHARTS
# --------------------------------------------------------------------------- #

def _new_spec(kind: str) -> Dict[str, Any]:
    return {"kind": kind, "title": "", "labels": [], "series": [], "x_title": "", "y_title": "",
            "y_min": None, "y_max": None, "horizontal": False, "stacked": False, "x_range": None}


def _parse_list(text: str) -> List[str]:
    m = re.search(r"\[(.*)\]", text, re.S)
    if not m:
        return []
    items = re.findall(r"\"[^\"]*\"|'[^']*'|[^,\[\]]+", m.group(1))
    return [i.strip().strip("\"'") for i in items if i.strip()]


def _to_floats(items: List[Any]) -> List[float]:
    out = []
    for i in items:
        try:
            out.append(float(i))
        except (TypeError, ValueError):
            out.append(float("nan"))
    return out


def _mermaid_title(lines: List[str], fallback: str = "") -> str:
    for line in lines:
        m = re.match(r"\s*title\s+(.+?)\s*$", line, re.I)
        if m:
            return m.group(1).strip().strip("\"'")
    return fallback


def _axis_parts(rest: str) -> Tuple[str, List[str], Optional[Tuple[float, float]]]:
    rest = rest.strip()
    rng = re.search(r"(-?\d+(?:\.\d+)?)\s*-->\s*(-?\d+(?:\.\d+)?)", rest)
    if "[" in rest:
        title = rest[: rest.index("[")].strip().strip("\"'")
        return title, _parse_list(rest), None
    if rng:
        title = rest[: rng.start()].strip().strip("\"'")
        return title, [], (float(rng.group(1)), float(rng.group(2)))
    quoted = re.findall(r"\"([^\"]+)\"", rest)
    if quoted:
        return "", quoted, None
    return "", [w.strip("[],") for w in rest.split() if w.strip("[],")], None


def _parse_xychart(lines: List[str], horizontal: bool) -> Optional[Dict[str, Any]]:
    spec = _new_spec("cartesian")
    spec["horizontal"] = horizontal
    spec["title"] = _mermaid_title(lines)
    for line in lines:
        low = line.lower()
        if re.match(r"x[- ]?axis\b", low):
            title, items, rng = _axis_parts(re.sub(r"^x[- ]?axis\s*", "", line, flags=re.I))
            spec["x_title"] = title
            if items:
                spec["labels"] = items
            elif rng:
                spec["x_range"] = rng
        elif re.match(r"y[- ]?axis\b", low):
            title, items, rng = _axis_parts(re.sub(r"^y[- ]?axis\s*", "", line, flags=re.I))
            spec["y_title"] = title
            if rng:
                spec["y_min"], spec["y_max"] = rng
            elif items:
                nums = _to_floats(items)
                nums = [n for n in nums if math.isfinite(n)]
                if len(nums) >= 2:
                    spec["y_max"] = max(nums)
        elif re.match(r"(bar|line|series|area)\b", low):
            kind = re.match(r"\w+", low).group(0)
            rest = line[len(kind):]
            name = ""
            nm = re.match(r"\s*\"([^\"]*)\"", rest)
            if nm:
                name = nm.group(1)
                rest = rest[nm.end():]
            vals = _to_floats(_parse_list(rest) or re.findall(r"(?<![A-Za-z])[-+]?\d+(?:\.\d+)?", rest))
            if vals:
                spec["series"].append({"name": name, "type": "bar" if kind == "series" else kind, "values": vals})
    n = max((len(s["values"]) for s in spec["series"]), default=0)
    if not n:
        return None
    if not spec["labels"]:
        if spec["x_range"] and n > 1:
            a, b = spec["x_range"]
            spec["labels"] = [_fmt(a + (b - a) * i / (n - 1)) for i in range(n)]
        else:
            spec["labels"] = [str(i + 1) for i in range(n)]
    spec["labels"] = (spec["labels"] + [""] * n)[: max(n, len(spec["labels"]))]
    return spec


def _parse_pie(lines: List[str]) -> Optional[Dict[str, Any]]:
    spec = _new_spec("pie")
    head = re.search(r"title\s+(.+)$", lines[0], re.I)
    spec["title"] = _mermaid_title(lines) or (head.group(1).strip().strip("\"'") if head else "")
    labels, vals = [], []
    for line in lines[1:]:
        m = re.match(r"\s*[\"']([^\"']+)[\"']\s*:\s*(-?[0-9]+(?:\.[0-9]+)?)", line)
        if m:
            labels.append(m.group(1))
            vals.append(float(m.group(2)))
    if not vals or sum(v for v in vals if v > 0) <= 0:
        return None
    spec["labels"] = labels
    spec["series"] = [{"name": "", "type": "pie", "values": vals}]
    return spec


def _parse_mermaid_chart(source: str) -> Optional[Dict[str, Any]]:
    lines = _clean_mermaid_lines(source)
    if not lines:
        return None
    head = lines[0].lower()
    if head == "pie" or head.startswith("pie "):
        return _parse_pie(lines)
    if head.split()[0] in {"bar", "xychart-beta", "xychart"}:
        return _parse_xychart(lines[1:], "horizontal" in head)
    return None


def _clean_mermaid_lines(source: str) -> List[str]:
    lines = [l.strip() for l in source.splitlines()]
    if lines and lines[0] == "---":
        try:
            end = lines.index("---", 1)
            lines = lines[end + 1:]
        except ValueError:
            pass
    return [l for l in lines if l and not l.startswith("%%")]


def _spec_from_json(obj: Any) -> Optional[Dict[str, Any]]:
    if not isinstance(obj, dict):
        return None
    ctype = str(obj.get("type", "bar")).lower().replace("_", "").replace("-", "")
    data = obj.get("data") if isinstance(obj.get("data"), dict) else obj
    title = obj.get("title")
    if isinstance(title, dict):
        title = title.get("text")
    labels = [str(x) for x in (data.get("labels") or obj.get("labels") or obj.get("categories") or [])]
    datasets = data.get("datasets") or obj.get("datasets") or obj.get("series") or []
    if not datasets and isinstance(obj.get("data"), list):
        raw = obj["data"]
        if raw and isinstance(raw[0], dict) and "value" in raw[0]:
            labels = [str(r.get("label", r.get("name", i + 1))) for i, r in enumerate(raw)]
            datasets = [{"label": obj.get("label", ""), "data": [r["value"] for r in raw]}]
        else:
            datasets = [{"label": obj.get("label", ""), "data": raw}]
    if not datasets and isinstance(obj.get("values"), list):
        datasets = [{"label": obj.get("label", ""), "data": obj["values"]}]

    kind_map = {"pie": "pie", "doughnut": "donut", "donut": "donut", "scatter": "scatter"}
    kind = kind_map.get(ctype, "cartesian")
    spec = _new_spec(kind)
    spec["title"] = str(title or "")
    spec["x_title"] = str(obj.get("x_label") or obj.get("xlabel") or obj.get("xLabel") or "")
    spec["y_title"] = str(obj.get("y_label") or obj.get("ylabel") or obj.get("yLabel") or "")
    spec["y_min"], spec["y_max"] = obj.get("y_min"), obj.get("y_max")
    spec["horizontal"] = ctype in {"hbar", "barh", "horizontalbar", "horizontalbarchart"} or obj.get("horizontal") is True
    spec["stacked"] = ctype in {"stacked", "stackedbar", "stackedbarchart"} or obj.get("stacked") is True
    series_type = {"line": "line", "area": "area"}.get(ctype, "bar")

    for ds in datasets:
        if not isinstance(ds, dict):
            ds = {"data": ds}
        raw = ds.get("data", ds.get("values", []))
        name = str(ds.get("label") or ds.get("name") or "")
        stype = str(ds.get("type") or series_type).lower()
        if stype not in ("bar", "line", "area"):
            stype = series_type
        if kind == "scatter":
            pts = []
            for p in raw:
                if isinstance(p, dict):
                    pts.append((float(p.get("x", 0)), float(p.get("y", 0))))
                elif isinstance(p, (list, tuple)) and len(p) >= 2:
                    pts.append((float(p[0]), float(p[1])))
            spec["series"].append({"name": name, "type": "scatter", "points": pts, "values": []})
        else:
            spec["series"].append({"name": name, "type": stype, "values": _to_floats(list(raw)),
                                   "color": ds.get("color") if isinstance(ds.get("color"), str) else None})
    if not spec["series"]:
        return None
    n = max(len(s["values"]) for s in spec["series"]) if kind != "scatter" else 0
    if kind != "scatter":
        if not labels:
            labels = [str(i + 1) for i in range(n)]
        spec["labels"] = labels
    return spec


def _render_json_chart(body: str) -> Optional[str]:
    try:
        spec = _spec_from_json(json.loads(body))
    except Exception as exc:
        log.debug("bad chart json: %s", exc)
        return None
    return _chart_html(spec) if spec else None


def _style_axes(ax: Any) -> None:
    for side in ("top", "right"):
        ax.spines[side].set_visible(False)
    for side in ("left", "bottom"):
        ax.spines[side].set_color(AXIS)
    ax.tick_params(colors=MUTED, labelsize=8, length=3, color=AXIS)
    ax.set_axisbelow(True)


def _draw_pie(spec: Dict[str, Any]) -> Any:
    donut = spec["kind"] == "donut"
    vals_all = spec["series"][0]["values"]
    pairs = [(spec["labels"][i] if i < len(spec["labels"]) else str(i + 1), v)
             for i, v in enumerate(vals_all) if math.isfinite(v) and v > 0]
    labels = [p[0] for p in pairs]
    vals = [p[1] for p in pairs]
    fig = Figure(figsize=(6.6, 3.0))
    FigureCanvasSVG(fig)
    ax = fig.add_subplot(111)
    colors = [PALETTE[i % len(PALETTE)] for i in range(len(vals))]
    wedges, _, _ = ax.pie(
        vals, colors=colors, startangle=90, counterclock=False,
        wedgeprops=dict(width=0.44 if donut else 1, edgecolor="white", linewidth=2),
        autopct=lambda p: f"{p:.1f}%" if p >= 5 else "", pctdistance=0.78 if donut else 0.64,
        textprops=dict(color="white", fontsize=8, fontweight="bold"),
    )
    ax.legend(wedges, [f"{_t(l)}  ({_fmt(v)})" for l, v in zip(labels, vals)], loc="center left",
              bbox_to_anchor=(1.02, 0.5), frameon=False, fontsize=9, labelcolor=INK)
    if donut:
        ax.text(0, 0.04, _fmt(sum(vals)), ha="center", va="center", fontsize=15, fontweight="bold", color=HEAD)
        ax.text(0, -0.17, "total", ha="center", va="center", fontsize=8, color=MUTED)
    ax.set_aspect("equal")
    if spec["title"]:
        ax.set_title(_t(spec["title"]), loc="left", fontsize=12, fontweight="bold", color=HEAD, pad=10)
    return fig


def _draw_scatter(spec: Dict[str, Any]) -> Any:
    fig = Figure(figsize=(6.6, 3.8))
    FigureCanvasSVG(fig)
    ax = fig.add_subplot(111)
    for i, s in enumerate(spec["series"]):
        if not s.get("points"):
            continue
        xs, ys = zip(*s["points"])
        ax.scatter(xs, ys, s=30, color=PALETTE[i % len(PALETTE)], alpha=0.85, label=_t(s["name"]) or None,
                   edgecolors="white", linewidths=0.6)
    _style_axes(ax)
    ax.grid(True, color=GRID, lw=0.8)
    if spec["x_title"]:
        ax.set_xlabel(_t(spec["x_title"]), fontsize=8.5, color=MUTED)
    if spec["y_title"]:
        ax.set_ylabel(_t(spec["y_title"]), fontsize=8.5, color=MUTED)
    if spec["title"]:
        ax.set_title(_t(spec["title"]), loc="left", fontsize=12, fontweight="bold", color=HEAD, pad=12)
    if sum(1 for s in spec["series"] if s["name"]) > 1:
        ax.legend(frameon=False, fontsize=8)
    return fig


def _draw_cartesian(spec: Dict[str, Any]) -> Any:
    from matplotlib.ticker import FuncFormatter

    fig = Figure(figsize=(6.6, 3.7))
    FigureCanvasSVG(fig)
    ax = fig.add_subplot(111)
    labels = spec["labels"]
    n = len(labels)
    x = list(range(n))
    horizontal, stacked = spec["horizontal"], spec["stacked"]
    series = spec["series"]
    bars = [s for s in series if s["type"] == "bar"]
    nb = len(bars)
    width = 0.72 if (stacked or nb <= 1) else 0.78 / nb
    bottoms = [0.0] * n
    nan = float("nan")

    def padded(vals: List[float]) -> List[float]:
        return (list(vals) + [nan] * n)[:n]

    def color_of(s: Dict[str, Any]) -> str:
        return s.get("color") or PALETTE[series.index(s) % len(PALETTE)]

    for i, s in enumerate(bars):
        vals = [0.0 if not math.isfinite(v) else v for v in padded(s["values"])]
        pos = x if stacked or nb <= 1 else [xi + (i - (nb - 1) / 2) * width for xi in x]
        kw = dict(color=color_of(s), label=_t(s["name"]) or None)
        if horizontal:
            cont = ax.barh(pos, vals, height=width, left=bottoms if stacked else None, **kw)
        else:
            cont = ax.bar(pos, vals, width=width, bottom=bottoms if stacked else None, **kw)
        if stacked:
            bottoms = [b + v for b, v in zip(bottoms, vals)]
        if nb == 1 and n <= 14:
            try:
                ax.bar_label(cont, labels=[_fmt(v) for v in vals], fontsize=7.5, color=MUTED, padding=2)
            except Exception:
                pass
    for s in series:
        if s["type"] in ("line", "area"):
            vals = padded(s["values"])
            c = color_of(s)
            ax.plot(x, vals, color=c, lw=2, marker="o", ms=4, label=_t(s["name"]) or None, zorder=3)
            if s["type"] == "area":
                ax.fill_between(x, [0 if not math.isfinite(v) else v for v in vals], alpha=0.18, color=c, zorder=2)

    _style_axes(ax)
    fmt = FuncFormatter(lambda v, _: _fmt(v))
    wrap = n <= 7
    tick_labels = ["\n".join(textwrap.wrap(_t(l), 14)) if wrap else _t(l) for l in labels]
    rotate = (not horizontal) and (n > 7 or max((len(l) for l in labels), default=0) > 10 and not wrap)
    if horizontal:
        ax.set_yticks(x)
        ax.set_yticklabels(tick_labels)
        ax.invert_yaxis()
        ax.xaxis.set_major_formatter(fmt)
        ax.xaxis.grid(True, color=GRID, lw=0.8)
        if spec["y_min"] is not None or spec["y_max"] is not None:
            ax.set_xlim(spec["y_min"], spec["y_max"])
        if spec["x_title"]:
            ax.set_ylabel(_t(spec["x_title"]), fontsize=8.5, color=MUTED)
        if spec["y_title"]:
            ax.set_xlabel(_t(spec["y_title"]), fontsize=8.5, color=MUTED)
    else:
        ax.set_xticks(x)
        ax.set_xticklabels(tick_labels, rotation=30 if rotate else 0, ha="right" if rotate else "center")
        ax.yaxis.set_major_formatter(fmt)
        ax.yaxis.grid(True, color=GRID, lw=0.8)
        if spec["y_min"] is not None or spec["y_max"] is not None:
            ax.set_ylim(spec["y_min"], spec["y_max"])
        if spec["x_title"]:
            ax.set_xlabel(_t(spec["x_title"]), fontsize=8.5, color=MUTED)
        if spec["y_title"]:
            ax.set_ylabel(_t(spec["y_title"]), fontsize=8.5, color=MUTED)
        if not bars:
            ax.margins(x=0.05)
    if spec["title"]:
        ax.set_title(_t(spec["title"]), loc="left", fontsize=12, fontweight="bold", color=HEAD, pad=12)
    if len(series) > 1 and any(s["name"] for s in series):
        ax.legend(frameon=False, fontsize=8, ncol=min(4, len(series)), loc="upper center",
                  bbox_to_anchor=(0.5, -0.3 if rotate else -0.16))
    return fig


def _fallback_chart_html(spec: Dict[str, Any]) -> Optional[str]:
    """Dependency-free SVG used only when matplotlib is unavailable."""
    title = html.escape(spec.get("title") or "")
    if spec["kind"] in ("pie", "donut"):
        pairs = [(spec["labels"][i], v) for i, v in enumerate(spec["series"][0]["values"])
                 if i < len(spec["labels"]) and v > 0]
        total = sum(v for _, v in pairs)
        if not total:
            return None
        cx, cy, r, ang = 180, 175, 112, -math.pi / 2
        parts = []
        for i, (label, v) in enumerate(pairs):
            nxt = ang + v / total * 2 * math.pi
            x1, y1 = cx + r * math.cos(ang), cy + r * math.sin(ang)
            x2, y2 = cx + r * math.cos(nxt), cy + r * math.sin(nxt)
            col = PALETTE[i % len(PALETTE)]
            parts.append(f'<path d="M {cx} {cy} L {x1:.2f} {y1:.2f} A {r} {r} 0 {1 if nxt - ang > math.pi else 0} 1 {x2:.2f} {y2:.2f} Z" fill="{col}" stroke="#fff" stroke-width="2"/>')
            ly = 120 + i * 30
            parts.append(f'<rect x="365" y="{ly - 11}" width="12" height="12" rx="2" fill="{col}"/><text x="386" y="{ly}" font-size="14" fill="#334155">{html.escape(label)} ({_fmt(v)})</text>')
            ang = nxt
        return (f'<span class="document-chart"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 620 350"><text x="24" y="34" font-size="20" font-weight="700" fill="{HEAD}">{title}</text>{"".join(parts)}</svg></span>')
    if spec["kind"] == "cartesian" and spec["series"]:
        vals = [v if math.isfinite(v) else 0 for v in spec["series"][0]["values"]]
        labels = spec["labels"]
        top = max(max(vals), 1)
        W, H, L, T, B = 640, 350, 56, 58, 62
        pw, ph = W - L - 20, H - T - B
        slot = pw / len(vals)
        bw = min(36, slot * 0.62)
        parts = []
        for i in range(6):
            y = T + ph * (1 - i / 5)
            parts.append(f'<line x1="{L}" y1="{y:.1f}" x2="{W - 20}" y2="{y:.1f}" stroke="{GRID}"/><text x="{L - 8}" y="{y + 4:.1f}" text-anchor="end" font-size="11" fill="{MUTED}">{_fmt(top * i / 5)}</text>')
        for i, v in enumerate(vals):
            bh = max(0, v / top * ph)
            bx = L + slot * i + (slot - bw) / 2
            parts.append(f'<rect x="{bx:.1f}" y="{T + ph - bh:.1f}" width="{bw:.1f}" height="{bh:.1f}" rx="3" fill="{PALETTE[0]}"/><text x="{bx + bw / 2:.1f}" y="{H - 31}" text-anchor="middle" font-size="10" fill="#475569">{html.escape(labels[i] if i < len(labels) else "")}</text>')
        return (f'<span class="document-chart"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 350"><text x="24" y="32" font-size="20" font-weight="700" fill="{HEAD}">{title}</text>{"".join(parts)}</svg></span>')
    return None


def _chart_html(spec: Dict[str, Any]) -> Optional[str]:
    if _HAS_MPL:
        try:
            with _MPL_LOCK, matplotlib.rc_context(_RC_CHART):
                if spec["kind"] in ("pie", "donut"):
                    fig = _draw_pie(spec)
                elif spec["kind"] == "scatter":
                    fig = _draw_scatter(spec)
                else:
                    fig = _draw_cartesian(spec)
                svg = _fig_bytes(fig, tight=True)
            return _img_block(svg, spec.get("title") or "Chart", upscale=False, max_h=3.9)
        except Exception as exc:
            log.warning("chart render failed, using fallback: %s", exc)
    return _fallback_chart_html(spec)


# --------------------------------------------------------------------------- #
# FLOWCHARTS (mermaid graph / flowchart)
# --------------------------------------------------------------------------- #

_FLOW_NODE = re.compile(
    r"\s*(\w+)\s*(\(\(.*?\)\)|\(\[.*?\]\)|\[\[.*?\]\]|\[\(.*?\)\]|\[.*?\]|\{\{.*?\}\}|\{.*?\}|\(.*?\))?"
)
_FLOW_EDGE_TEXT = re.compile(r"\s*(?:--|==|-\.)\s+(.+?)\s+(-->|---|==>|===|\.->|\.-)\s*")
_FLOW_EDGE = re.compile(r"\s*(-{2,}>|-{3,}|-\.+->|-\.+-|={2,}>|={3,}|--[xo]|~~~)(?:\s*\|([^|]*)\|)?\s*")
_FLOW_SKIP_PREFIX = ("subgraph ", "style ", "classdef ", "class ", "linkstyle ", "click ", "direction ",
                     "acctitle", "accdescr")


def _flow_label(raw: str) -> str:
    s = re.sub(r"^[\[\(\{>]+|[\]\)\}]+$", "", raw).strip().strip("\"'")
    s = re.sub(r"<br\s*/?>", "\n", html.unescape(s), flags=re.I)
    s = re.sub(r"<[^>]+>", "", s).replace("**", "").replace("`", "")
    return "\n".join("\n".join(textwrap.wrap(line, 24)) or "" for line in s.split("\n")).strip()


def _flow_register(nodes: Dict[str, Dict[str, str]], nid: str, shape_txt: Optional[str]) -> None:
    nodes.setdefault(nid, {"label": nid, "shape": "rect"})
    if shape_txt:
        if shape_txt.startswith("(("):
            shape = "circle"
        elif shape_txt.startswith("(["):
            shape = "stadium"
        elif shape_txt.startswith("{{"):
            shape = "round"
        elif shape_txt.startswith("{"):
            shape = "diamond"
        elif shape_txt.startswith("("):
            shape = "round"
        else:
            shape = "rect"
        nodes[nid].update(label=_flow_label(shape_txt) or nid, shape=shape)


def _parse_flowchart(source: str) -> Tuple[Dict[str, Dict[str, str]], List[tuple], str]:
    lines = _clean_mermaid_lines(source)
    direction = "TD"
    nodes: Dict[str, Dict[str, str]] = {}
    edges: List[tuple] = []
    for idx, line in enumerate(lines):
        low = line.lower()
        if idx == 0 and low.split()[0] in ("graph", "flowchart"):
            parts = line.split()
            if len(parts) > 1:
                direction = {"TB": "TD"}.get(parts[1].upper(), parts[1].upper())
            continue
        if low == "end" or low.startswith(_FLOW_SKIP_PREFIX):
            continue
        for stmt in line.split(";"):
            pos, prev, pending = 0, None, None
            while pos < len(stmt) and stmt[pos:].strip():
                m = _FLOW_NODE.match(stmt, pos)
                if not m:
                    break
                _flow_register(nodes, m.group(1), m.group(2))
                if prev is not None and pending is not None:
                    edges.append((prev, m.group(1)) + pending)
                prev, pending, pos = m.group(1), None, m.end()
                em = _FLOW_EDGE_TEXT.match(stmt, pos)
                if em:
                    closer = em.group(2)
                    pending = (_flow_label(em.group(1)), ">" in closer,
                               "dotted" if closer.startswith(".") else "thick" if "=" in closer else "solid")
                else:
                    em = _FLOW_EDGE.match(stmt, pos)
                    if not em:
                        break
                    arrow = em.group(1)
                    pending = (_flow_label(em.group(2) or ""), arrow.endswith(">") or arrow[-1] in "xo",
                               "dotted" if "." in arrow else "thick" if "=" in arrow else "solid")
                pos = em.end()
    return nodes, edges, direction


def _flowchart_svg(source: str) -> Optional[bytes]:
    nodes, edges, direction = _parse_flowchart(source)
    if not nodes or len(nodes) > 60:
        return None
    ids = list(nodes)
    succ: Dict[str, List[str]] = {i: [] for i in ids}
    for e in edges:
        if e[0] != e[1]:
            succ[e[0]].append(e[1])

    state: Dict[str, int] = {}
    back: set = set()

    def dfs(u: str) -> None:
        state[u] = 1
        for v in succ[u]:
            if state.get(v) == 1:
                back.add((u, v))
            elif v not in state:
                dfs(v)
        state[u] = 2

    for i in ids:
        if i not in state:
            dfs(i)
    preds: Dict[str, List[str]] = {i: [] for i in ids}
    for a in ids:
        for b in succ[a]:
            if (a, b) not in back:
                preds[b].append(a)
    rank: Dict[str, int] = {}

    def rk(n: str) -> int:
        if n not in rank:
            rank[n] = 0
            rank[n] = max((rk(p) for p in preds[n]), default=-1) + 1
        return rank[n]

    for i in ids:
        rk(i)
    layers: Dict[int, List[str]] = {}
    for i in ids:
        layers.setdefault(rank[i], []).append(i)
    for _ in range(3):
        for k in sorted(layers)[1:]:
            prev_idx = {n: j for j, n in enumerate(layers.get(k - 1, []))}
            def bary(n: str) -> float:
                ps = [prev_idx[p] for p in preds[n] if p in prev_idx]
                return sum(ps) / len(ps) if ps else layers[k].index(n)
            layers[k].sort(key=bary)

    size: Dict[str, Tuple[float, float]] = {}
    for i, nd in nodes.items():
        ls = nd["label"].split("\n")
        w = max(len(l) for l in ls) * 0.075 + 0.34
        h = 0.17 * len(ls) + 0.2
        if nd["shape"] == "diamond":
            w, h = w * 1.55, h * 1.75
        elif nd["shape"] == "circle":
            w = h = max(w, h) * 1.1
        size[i] = (w, h)

    horiz = direction in ("LR", "RL")
    gap, rank_gap = 0.35, (0.85 if horiz else 0.55)
    pos: Dict[str, Tuple[float, float]] = {}
    cursor = 0.0
    for k in sorted(layers):
        layer = layers[k]
        if not horiz:
            total = sum(size[n][0] for n in layer) + gap * (len(layer) - 1)
            x, row_h = -total / 2, max(size[n][1] for n in layer)
            for n in layer:
                pos[n] = (x + size[n][0] / 2, -(cursor + row_h / 2))
                x += size[n][0] + gap
            cursor += row_h + rank_gap
        else:
            total = sum(size[n][1] for n in layer) + gap * (len(layer) - 1)
            y, col_w = total / 2, max(size[n][0] for n in layer)
            for n in layer:
                pos[n] = (cursor + col_w / 2, y - size[n][1] / 2)
                y -= size[n][1] + gap
            cursor += col_w + rank_gap
    if direction == "BT":
        pos = {n: (x, -y) for n, (x, y) in pos.items()}
    elif direction == "RL":
        pos = {n: (-x, y) for n, (x, y) in pos.items()}

    xmin = min(pos[n][0] - size[n][0] / 2 for n in ids)
    xmax = max(pos[n][0] + size[n][0] / 2 for n in ids)
    ymin = min(pos[n][1] - size[n][1] / 2 for n in ids)
    ymax = max(pos[n][1] + size[n][1] / 2 for n in ids)
    m = 0.2
    with _MPL_LOCK, matplotlib.rc_context(_RC_CHART):
        fig = Figure(figsize=(xmax - xmin + 2 * m, ymax - ymin + 2 * m))
        FigureCanvasSVG(fig)
        ax = fig.add_axes([0, 0, 1, 1])
        ax.set_xlim(xmin - m, xmax + m)
        ax.set_ylim(ymin - m, ymax + m)
        ax.axis("off")
        style = {"rect": ("#E6F4F3", "#0D7A73"), "round": ("#E6F4F3", "#0D7A73"),
                 "diamond": ("#FEF3C7", "#D97706"), "circle": ("#DBEAFE", "#2563EB"),
                 "stadium": ("#F1F5F9", "#64748B")}
        patches: Dict[str, Any] = {}
        for i, nd in nodes.items():
            (cx, cy), (w, h) = pos[i], size[i]
            fc, ec = style[nd["shape"]]
            kw = dict(fc=fc, ec=ec, lw=1.2, zorder=3)
            shape = nd["shape"]
            if shape == "diamond":
                p = Polygon([(cx, cy + h / 2), (cx + w / 2, cy), (cx, cy - h / 2), (cx - w / 2, cy)], **kw)
            elif shape == "circle":
                p = Ellipse((cx, cy), w, h, **kw)
            else:
                rr = h / 2 if shape == "stadium" else 0.1 if shape == "round" else 0.04
                p = FancyBboxPatch((cx - w / 2 + rr, cy - h / 2 + rr), w - 2 * rr, h - 2 * rr,
                                   boxstyle=f"round,pad={rr},rounding_size={rr}", **kw)
            ax.add_patch(p)
            patches[i] = p
            ax.text(cx, cy, _t(nd["label"]), ha="center", va="center", fontsize=9, color=HEAD,
                    zorder=4, linespacing=1.15)
        for a, b, label, arrow, kind in edges:
            if a == b or a not in patches or b not in patches:
                continue
            rad = 0.4 if (a, b) in back else 0.0
            ax.annotate(
                "", xy=pos[b], xytext=pos[a], xycoords="data", textcoords="data",
                arrowprops=dict(
                    arrowstyle="-|>,head_length=0.4,head_width=0.2" if arrow else "-",
                    color="#475569", lw=2.2 if kind == "thick" else 1.1,
                    ls=(0, (3, 2)) if kind == "dotted" else "-", shrinkA=0, shrinkB=0,
                    patchA=patches[a], patchB=patches[b], connectionstyle=f"arc3,rad={rad}"),
                zorder=1)
            if label:
                mx, my = (pos[a][0] + pos[b][0]) / 2, (pos[a][1] + pos[b][1]) / 2
                ax.text(mx, my, _t(label), ha="center", va="center", fontsize=7.5, color="#334155", zorder=5,
                        bbox=dict(boxstyle="round,pad=0.15", fc="white", ec="none"))
        return _fig_bytes(fig, tight=True)


def _flowchart_html(source: str) -> Optional[str]:
    if not _HAS_MPL:
        return None
    svg = _flowchart_svg(source)
    return _img_block(svg, "Diagram", upscale=False) if svg else None


# --------------------------------------------------------------------------- #
# Mermaid dispatcher + legacy API
# --------------------------------------------------------------------------- #

def _render_mermaid_source(source: str) -> Optional[str]:
    lines = _clean_mermaid_lines(source)
    if not lines:
        return None
    head = lines[0].lower().split()[0]
    try:
        if head in ("pie", "bar", "xychart-beta", "xychart"):
            spec = _parse_mermaid_chart(source)
            return _chart_html(spec) if spec else None
        if head in ("graph", "flowchart"):
            return _flowchart_html(source)
    except Exception as exc:
        log.warning("mermaid render failed: %s", exc)
    return None


_FENCE = re.compile(r"^([ \t]*)(`{3,}|~{3,})[ \t]*([^\n`]*)\n(.*?)^[ \t]*\2[ \t]*$", re.M | re.S)
_INLINE_CODE = re.compile(r"(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)", re.S)


def _render_mermaid_blocks(content: str) -> str:
    """Kept for backwards compatibility: replaces unfenced charts with SVG."""
    stash = _Stash("HTML")

    def repl(m: re.Match) -> str:
        block = _render_mermaid_source(m.group(1))
        return "\n\n" + stash.add(block, True) + "\n\n" if block else m.group(0)

    return stash.restore(_UNFENCED_CHART_PATTERN.sub(repl, content))


def _process_rich(content: str, html_stash: _Stash) -> Tuple[str, _Stash]:
    code_stash = _Stash("CODE")

    def fence(m: re.Match) -> str:
        info = m.group(3).strip()
        lang = (info.split() or [""])[0].lower().strip("{}.") if info else ""
        block = None
        if lang == "mermaid":
            block = _render_mermaid_source(m.group(4))
        elif lang in _CHART_LANGS:
            block = _render_json_chart(m.group(4))
        elif lang in _MATH_LANGS:
            block = _math_block(m.group(4))
        if block:
            return "\n\n" + html_stash.add(block, True) + "\n\n"
        return code_stash.add(m.group(0))

    content = _FENCE.sub(fence, content)
    content = _INLINE_CODE.sub(lambda m: code_stash.add(m.group(0)), content)

    def unfenced(m: re.Match) -> str:
        block = _render_mermaid_source(m.group(1))
        return "\n\n" + html_stash.add(block, True) + "\n\n" if block else m.group(0)

    content = _UNFENCED_CHART_PATTERN.sub(unfenced, content)
    content = _extract_math(content, html_stash)
    return code_stash.restore(content), html_stash


# --------------------------------------------------------------------------- #
# Markdown post-processing
# --------------------------------------------------------------------------- #

_CALLOUTS = {"NOTE": "Note", "TIP": "Tip", "IMPORTANT": "Important", "WARNING": "Warning", "CAUTION": "Caution"}
_CALLOUT_RE = re.compile(r"<blockquote>\s*<p>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(?:<br\s*/?>\s*)?", re.I)
_TASK_RE = re.compile(r"<li>(\s*<p>)?\s*\[( |x|X)\]\s+")


def _postprocess(body: str) -> str:
    body = _CALLOUT_RE.sub(
        lambda m: f'<blockquote class="callout callout-{m.group(1).lower()}">'
                  f'<p class="callout-title">{_CALLOUTS[m.group(1).upper()]}</p><p>', body)

    def task(m: re.Match) -> str:
        done = m.group(2).lower() == "x"
        box = '<span class="checkbox done">&#10003;</span>' if done else '<span class="checkbox"></span>'
        return f'<li class="task">{m.group(1) or ""}{box} '

    body = _TASK_RE.sub(task, body)
    body = body.replace("<table>", '<div class="table-wrap"><table>').replace("</table>", "</table></div>")
    return body


# --------------------------------------------------------------------------- #
# Styles
# --------------------------------------------------------------------------- #

_DOCUMENT_STYLES = """
@page {
    size: __PAGE__;
    margin: 24mm 20mm 24mm 20mm;
    @top-left {
        content: "IONX DOCUMENT";
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
        font-size: 7.5pt; font-weight: 700; letter-spacing: 0.12em; color: #0D7A73;
    }
    @top-right {
        content: string(doc-title);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
        font-size: 7.5pt; color: #64748B;
    }
    @bottom-left {
        content: "Generated with Ionx AI Workspace";
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
        font-size: 7.5pt; color: #94A3B8;
    }
    @bottom-right {
        content: "Page " counter(page) " of " counter(pages);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
        font-size: 7.5pt; color: #64748B; font-weight: 600;
    }
}
@page :first {
    @top-left { content: none; }
    @top-right { content: none; }
}

body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "DejaVu Sans", sans-serif;
    font-size: 10pt; line-height: 1.65; color: #1E293B; background: #FFFFFF; margin: 0; padding: 0;
    overflow-wrap: break-word;
}

.document-header { border-bottom: 2.5px solid #0D7A73; padding-bottom: 12px; margin-bottom: 24px; }
.document-eyebrow { font-size: 8pt; font-weight: 700; letter-spacing: 0.14em; color: #0D7A73;
    text-transform: uppercase; margin-bottom: 6px; }
.document-title { string-set: doc-title content(); font-size: 24pt; font-weight: 800; line-height: 1.2;
    color: #0F172A; margin: 0 0 10px 0; border: none; padding: 0; }
.document-meta { font-size: 8pt; color: #64748B; }
.document-meta span { margin-right: 10px; }

h1, h2, h3, h4, h5, h6 { color: #0F172A; font-weight: 700; line-height: 1.3; margin-top: 22px;
    margin-bottom: 8px; break-after: avoid; break-inside: avoid; }
h1 { font-size: 16pt; color: #0D625F; border-bottom: 1px solid #E2E8F0; padding-bottom: 4px; }
h2 { font-size: 13pt; color: #1E293B; }
h3 { font-size: 11pt; color: #334155; }
h4 { font-size: 10pt; color: #334155; }
h5, h6 { font-size: 9.5pt; color: #475569; }
p { margin: 0 0 10px 0; orphans: 3; widows: 3; }
strong { color: #0F172A; }
mark { background: #FEF3C7; padding: 0 2px; }
kbd { font-family: "JetBrains Mono", "DejaVu Sans Mono", monospace; font-size: 8pt; background: #F1F5F9;
    border: 1px solid #CBD5E1; border-bottom-width: 2px; border-radius: 3px; padding: 0 4px; }
a { color: #0D7A73; text-decoration: underline; text-decoration-thickness: 0.5px; }
img { max-width: 100%; }

ul, ol { margin: 0 0 12px 0; padding-left: 22px; }
li { margin-bottom: 4px; }
li::marker { color: #0D7A73; font-weight: 700; }
li > p { margin-bottom: 4px; }
li.task { list-style: none; margin-left: -18px; }
.checkbox { display: inline-block; width: 8pt; height: 8pt; border: 1.2px solid #0D7A73; border-radius: 2px;
    vertical-align: -1pt; margin-right: 4px; text-align: center; font-size: 7pt; line-height: 8pt; color: #fff; }
.checkbox.done { background: #0D7A73; }

dl { margin: 0 0 12px 0; } dt { font-weight: 700; color: #0F172A; } dd { margin: 0 0 6px 18px; }

blockquote { margin: 14px 0; padding: 10px 16px; background: #F8FAFC; border-left: 3.5px solid #0D7A73;
    border-radius: 0 6px 6px 0; color: #334155; font-style: italic; break-inside: avoid; }
blockquote p:last-child { margin-bottom: 0; }
.callout, .admonition { font-style: normal; border-left-width: 4px; margin: 14px 0; padding: 9px 14px;
    border-radius: 0 6px 6px 0; break-inside: avoid; }
.callout-title, .admonition-title { font-weight: 800; font-size: 8.5pt; letter-spacing: 0.08em;
    text-transform: uppercase; margin: 0 0 4px 0; }
.callout-note, .admonition.note, .admonition.info { background: #EFF6FF; border-left: 4px solid #2563EB; }
.callout-note .callout-title, .admonition.note .admonition-title, .admonition.info .admonition-title { color: #1D4ED8; }
.callout-tip, .admonition.tip, .admonition.success { background: #ECFDF5; border-left: 4px solid #059669; }
.callout-tip .callout-title, .admonition.tip .admonition-title, .admonition.success .admonition-title { color: #047857; }
.callout-important, .admonition.important { background: #F5F3FF; border-left: 4px solid #7C3AED; }
.callout-important .callout-title, .admonition.important .admonition-title { color: #6D28D9; }
.callout-warning, .admonition.warning, .admonition.attention { background: #FFFBEB; border-left: 4px solid #D97706; }
.callout-warning .callout-title, .admonition.warning .admonition-title { color: #B45309; }
.callout-caution, .admonition.danger, .admonition.error, .admonition.caution { background: #FEF2F2; border-left: 4px solid #DC2626; }
.callout-caution .callout-title, .admonition.danger .admonition-title, .admonition.caution .admonition-title { color: #B91C1C; }
.admonition { background: #F8FAFC; border-left: 4px solid #64748B; }

.table-wrap { margin: 16px 0; }
table { width: 100%; border-collapse: collapse; font-size: 9pt; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
th, td { padding: 7px 11px; text-align: left; vertical-align: top; border-bottom: 1px solid #E2E8F0; }
th { background: #F1F5F9; color: #0F172A; font-weight: 700; border-top: 1px solid #CBD5E1;
    border-bottom: 2px solid #CBD5E1; text-transform: uppercase; font-size: 8pt; letter-spacing: 0.05em; }
tbody tr:nth-child(even) td { background: #F8FAFC; }

code { font-family: "JetBrains Mono", "DejaVu Sans Mono", "Courier New", Courier, monospace; font-size: 8.5pt;
    background: #F1F5F9; color: #0F172A; padding: 1.5px 4.5px; border-radius: 4px; border: 1px solid #E2E8F0; }
pre { margin: 12px 0; padding: 12px 14px; background: #F8FAFC; border: 1px solid #E2E8F0;
    border-left: 3px solid #0D7A73; border-radius: 4px; white-space: pre-wrap; overflow-wrap: anywhere;
    font-family: "JetBrains Mono", "DejaVu Sans Mono", "Courier New", Courier, monospace; font-size: 8pt;
    line-height: 1.45; color: #1E293B; }
pre code { background: transparent; border: none; padding: 0; font-size: inherit; color: inherit; }
.codehilite { margin: 12px 0; background: #F8FAFC; border: 1px solid #E2E8F0; border-left: 3px solid #0D7A73;
    border-radius: 4px; }
.codehilite pre { margin: 0; border: none; border-radius: 0; background: transparent; }

/*PYGMENTS*/

hr { border: none; border-top: 1px solid #E2E8F0; margin: 20px 0; }

/* Charts & diagrams */
.document-chart { display: block; margin: 16px 0 20px; text-align: center; break-inside: avoid; }
.document-chart img, .document-chart svg { display: block; margin: 0 auto; height: auto; }

/* Math */
.math-display { display: block; text-align: center; margin: 12px 0; break-inside: avoid; }
.math-display img { display: inline-block; vertical-align: middle; }
.eq-tag { float: right; font-size: 10pt; color: #475569; line-height: 2.2; }
.math-inline { display: inline; }
.math-fallback { font-family: "STIX Two Math", "Cambria Math", "DejaVu Serif", serif; font-style: italic;
    background: #F8FAFC; padding: 0 3px; border-radius: 3px; }
span.math-display .math-fallback { font-size: 11.5pt; padding: 4px 10px; }

/* TOC & footnotes */
.toc { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 6px; padding: 10px 18px; margin: 14px 0;
    break-inside: avoid; }
.toc ul { list-style: none; padding-left: 14px; margin: 2px 0; }
.toc > ul { padding-left: 0; }
.toc a { text-decoration: none; color: #334155; }
.footnote { font-size: 8.5pt; color: #475569; border-top: 1px solid #E2E8F0; margin-top: 24px; }
.footnote hr { display: none; }
sup, sub { font-size: 70%; line-height: 0; }
"""


def _styles() -> str:
    return _DOCUMENT_STYLES.replace("__PAGE__", PAGE_SIZE).replace("/*PYGMENTS*/", _PYGMENTS_CSS)


# --------------------------------------------------------------------------- #
# Public API
# --------------------------------------------------------------------------- #

def _clean_markdown_content(content: str, title: str) -> str:
    """Remove a duplicate top-level title heading if it matches the document title."""
    cleaned: List[str] = []
    title_norm = re.sub(r"\s+", " ", title.strip()).casefold()
    skipped = False
    for line in content.splitlines():
        stripped = line.strip()
        if not skipped and stripped.startswith("# "):
            heading = re.sub(r"\s+", " ", stripped[2:].strip()).casefold()
            if heading == title_norm or not title_norm:
                skipped = True
                continue
        cleaned.append(line)
    return "\n".join(cleaned)


_MD_EXTENSIONS = ["extra", "codehilite", "toc", "sane_lists", "nl2br", "admonition"]
_MD_CONFIG = {"codehilite": {"css_class": "codehilite", "guess_lang": False, "linenums": False}}


def build_document_html(title: str, content: str, generated_at: Optional[datetime] = None, *,
                        rich: bool = True) -> str:
    """Convert Markdown (with math, charts, diagrams) into print-ready HTML for WeasyPrint."""
    content = (content or "").replace("\r\n", "\n").replace("\r", "\n")
    cleaned = _clean_markdown_content(content, title or "")

    html_stash = _Stash("HTML")
    if rich:
        cleaned, html_stash = _process_rich(cleaned, html_stash)

    body_html = markdown.markdown(cleaned, extensions=_MD_EXTENSIONS, extension_configs=_MD_CONFIG)
    body_html = html_stash.unwrap_paragraphs(body_html)
    body_html = html_stash.restore(body_html)
    body_html = _postprocess(body_html)

    if generated_at is None:
        generated_at = datetime.now(timezone.utc)
    date_str = generated_at.strftime("%B %d, %Y")
    safe_title = html.escape((title or "").strip() or "Ionx Document")

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{safe_title}</title>
<meta name="generator" content="Ionx AI Workspace">
<style>
{_styles()}
</style>
</head>
<body>
<div class="document-header">
    <div class="document-eyebrow">Ionx / Document</div>
    <h1 class="document-title">{safe_title}</h1>
    <div class="document-meta">
        <span>Published: {date_str}</span>
        <span>&bull;</span>
        <span>Generated by Ionx AI</span>
    </div>
</div>
<div class="document-body">
{body_html}
</div>
</body>
</html>"""


def build_document_pdf(title: str, content: str, generated_at: Optional[datetime] = None) -> bytes:
    """Render PDF bytes from Markdown. Falls back to plain rendering if rich rendering fails."""
    try:
        html_doc = build_document_html(title=title, content=content, generated_at=generated_at)
        return weasyprint.HTML(string=html_doc).write_pdf()
    except Exception:
        log.exception("Rich PDF rendering failed; retrying without math/chart processing")
        html_doc = build_document_html(title=title, content=content, generated_at=generated_at, rich=False)
        return weasyprint.HTML(string=html_doc).write_pdf()

