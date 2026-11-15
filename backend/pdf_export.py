import html
import math
import re
from datetime import datetime, timezone
from typing import List, Optional

import markdown
from pygments.formatters import HtmlFormatter
import weasyprint


# Pygments syntax highlighter styles
_PYGMENTS_CSS = HtmlFormatter(style="friendly", nobackground=True).get_style_defs(".codehilite")
_MERMAID_BLOCK_PATTERN = re.compile(r"```mermaid\s*\n(.*?)```", re.IGNORECASE | re.DOTALL)
_UNFENCED_CHART_PATTERN = re.compile(
    r"(?:^|\n)(?:%%\{[^\n\r]*\}%%\s*\n)?((?:pie|bar|xychart-beta|xychart)\b[^\n]*\n(?:[ \t]*(?:title|xAxis|yAxis|series|[\"'\w][^:\n]*:[ \t]*[0-9])[^\n]*\n*)+)",
    re.IGNORECASE,
)

_DOCUMENT_STYLES = f"""
@page {{
    size: letter;
    margin: 24mm 20mm 24mm 20mm;
    @top-left {{
        content: "IONX DOCUMENT";
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
        font-size: 7.5pt;
        font-weight: 700;
        letter-spacing: 0.12em;
        color: #0D7A73;
    }}
    @top-right {{
        content: string(doc-title);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
        font-size: 7.5pt;
        color: #64748B;
        text-overflow: ellipsis;
        white-space: nowrap;
    }}
    @bottom-left {{
        content: "Generated with Ionx AI Workspace";
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
        font-size: 7.5pt;
        color: #94A3B8;
    }}
    @bottom-right {{
        content: "Page " counter(page) " of " counter(pages);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
        font-size: 7.5pt;
        color: #64748B;
        font-weight: 600;
    }}
}}

body {{
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    font-size: 10pt;
    line-height: 1.65;
    color: #1E293B;
    background-color: #FFFFFF;
    margin: 0;
    padding: 0;
}}

/* Header Banner */
.document-header {{
    border-bottom: 2.5px solid #0D7A73;
    padding-bottom: 12px;
    margin-bottom: 24px;
}}

.document-eyebrow {{
    font-size: 8pt;
    font-weight: 700;
    letter-spacing: 0.14em;
    color: #0D7A73;
    text-transform: uppercase;
    margin-bottom: 6px;
}}

.document-title {{
    string-set: doc-title content();
    font-size: 24pt;
    font-weight: 800;
    line-height: 1.2;
    color: #0F172A;
    margin: 0 0 10px 0;
}}

.document-meta {{
    font-size: 8pt;
    color: #64748B;
    display: flex;
    gap: 16px;
}}

/* Headings */
h1, h2, h3, h4, h5, h6 {{
    color: #0F172A;
    font-weight: 700;
    line-height: 1.3;
    margin-top: 22px;
    margin-bottom: 8px;
    break-after: avoid;
    break-inside: avoid;
}}

h1 {{
    font-size: 16pt;
    color: #0D625F;
    border-bottom: 1px solid #E2E8F0;
    padding-bottom: 4px;
}}

h2 {{
    font-size: 13pt;
    color: #1E293B;
}}

h3 {{
    font-size: 11pt;
    color: #334155;
}}

p {{
    margin: 0 0 10px 0;
    orphans: 3;
    widows: 3;
}}

/* Links */
a {{
    color: #0D7A73;
    text-decoration: underline;
    text-decoration-thickness: 0.5px;
}}

/* Lists */
ul, ol {{
    margin: 0 0 12px 0;
    padding-left: 22px;
}}

li {{
    margin-bottom: 4px;
}}

li::marker {{
    color: #0D7A73;
    font-weight: 700;
}}

/* Blockquotes */
blockquote {{
    margin: 14px 0;
    padding: 10px 16px;
    background-color: #F8FAFC;
    border-left: 3.5px solid #0D7A73;
    border-radius: 0 6px 6px 0;
    color: #334155;
    font-style: italic;
    break-inside: avoid;
}}

blockquote p:last-child {{
    margin-bottom: 0;
}}

/* Tables */
table {{
    width: 100%;
    border-collapse: collapse;
    margin: 16px 0;
    font-size: 9pt;
    break-inside: avoid;
}}

th, td {{
    padding: 8px 12px;
    text-align: left;
    border-bottom: 1px solid #E2E8F0;
}}

th {{
    background-color: #F1F5F9;
    color: #0F172A;
    font-weight: 700;
    border-top: 1px solid #CBD5E1;
    border-bottom: 2px solid #CBD5E1;
    text-transform: uppercase;
    font-size: 8pt;
    letter-spacing: 0.05em;
}}

tr:nth-child(even) td {{
    background-color: #F8FAFC;
}}

/* Code Blocks & Inline Code */
code {{
    font-family: "JetBrains Mono", "Courier New", Courier, monospace;
    font-size: 8.5pt;
    background-color: #F1F5F9;
    color: #0F172A;
    padding: 1.5px 4.5px;
    border-radius: 4px;
    border: 1px solid #E2E8F0;
}}

pre {{
    margin: 12px 0;
    padding: 12px 14px;
    background-color: #F8FAFC;
    border: 1px solid #E2E8F0;
    border-left: 3px solid #0D7A73;
    border-radius: 4px;
    overflow-x: auto;
    font-family: "JetBrains Mono", "Courier New", Courier, monospace;
    font-size: 8pt;
    line-height: 1.45;
    color: #1E293B;
    break-inside: avoid;
}}

pre code {{
    background: transparent;
    border: none;
    padding: 0;
    font-size: inherit;
    color: inherit;
}}

.codehilite {{
    margin: 12px 0;
    background-color: #F8FAFC;
    border: 1px solid #E2E8F0;
    border-left: 3px solid #0D7A73;
    border-radius: 4px;
    break-inside: avoid;
}}

.codehilite pre {{
    margin: 0;
    border: none;
    border-radius: 0;
    background: transparent;
}}

{_PYGMENTS_CSS}

/* Horizontal Rule */
hr {{
    border: none;
    border-top: 1px solid #E2E8F0;
    margin: 20px 0;
}}

.document-chart {{
    margin: 18px 0 22px;
    break-inside: avoid;
}}

.document-chart svg {{
    display: block;
    width: 100%;
    height: auto;
}}
"""


