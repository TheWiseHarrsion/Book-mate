from __future__ import annotations

import unittest

from backend.services.document_chunking import (
    chunk_blocks,
    hash_chunk_text,
    normalize_chunk_text,
    tiptap_to_blocks,
)


class DocumentChunkingTests(unittest.TestCase):
    def test_tiptap_to_blocks_tracks_heading_path(self) -> None:
        content = {
            "type": "doc",
            "content": [
                {"type": "heading", "attrs": {"level": 1}, "content": [{"type": "text", "text": "Chapter One"}]},
                {"type": "paragraph", "content": [{"type": "text", "text": "The quick brown fox."}]},
                {"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Scene A"}]},
                {"type": "paragraph", "content": [{"type": "text", "text": "Buried fact: cobalt key is 7419."}]},
            ],
        }

        blocks = tiptap_to_blocks(content)
        self.assertEqual(blocks[1].heading_path, "Chapter One")
        self.assertEqual(blocks[3].heading_path, "Chapter One > Scene A")

    def test_chunk_blocks_is_deterministic(self) -> None:
        content = {
            "type": "doc",
            "content": [
                {"type": "heading", "attrs": {"level": 1}, "content": [{"type": "text", "text": "Title"}]},
                {
                    "type": "paragraph",
                    "content": [{"type": "text", "text": " ".join(["alpha"] * 300)}],
                },
            ],
        }
        blocks = tiptap_to_blocks(content)
        first_run = chunk_blocks(blocks, target_chars=180, overlap_ratio=0.1)
        second_run = chunk_blocks(blocks, target_chars=180, overlap_ratio=0.1)

        self.assertEqual([chunk.text for chunk in first_run], [chunk.text for chunk in second_run])
        self.assertEqual([chunk.content_hash for chunk in first_run], [chunk.content_hash for chunk in second_run])
        self.assertGreater(len(first_run), 1)

    def test_hash_uses_normalized_whitespace(self) -> None:
        one = "A   line\nwith\tspacing"
        two = "A line with spacing"
        self.assertEqual(normalize_chunk_text(one), normalize_chunk_text(two))
        self.assertEqual(hash_chunk_text(one), hash_chunk_text(two))


if __name__ == "__main__":
    unittest.main()
