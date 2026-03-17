"use client";

import { KeyboardEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, Loader2, SendHorizontal } from "lucide-react";
import { getCurrentUser, type DevUser } from "@/lib/auth";
import {
  fetchProjectChatHistory,
  getBookMateMode,
  isBookMateEndpointConfigured,
  requestBookMateProjectReply,
  setBookMateMode,
  type BookMateMode,
  type BookMateRole,
} from "@/lib/bookmate-chat";
import { listProjects, type ProjectRecord } from "@/lib/projects-api";

type UiMessage = {
  id: string;
  role: BookMateRole;
  content: string;
  isError?: boolean;
};

function createId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;
}

const INITIAL_MESSAGES: UiMessage[] = [
  {
    id: "welcome",
    role: "assistant",
    content:
      "Book Mate is in chat mode. It keeps recent context from this conversation.",
  },
];

export default function StatelessChatPanel() {
  const router = useRouter();
  const [messages, setMessages] = useState<UiMessage[]>(INITIAL_MESSAGES);
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [mode, setMode] = useState<BookMateMode>("balanced");
  const [user, setUser] = useState<DevUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const messagesRef = useRef<HTMLDivElement>(null);
  const isConnected = isBookMateEndpointConfigured();

  useEffect(() => {
    setUser(getCurrentUser());
    setMode(getBookMateMode());
    setAuthChecked(true);
  }, []);

  useEffect(() => {
    if (!authChecked) return;
    if (!user) {
      router.replace("/account");
    }
  }, [authChecked, router, user]);

  useEffect(() => {
    if (!authChecked || !user) return;
    let cancelled = false;
    const loadProjects = async () => {
      try {
        const items = await listProjects();
        if (cancelled) return;
        setProjects(items);
        setActiveProjectId((current) => current ?? items[0]?.id ?? null);
      } catch {
        if (cancelled) return;
        setProjects([]);
      }
    };
    void loadProjects();
    return () => {
      cancelled = true;
    };
  }, [authChecked, user]);

  useEffect(() => {
    const element = messagesRef.current;
    if (!element) return;
    element.scrollTop = element.scrollHeight;
  }, [messages, isSending]);

  useEffect(() => {
    if (!activeProjectId) {
      setMessages(INITIAL_MESSAGES);
      return;
    }

    let cancelled = false;
    const loadHistory = async () => {
      try {
        const history = await fetchProjectChatHistory(activeProjectId, 120);
        if (cancelled) return;
        if (!history.length) {
          setMessages(INITIAL_MESSAGES);
          return;
        }
        setMessages(
          history.map((item) => ({
            id: item.id || createId(),
            role: item.role,
            content: item.content,
          })),
        );
      } catch {
        if (cancelled) return;
        setMessages(INITIAL_MESSAGES);
      }
    };

    void loadHistory();
    return () => {
      cancelled = true;
    };
  }, [activeProjectId]);

  const handleSend = async () => {
    if (isSending) return;
    const prompt = draft.trim();
    if (!prompt) return;

    const userMessage: UiMessage = { id: createId(), role: "user", content: prompt };
    setMessages((current) => [...current, userMessage]);
    setDraft("");
    setErrorMessage(null);
    setIsSending(true);

    try {
      if (!activeProjectId) {
        throw new Error("Create or open a project first.");
      }
      const reply = await requestBookMateProjectReply(activeProjectId, prompt, mode);
      setMessages((current) => [...current, { id: createId(), role: "assistant", content: reply }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Book Mate request failed.";
      setErrorMessage(message);
      setMessages((current) => [
        ...current,
        {
          id: createId(),
          role: "assistant",
          content: `Request failed: ${message}`,
          isError: true,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void handleSend();
    }
  };

  if (!authChecked || !user) {
    return null;
  }

  return (
    <section className="mx-auto w-full max-w-6xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <header className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h1 className="app-display text-2xl font-semibold text-slate-900">Book Mate Chat</h1>
          <p className="text-sm text-slate-600">Server memory + retrieval chat for one project at a time.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
            {(["fast", "balanced", "accurate"] as const).map((entry) => (
              <button
                key={entry}
                type="button"
                onClick={() => {
                  setMode(entry);
                  setBookMateMode(entry);
                }}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold capitalize transition ${
                  mode === entry
                    ? "border border-blue-500 bg-blue-300 text-black"
                    : "border border-transparent bg-white text-slate-600 hover:bg-slate-100"
                }`}
              >
                {entry}
              </button>
            ))}
          </div>
          <select
            value={activeProjectId ?? ""}
            onChange={(event) => setActiveProjectId(event.target.value || null)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700"
          >
            <option value="">Select project</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.title}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
            <Bot size={14} />
            {isConnected ? "LLM ready" : "Demo mode"}
          </div>
        </div>
      </header>

      <div ref={messagesRef} className="h-[58vh] space-y-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3">
        {messages.map((message) => {
          const isUser = message.role === "user";
          return (
            <div key={message.id} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
              <article
                className={`max-w-[85%] rounded-xl px-3 py-2 text-sm leading-relaxed ${
                  isUser
                    ? "bg-blue-500 text-white"
                    : message.isError
                      ? "border border-red-200 bg-red-50 text-red-700"
                      : "border border-slate-200 bg-white text-slate-700"
                }`}
              >
                {message.content}
              </article>
            </div>
          );
        })}

        {isSending ? (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600">
              <Loader2 size={14} className="animate-spin" />
              Generating...
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex gap-3 mt-3 space-y-2">
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          rows={1}
          placeholder="Input..."
          className="w-full resize-none rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-blue-400"
        />

        {errorMessage ? <p className="text-xs text-red-600">{errorMessage}</p> : null}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={isSending || !draft.trim()}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-blue-500 bg-blue-300 text-black transition hover:bg-blue-200 disabled:cursor-not-allowed disabled:opacity-60"
            aria-label="Send message"
          >
            <SendHorizontal size={15} />
          </button>
        </div>
      </div>
    </section>
  );
}
