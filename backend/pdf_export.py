import html
import io
import re
from importlib.resources import files
from pathlib import Path
from threading import Lock
from typing import Any, Dict, Iterable, List, Optional
from urllib.parse import urlsplit

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.pdfmetrics import registerFontFamily
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer


_FONT_LOCK = Lock()


def _register_fonts() -> str:
    with _FONT_LOCK:
        if "IonxSans" in pdfmetrics.getRegisteredFontNames():
            return "IonxSans"
    font_candidates = (
        (
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
        ),
        (
            Path("/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf"),
            Path("/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf"),
        ),
        (
            Path(str(files("reportlab").joinpath("fonts", "Vera.ttf"))),
            Path(str(files("reportlab").joinpath("fonts", "VeraBd.ttf"))),
        ),
    )
    for regular_path, bold_path in font_candidates:
        if regular_path.is_file() and bold_path.is_file():
            with _FONT_LOCK:
                if "IonxSans" not in pdfmetrics.getRegisteredFontNames():
                    pdfmetrics.registerFont(TTFont("IonxSans", str(regular_path)))
                    pdfmetrics.registerFont(TTFont("IonxSans-Bold", str(bold_path)))
                    registerFontFamily(
                        "IonxSans",
                        normal="IonxSans",
                        bold="IonxSans-Bold",
                        italic="IonxSans",
                        boldItalic="IonxSans-Bold",
                    )
                return "IonxSans"
    return "Helvetica"


def _supported_text(text: str, font_name: str) -> str:
    if font_name == "Helvetica":
        return text.encode("cp1252", errors="replace").decode("cp1252")
    font = pdfmetrics.getFont(font_name)
    character_map = font.face.charToGlyph
    return "".join(
        character if ord(character) in character_map else "?"
        for character in text
    )


def _inline_markup(text: str) -> str:
    token_pattern = re.compile(
        r"\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*(.+?)\*\*|__(.+?)__|\*(.+?)\*|_(.+?)_"
    )
    parts: List[str] = []
    position = 0
    for match in token_pattern.finditer(text):
        parts.append(html.escape(text[position : match.start()]))
        label, url, code, bold, bold_alt, italic, italic_alt = match.groups()
        if url is not None:
            if urlsplit(url).scheme.lower() in {"http", "https"}:
                parts.append(
                    f'<link href="{html.escape(url, quote=True)}" color="#315da8">'
                    f"{html.escape(label)}</link>"
                )
            else:
                parts.append(html.escape(match.group(0)))
        elif code is not None:
            parts.append(f'<font name="Courier">{html.escape(code)}</font>')
        elif bold is not None or bold_alt is not None:
            parts.append(f"<b>{html.escape(bold if bold is not None else bold_alt or '')}</b>")
        else:
            parts.append(
                f"<i>{html.escape(italic if italic is not None else italic_alt or '')}</i>"
            )
        position = match.end()
    parts.append(html.escape(text[position:]))
    return "".join(parts)


def _message_content_flowables(
    content: str, styles: Dict[str, ParagraphStyle]
) -> Iterable[Any]:
    lines = content.splitlines()
    code_lines: List[str] = []
    in_code_block = False

    def code_block_flowables() -> List[Any]:
        if not code_lines:
            return []
        markup = "<br/>".join(html.escape(line) for line in code_lines)
        code_lines.clear()
        return [
            Paragraph(markup or " ", styles["code"]),
            Spacer(1, 5),
        ]

    for line in lines:
        if line.strip().startswith("```"):
            if in_code_block:
                yield from code_block_flowables()
            in_code_block = not in_code_block
            continue
        if in_code_block:
            code_lines.append(line)
            continue

        stripped = line.strip()
        if not stripped:
            yield Spacer(1, 4)
            continue
        if re.fullmatch(r"[-*_]{3,}", stripped):
            yield HRFlowable(
                width="100%",
                thickness=0.5,
                color=colors.HexColor("#d8dee8"),
                spaceBefore=5,
                spaceAfter=8,
            )
            continue

        heading = re.match(r"^(#{1,6})\s+(.+)$", stripped)
        if heading:
            yield Paragraph(
                _inline_markup(heading.group(2)),
                styles[f"heading{min(len(heading.group(1)), 3)}"],
            )
            continue

        bullet = re.match(r"^\s*[-*+]\s+(.+)$", line)
        numbered = re.match(r"^\s*\d+[.)]\s+(.+)$", line)
        if bullet:
            yield Paragraph(
                f"&bull;&nbsp;&nbsp;{_inline_markup(bullet.group(1))}",
                styles["body"],
            )
        elif numbered:
            yield Paragraph(_inline_markup(line.strip()), styles["body"])
        else:
            yield Paragraph(_inline_markup(line), styles["body"])

    if in_code_block:
        yield from code_block_flowables()


def _page_footer(canvas: Any, document: Any) -> None:
    canvas.saveState()
    canvas.setStrokeColor(colors.HexColor("#d8dee8"))
    canvas.setLineWidth(0.5)
    canvas.line(0.7 * inch, 0.55 * inch, 7.8 * inch, 0.55 * inch)
    canvas.setFont(
        "IonxSans" if "IonxSans" in pdfmetrics.getRegisteredFontNames() else "Helvetica",
        8,
    )
    canvas.setFillColor(colors.HexColor("#667085"))
    canvas.drawString(0.7 * inch, 0.35 * inch, "Exported from Ionx")
    canvas.drawRightString(7.8 * inch, 0.35 * inch, f"Page {document.page}")
    canvas.restoreState()


