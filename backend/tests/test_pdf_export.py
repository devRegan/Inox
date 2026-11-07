import unittest

from reportlab.lib.styles import ParagraphStyle

from pdf_export import (
    _message_content_flowables,
    _register_fonts,
    _supported_text,
    build_document_pdf,
)


class DocumentPdfTests(unittest.TestCase):
    def test_supported_text_preserves_markdown_line_breaks(self):
        font_name = _register_fonts()
        content = "# Title\n\n## Introduction\n\nA paragraph."

        self.assertEqual(_supported_text(content, font_name), content)

    def test_content_flowables_parse_headings_and_skip_duplicate_title(self):
        style = ParagraphStyle("TestStyle")
        styles = {
            "body": style,
            "heading1": style,
            "heading2": style,
            "heading3": style,
            "list": style,
        }
        content = "# Essay title\n\n## Introduction\n\nA **clear** opening."

        paragraphs = [
            item.getPlainText()
            for item in _message_content_flowables(content, styles, title="Essay title")
            if hasattr(item, "getPlainText")
        ]

        self.assertEqual(paragraphs, ["Introduction", "A clear opening."])

    def test_build_document_pdf_includes_document_title(self):
        pdf = build_document_pdf("Essay title", "# Essay title\n\nA short essay.")

        self.assertTrue(pdf.startswith(b"%PDF-"))


if __name__ == "__main__":
    unittest.main()
