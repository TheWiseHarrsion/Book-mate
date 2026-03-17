'use client'

import { useCallback, useEffect, useRef, useState } from "react";
import { PiExportFill } from "react-icons/pi";
import { BsHighlighter } from "react-icons/bs";
import { GiRobotAntennas, GiBookmarklet } from "react-icons/gi";
import {
  CloudCheck,
  FolderHeart,
  Undo,
  Redo,
  Search,
  SpellCheck,
  Bold,
  Italic,
  Underline,
  MessageSquarePlus,
  ImagePlusIcon,
  TextAlignStart,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignJustify,
  ListChevronsUpDown,
  List,
  ListOrdered,
  ListIndentDecrease,
  Pilcrow,
  ChevronDown,
  PanelTopClose,
  PanelBottomClose,
  Pencil,
} from "lucide-react";
import {
  EDITOR_TOOLBAR_STATE_EVENT,
  dispatchEditorAlignment,
  dispatchEditorFormat,
  dispatchEditorFileAction,
  dispatchEditorDocumentSearch,
  dispatchEditorProjectTitle,
  dispatchEditorToolbarCommand,
  type EditorBlockType,
  type EditorFormatDetail,
  type EditorToolbarStateDetail,
  type EditorFileAction,
  type SaveStatus,
  type EditorTextAlign,
  type EditorToolbarCommand,
  type ToolbarCommandState,
} from "@/lib/editor-toolbar-events";

const FONT_OPTIONS = [
  { label: "Inter", value: "Inter, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Times New Roman", value: "'Times New Roman', serif" },
  { label: "Monospace", value: "ui-monospace, SFMono-Regular, Menlo, monospace" },
];

const FONT_SIZE_OPTIONS = ["12", "14", "16", "18", "20", "24", "32"];
const TEXT_TYPE_OPTIONS: { label: string; value: EditorBlockType }[] = [
  { label: "Title", value: "title" },
  { label: "Subtitle", value: "subtitle" },
  { label: "Body", value: "body" },
  { label: "Quote", value: "quote" },
  { label: "Code Block", value: "codeBlock" },
];
const HIGHLIGHT_SWATCHES = ["#fef08a", "#86efac", "#93c5fd", "#f9a8d4"];

