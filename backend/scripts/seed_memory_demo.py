from __future__ import annotations

import sys
from uuid import UUID

from backend.database import SessionLocal
from backend.models import Project


DEMO_CONTENT = {
    "type": "doc",
    "content": [
        {"type": "heading", "attrs": {"level": 1}, "content": [{"type": "text", "text": "Demo Memory Manuscript"}]},
        {
            "type": "paragraph",
            "content": [
                {
                    "type": "text",
                    "text": "Hidden verification fact: The lighthouse codeword is SABLE-47 and appears only once.",
                }
            ],
        },
        {
            "type": "paragraph",
            "content": [
                {
                    "type": "text",
                    "text": "Use this project to verify retrieval-augmented responses after indexing.",
                }
            ],
        },
    ],
}


def main() -> int:
    if len(sys.argv) != 2:
        print("Usage: python -m backend.scripts.seed_memory_demo <user_uuid>")
        return 1

    user_id = UUID(sys.argv[1])
    db = SessionLocal()
    try:
        project = Project(
            user_id=user_id,
            title="Memory Demo Project",
            content=DEMO_CONTENT,
            page_size="A4",
            status="draft",
            word_count=0,
            version=1,
        )
        db.add(project)
        db.commit()
        db.refresh(project)
        print(f"Created project: {project.id}")
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
