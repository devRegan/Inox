from datetime import datetime, timezone
import unittest

from pdf_export import (
    _clean_markdown_content,
    build_document_html,
    build_document_pdf,
)


class DocumentPdfTests(unittest.TestCase):
    def test_clean_markdown_skips_matching_title_heading(self):
        content = "# Essay Title\n\n## Section 1\n\nIntroductory text."
        cleaned = _clean_markdown_content(content, "Essay Title")
        self.assertNotIn("# Essay Title", cleaned)
        self.assertIn("## Section 1", cleaned)

    def test_clean_markdown_keeps_different_headings(self):
        content = "# Different Heading\n\nBody text."
        cleaned = _clean_markdown_content(content, "Main Topic")
        self.assertIn("# Different Heading", cleaned)

    def test_build_document_html_contains_header_and_content(self):
        html_out = build_document_html(
            title="Project Report",
            content="## Analysis\n\nEverything is working smoothly.",
            generated_at=datetime(2026, 11, 11, tzinfo=timezone.utc),
        )
        self.assertIn("Project Report", html_out)
        self.assertIn("November 11, 2026", html_out)
        self.assertIn("Analysis", html_out)
        self.assertIn("Everything is working smoothly.", html_out)

    def test_build_document_html_renders_mermaid_bar_and_pie_charts_as_svg(self):
        html_out = build_document_html(
            "Metrics",
            '```mermaid\nbar\ntitle Monthly Players\nxAxis Jan Feb Mar\nyAxis 0 10 20 30\nseries "Players" : 12 20 25\n```\n\n'
            '```mermaid\npie\ntitle Player Direction\n"Increase" : 4\n"Decrease" : 5\n```',
        )

        self.assertEqual(html_out.count("<svg"), 2)
        self.assertIn("Monthly Players", html_out)
        self.assertIn("Player Direction", html_out)
        self.assertIn('aria-label="Player Direction"', html_out)
        self.assertNotIn("<pre>", html_out)

    def test_build_document_pdf_returns_valid_pdf_bytes(self):
        pdf = build_document_pdf(
            "Test Document",
            "# Test Document\n\nThis is a paragraph with **bold** text, `inline code`, and a list:\n\n- Point 1\n- Point 2\n\n| Col A | Col B |\n|---|---|\n| 1 | 2 |\n",
        )
        self.assertTrue(pdf.startswith(b"%PDF-"))
        self.assertGreater(len(pdf), 1000)


if __name__ == "__main__":
    unittest.main()
