from __future__ import annotations

import time

import httpx

from backend.settings import (
    CHAT_MODEL,
    GPT_BASE_URL,
    GPT_MODEL,
    GPT_SECRET_KEY,
    GPT_TIMEOUT_SECONDS,
    LLM_PROVIDER,
    OLLAMA_NUM_CTX,
    OLLAMA_NUM_PREDICT,
    OLLAMA_TEMPERATURE,
    OLLAMA_TIMEOUT_SECONDS,
    OLLAMA_URL,
)


class LLMUpstreamError(RuntimeError):
    """Raised when the upstream LLM call fails."""


def _resolve_provider() -> str:
    if LLM_PROVIDER in {"ollama", "gpt"}:
        return LLM_PROVIDER
    if GPT_SECRET_KEY:
        return "gpt"
    return "ollama"


def _extract_openai_content(raw_content: object) -> str:
    if isinstance(raw_content, str):
        return raw_content.strip()
    if isinstance(raw_content, list):
        text_parts: list[str] = []
        for item in raw_content:
            if isinstance(item, dict) and item.get("type") == "text" and isinstance(item.get("text"), str):
                text_parts.append(item["text"])
        return "\n".join(part.strip() for part in text_parts if part.strip())
    return ""


def _chat_completion_openai(
    messages: list[dict[str, str]],
    *,
    model: str,
    timeout_seconds: float,
    max_retries: int,
    num_predict: int,
    temperature: float,
) -> str:
    if not GPT_SECRET_KEY:
        raise LLMUpstreamError("GPT provider selected but GPT_SECRET_KEY is missing.")

    payload = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": num_predict,
    }
    headers = {
        "Authorization": f"Bearer {GPT_SECRET_KEY}",
        "Content-Type": "application/json",
    }

    last_error: Exception | None = None
    for attempt in range(max_retries + 1):
        try:
            with httpx.Client(timeout=httpx.Timeout(timeout_seconds)) as client:
                response = client.post(f"{GPT_BASE_URL}/chat/completions", headers=headers, json=payload)
            if response.status_code != 200:
                raise LLMUpstreamError(
                    f"GPT upstream returned {response.status_code}: {response.text[:400]}"
                )
            data = response.json()
            choices = data.get("choices")
            if not isinstance(choices, list) or not choices:
                raise LLMUpstreamError("Invalid GPT payload: missing choices.")
            message = choices[0].get("message") if isinstance(choices[0], dict) else None
            if not isinstance(message, dict):
                raise LLMUpstreamError("Invalid GPT payload: missing message.")
            content = _extract_openai_content(message.get("content"))
            if not content:
                raise LLMUpstreamError("Invalid GPT payload: empty message content.")
            return content
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            if attempt >= max_retries:
                break
            time.sleep(0.5 * (attempt + 1))
    raise LLMUpstreamError(f"GPT completion failed: {last_error}") from last_error


def _chat_completion_ollama(
    messages: list[dict[str, str]],
    *,
    model: str,
    timeout_seconds: float,
    max_retries: int,
    num_ctx: int,
    num_predict: int,
    temperature: float,
) -> str:
    payload = {
        "model": model,
        "stream": False,
        "messages": messages,
        "options": {
            "num_ctx": num_ctx,
            "num_predict": num_predict,
            "temperature": temperature,
        },
    }

    last_error: Exception | None = None
    for attempt in range(max_retries + 1):
        try:
            with httpx.Client(timeout=httpx.Timeout(timeout_seconds)) as client:
                response = client.post(f"{OLLAMA_URL}/api/chat", json=payload)
            if response.status_code != 200:
                raise LLMUpstreamError(
                    f"Ollama upstream returned {response.status_code}: {response.text[:400]}"
                )
            data = response.json()
            message = data.get("message")
            if not isinstance(message, dict):
                raise LLMUpstreamError("Invalid Ollama payload: missing message object.")
            content = message.get("content")
            if not isinstance(content, str) or not content.strip():
                raise LLMUpstreamError("Invalid Ollama payload: missing message content.")
            return content.strip()
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            if attempt >= max_retries:
                break
            time.sleep(0.5 * (attempt + 1))
    raise LLMUpstreamError(f"Ollama completion failed: {last_error}") from last_error


def chat_completion(
    messages: list[dict[str, str]],
    *,
    model: str = CHAT_MODEL,
    timeout_seconds: float = OLLAMA_TIMEOUT_SECONDS,
    max_retries: int = 1,
    num_ctx: int | None = None,
    num_predict: int | None = None,
    temperature: float | None = None,
) -> str:
    chosen_provider = _resolve_provider()
    resolved_num_ctx = OLLAMA_NUM_CTX if num_ctx is None else num_ctx
    resolved_num_predict = OLLAMA_NUM_PREDICT if num_predict is None else num_predict
    resolved_temperature = OLLAMA_TEMPERATURE if temperature is None else temperature

    if chosen_provider == "gpt":
        resolved_model = model if model != CHAT_MODEL else GPT_MODEL
        resolved_timeout = GPT_TIMEOUT_SECONDS if timeout_seconds == OLLAMA_TIMEOUT_SECONDS else timeout_seconds
        return _chat_completion_openai(
            messages,
            model=resolved_model,
            timeout_seconds=resolved_timeout,
            max_retries=max_retries,
            num_predict=resolved_num_predict,
            temperature=resolved_temperature,
        )

    return _chat_completion_ollama(
        messages,
        model=model,
        timeout_seconds=timeout_seconds,
        max_retries=max_retries,
        num_ctx=resolved_num_ctx,
        num_predict=resolved_num_predict,
        temperature=resolved_temperature,
    )
