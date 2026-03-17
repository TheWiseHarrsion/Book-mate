from __future__ import annotations

import io
from html import unescape

import mammoth
from bs4 import BeautifulSoup, NavigableString, Tag
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Mm, Pt, RGBColor

DEFAULT_MARGIN_MM = 25.4
PX_TO_MM = 25.4 / 96

PAGE_SIZE_PRESETS_MM: dict[str, tuple[float, float]] = {
    "A4": (210.0, 297.0),
    "A5": (148.0, 210.0),
    "BOOK": (152.4, 228.6),
}


def resolve_page_size_mm(page_size: str | None) -> tuple[float, float]:
    if not page_size:
        return PAGE_SIZE_PRESETS_MM["A4"]
    if page_size.startswith("CUSTOM:"):
        raw = page_size.replace("CUSTOM:", "")
        parts = raw.split("x")
        if len(parts) == 2:
            try:
                width_mm = float(parts[0])
                height_mm = float(parts[1])
                if width_mm > 500 or height_mm > 500:
                    # Backward compatibility for previously stored pixel-based custom sizes.
                    width_mm *= PX_TO_MM
                    height_mm *= PX_TO_MM
                if width_mm >= 120 and height_mm >= 180:
                    return (width_mm, height_mm)
            except ValueError:
                pass
    return PAGE_SIZE_PRESETS_MM.get(page_size, PAGE_SIZE_PRESETS_MM["A4"])


def collect_text_from_tiptap(content: dict) -> str:
    text_nodes: list[str] = []

    def walk(node: dict | list | str | None):
        if isinstance(node, dict):
            if node.get("type") == "text":
                text = str(node.get("text", ""))
                if text:
                    text_nodes.append(text)
            for child in node.get("content", []) or []:
                walk(child)
        elif isinstance(node, list):
            for child in node:
                walk(child)

    walk(content)
    return " ".join(text_nodes)


def calculate_word_count(content: dict) -> int:
    text = collect_text_from_tiptap(content)
    return len([token for token in text.split() if token])


def _parse_font_size_to_pt(raw: str | None, fallback: float) -> float:
    if not raw:
        return fallback
    value = raw.strip().lower()
    try:
        if value.endswith("pt"):
            return float(value[:-2].strip())
        if value.endswith("px"):
            return float(value[:-2].strip()) * 0.75
        return float(value)
    except ValueError:
        return fallback


def _format_pt(value: float) -> str:
    rounded = round(value, 2)
    if float(rounded).is_integer():
        return f"{int(rounded)}pt"
    return f"{rounded}pt"


def normalize_tiptap_font_sizes(content: dict) -> dict:
    def walk(node: object) -> object:
        if isinstance(node, list):
            return [walk(child) for child in node]
        if not isinstance(node, dict):
            return node

        updated: dict = dict(node)
        marks = updated.get("marks")
        if isinstance(marks, list):
            next_marks = []
            for mark in marks:
                if not isinstance(mark, dict):
                    next_marks.append(mark)
                    continue
                if mark.get("type") != "textStyle":
                    next_marks.append(mark)
                    continue
                attrs = mark.get("attrs")
                if not isinstance(attrs, dict):
                    next_marks.append(mark)
                    continue
                raw_font_size = attrs.get("fontSize")
                if not isinstance(raw_font_size, str):
                    next_marks.append(mark)
                    continue
                canonical = _format_pt(_parse_font_size_to_pt(raw_font_size, 12.0))
                next_marks.append(
                    {
                        **mark,
                        "attrs": {
                            **attrs,
                            "fontSize": canonical,
                        },
                    }
                )
            updated["marks"] = next_marks

        nested_content = updated.get("content")
        if isinstance(nested_content, list):
            updated["content"] = [walk(child) for child in nested_content]
        return updated

    normalized = walk(content)
    return normalized if isinstance(normalized, dict) else content


def _parse_line_height(raw: str | None, fallback: float = 1.5) -> float:
    if not raw:
        return fallback
    try:
        value = float(raw)
        if value <= 0:
            return fallback
        return value
    except ValueError:
        return fallback


def _extract_text_style_attrs(marks: list[dict]) -> dict:
    for mark in marks:
        if mark.get("type") == "textStyle":
            attrs = mark.get("attrs")
            if isinstance(attrs, dict):
                return attrs
    return {}


def _extract_highlight_color(marks: list[dict]) -> str | None:
    for mark in marks:
        if mark.get("type") == "highlight":
            attrs = mark.get("attrs")
            if isinstance(attrs, dict):
                color = attrs.get("color")
                if isinstance(color, str):
                    return color
    return None