def _mermaid_title(lines: List[str], fallback: str) -> str:
    for line in lines:
        match = re.match(r"\s*title\s+(.+?)\s*$", line, re.IGNORECASE)
        if match:
            return match.group(1).strip().strip('"')
    return fallback


def _render_mermaid_pie(lines: List[str]) -> Optional[str]:
    values = [
        (match.group(1), float(match.group(2)))
        for line in lines
        if (match := re.search(r'"([^\"]+)"\s*:\s*([0-9]+(?:\.[0-9]+)?)', line))
    ]
    if not values or sum(value for _, value in values) <= 0:
        return None

    colors = ["#0D7A73", "#F59E0B", "#2563EB", "#DB5275", "#64748B"]
    center_x, center_y, radius = 180, 175, 112
    total = sum(value for _, value in values)
    angle = -math.pi / 2
    slices = []
    legend = []
    for index, (label, value) in enumerate(values):
        next_angle = angle + (value / total * 2 * math.pi)
        start_x = center_x + radius * math.cos(angle)
        start_y = center_y + radius * math.sin(angle)
        end_x = center_x + radius * math.cos(next_angle)
        end_y = center_y + radius * math.sin(next_angle)
        large_arc = 1 if next_angle - angle > math.pi else 0
        color = colors[index % len(colors)]
        slices.append(
            f'<path d="M {center_x} {center_y} L {start_x:.2f} {start_y:.2f} '
            f'A {radius} {radius} 0 {large_arc} 1 {end_x:.2f} {end_y:.2f} Z" '
            f'fill="{color}" stroke="#FFFFFF" stroke-width="2"/>'
        )
        legend_y = 120 + index * 36
        legend.append(
            f'<rect x="365" y="{legend_y - 11}" width="12" height="12" rx="2" fill="{color}"/>'
            f'<text x="386" y="{legend_y}" font-size="14" fill="#334155">'
            f'{html.escape(label)} ({value:g})</text>'
        )
        angle = next_angle

    title = html.escape(_mermaid_title(lines, "Pie Chart"))
    return (
        '<div class="document-chart"><svg xmlns="http://www.w3.org/2000/svg" '
        'viewBox="0 0 620 350" role="img" aria-label="'
        f'{title}"><text x="24" y="34" font-size="20" font-weight="700" '
        f'fill="#0F172A">{title}</text>{"".join(slices)}{"".join(legend)}</svg></div>'
    )


