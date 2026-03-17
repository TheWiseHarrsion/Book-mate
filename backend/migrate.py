from __future__ import annotations

from sqlalchemy import inspect

from backend.database import engine
from backend.settings import EMBEDDING_DIM


def _has_table(table_name: str) -> bool:
    inspector = inspect(engine)
    return inspector.has_table(table_name)


def ensure_vector_extension() -> None:
    with engine.begin() as connection:
        connection.exec_driver_sql("CREATE EXTENSION IF NOT EXISTS vector")


def ensure_projects_version_column() -> None:
    if not _has_table("projects"):
        return

    inspector = inspect(engine)
    project_columns = {column["name"] for column in inspector.get_columns("projects")}
    if "version" in project_columns:
        return

    with engine.begin() as connection:
        connection.exec_driver_sql(
            "ALTER TABLE projects ADD COLUMN version INTEGER NOT NULL DEFAULT 1"
        )


def ensure_indexes() -> None:
    inspector = inspect(engine)
    project_indexes = (
        {index["name"] for index in inspector.get_indexes("projects")}
        if inspector.has_table("projects")
        else set()
    )
    version_indexes = (
        {index["name"] for index in inspector.get_indexes("project_versions")}
        if inspector.has_table("project_versions")
        else set()
    )

    with engine.begin() as connection:
        if inspector.has_table("projects") and "ix_projects_user_updated_at_desc" not in project_indexes:
            connection.exec_driver_sql(
                "CREATE INDEX ix_projects_user_updated_at_desc ON projects (user_id, updated_at DESC)"
            )
        if inspector.has_table("project_versions") and "ix_project_versions_project_created_at_desc" not in version_indexes:
            connection.exec_driver_sql(
                "CREATE INDEX ix_project_versions_project_created_at_desc ON project_versions (project_id, created_at DESC)"
            )


def ensure_memory_tables() -> None:
    embedding_dim = EMBEDDING_DIM
    if embedding_dim <= 0:
        raise RuntimeError("EMBEDDING_DIM must be a positive integer.")

    with engine.begin() as connection:
        connection.exec_driver_sql("CREATE EXTENSION IF NOT EXISTS vector")
        if not _has_table("projects"):
            return
        connection.exec_driver_sql(
            f"""
            CREATE TABLE IF NOT EXISTS project_chunks (
              id uuid PRIMARY KEY,
              project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
              chunk_index integer NOT NULL,
              heading_path text NULL,
              text text NOT NULL,
              content_hash text NOT NULL,
              embedding vector({embedding_dim}) NOT NULL,
              updated_at timestamptz NOT NULL DEFAULT now(),
              CONSTRAINT uq_project_chunks_project_chunk_index UNIQUE (project_id, chunk_index)
            )
            """
        )
        connection.exec_driver_sql(
            """
            CREATE TABLE IF NOT EXISTS project_memory (
              project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
              summary text NOT NULL DEFAULT '',
              outline jsonb NOT NULL DEFAULT '{}'::jsonb,
              entities jsonb NOT NULL DEFAULT '{}'::jsonb,
              style_guide jsonb NOT NULL DEFAULT '{}'::jsonb,
              updated_at timestamptz NOT NULL DEFAULT now()
            )
            """
        )
        connection.exec_driver_sql(
            """
            CREATE TABLE IF NOT EXISTS chat_messages (
              id uuid PRIMARY KEY,
              project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
              role text NOT NULL,
              content text NOT NULL,
              created_at timestamptz NOT NULL DEFAULT now()
            )
            """
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_project_chunks_project_id ON project_chunks (project_id)"
        )
        connection.exec_driver_sql(
            "CREATE INDEX IF NOT EXISTS ix_chat_messages_project_created_at_desc ON chat_messages (project_id, created_at DESC)"
        )
        connection.exec_driver_sql(
            """
            CREATE INDEX IF NOT EXISTS ix_project_chunks_embedding_cosine
            ON project_chunks
            USING hnsw (embedding vector_cosine_ops)
            """
        )


def run_migrations() -> None:
    ensure_vector_extension()
    ensure_projects_version_column()
    ensure_indexes()
    ensure_memory_tables()


if __name__ == "__main__":
    run_migrations()
    print("Migration complete.")