def _extract_line_height_from_nodes(nodes: list[dict], fallback: float = 1.5) -> float:
    for node in nodes:
        marks = node.get("marks", []) or []
        for mark in marks:
            if mark.get("type") != "textStyle":
                continue
            attrs = mark.get("attrs")
            if not isinstance(attrs, dict):
                continue
            line_height = attrs.get("lineHeight")
            if isinstance(line_height, str):
                return _parse_line_height(line_height, fallback)
    return fallback


def _apply_paragraph_layout(paragraph, node: dict):
    paragraph.paragraph_format.space_before = Pt(0)
    paragraph.paragraph_format.space_after = Pt(6)
    paragraph.paragraph_format.line_spacing = 1.5

    alignment = node.get("attrs", {}).get("textAlign")
    if alignment == "center":
        paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    elif alignment == "right":
        paragraph.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    elif alignment == "justify":
        paragraph.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    else:
        paragraph.alignment = WD_ALIGN_PARAGRAPH.LEFT


def tiptap_json_to_docx_bytes(content: dict, page_size: str | None = "A4") -> bytes:
    document = Document()
    section = document.sections[0]
    width_mm, height_mm = resolve_page_size_mm(page_size)
    section.page_width = Mm(width_mm)
    section.page_height = Mm(height_mm)
    section.left_margin = Mm(DEFAULT_MARGIN_MM)
    section.right_margin = Mm(DEFAULT_MARGIN_MM)
    section.top_margin = Mm(DEFAULT_MARGIN_MM)
    section.bottom_margin = Mm(DEFAULT_MARGIN_MM)

    normal_style = document.styles["Normal"]
    normal_style.font.name = "Times New Roman"
    normal_style.font.size = Pt(12)
    normal_style.paragraph_format.space_before = Pt(0)
    normal_style.paragraph_format.space_after = Pt(6)
    normal_style.paragraph_format.line_spacing = 1.5

    def write_text_runs(paragraph, nodes: list[dict], default_size_pt: float = 12.0):
        for node in nodes:
            node_type = node.get("type")
            if node_type == "hardBreak":
                paragraph.add_run().add_break()
                continue
            if node_type != "text":
                continue
            text = str(node.get("text", ""))
            run = paragraph.add_run(text)
            marks = node.get("marks", []) or []
            text_style_attrs = _extract_text_style_attrs(marks)

            font_family = text_style_attrs.get("fontFamily")
            if isinstance(font_family, str) and font_family.strip():
                normalized = font_family.split(",")[0].strip().strip("'").strip('"')
                if normalized:
                    run.font.name = normalized
            else:
                run.font.name = "Times New Roman"

            font_size = text_style_attrs.get("fontSize")
            run.font.size = Pt(_parse_font_size_to_pt(font_size if isinstance(font_size, str) else None, default_size_pt))

            color = text_style_attrs.get("color")
            if isinstance(color, str) and color.startswith("#") and len(color) == 7:
                run.font.color.rgb = RGBColor.from_string(color[1:].upper())

            highlight_color = _extract_highlight_color(marks)
            if highlight_color and highlight_color.startswith("#") and len(highlight_color) == 7:
                run.font.highlight_color = None

            for mark in marks:
                mark_type = mark.get("type")
                if mark_type == "bold":
                    run.bold = True
                elif mark_type == "italic":
                    run.italic = True
                elif mark_type == "underline":
                    run.underline = True

    for node in content.get("content", []) or []:
        node_type = node.get("type")
        children = node.get("content", []) or []

        if node_type == "heading":
            level = int(node.get("attrs", {}).get("level", 1))
            level = max(1, min(3, level))
            paragraph = document.add_paragraph()
            _apply_paragraph_layout(paragraph, node)
            if level == 1:
                write_text_runs(paragraph, children, default_size_pt=24)
                for run in paragraph.runs:
                    run.bold = True
            elif level == 2:
                write_text_runs(paragraph, children, default_size_pt=18)
            else:
                write_text_runs(paragraph, children, default_size_pt=14)
            continue

        if node_type == "paragraph":
            paragraph = document.add_paragraph()
            _apply_paragraph_layout(paragraph, node)
            paragraph.paragraph_format.line_spacing = _extract_line_height_from_nodes(children, fallback=1.5)
            write_text_runs(paragraph, children, default_size_pt=12)
            continue

        if node_type == "blockquote":
            paragraph = document.add_paragraph()
            _apply_paragraph_layout(paragraph, node)
            paragraph.paragraph_format.left_indent = Pt(18)
            paragraph.paragraph_format.right_indent = Pt(0)
            write_text_runs(paragraph, children, default_size_pt=12)
            continue

        if node_type == "codeBlock":
            paragraph = document.add_paragraph()
            _apply_paragraph_layout(paragraph, node)
            run = paragraph.add_run(collect_text_from_tiptap(node))
            run.font.name = "Courier New"
            run.font.size = Pt(10)
            continue

        if node_type == "horizontalRule":
            document.add_page_break()
            continue

        if node_type == "bulletList":
            for item in children:
                for block in item.get("content", []) or []:
                    paragraph = document.add_paragraph(style="List Bullet")
                    _apply_paragraph_layout(paragraph, block)
                    paragraph.paragraph_format.line_spacing = _extract_line_height_from_nodes(
                        block.get("content", []) or [],
                        fallback=1.5,
                    )
                    write_text_runs(paragraph, block.get("content", []) or [], default_size_pt=12)
            continue

        if node_type == "orderedList":
            for item in children:
                for block in item.get("content", []) or []:
                    paragraph = document.add_paragraph(style="List Number")
                    _apply_paragraph_layout(paragraph, block)
                    paragraph.paragraph_format.line_spacing = _extract_line_height_from_nodes(
                        block.get("content", []) or [],
                        fallback=1.5,
                    )
                    write_text_runs(paragraph, block.get("content", []) or [], default_size_pt=12)
            continue

    if not content.get("content"):
        document.add_paragraph("")

    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


