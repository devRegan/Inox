import html
import io
import re
from importlib.resources import files
from pathlib import Path
from threading import Lock
from typing import Any, Dict, Iterable, List
from urllib.parse import urlsplit

from reportlab.lib import colors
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
        character
        if character in "\n\r\t" or ord(character) in character_map
        else "?"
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
    content: str, styles: Dict[str, ParagraphStyle], title: str = ""
) -> Iterable[Any]:
    lines = content.splitlines()
    code_lines: List[str] = []
    paragraph_lines: List[str] = []
    in_code_block = False
    title_heading_skipped = False

    def paragraph_flowable() -> List[Any]:
        if not paragraph_lines:
            return []
        text = " ".join(line.strip() for line in paragraph_lines)
        paragraph_lines.clear()
        return [Paragraph(_inline_markup(text), styles["body"])]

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
            else:
                yield from paragraph_flowable()
            in_code_block = not in_code_block
            continue
        if in_code_block:
            code_lines.append(line)
            continue

        stripped = line.strip()
        if not stripped:
            yield from paragraph_flowable()
            yield Spacer(1, 6)
            continue
        if re.fullmatch(r"[-*_]{3,}", stripped):
            yield from paragraph_flowable()
            yield HRFlowable(
                width="100%",
                thickness=1,
                color=colors.HexColor("#d7e4ea"),
                spaceBefore=8,
                spaceAfter=12,
            )
            continue

        heading = re.match(r"^(#{1,6})\s+(.+)$", stripped)
        if heading:
            yield from paragraph_flowable()
            heading_text = heading.group(2).strip()
            if (
                not title_heading_skipped
                and len(heading.group(1)) == 1
                and title
                and re.sub(r"\s+", " ", heading_text).casefold()
                == re.sub(r"\s+", " ", title.strip()).casefold()
            ):
                title_heading_skipped = True
                continue
            yield Paragraph(
                _inline_markup(heading_text),
                styles[f"heading{min(len(heading.group(1)), 3)}"],
            )
            continue

        bullet = re.match(r"^\s*[-*+]\s+(.+)$", line)
        numbered = re.match(r"^\s*(\d+)[.)]\s+(.+)$", line)
        if bullet or numbered:
            yield from paragraph_flowable()
            marker, item_text = (
                ("&bull;", bullet.group(1))
                if bullet
                else (f"{numbered.group(1)}.", numbered.group(2))
            )
            yield Paragraph(
                f'<font color="#0D7A73">{marker}</font>&nbsp;&nbsp;'
                f"{_inline_markup(item_text)}",
                styles["list"],
            )
        else:
            paragraph_lines.append(line)

    yield from paragraph_flowable()
    if in_code_block:
        yield from code_block_flowables()


def _page_footer(canvas: Any, document: Any) -> None:
    canvas.saveState()
    font_name = (
        "IonxSans"
        if "IonxSans" in pdfmetrics.getRegisteredFontNames()
        else "Helvetica"
    )
    if document.page > 1:
        canvas.setFont(font_name, 8)
        canvas.setFillColor(colors.HexColor("#64748B"))
        canvas.drawString(
            0.72 * inch,
            letter[1] - 0.48 * inch,
            str(getattr(document, "_ionx_title", "Ionx Document"))[:90],
        )
        canvas.setStrokeColor(colors.HexColor("#D7E4EA"))
        canvas.setLineWidth(0.6)
        canvas.line(
            0.72 * inch,
            letter[1] - 0.58 * inch,
            letter[0] - 0.72 * inch,
            letter[1] - 0.58 * inch,
        )
    canvas.setStrokeColor(colors.HexColor("#d8dee8"))
    canvas.setLineWidth(0.5)
    canvas.line(0.72 * inch, 0.55 * inch, letter[0] - 0.72 * inch, 0.55 * inch)
    canvas.setFont(font_name, 8)
    canvas.setFillColor(colors.HexColor("#667085"))
    canvas.drawString(0.72 * inch, 0.35 * inch, "IONX  ·  DOCUMENT")
    canvas.drawRightString(
        letter[0] - 0.72 * inch, 0.35 * inch, f"Page {document.page}"
    )
    canvas.restoreState()


def build_document_pdf(title: str, content: str) -> bytes:
    font_name = _register_fonts()
    buffer = io.BytesIO()
    document = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=0.78 * inch,
        leftMargin=0.78 * inch,
        topMargin=0.82 * inch,
        bottomMargin=0.8 * inch,
        title=title,
        author="Ionx",
        subject="AI-generated document",
    )
    document._ionx_title = title

    base_styles = getSampleStyleSheet()
    styles = {
        "body": ParagraphStyle(
            "IonxBody",
            parent=base_styles["BodyText"],
            fontName=font_name,
            fontSize=10.5,
            leading=17,
            textColor=colors.HexColor("#344256"),
            spaceAfter=7,
            wordWrap="CJK",
        ),
        "list": ParagraphStyle(
            "IonxList",
            parent=base_styles["BodyText"],
            fontName=font_name,
            fontSize=10.2,
            leading=16,
            textColor=colors.HexColor("#344256"),
            leftIndent=16,
            firstLineIndent=-14,
            spaceAfter=4,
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
            fontSize=17,
            leading=22,
            textColor=colors.HexColor("#0D625F"),
            spaceBefore=15,
            spaceAfter=8,
        ),
        "heading2": ParagraphStyle(
            "IonxHeading2",
            parent=base_styles["Heading3"],
            fontName=f"{font_name}-Bold" if font_name != "Helvetica" else "Helvetica-Bold",
            fontSize=13,
            leading=18,
            textColor=colors.HexColor("#1B3552"),
            spaceBefore=11,
            spaceAfter=6,
        ),
        "heading3": ParagraphStyle(
            "IonxHeading3",
            parent=base_styles["Heading4"],
            fontName=f"{font_name}-Bold" if font_name != "Helvetica" else "Helvetica-Bold",
            fontSize=11,
            leading=16,
            textColor=colors.HexColor("#334155"),
            spaceBefore=8,
            spaceAfter=4,
        ),
        "eyebrow": ParagraphStyle(
            "IonxEyebrow",
            parent=base_styles["Normal"],
            fontName=f"{font_name}-Bold" if font_name != "Helvetica" else "Helvetica-Bold",
            fontSize=8,
            leading=11,
            textColor=colors.HexColor("#0D7A73"),
            spaceAfter=8,
        ),
        "document_title": ParagraphStyle(
            "IonxDocumentTitle",
            parent=base_styles["Title"],
            fontName=f"{font_name}-Bold" if font_name != "Helvetica" else "Helvetica-Bold",
            fontSize=26,
            leading=32,
            textColor=colors.HexColor("#172B45"),
            alignment=0,
            spaceAfter=15,
        ),
    }

    story = [
        Paragraph("IONX  /  DOCUMENT", styles["eyebrow"]),
        Paragraph(html.escape(_supported_text(title, font_name)), styles["document_title"]),
        HRFlowable(
            width="100%",
            thickness=3,
            color=colors.HexColor("#0D7A73"),
            spaceBefore=0,
            spaceAfter=18,
        ),
    ]
    story.extend(
        _message_content_flowables(
            _supported_text(content, font_name), styles, title=title
        )
    )

    document.build(story, onFirstPage=_page_footer, onLaterPages=_page_footer)
    return buffer.getvalue()
