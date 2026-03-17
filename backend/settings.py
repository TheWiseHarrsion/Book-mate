from __future__ import annotations

import os


def _as_bool(value: str | None, default: bool) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


MEMORY_ENABLED = _as_bool(os.getenv("MEMORY_ENABLED"), True)
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434").rstrip("/")
CHAT_MODEL = os.getenv("BOOKMATE_CHAT_MODEL", "llama3.1:8b")
OLLAMA_TIMEOUT_SECONDS = float(os.getenv("OLLAMA_TIMEOUT_SECONDS", "30"))
OLLAMA_NUM_CTX = int(os.getenv("OLLAMA_NUM_CTX", "2048"))
OLLAMA_NUM_PREDICT = int(os.getenv("OLLAMA_NUM_PREDICT", "220"))
OLLAMA_TEMPERATURE = float(os.getenv("OLLAMA_TEMPERATURE", "0.4"))
EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "nomic-embed-text")
EMBEDDING_DIM = int(os.getenv("EMBEDDING_DIM", "768"))
EMBEDDING_BATCH_SIZE = int(os.getenv("EMBEDDING_BATCH_SIZE", "16"))
EMBEDDING_TIMEOUT_SECONDS = float(os.getenv("EMBEDDING_TIMEOUT_SECONDS", "30"))
EMBEDDING_MAX_RETRIES = int(os.getenv("EMBEDDING_MAX_RETRIES", "2"))
RAG_TOP_K = int(os.getenv("RAG_TOP_K", "4"))
RECENT_CHAT_LIMIT = int(os.getenv("RECENT_CHAT_LIMIT", "8"))
RAG_SOURCE_CHAR_BUDGET = int(os.getenv("RAG_SOURCE_CHAR_BUDGET", "3500"))
ENABLE_HYBRID_RETRIEVAL = _as_bool(os.getenv("ENABLE_HYBRID_RETRIEVAL"), False)
RETRIEVAL_MIN_QUERY_CHARS = int(os.getenv("RETRIEVAL_MIN_QUERY_CHARS", "8"))

# LLM provider switching (keeps Ollama support intact).
# Values: "auto" | "ollama" | "gpt"
LLM_PROVIDER = os.getenv("LLM_PROVIDER", "auto").strip().lower()
GPT_SECRET_KEY = os.getenv("GPT_SECRET_KEY", "").strip()
GPT_BASE_URL = os.getenv("GPT_BASE_URL", "https://api.openai.com/v1").rstrip("/")
GPT_MODEL = os.getenv("GPT_MODEL", "gpt-4o-mini")
GPT_TIMEOUT_SECONDS = float(os.getenv("GPT_TIMEOUT_SECONDS", "30"))