def html_to_tiptap_json(html: str) -> dict:
    soup = BeautifulSoup(html, "html.parser")

    def marks_from_node(node: Tag) -> list[dict]:
        marks: list[dict] = []
        if node.name in {"strong", "b"}:
            marks.append({"type": "bold"})
        if node.name in {"em", "i"}:
            marks.append({"type": "italic"})
        if node.name == "u":
            marks.append({"type": "underline"})
        return marks

    def collect_inline_content(parent: Tag, inherited_marks: list[dict] | None = None) -> list[dict]:
        inherited_marks = inherited_marks or []
        result: list[dict] = []
        for child in parent.children:
            if isinstance(child, NavigableString):
                text = unescape(str(child))
                if text:
                    node: dict = {"type": "text", "text": text}
                    if inherited_marks:
                        node["marks"] = inherited_marks
                    result.append(node)
                continue

            if not isinstance(child, Tag):
                continue

            child_marks = inherited_marks + marks_from_node(child)
            if child.name in {"strong", "b", "em", "i", "u", "span", "a"}:
                result.extend(collect_inline_content(child, child_marks))
                continue

            if child.name == "br":
                result.append({"type": "hardBreak"})
                continue

            result.extend(collect_inline_content(child, inherited_marks))
        return result

    blocks: list[dict] = []
    body = soup.body if soup.body else soup
    for child in body.children:
        if isinstance(child, NavigableString):
            text = str(child).strip()
            if text:
                blocks.append({"type": "paragraph", "content": [{"type": "text", "text": text}]})
            continue

        if not isinstance(child, Tag):
            continue

        if child.name in {"h1", "h2", "h3"}:
            level = int(child.name[1])
            blocks.append(
                {
                    "type": "heading",
                    "attrs": {"level": level},
                    "content": collect_inline_content(child),
                }
            )
            continue

        if child.name == "blockquote":
            blocks.append({"type": "blockquote", "content": collect_inline_content(child)})
            continue

        if child.name == "pre":
            code_text = child.get_text()
            blocks.append(
                {"type": "codeBlock", "content": [{"type": "text", "text": code_text}]}
            )
            continue

        if child.name in {"ul", "ol"}:
            list_type = "bulletList" if child.name == "ul" else "orderedList"
            items: list[dict] = []
            for li in child.find_all("li", recursive=False):
                items.append({"type": "listItem", "content": [{"type": "paragraph", "content": collect_inline_content(li)}]})
            blocks.append({"type": list_type, "content": items})
            continue

        if child.name == "p":
            blocks.append({"type": "paragraph", "content": collect_inline_content(child)})
            continue

    if not blocks:
        blocks.append({"type": "paragraph", "content": [{"type": "text", "text": ""}]})

    return {"type": "doc", "content": blocks}


def docx_to_tiptap_json(file_bytes: bytes) -> dict:
    result = mammoth.convert_to_html(io.BytesIO(file_bytes))
    return html_to_tiptap_json(result.value)