def _axis_labels(line: str) -> List[str]:
    value = re.sub(r"^\s*(?:xAxis|x[- ]axis)\s*", "", line, flags=re.IGNORECASE)
    quoted = re.findall(r'"([^"]+)"', value)
    if quoted:
        return quoted
    return [part.strip("[],") for part in value.split() if part.strip("[],")]


def _render_mermaid_xychart(lines: List[str]) -> Optional[str]:
    labels: List[str] = []
    values: List[float] = []
    axis_max: Optional[float] = None
    for line in lines:
        if re.match(r"\s*x(?:Axis|[- ]axis)\b", line, re.IGNORECASE):
            labels = _axis_labels(line)
        if re.match(r"\s*y(?:Axis|[- ]axis)\b", line, re.IGNORECASE):
            ticks = re.findall(r"-?\d+(?:\.\d+)?", line)
            if ticks:
                axis_max = float(ticks[-1])
        if re.match(r"\s*(?:series\b|bar\b|line\b)", line, re.IGNORECASE):
            numbers = re.findall(r"(?<![A-Za-z])[-+]?\d+(?:\.\d+)?", line)
            if numbers:
                values = [float(number) for number in numbers]
    if not values:
        return None

    if not labels or len(labels) != len(values):
        labels = [str(index + 1) for index in range(len(values))]
    chart_max = axis_max if axis_max and axis_max >= max(values) else math.ceil(max(values) / 10) * 10
    chart_max = max(chart_max, 1)
    title = html.escape(_mermaid_title(lines, "Monthly Values"))
    width, height = 640, 350
    left, right, top, bottom = 56, 20, 58, 62
    plot_width, plot_height = width - left - right, height - top - bottom
    grid = []
    tick_count = 5
    for index in range(tick_count + 1):
        value = chart_max * index / tick_count
        y = top + plot_height * (1 - index / tick_count)
        grid.append(
            f'<line x1="{left}" y1="{y:.2f}" x2="{width - right}" y2="{y:.2f}" '
            'stroke="#E2E8F0" stroke-width="1"/>'
            f'<text x="{left - 10}" y="{y + 4:.2f}" text-anchor="end" '
            f'font-size="11" fill="#64748B">{value:g}</text>'
        )
    slot_width = plot_width / len(values)
    bar_width = min(36, slot_width * 0.62)
    bars = []
    for index, (label, value) in enumerate(zip(labels, values)):
        bar_height = max(0, value / chart_max * plot_height)
        x = left + slot_width * index + (slot_width - bar_width) / 2
        y = top + plot_height - bar_height
        bars.append(
            f'<rect x="{x:.2f}" y="{y:.2f}" width="{bar_width:.2f}" '
            f'height="{bar_height:.2f}" rx="3" fill="#0D7A73"/>'
            f'<text x="{x + bar_width / 2:.2f}" y="{height - 31}" text-anchor="middle" '
            f'font-size="10" fill="#475569">{html.escape(label)}</text>'
        )
    return (
        '<div class="document-chart"><svg xmlns="http://www.w3.org/2000/svg" '
        'viewBox="0 0 640 350" role="img" aria-label="'
        f'{title}"><text x="24" y="32" font-size="20" font-weight="700" '
        f'fill="#0F172A">{title}</text>{"".join(grid)}{"".join(bars)}</svg></div>'
    )


