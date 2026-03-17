from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Protocol

import httpx

from backend.settings import (
    EMBEDDING_BATCH_SIZE,
    EMBEDDING_DIM,
    EMBEDDING_MAX_RETRIES,
    EMBEDDING_MODEL,
    EMBEDDING_TIMEOUT_SECONDS,
    OLLAMA_URL,
)


class EmbeddingUpstreamError(RuntimeError):
    """Raised when embeddings generation fails."""


class EmbeddingsProvider(Protocol):
    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        ...

    def embed_query(self, text: str) -> list[float]:
        ...


@dataclass
class OllamaEmbeddingsProvider:
    base_url: str = OLLAMA_URL
    model: str = EMBEDDING_MODEL
    expected_dim: int = EMBEDDING_DIM
    timeout_seconds: float = EMBEDDING_TIMEOUT_SECONDS
    max_retries: int = EMBEDDING_MAX_RETRIES
    batch_size: int = EMBEDDING_BATCH_SIZE

    def _request(self, path: str, payload: dict) -> dict:
        last_error: Exception | None = None
        for attempt in range(self.max_retries + 1):
            try:
                with httpx.Client(timeout=httpx.Timeout(self.timeout_seconds)) as client:
                    response = client.post(f"{self.base_url}{path}", json=payload)
                if response.status_code != 200:
                    upstream = response.text[:400]
                    hint = ""
                    if "not found" in upstream.lower():
                        hint = f" Pull model first: ollama pull {self.model}."
                    raise EmbeddingUpstreamError(
                        f"Ollama embeddings upstream returned {response.status_code}: {upstream}.{hint}"
                    )
                return response.json()
            except Exception as exc:  # noqa: BLE001
                last_error = exc
                if attempt >= self.max_retries:
                    break
                time.sleep(0.4 * (attempt + 1))
        raise EmbeddingUpstreamError(f"Embedding request failed after retries: {last_error}") from last_error

    def _validate_vector(self, vector: list[float]) -> list[float]:
        if len(vector) != self.expected_dim:
            raise EmbeddingUpstreamError(
                f"Embedding dimension mismatch. Expected {self.expected_dim}, got {len(vector)}."
            )
        return vector

    def _embed_batch(self, texts: list[str]) -> list[list[float]]:
        payload = {"model": self.model, "input": texts}
        data = self._request("/api/embed", payload)
        embeddings = data.get("embeddings")
        if not isinstance(embeddings, list):
            raise EmbeddingUpstreamError("Invalid embeddings payload from Ollama /api/embed.")

        vectors: list[list[float]] = []
        for item in embeddings:
            if not isinstance(item, list):
                raise EmbeddingUpstreamError("Ollama embedding item is not a vector list.")
            vectors.append(self._validate_vector([float(v) for v in item]))
        if len(vectors) != len(texts):
            raise EmbeddingUpstreamError("Embedding count mismatch from Ollama /api/embed.")
        return vectors

    def embed_texts(self, texts: list[str]) -> list[list[float]]:
        cleaned = [text.strip() for text in texts if text.strip()]
        if not cleaned:
            return []

        all_vectors: list[list[float]] = []
        for index in range(0, len(cleaned), self.batch_size):
            batch = cleaned[index : index + self.batch_size]
            all_vectors.extend(self._embed_batch(batch))
        return all_vectors

    def embed_query(self, text: str) -> list[float]:
        cleaned = text.strip()
        if not cleaned:
            raise ValueError("Query text must not be empty.")
        vectors = self.embed_texts([cleaned])
        if not vectors:
            raise EmbeddingUpstreamError("No embedding returned for query.")
        return vectors[0]


def get_embeddings_provider() -> EmbeddingsProvider:
    return OllamaEmbeddingsProvider()
