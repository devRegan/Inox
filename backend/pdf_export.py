import html
import re
from datetime import datetime, timezone
from typing import List, Optional

import markdown
from pygments.formatters import HtmlFormatter
import weasyprint


# Pygments syntax highlighter styles
_PYGMENTS_CSS = HtmlFormatter(style="friendly", nobackground=True).get_style_defs(".codehilite")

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
"""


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
    cleaned_markdown = _clean_markdown_content(content, title)
    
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