def _render_mermaid_chart(source: str) -> Optional[str]:
    lines = [line.strip() for line in source.splitlines() if line.strip()]
    if any(line.lower() == "pie" or line.lower().startswith("pie ") for line in lines):
        return _render_mermaid_pie(lines)
    if any(line.lower() in {"bar", "xychart-beta", "xychart"} for line in lines):
        return _render_mermaid_xychart(lines)
    return None


def _render_mermaid_blocks(content: str) -> str:
    def replace_chart(match: re.Match[str]) -> str:
        return _render_mermaid_chart(match.group(1)) or match.group(0)

    content = _MERMAID_BLOCK_PATTERN.sub(replace_chart, content)

    def replace_unfenced(match: re.Match[str]) -> str:
        chart_svg = _render_mermaid_chart(match.group(1))
        return f"\n\n{chart_svg}\n\n" if chart_svg else match.group(0)

    content = _UNFENCED_CHART_PATTERN.sub(replace_unfenced, content)
    return content


def _clean_markdown_content(content: str, title: str) -> str:
    """
    Remove duplicate top-level title heading from the markdown body
    if it matches or approximates the document title.
    """
    lines = content.splitlines()
    cleaned_lines: List[str] = []
    title_norm = re.sub(r"\s+", " ", title.strip()).casefold()
    title_skipped = False

    for line in lines:
        stripped = line.strip()
        if not title_skipped and stripped.startswith("# "):
            heading_text = stripped[2:].strip()
            heading_norm = re.sub(r"\s+", " ", heading_text).casefold()
            if heading_norm == title_norm or not title_norm:
                title_skipped = True
                continue
        cleaned_lines.append(line)

    return "\n".join(cleaned_lines)


def build_document_html(title: str, content: str, generated_at: Optional[datetime] = None) -> str:
    """
    Converts Markdown document content into high-fidelity HTML
    ready for WeasyPrint PDF conversion.
    """
    cleaned_markdown = _render_mermaid_blocks(_clean_markdown_content(content, title))
    
    # Render markdown with GitHub Flavored Markdown-like extensions
    body_html = markdown.markdown(
        cleaned_markdown,
        extensions=[
            "extra",
            "codehilite",
            "tables",
            "toc",
            "sane_lists",
            "nl2br",
        ],
        extension_configs={
            "codehilite": {
                "css_class": "codehilite",
                "guess_lang": False,
                "linenums": False,
            }
        },
    )

    if generated_at is None:
        generated_at = datetime.now(timezone.utc)
    date_str = generated_at.strftime("%B %d, %Y")

    safe_title = html.escape(title.strip() or "Ionx Document")

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{safe_title}</title>
<style>
{_DOCUMENT_STYLES}
</style>
</head>
<body>
<div class="document-header">
    <div class="document-eyebrow">Ionx / Document</div>
    <h1 class="document-title">{safe_title}</h1>
    <div class="document-meta">
        <span>Published: {date_str}</span>
        <span>•</span>
        <span>Generated by Ionx AI</span>
    </div>
</div>
<div class="document-body">
{body_html}
</div>
</body>
</html>"""


def build_document_pdf(title: str, content: str) -> bytes:
    """
    Renders high-quality PDF bytes from markdown using WeasyPrint.
    """
    html_doc = build_document_html(title=title, content=content)
    return weasyprint.HTML(string=html_doc).write_pdf()
