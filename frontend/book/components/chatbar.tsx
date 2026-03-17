'use client'

import Image from "next/image";
import { KeyboardEvent, useEffect, useRef, useState } from "react";
import {
  Loader2,
  PanelLeftClose,
  PanelRightClose,
  SendHorizontal,
} from "lucide-react";
import {
  fetchProjectChatHistory,
  getBookMateMode,
  requestBookMateProjectReply,
  setBookMateMode,
  type BookMateMode,
  type BookMateMessage,
} from "@/lib/bookmate-chat";
import {
  EDITOR_TOOLBAR_STATE_EVENT,
  type EditorToolbarStateDetail,
} from "@/lib/editor-toolbar-events";

type ChatBarProps = {
  lockedCollapsed?: boolean;
  projectId?: string | null;
};

type UiChatMessage = BookMateMessage & {
  id: string;
  error?: boolean;
};

const INITIAL_ASSISTANT_MESSAGE: UiChatMessage = {
  id: "welcome",
  role: "assistant",
  content: "Hey, I am Book Mate. Ask me to brainstorm, rewrite, summarize, or improve your draft.",
};

function createMessageId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;
}

export default function ChatBar({ lockedCollapsed = false, projectId }: ChatBarProps) {
  const [collapsed, setCollapsed] = useState(lockedCollapsed);
  const [messages, setMessages] = useState<UiChatMessage[]>([INITIAL_ASSISTANT_MESSAGE]);
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(projectId ?? null);
  const [mode, setMode] = useState<BookMateMode>("balanced");

  const isCollapsed = lockedCollapsed || collapsed;
  const asideRef = useRef<HTMLElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const updateRightRailOffset = () => {
      const rail = asideRef.current;
      if (!rail) return;
      const rect = rail.getBoundingClientRect();
      const occupiedWidth = Math.max(0, window.innerWidth - rect.left + 12);
      document.documentElement.style.setProperty("--right-rail-offset", `${Math.round(occupiedWidth)}px`);
    };

    updateRightRailOffset();
    const observer = new ResizeObserver(updateRightRailOffset);
    if (asideRef.current) {
      observer.observe(asideRef.current);
    }
    window.addEventListener("resize", updateRightRailOffset);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateRightRailOffset);
      document.documentElement.style.setProperty("--right-rail-offset", "0px");
    };
  }, [isCollapsed]);

  useEffect(() => {
    const list = messagesRef.current;
    if (!list) return;
    list.scrollTop = list.scrollHeight;
  }, [messages, isSending]);

  useEffect(() => {
    setMode(getBookMateMode());
  }, []);

  useEffect(() => {
    if (!activeProjectId) {
      setMessages([INITIAL_ASSISTANT_MESSAGE]);
      return;
    }

    let cancelled = false;
    const loadHistory = async () => {
      try {
        const history = await fetchProjectChatHistory(activeProjectId, 120);
        if (cancelled) return;
        if (!history.length) {
          setMessages([INITIAL_ASSISTANT_MESSAGE]);
          return;
        }
        setMessages(
          history.map((item) => ({
            id: item.id || createMessageId(),
            role: item.role,
            content: item.content,
          })),
        );
      } catch {
        if (cancelled) return;
        setMessages([INITIAL_ASSISTANT_MESSAGE]);
      }
    };

    void loadHistory();
    return () => {
      cancelled = true;
    };
  }, [activeProjectId]);

  useEffect(() => {
    setActiveProjectId(projectId ?? null);
  }, [projectId]);

  useEffect(() => {
    const onToolbarState = (event: Event) => {
      const detail = (event as CustomEvent<EditorToolbarStateDetail>).detail;
      setActiveProjectId(detail.state.projectId);
    };
    window.addEventListener(EDITOR_TOOLBAR_STATE_EVENT, onToolbarState);
    return () => {
      window.removeEventListener(EDITOR_TOOLBAR_STATE_EVENT, onToolbarState);
    };
  }, []);

  const handleSend = async () => {
    if (isSending) return;
    const userText = draft.trim();
    if (!userText) return;

    const userMessage: UiChatMessage = {
      id: createMessageId(),
      role: "user",
      content: userText,
    };

    setMessages((current) => [...current, userMessage]);
    setDraft("");
    setErrorMessage(null);
    setIsSending(true);

    try {
      if (!activeProjectId) {
        throw new Error("Open a project in the writer before chatting.");
      }
      const reply = await requestBookMateProjectReply(activeProjectId, userText, mode);
      const assistantMessage: UiChatMessage = {
        id: createMessageId(),
        role: "assistant",
        content: reply,
      };
      setMessages((current) => [...current, assistantMessage]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Book Mate request failed.";
      setErrorMessage(message);
      setMessages((current) => [
        ...current,
        {
          id: createMessageId(),
          role: "assistant",
          error: true,
          content: `I could not respond right now: ${message}`,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleComposerKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void handleSend();
    }
  };

  return (
    <aside
      ref={asideRef}
      style={{
        top: "calc(var(--top-nav-height, 56px) + 12px)",
        height: "calc(100vh - var(--top-nav-height, 56px) - 24px)",
      }}
      className={`app-ui fixed right-3 z-30 flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] transition-all duration-300 ${
        isCollapsed ? "w-[84px]" : "w-[360px]"
      }`}
    >
      {!lockedCollapsed ? (
        <div className="mb-4 flex items-center gap-2">
          <button
            onClick={() => setCollapsed((prev) => !prev)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-slate-50 text-slate-600 transition-all duration-300 hover:border-slate-400 hover:text-slate-900"
            aria-label={isCollapsed ? "Expand chat panel" : "Collapse chat panel"}
            type="button"
          >
            {!isCollapsed && <PanelRightClose size={18} className="cursor-pointer" />}
            {isCollapsed && <PanelLeftClose size={18} className="cursor-pointer" />}
          </button>

          {!isCollapsed ? (
            <div className="relative h-25 w-[255px]">
              <Image
                src="/logo_book_wordmark_tight.png"
                alt="Book Mate"
                fill
                priority
                unoptimized
                className="object-contain object-left"
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {isCollapsed ? (
        <div>

        </div>
      ) : (
        <>
          <div className="mb-3 border-t border-slate-200" />
          <div className="mb-3 flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
            {(["fast", "balanced", "accurate"] as const).map((entry) => (
              <button
                key={entry}
                type="button"
                onClick={() => {
                  setMode(entry);
                  setBookMateMode(entry);
                }}
                className={`flex-1 rounded-md px-2 py-1 text-[11px] font-semibold capitalize transition ${
                  mode === entry
                    ? "border border-blue-500 bg-blue-300 text-black"
                    : "border border-transparent bg-white text-slate-600 hover:bg-slate-100"
                }`}
              >
                {entry}
              </button>
            ))}
          </div>

          <div
            ref={messagesRef}
            className="flex-1 space-y-2 overflow-y-auto px-1"
          >
            {messages.map((message) => {
              const isUser = message.role === "user";
              return (
                <div key={message.id} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[90%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
                      isUser
                        ? "bg-blue-500 text-white"
                        : message.error
                          ? "border border-red-200 bg-red-50 text-red-700"
                          : "border border-slate-200 bg-slate-50 text-slate-700"
                    }`}
                  >
                    {message.content}
                  </div>
                </div>
              );
            })}

            {isSending ? (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
                  <Loader2 size={13} className="animate-spin" />
                  Book Mate is thinking...
                </div>
              </div>
            ) : null}
          </div>

          <div className="mt-3">
            <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white p-1.5 pr-1">
              <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleComposerKeyDown}
              placeholder="Input.."
              className="w-full bg-transparent px-2 py-1 text-xs text-slate-800 outline-none placeholder:text-slate-400"
            />
              <button
                type="button"
                onClick={() => void handleSend()}
                disabled={isSending || !draft.trim()}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-blue-500 bg-blue-300 text-black transition hover:bg-blue-200 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <SendHorizontal size={13} />
              </button>
            </div>

            {errorMessage ? <p className="mt-2 text-[11px] text-red-600">{errorMessage}</p> : null}
          </div>
        </>
      )}
    </aside>
  );
}