def build_chat_pdf(chat: Dict[str, Any], messages: List[Dict[str, Any]]) -> bytes:
    font_name = _register_fonts()
    buffer = io.BytesIO()
    document = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=0.7 * inch,
        leftMargin=0.7 * inch,
        topMargin=0.7 * inch,
        bottomMargin=0.8 * inch,
        title=str(chat.get("title") or "Ionx conversation"),
        author="Ionx",
        subject="Chat conversation export",
    )

    base_styles = getSampleStyleSheet()
    styles = {
        "title": ParagraphStyle(
            "IonxTitle",
            parent=base_styles["Title"],
            fontName=f"{font_name}-Bold" if font_name != "Helvetica" else "Helvetica-Bold",
            fontSize=20,
            leading=25,
            alignment=TA_LEFT,
            textColor=colors.HexColor("#172033"),
            spaceAfter=5,
        ),
        "subtitle": ParagraphStyle(
            "IonxSubtitle",
            parent=base_styles["Normal"],
            fontName=font_name,
            fontSize=9,
            textColor=colors.HexColor("#667085"),
            spaceAfter=16,
        ),
        "speaker": ParagraphStyle(
            "IonxSpeaker",
            parent=base_styles["Normal"],
            fontName=f"{font_name}-Bold" if font_name != "Helvetica" else "Helvetica-Bold",
            fontSize=10,
            leading=13,
            textColor=colors.HexColor("#315da8"),
            spaceBefore=11,
            spaceAfter=4,
            keepWithNext=True,
        ),
        "body": ParagraphStyle(
            "IonxBody",
            parent=base_styles["BodyText"],
            fontName=font_name,
            fontSize=9.5,
            leading=14,
            textColor=colors.HexColor("#202939"),
            spaceAfter=5,
            wordWrap="CJK",
        ),
        "code": ParagraphStyle(
            "IonxCode",
            parent=base_styles["Code"],
            fontName="Courier",
            fontSize=8,
            leading=11,
            textColor=colors.HexColor("#202939"),
            backColor=colors.HexColor("#f2f4f7"),
            borderColor=colors.HexColor("#e4e7ec"),
            borderWidth=0.5,
            borderPadding=6,
            spaceBefore=3,
            spaceAfter=5,
            wordWrap="CJK",
        ),
        "heading1": ParagraphStyle(
            "IonxHeading1",
            parent=base_styles["Heading2"],
            fontName=f"{font_name}-Bold" if font_name != "Helvetica" else "Helvetica-Bold",
            fontSize=14,
            leading=18,
            textColor=colors.HexColor("#172033"),
            spaceBefore=6,
            spaceAfter=5,
        ),
        "heading2": ParagraphStyle(
            "IonxHeading2",
            parent=base_styles["Heading3"],
            fontName=f"{font_name}-Bold" if font_name != "Helvetica" else "Helvetica-Bold",
            fontSize=12,
            leading=16,
            textColor=colors.HexColor("#172033"),
            spaceBefore=5,
            spaceAfter=4,
        ),
        "heading3": ParagraphStyle(
            "IonxHeading3",
            parent=base_styles["Heading4"],
            fontName=f"{font_name}-Bold" if font_name != "Helvetica" else "Helvetica-Bold",
            fontSize=10,
            leading=14,
            textColor=colors.HexColor("#172033"),
            spaceBefore=4,
            spaceAfter=3,
        ),
    }

    title = _supported_text(
        str(chat.get("title") or "Ionx conversation"), font_name
    )
    exported_messages = [
        message for message in messages if message.get("role") in {"user", "assistant"}
    ]
    story: List[Any] = [
        Paragraph(_inline_markup(title), styles["title"]),
        Paragraph(
            f"{len(exported_messages)} messages &nbsp;&bull;&nbsp; "
            f"Created {html.escape(_supported_text(str(chat.get('created_at') or ''), font_name))}",
            styles["subtitle"],
        ),
    ]

    for message in exported_messages:
        role = message.get("role")
        speaker = "You" if role == "user" else "Ionx"
        story.append(Paragraph(speaker, styles["speaker"]))
        story.extend(
            _message_content_flowables(
                _supported_text(str(message.get("content") or ""), font_name),
                styles,
            )
        )

        sources = message.get("sources")
        if isinstance(sources, list):
            for source in sources:
                if not isinstance(source, dict):
                    continue
                source_url = source.get("url")
                source_title = source.get("title") or source_url
                if (
                    not isinstance(source_url, str)
                    or urlsplit(source_url).scheme.lower() not in {"http", "https"}
                ):
                    continue
                story.append(
                    Paragraph(
                        f'<link href="{html.escape(source_url, quote=True)}" '
                        f'color="#315da8">{html.escape(_supported_text(str(source_title), font_name))}</link>',
                        styles["body"],
                    )
                )

    document.build(story, onFirstPage=_page_footer, onLaterPages=_page_footer)
    return buffer.getvalue()