function normalizeColorForInput(value: string | null, fallback = "#111827") {
  if (!value) return fallback;
  const lower = value.toLowerCase().trim();
  if (/^#[0-9a-f]{6}$/.test(lower)) return lower;
  if (/^#[0-9a-f]{3}$/.test(lower)) {
    const r = lower[1];
    const g = lower[2];
    const b = lower[3];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  const match = lower.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
  if (!match) return fallback;
  const [r, g, b] = match.slice(1).map((channel) =>
    Math.max(0, Math.min(255, Number.parseInt(channel, 10))),
  );
  return `#${[r, g, b].map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}

type SidebarProps = {
  onToolbarCommand?: (command: EditorToolbarCommand) => void;
  onDocumentSearch?: (query: string) => void;
  onFileAction?: (action: EditorFileAction) => void;
  onAlignmentChange?: (alignment: EditorTextAlign) => void;
  currentAlignment?: EditorTextAlign;
  activeCommands?: Partial<Record<EditorToolbarCommand, boolean>>;
};

export default function Sidebar({
  onToolbarCommand,
  onDocumentSearch,
  onFileAction,
  onAlignmentChange,
  currentAlignment = "left",
  activeCommands = {},
}: SidebarProps) {
  const headerRef = useRef<HTMLElement>(null);
  const fileMenuRef = useRef<HTMLDivElement>(null);
  const alignMenuRef = useRef<HTMLDivElement>(null);
  const textTypeMenuRef = useRef<HTMLDivElement>(null);
  const fontFamilyMenuRef = useRef<HTMLDivElement>(null);
  const fontSizeMenuRef = useRef<HTMLDivElement>(null);
  const [bookTitle, setBookTitle] = useState("Untitled Document");
  const [liveProjectTitle, setLiveProjectTitle] = useState("Untitled Document");
  const [isTitleEditing, setIsTitleEditing] = useState(false);
  const [documentSearchQuery, setDocumentSearchQuery] = useState("");
  const [isFileMenuOpen, setIsFileMenuOpen] = useState(false);
  const [isAlignMenuOpen, setIsAlignMenuOpen] = useState(false);
  const [isTextTypeMenuOpen, setIsTextTypeMenuOpen] = useState(false);
  const [isFontFamilyMenuOpen, setIsFontFamilyMenuOpen] = useState(false);
  const [isFontSizeMenuOpen, setIsFontSizeMenuOpen] = useState(false);
  const [liveActiveCommands, setLiveActiveCommands] = useState<ToolbarCommandState>({});
  const [liveDisabledCommands, setLiveDisabledCommands] = useState<ToolbarCommandState>({});
  const [liveAlignment, setLiveAlignment] = useState<EditorTextAlign | null>(null);
  const [liveSaveStatus, setLiveSaveStatus] = useState<SaveStatus>("saved");
  const [liveFontFamily, setLiveFontFamily] = useState("'Times New Roman', serif");
  const [liveFontSize, setLiveFontSize] = useState("12");
  const [liveHighlightColor, setLiveHighlightColor] = useState<string | null>(null);
  const [liveBlockType, setLiveBlockType] = useState<EditorBlockType>("body");
  const [liveWordCount, setLiveWordCount] = useState(0);
  const [liveIndexStatus, setLiveIndexStatus] = useState<"idle" | "indexing" | "done" | "error">("idle");
  const [liveIndexMessage, setLiveIndexMessage] = useState<string | null>(null);
  const [isHighlightPickerOpen, setIsHighlightPickerOpen] = useState(false);
  const [isTopSectionHidden, setIsTopSectionHidden] = useState(false);
  const titleDebounceRef = useRef<number | null>(null);

  useEffect(() => {
    const updateTopNavHeight = () => {
      const height = headerRef.current?.offsetHeight ?? 0;
      document.documentElement.style.setProperty("--top-nav-height", `${height}px`);
    };

    updateTopNavHeight();

    const resizeObserver = new ResizeObserver(updateTopNavHeight);
    if (headerRef.current) {
      resizeObserver.observe(headerRef.current);
    }
    window.addEventListener("resize", updateTopNavHeight);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", updateTopNavHeight);
    };
  }, []);

  useEffect(() => {
    const onToolbarState = (event: Event) => {
      const detail = (event as CustomEvent<EditorToolbarStateDetail>).detail;
      setLiveActiveCommands(detail.state.activeCommands);
      setLiveDisabledCommands(detail.state.disabledCommands);
      setLiveAlignment(detail.state.currentAlignment);
      setLiveSaveStatus(detail.state.saveStatus);
      setLiveProjectTitle(detail.state.projectTitle);
      if (!isTitleEditing) {
        setBookTitle(detail.state.projectTitle || "Untitled Document");
      }
      setLiveFontFamily(detail.state.activeFontFamily);
      setLiveFontSize(detail.state.activeFontSize);
      setLiveHighlightColor(detail.state.activeHighlightColor);
      setLiveBlockType(detail.state.activeBlockType);
      setLiveWordCount(detail.state.wordCount);
      setLiveIndexStatus(detail.state.indexStatus);
      setLiveIndexMessage(detail.state.indexMessage);
      setIsHighlightPickerOpen(Boolean(detail.state.activeCommands.highlight));
    };

    window.addEventListener(EDITOR_TOOLBAR_STATE_EVENT, onToolbarState);
    return () => {
      window.removeEventListener(EDITOR_TOOLBAR_STATE_EVENT, onToolbarState);
    };
  }, [isTitleEditing]);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (fileMenuRef.current && !fileMenuRef.current.contains(target)) {
        setIsFileMenuOpen(false);
      }
      if (alignMenuRef.current && !alignMenuRef.current.contains(target)) {
        setIsAlignMenuOpen(false);
      }
      if (textTypeMenuRef.current && !textTypeMenuRef.current.contains(target)) {
        setIsTextTypeMenuOpen(false);
      }
      if (fontFamilyMenuRef.current && !fontFamilyMenuRef.current.contains(target)) {
        setIsFontFamilyMenuOpen(false);
      }
      if (fontSizeMenuRef.current && !fontSizeMenuRef.current.contains(target)) {
        setIsFontSizeMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, []);

  const handleToolbarCommand = (command: EditorToolbarCommand) => {
    if (command === "highlight") {
      setIsHighlightPickerOpen((prev) => !prev);
    }
    onToolbarCommand?.(command);
    dispatchEditorToolbarCommand(command);
  };

  const handleDocumentSearch = () => {
    const query = documentSearchQuery.trim();
    if (!query) return;
    onDocumentSearch?.(query);
    dispatchEditorDocumentSearch(query);
  };

  const handleFileAction = (action: EditorFileAction) => {
    setIsFileMenuOpen(false);
    onFileAction?.(action);
    dispatchEditorFileAction(action);
  };

  const handleAlignmentChange = (alignment: EditorTextAlign) => {
    setIsAlignMenuOpen(false);
    onAlignmentChange?.(alignment);
    dispatchEditorAlignment(alignment);
  };

  const effectiveAlignment = liveAlignment ?? currentAlignment;
  const effectiveActiveCommands = { ...activeCommands, ...liveActiveCommands };
  const effectiveDisabledCommands = liveDisabledCommands;
  const highlightColorForInput = normalizeColorForInput(liveHighlightColor, "#fef08a");

  const handleFormatAction = (detail: EditorFormatDetail) => {
    dispatchEditorFormat(detail);
  };

  const submitProjectTitle = useCallback((rawTitle: string) => {
    const nextTitle = rawTitle.trim();
    if (!nextTitle || nextTitle === liveProjectTitle) return;
    dispatchEditorProjectTitle(nextTitle);
  }, [liveProjectTitle]);

  useEffect(() => {
    if (!isTitleEditing) return;
    if (titleDebounceRef.current) {
      window.clearTimeout(titleDebounceRef.current);
    }
    titleDebounceRef.current = window.setTimeout(() => {
      submitProjectTitle(bookTitle);
    }, 500);

    return () => {
      if (titleDebounceRef.current) {
        window.clearTimeout(titleDebounceRef.current);
      }
    };
  }, [bookTitle, isTitleEditing, submitProjectTitle]);

  const activeTextTypeLabel =
    TEXT_TYPE_OPTIONS.find((option) => option.value === liveBlockType)?.label ?? "Body";
  const activeFontFamilyLabel =
    FONT_OPTIONS.find((option) => option.value === liveFontFamily)?.label ?? "Times New Roman";
  const activeFontSizeLabel = `${liveFontSize}pt`;

  const handleMenuAction = (item: string) => {
    if (item === "Edit") {
      dispatchEditorToolbarCommand("focusEditor");
      return;
    }
    if (item === "View") {
      dispatchEditorToolbarCommand("focusEditor");
      return;
    }
    if (item === "Insert") {
      dispatchEditorToolbarCommand("insertLink");
      return;
    }
    if (item === "Format") {
      dispatchEditorToolbarCommand("paragraph");
      return;
    }
    if (item === "Tools") {
      dispatchEditorToolbarCommand("spellcheck");
      return;
    }
    if (item === "Guide") {
      window.open("https://tiptap.dev/docs/editor/getting-started/overview", "_blank");
    }
  };

  return (
    <header ref={headerRef} className="app-ui sticky top-0 z-40 px-3 pt-3">
      <nav className="rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-[0_8px_24px_rgba(15,23,42,0.06)] backdrop-blur">
        <div className="flex flex-col gap-3">
          {!isTopSectionHidden ? (
            <div
              className={`relative isolate flex flex-wrap items-start justify-between gap-3 rounded-2xl border p-3 transition-all duration-300 ${
                liveIndexStatus === "indexing"
                  ? "border-blue-400 shadow-[0_0_0_1px_rgba(59,130,246,0.38),0_0_22px_rgba(59,130,246,0.35)]"
                  : "border-slate-400"
              }`}
            >
              {liveIndexStatus === "indexing" ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-[2px] rounded-2xl border border-blue-300/80 shadow-[0_0_30px_rgba(59,130,246,0.4)] animate-pulse"
                />
              ) : null}
              <div className="flex min-w-0 items-start gap-3">
                <div className="mt-1 flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
                  <GiBookmarklet size={36} />
                </div>

                <div className="flex min-w-0 flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={bookTitle}
                      onChange={(event) => setBookTitle(event.target.value)}
                      onFocus={() => setIsTitleEditing(true)}
                      onBlur={() => {
                        setIsTitleEditing(false);
                        submitProjectTitle(bookTitle);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          setIsTitleEditing(false);
                          submitProjectTitle(bookTitle);
                          (event.currentTarget as HTMLInputElement).blur();
                        }
                      }}
                      className="app-display w-[320px] max-w-[60vw] truncate rounded-xl border border-slate-200 bg-white px-4 py-2 text-lg font-semibold text-slate-800 outline-none transition focus:border-blue-300"
                      aria-label="Book title"
                    />
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                      <CloudCheck size={14} />
                      {liveSaveStatus === "saving" ? "Saving..." : "Saved"}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600">
                      <FolderHeart size={14} />
                      {liveWordCount} words
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600">
                      A4
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1 text-sm text-slate-600">
                    <div className="relative" ref={fileMenuRef}>
                      <button
                        type="button"
                        aria-haspopup="menu"
                        aria-expanded={isFileMenuOpen}
                        onClick={() => setIsFileMenuOpen((prev) => !prev)}
                        className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 font-medium text-slate-700 transition hover:bg-white hover:text-slate-900"
                      >
                        File
                        <ChevronDown
                          size={14}
                          className={`transition-transform duration-200 ${isFileMenuOpen ? "rotate-180" : "rotate-0"}`}
                        />
                      </button>

                      <div
                        role="menu"
                        className={`absolute left-0 top-[calc(100%+8px)] z-50 min-w-[180px] origin-top rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-[0_14px_30px_rgba(15,23,42,0.14)] backdrop-blur transition-all duration-200 ${
                          isFileMenuOpen
                            ? "visible translate-y-0 scale-100 opacity-100"
                            : "invisible -translate-y-1 scale-95 opacity-0 pointer-events-none"
                        }`}
                      >
                        <FileMenuItem label="New" onSelect={() => handleFileAction("new")} />
                        <FileMenuItem label="Import" onSelect={() => handleFileAction("import")} />
                        <FileMenuItem label="Save" onSelect={() => handleFileAction("save")} />
                        <FileMenuItem label="Open" onSelect={() => handleFileAction("open")} />
                      </div>
                    </div>

                    {["Edit", "View", "Insert", "Format", "Tools", "Guide"].map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => handleMenuAction(item)}
                        className="rounded-md px-2.5 py-1.5 transition hover:bg-white hover:text-slate-900"
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                  {liveIndexMessage ? (
                    <p
                      className={`text-xs ${
                        liveIndexStatus === "error" ? "text-red-600" : "text-slate-500"
                      }`}
                    >
                      {liveIndexMessage}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center gap-2 self-center">
                <button
                  type="button"
                  onClick={() => dispatchEditorFileAction("index")}
                  className={`inline-flex h-8 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition ${
                    liveIndexStatus === "indexing"
                      ? "border-blue-400 bg-blue-50 text-blue-700"
                      : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-100"
                  }`}
                >
                  <GiRobotAntennas size={15} />
                  {liveIndexStatus === "indexing" ? "Indexing..." : "Read/Index Document"}
                </button>
                <button
                  type="button"
                  onClick={() => dispatchEditorFileAction("export")}
                  className="inline-flex h-8 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
                >
                  <PiExportFill size={16} />
                  Export
                </button>
                <button
                  type="button"
                  onClick={() => setIsTopSectionHidden(true)}
                  className="inline-flex h-8 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
                >
                  <PanelTopClose size={16} />
                </button>
              </div>
            </div>
          ) : (
            <div
              className={`relative isolate flex items-center justify-between gap-3 rounded-xl border bg-slate-50 px-3 py-2 transition-all duration-300 ${
                liveIndexStatus === "indexing"
                  ? "border-blue-400 shadow-[0_0_0_1px_rgba(59,130,246,0.32),0_0_18px_rgba(59,130,246,0.32)]"
                  : "border-slate-300"
              }`}
            >
              {liveIndexStatus === "indexing" ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-[2px] rounded-xl border border-blue-300/80 shadow-[0_0_22px_rgba(59,130,246,0.35)] animate-pulse"
                />
              ) : null}
              <div className="min-w-0">
                <p className="truncate text-[11px] font-semibold text-slate-800">{liveProjectTitle || "Untitled Document"}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                    <CloudCheck size={11} />
                    {liveSaveStatus === "saving" ? "Saving..." : "Saved"}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-600">
                    <FolderHeart size={11} />
                    {liveWordCount}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => dispatchEditorToolbarCommand("focusEditor")}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
                  aria-label="Edit in document"
                >
                  <Pencil size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsTopSectionHidden(false)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
                  aria-label="Show top toolbar"
                >
                  <PanelBottomClose size={16} />
                </button>
              </div>
            </div>
          )}

          <div className="app-ui flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-gray-100 p-2 text-[11px] font-medium leading-none text-slate-700">
            <div className="mr-1 flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-black">
              <Search size={16} />
              <input
                type="text"
                value={documentSearchQuery}
                onChange={(event) => setDocumentSearchQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    handleDocumentSearch();
                  }
                }}
                placeholder="Search document..."
                className="w-32 bg-transparent text-[11px] text-slate-700 outline-none placeholder:text-slate-400"
                aria-label="Search in document"
              />
            </div>
            <button
              type="button"
              onClick={handleDocumentSearch}
              className="mr-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:text-slate-900"
            >
              Find
            </button>

            <div className="mx-1 h-5 w-px bg-slate-300" />

            <div className="relative" ref={textTypeMenuRef}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={isTextTypeMenuOpen}
                onClick={() => {
                  setIsTextTypeMenuOpen((prev) => !prev);
                  setIsFontFamilyMenuOpen(false);
                  setIsFontSizeMenuOpen(false);
                }}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50"
              >
                {activeTextTypeLabel}
                <ChevronDown
                  size={13}
                  className={`transition-transform duration-200 ${isTextTypeMenuOpen ? "rotate-180" : "rotate-0"}`}
                />
              </button>
              <div
                role="menu"
                className={`absolute left-0 top-[calc(100%+8px)] z-50 min-w-[170px] origin-top rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-[0_14px_30px_rgba(15,23,42,0.14)] backdrop-blur transition-all duration-200 ${
                  isTextTypeMenuOpen
                    ? "visible translate-y-0 scale-100 opacity-100"
                    : "invisible -translate-y-1 scale-95 opacity-0 pointer-events-none"
                }`}
              >
                {TEXT_TYPE_OPTIONS.map((option) => {
                  const active = option.value === liveBlockType;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        handleFormatAction({ kind: "blockType", value: option.value });
                        setIsTextTypeMenuOpen(false);
                      }}
                      className={`flex w-full items-center rounded-lg px-3 py-2 text-left text-[11px] font-medium transition ${
                        active
                          ? "bg-blue-100 text-blue-700"
                          : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="relative" ref={fontFamilyMenuRef}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={isFontFamilyMenuOpen}
                onClick={() => {
                  setIsFontFamilyMenuOpen((prev) => !prev);
                  setIsTextTypeMenuOpen(false);
                  setIsFontSizeMenuOpen(false);
                }}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50"
              >
                {activeFontFamilyLabel}
                <ChevronDown
                  size={13}
                  className={`transition-transform duration-200 ${isFontFamilyMenuOpen ? "rotate-180" : "rotate-0"}`}
                />
              </button>
              <div
                role="menu"
                className={`absolute left-0 top-[calc(100%+8px)] z-50 min-w-[190px] origin-top rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-[0_14px_30px_rgba(15,23,42,0.14)] backdrop-blur transition-all duration-200 ${
                  isFontFamilyMenuOpen
                    ? "visible translate-y-0 scale-100 opacity-100"
                    : "invisible -translate-y-1 scale-95 opacity-0 pointer-events-none"
                }`}
              >
                {FONT_OPTIONS.map((option) => {
                  const active = option.value === liveFontFamily;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        handleFormatAction({ kind: "fontFamily", value: option.value });
                        setIsFontFamilyMenuOpen(false);
                      }}
                      className={`flex w-full items-center rounded-lg px-3 py-2 text-left text-[11px] font-medium transition ${
                        active
                          ? "bg-blue-100 text-blue-700"
                          : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="relative" ref={fontSizeMenuRef}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={isFontSizeMenuOpen}
                onClick={() => {
                  setIsFontSizeMenuOpen((prev) => !prev);
                  setIsTextTypeMenuOpen(false);
                  setIsFontFamilyMenuOpen(false);
                }}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50"
              >
                {activeFontSizeLabel}
                <ChevronDown
                  size={13}
                  className={`transition-transform duration-200 ${isFontSizeMenuOpen ? "rotate-180" : "rotate-0"}`}
                />
              </button>
              <div
                role="menu"
                className={`absolute left-0 top-[calc(100%+8px)] z-50 min-w-[110px] origin-top rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-[0_14px_30px_rgba(15,23,42,0.14)] backdrop-blur transition-all duration-200 ${
                  isFontSizeMenuOpen
                    ? "visible translate-y-0 scale-100 opacity-100"
                    : "invisible -translate-y-1 scale-95 opacity-0 pointer-events-none"
                }`}
              >
                {FONT_SIZE_OPTIONS.map((size) => {
                  const active = size === liveFontSize;
                  return (
                    <button
                      key={size}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        handleFormatAction({ kind: "fontSize", value: size });
                        setIsFontSizeMenuOpen(false);
                      }}
                      className={`flex w-full items-center rounded-lg px-3 py-2 text-left text-[11px] font-medium transition ${
                        active
                          ? "bg-blue-100 text-blue-700"
                          : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                      }`}
                    >
                      {size}pt
                    </button>
                  );
                })}
              </div>
            </div>

            <ToolButton
              label="Undo"
              command="undo"
              onCommand={handleToolbarCommand}
              active={Boolean(effectiveActiveCommands.undo)}
              disabled={Boolean(effectiveDisabledCommands.undo)}
            >
              <Undo size={16} />
            </ToolButton>
            <ToolButton
              label="Redo"
              command="redo"
              onCommand={handleToolbarCommand}
              active={Boolean(effectiveActiveCommands.redo)}
              disabled={Boolean(effectiveDisabledCommands.redo)}
            >
              <Redo size={16} />
            </ToolButton>
            <ToolButton
              label="Spellcheck"
              command="spellcheck"
              onCommand={handleToolbarCommand}
              active={Boolean(effectiveActiveCommands.spellcheck)}
              disabled={Boolean(effectiveDisabledCommands.spellcheck)}
            >
              <SpellCheck size={16} />
            </ToolButton>

            <Divider />

            <ToolButton
              label="Bold"
              command="bold"
              onCommand={handleToolbarCommand}
              active={Boolean(effectiveActiveCommands.bold)}
              disabled={Boolean(effectiveDisabledCommands.bold)}
            >
              <Bold size={16} />
            </ToolButton>
            <ToolButton
              label="Italic"
              command="italic"
              onCommand={handleToolbarCommand}
              active={Boolean(effectiveActiveCommands.italic)}
              disabled={Boolean(effectiveDisabledCommands.italic)}
            >
              <Italic size={16} />
            </ToolButton>
            <ToolButton
              label="Underline"
              command="underline"
              onCommand={handleToolbarCommand}
              active={Boolean(effectiveActiveCommands.underline)}
              disabled={Boolean(effectiveDisabledCommands.underline)}
            >
              <Underline size={16} />
            </ToolButton>
            <ToolButton
              label="Highlight"
              command="highlight"
              onCommand={handleToolbarCommand}
              active={Boolean(effectiveActiveCommands.highlight)}
              disabled={Boolean(effectiveDisabledCommands.highlight)}
            >
              <BsHighlighter size={14} />
            </ToolButton>

            {isHighlightPickerOpen && (
              <div className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1 py-1">
                {HIGHLIGHT_SWATCHES.map((color) => (
                  <button
                    key={color}
                    type="button"
                    title={`Highlight ${color}`}
                    onClick={() => handleFormatAction({ kind: "highlightColor", value: color })}
                    className={`h-4 w-4 rounded-full border ${
                      liveHighlightColor !== null &&
                      normalizeColorForInput(liveHighlightColor, "#fef08a") === normalizeColorForInput(color)
                        ? "border-slate-900 ring-1 ring-slate-500"
                        : "border-slate-300"
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Custom highlight color"
                  value={highlightColorForInput}
                  onChange={(event) =>
                    handleFormatAction({
                      kind: "highlightColor",
                      value: event.target.value,
                    })
                  }
                  className="h-6 w-7 cursor-pointer rounded border border-slate-200 bg-white p-0.5"
                />
                <button
                  type="button"
                  onClick={() => handleFormatAction({ kind: "clearHighlight" })}
                  className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Clear
                </button>
              </div>
            )}

            <Divider />

            <ToolButton
              label="Comment"
              command="comment"
              onCommand={handleToolbarCommand}
              active={Boolean(effectiveActiveCommands.comment)}
              disabled={Boolean(effectiveDisabledCommands.comment)}
            >
              <MessageSquarePlus size={16} />
            </ToolButton>
            <ToolButton
              label="Image"
              command="image"
              onCommand={handleToolbarCommand}
              active={Boolean(effectiveActiveCommands.image)}
              disabled={Boolean(effectiveDisabledCommands.image)}
            >
              <ImagePlusIcon size={16} />
            </ToolButton>

            <Divider />

            <div className="relative" ref={alignMenuRef}>
              <button
                type="button"
                title="Text alignment"
                aria-label="Text alignment"
                aria-haspopup="menu"
                aria-expanded={isAlignMenuOpen}
                onClick={() => setIsAlignMenuOpen((prev) => !prev)}
                className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-black transition hover:bg-white hover:text-black"
              >
                <AlignmentIcon alignment={effectiveAlignment} />
                <ChevronDown
                  size={13}
                  className={`transition-transform duration-200 ${isAlignMenuOpen ? "rotate-180" : "rotate-0"}`}
                />
              </button>

              <div
                role="menu"
                className={`absolute left-0 top-[calc(100%+8px)] z-50 min-w-[180px] origin-top rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-[0_14px_30px_rgba(15,23,42,0.14)] backdrop-blur transition-all duration-200 ${
                  isAlignMenuOpen
                    ? "visible translate-y-0 scale-100 opacity-100"
                    : "invisible -translate-y-1 scale-95 opacity-0 pointer-events-none"
                }`}
              >
                <AlignmentMenuItem
                  label="Align left"
                  alignment="left"
                  currentAlignment={effectiveAlignment}
                  onSelect={handleAlignmentChange}
                />
                <AlignmentMenuItem
                  label="Align center"
                  alignment="center"
                  currentAlignment={effectiveAlignment}
                  onSelect={handleAlignmentChange}
                />
                <AlignmentMenuItem
                  label="Align right"
                  alignment="right"
                  currentAlignment={effectiveAlignment}
                  onSelect={handleAlignmentChange}
                />
                <AlignmentMenuItem
                  label="Justify"
                  alignment="justify"
                  currentAlignment={effectiveAlignment}
                  onSelect={handleAlignmentChange}
                />
              </div>
            </div>
            <ToolButton
              label="Line spacing"
              command="lineSpacing"
              onCommand={handleToolbarCommand}
              active={Boolean(effectiveActiveCommands.lineSpacing)}
              disabled={Boolean(effectiveDisabledCommands.lineSpacing)}
            >
              <ListChevronsUpDown size={16} />
            </ToolButton>
            <ToolButton
              label="Bulleted list"
              command="bulletList"
              onCommand={handleToolbarCommand}
              active={Boolean(effectiveActiveCommands.bulletList)}
              disabled={Boolean(effectiveDisabledCommands.bulletList)}
            >
              <List size={16} />
            </ToolButton>
            <ToolButton
              label="Numbered list"
              command="orderedList"
              onCommand={handleToolbarCommand}
              active={Boolean(effectiveActiveCommands.orderedList)}
              disabled={Boolean(effectiveDisabledCommands.orderedList)}
            >
              <ListOrdered size={16} />
            </ToolButton>
            <ToolButton
              label="Decrease indent"
              command="decreaseIndent"
              onCommand={handleToolbarCommand}
              active={Boolean(effectiveActiveCommands.decreaseIndent)}
              disabled={Boolean(effectiveDisabledCommands.decreaseIndent)}
            >
              <ListIndentDecrease size={16} />
            </ToolButton>
            <ToolButton
              label="Paragraph"
              command="paragraph"
              onCommand={handleToolbarCommand}
              active={Boolean(effectiveActiveCommands.paragraph)}
              disabled={Boolean(effectiveDisabledCommands.paragraph)}
            >
              <Pilcrow size={16} />
            </ToolButton>
          </div>
        </div>
      </nav>
    </header>
  );
}

function ToolButton({
  children,
  label,
  command,
  onCommand,
  active = false,
  disabled = false,
}: {
  children: React.ReactNode;
  label: string;
  command: EditorToolbarCommand;
  onCommand: (command: EditorToolbarCommand) => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={() => onCommand(command)}
      data-command={command}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition ${
        active
          ? "bg-blue-100 text-blue-700"
          : "text-black hover:bg-slate-200 hover:text-black"
      } ${disabled ? "cursor-not-allowed opacity-40 hover:bg-transparent hover:text-black" : ""}`}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <div className="mx-1 h-5 w-px bg-slate-300" aria-hidden="true" />;
}

function FileMenuItem({
  label,
  onSelect,
}: {
  label: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onSelect}
      className="flex w-full items-center rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-900"
    >
      {label}
    </button>
  );
}

function AlignmentIcon({ alignment }: { alignment: EditorTextAlign }) {
  if (alignment === "center") return <TextAlignCenter size={16} />;
  if (alignment === "right") return <TextAlignEnd size={16} />;
  if (alignment === "justify") return <TextAlignJustify size={16} />;
  return <TextAlignStart size={16} />;
}

function AlignmentMenuItem({
  label,
  alignment,
  currentAlignment,
  onSelect,
}: {
  label: string;
  alignment: EditorTextAlign;
  currentAlignment: EditorTextAlign;
  onSelect: (alignment: EditorTextAlign) => void;
}) {
  const isActive = currentAlignment === alignment;
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={isActive}
      onClick={() => onSelect(alignment)}
      className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[11px] font-medium transition ${
        isActive
          ? "bg-blue-100 text-blue-700"
          : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
      }`}
    >
      <AlignmentIcon alignment={alignment} />
      {label}
    </button>
  );
}
