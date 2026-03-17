'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { EditorContent, useEditor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import Placeholder from "@tiptap/extension-placeholder";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import { TextStyle } from "@tiptap/extension-text-style";
import FontFamily from "@tiptap/extension-font-family";
import Highlight from "@tiptap/extension-highlight";
import FontSize from "@/lib/tiptap-font-size";
import { PageDocument, PageExtension } from "@/lib/page-extension";
import {
  ApiError,
  createProject,
  createVersion,
  exportProjectDocx,
  getProject,
  indexProject,
  importProjectDocx,
  listProjects,
  patchProject,
  type ProjectRecord,
} from "@/lib/projects-api";
import {
  dispatchEditorToolbarState,
  EDITOR_ALIGNMENT_EVENT,
  EDITOR_DOCUMENT_SEARCH_EVENT,
  EDITOR_FILE_ACTION_EVENT,
  EDITOR_FORMAT_EVENT,
  EDITOR_PROJECT_TITLE_EVENT,
  EDITOR_TOOLBAR_COMMAND_EVENT,
  type EditorAlignmentDetail,
  type EditorBlockType,
  type EditorDocumentSearchDetail,
  type EditorFileAction,
  type EditorFileActionDetail,
  type EditorFormatDetail,
  type EditorProjectTitleDetail,
  type EditorTextAlign,
  type EditorToolbarCommand,
  type EditorToolbarCommandDetail,
  type EditorToolbarState,
  type IndexStatus,
  type SaveStatus,
} from "@/lib/editor-toolbar-events";

const DEFAULT_CONTENT: JSONContent = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "" }] }],
};

const MM_TO_PX = 96 / 25.4;
const DEFAULT_MARGIN_MM = 25.4;
const MM_PER_INCH = 25.4;
const PT_TO_PX = 96 / 72;
const WORD_PARITY_HEIGHT_TRIM_PT = 18; // ~one 12pt line at 1.5 spacing

type PageSpec = {
  widthMm: number;
  heightMm: number;
  marginMm: number;
  sizeKey: string;
};

const PAGE_PRESETS: Record<string, PageSpec> = {
  A4: { widthMm: 210, heightMm: 297, marginMm: DEFAULT_MARGIN_MM, sizeKey: "A4" },
  A5: { widthMm: 148, heightMm: 210, marginMm: DEFAULT_MARGIN_MM, sizeKey: "A5" },
  BOOK: { widthMm: 152.4, heightMm: 228.6, marginMm: DEFAULT_MARGIN_MM, sizeKey: "BOOK" },
  CUSTOM: { widthMm: 170, heightMm: 240, marginMm: DEFAULT_MARGIN_MM, sizeKey: "CUSTOM" },
};
const CANVAS_PADDING_TOP_MM = 0;
const CANVAS_PADDING_BOTTOM_MM = 40;

function parsePageSize(pageSize: string): PageSpec {
  if (pageSize.startsWith("CUSTOM:")) {
    const raw = pageSize.replace("CUSTOM:", "");
    let [w, h] = raw.split("x").map((value) => Number.parseFloat(value));
    if (Number.isFinite(w) && Number.isFinite(h)) {
      if (w > 500 || h > 500) {
        // Backward compatibility with older CUSTOM values stored as pixels.
        w /= MM_TO_PX;
        h /= MM_TO_PX;
      }
    }
    if (Number.isFinite(w) && Number.isFinite(h) && w >= 120 && h >= 180) {
      return { widthMm: w, heightMm: h, marginMm: DEFAULT_MARGIN_MM, sizeKey: "CUSTOM" };
    }
  }
  return PAGE_PRESETS[pageSize] ?? PAGE_PRESETS.A4;
}

function mmToPx(mm: number) {
  return mm * MM_TO_PX;
}

function createNodeId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;
}

function isPagedDoc(content: JSONContent): boolean {
  return (
    content?.type === "doc" &&
    Array.isArray(content.content) &&
    content.content.length > 0 &&
    content.content.every((node) => typeof node === "object" && node !== null && node.type === "page")
  );
}

function wrapForPagedEditor(content: JSONContent): JSONContent {
  if (isPagedDoc(content)) {
    return content;
  }

  return {
    type: "doc",
    content: [
      {
        type: "page",
        attrs: {
          id: createNodeId(),
          pageNumber: 1,
        },
        content: Array.isArray(content.content) ? content.content : [],
      },
    ],
  };
}

function unwrapPagedDoc(content: JSONContent): JSONContent {
  if (!isPagedDoc(content)) {
    return content;
  }

  const blocks: JSONContent[] = [];
  for (const node of content.content ?? []) {
    if (node.type !== "page") continue;
    for (const block of node.content ?? []) {
      blocks.push(block);
    }
  }

  return {
    type: "doc",
    content: blocks.length ? blocks : [{ type: "paragraph", content: [] }],
  };
}

function stripPaginationAttrs(content: JSONContent): JSONContent {
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) {
      return node.map((child) => walk(child));
    }
    if (!node || typeof node !== "object") {
      return node;
    }

    const record = node as Record<string, unknown>;
    const next: Record<string, unknown> = { ...record };
    if (record.attrs && typeof record.attrs === "object") {
      const attrs = { ...(record.attrs as Record<string, unknown>) };
      delete attrs.id;
      delete attrs.extend;
      delete attrs.pageNumber;
      next.attrs = attrs;
      if (!Object.keys(attrs).length) {
        delete next.attrs;
      }
    }
    if (Array.isArray(record.content)) {
      next.content = (record.content as unknown[]).map((child) => walk(child));
    }
    return next;
  };

  return walk(content) as JSONContent;
}

function countWordsFromJson(content: JSONContent): number {
  const words: string[] = [];

  const walk = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (typeof node === "object") {
      const record = node as Record<string, unknown>;
      if (record.type === "text" && typeof record.text === "string") {
        words.push(record.text);
      }
      walk(record.content);
    }
  };

  walk(content);
  const joined = words.join(" ");
  return joined
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean).length;
}

function readFontSizeInPt(value: unknown): string {
  if (typeof value !== "string") return "12";
  const match = value.match(/(\d+(\.\d+)?)/);
  if (!match) return "12";
  return String(Number.parseFloat(match[1]));
}

function parseFontSizeToPt(value: unknown, fallback = 12): number {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().toLowerCase();
  const numeric = Number.parseFloat(normalized);
  if (!Number.isFinite(numeric)) return fallback;
  if (normalized.endsWith("px")) return numeric * 0.75;
  if (normalized.endsWith("pt")) return numeric;
  return numeric;
}

function formatPt(value: number): string {
  const rounded = Number(value.toFixed(2));
  if (Number.isInteger(rounded)) return `${rounded}pt`;
  return `${rounded}pt`;
}

function normalizeJsonFontSizes(content: JSONContent): { normalized: JSONContent; changed: boolean } {
  let changed = false;

  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) {
      return node.map((child) => walk(child));
    }
    if (!node || typeof node !== "object") {
      return node;
    }

    const record = node as Record<string, unknown>;
    const next: Record<string, unknown> = { ...record };

    if (Array.isArray(record.marks)) {
      next.marks = (record.marks as unknown[]).map((mark) => {
        if (!mark || typeof mark !== "object") return mark;
        const markRecord = mark as Record<string, unknown>;
        if (markRecord.type !== "textStyle" || typeof markRecord.attrs !== "object" || !markRecord.attrs) {
          return mark;
        }

        const attrs = markRecord.attrs as Record<string, unknown>;
        const rawFontSize = attrs.fontSize;
        if (typeof rawFontSize !== "string") return mark;

        const canonical = formatPt(parseFontSizeToPt(rawFontSize, 12));
        if (canonical === rawFontSize) return mark;

        changed = true;
        return {
          ...markRecord,
          attrs: {
            ...attrs,
            fontSize: canonical,
          },
        };
      });
    }

    if (Array.isArray(record.content)) {
      next.content = (record.content as unknown[]).map((child) => walk(child));
    }

    return next;
  };

  return {
    normalized: walk(content) as JSONContent,
    changed,
  };
}

function getCurrentAlignment(editor: NonNullable<ReturnType<typeof useEditor>>): EditorTextAlign {
  if (editor.isActive({ textAlign: "center" })) return "center";
  if (editor.isActive({ textAlign: "right" })) return "right";
  if (editor.isActive({ textAlign: "justify" })) return "justify";
  return "left";
}

function getActiveBlockType(editor: NonNullable<ReturnType<typeof useEditor>>): EditorBlockType {
  if (editor.isActive("heading", { level: 1 })) return "title";
  if (editor.isActive("heading", { level: 2 })) return "subtitle";
  if (editor.isActive("blockquote")) return "quote";
  if (editor.isActive("codeBlock")) return "codeBlock";
  return "body";
}

type TipTapEditorProps = {
  initialProjectId?: string | null;
};

export default function TipTapEditor({ initialProjectId }: TipTapEditorProps) {
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectTitle, setProjectTitle] = useState("Untitled Document");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [indexStatus, setIndexStatus] = useState<IndexStatus>("idle");
  const [indexMessage, setIndexMessage] = useState<string | null>(null);
  const [highlightMode, setHighlightMode] = useState(false);
  const [highlightColor, setHighlightColor] = useState("#fef08a");
  const [pageSize, setPageSize] = useState("A4");
  const [wordCount, setWordCount] = useState(0);
  const [pendingContent, setPendingContent] = useState<JSONContent | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorShellRef = useRef<HTMLDivElement>(null);
  const initializedRef = useRef(false);
  const projectVersionRef = useRef(1);
  const fontDiagnosticRef = useRef<string>("");

  const pageDimensions = useMemo(() => parsePageSize(pageSize), [pageSize]);
  const pageExtensionOptions = useMemo(
    () => ({
      bodyHeight: Math.max(1, Math.round(mmToPx(pageDimensions.heightMm) - WORD_PARITY_HEIGHT_TRIM_PT * PT_TO_PX)),
      bodyWidth: Math.round(mmToPx(pageDimensions.widthMm)),
      pageLayout: {
        margins: {
          top: { unit: "INCHES" as const, value: pageDimensions.marginMm / MM_PER_INCH },
          bottom: { unit: "INCHES" as const, value: pageDimensions.marginMm / MM_PER_INCH },
          left: { unit: "INCHES" as const, value: pageDimensions.marginMm / MM_PER_INCH },
          right: { unit: "INCHES" as const, value: pageDimensions.marginMm / MM_PER_INCH },
        },
        paragraphSpacing: {
          before: { unit: "PTS" as const, value: 0 },
          after: { unit: "PTS" as const, value: 6 },
        },
      },
      pageNumber: {
        show: false,
        showCount: false,
        showOnFirstPage: false,
        position: null,
        alignment: null,
      },
      headerHeight: 0,
      footerHeight: 0,
    }),
    [pageDimensions.heightMm, pageDimensions.marginMm, pageDimensions.widthMm],
  );

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      PageDocument,
      StarterKit.configure({ document: false, heading: { levels: [1, 2, 3] } }),
      Underline,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Placeholder.configure({ placeholder: "Start writing your next chapter..." }),
      Link.configure({ openOnClick: false }),
      Image,
      TextStyle,
      FontFamily,
      FontSize,
      PageExtension.configure(pageExtensionOptions),
    ],
    content: wrapForPagedEditor(DEFAULT_CONTENT),
    editorProps: {
      attributes: {
        class: "document-editor focus:outline-none",
      },
    },
    onUpdate: ({ editor: updatedEditor }) => {
      if (!initializedRef.current) return;
      const serialized = stripPaginationAttrs(unwrapPagedDoc(updatedEditor.getJSON()));
      const { normalized } = normalizeJsonFontSizes(serialized);
      setPendingContent(normalized);
      setWordCount(countWordsFromJson(normalized));
      setSaveStatus("saving");
    },
  });

  const applyPageExtensionOptions = useCallback(() => {
    if (!editor) return;
    const pageExtension = editor.extensionManager.extensions.find((extension) => extension.name === "PageExtension");
    const pageNode = editor.extensionManager.extensions.find((extension) => extension.name === "page");
    if (!pageExtension || !pageNode) return;

    const nextOptions = { ...pageExtensionOptions };
    Object.assign(pageExtension.options as Record<string, unknown>, {
      ...nextOptions,
      pageLayout: nextOptions.pageLayout,
      pageNumber: nextOptions.pageNumber,
    });
    Object.assign(pageNode.options as Record<string, unknown>, {
      ...nextOptions,
      pageLayout: nextOptions.pageLayout,
      pageNumber: nextOptions.pageNumber,
    });
    editor.commands.recomputeComputedHtml();
  }, [editor, pageExtensionOptions]);

  const syncProjectVersion = useCallback((nextVersion: number) => {
    projectVersionRef.current = nextVersion;
  }, []);

  const hydrateProject = useCallback(
    (project: ProjectRecord) => {
      if (!editor) return;
      setProjectId(project.id);
      setProjectTitle(project.title || "Untitled Document");
      syncProjectVersion(project.version);
      setPageSize("A4");
      const cleaned = stripPaginationAttrs(project.content || DEFAULT_CONTENT);
      const { normalized, changed } = normalizeJsonFontSizes(cleaned);
      setWordCount(project.word_count ?? countWordsFromJson(normalized));
      editor.commands.setContent(wrapForPagedEditor(normalized));
      initializedRef.current = true;
      setSaveStatus("saved");
      setIndexStatus("idle");
      setIndexMessage(null);
      if (changed) {
        setPendingContent(normalized);
        setSaveStatus("saving");
      }
    },
    [editor, syncProjectVersion],
  );

  const patchProjectWithRetry = useCallback(
    async (targetProjectId: string, payload: Record<string, unknown>) => {
      const buildPayload = (version: number) => ({
        ...payload,
        version,
      });

      try {
        const updated = await patchProject(targetProjectId, buildPayload(projectVersionRef.current));
        syncProjectVersion(updated.version);
        return updated;
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 409) {
          throw error;
        }

        const latest = await getProject(targetProjectId);
        syncProjectVersion(latest.version);
        const retried = await patchProject(targetProjectId, buildPayload(latest.version));
        syncProjectVersion(retried.version);
        return retried;
      }
    },
    [syncProjectVersion],
  );

  useEffect(() => {
    if (!editor) return;
    let cancelled = false;

    const bootstrap = async () => {
      try {
        if (initialProjectId) {
          try {
            const targeted = await getProject(initialProjectId);
            if (cancelled) return;
            hydrateProject(targeted);
            return;
          } catch {
            // Fall back to listing if the requested project is not available.
          }
        }

        const projects = await listProjects();
        if (cancelled) return;
        if (projects.length > 0) {
          hydrateProject(projects[0]);
          return;
        }
        const created = await createProject({
          title: "Untitled Document",
          content: DEFAULT_CONTENT,
          page_size: "A4",
        });
        if (cancelled) return;
        hydrateProject(created);
      } catch {
        if (cancelled) return;
        initializedRef.current = true;
      }
    };

    bootstrap();
    return () => {
      cancelled = true;
    };
  }, [editor, hydrateProject, initialProjectId]);

  useEffect(() => {
    applyPageExtensionOptions();
  }, [applyPageExtensionOptions]);

  useEffect(() => {
    if (!projectId || !pendingContent || !initializedRef.current) return;
    const timer = setTimeout(async () => {
      try {
        const updated = await patchProjectWithRetry(projectId, {
          content: pendingContent,
        });
        setWordCount(updated.word_count);
        setSaveStatus("saved");
      } catch {
        setSaveStatus("saved");
      }
    }, 2200);

    return () => clearTimeout(timer);
  }, [patchProjectWithRetry, pendingContent, projectId]);

  const clearStoredHighlightMark = useCallback(() => {
    if (!editor) return;
    const mark = editor.schema.marks.highlight;
    if (!mark) return;
    const tr = editor.state.tr.removeStoredMark(mark);
    editor.view.dispatch(tr);
  }, [editor]);

  const handleFormatDetail = useCallback(
    async (detail: EditorFormatDetail) => {
      if (!editor) return;

      if (detail.kind === "fontFamily") {
        editor.chain().focus().setFontFamily(detail.value).run();
        return;
      }
      if (detail.kind === "fontSize") {
        editor.chain().focus().setMark("textStyle", { fontSize: `${detail.value}pt` }).run();
        return;
      }
      if (detail.kind === "highlightColor") {
        setHighlightColor(detail.value);
        if (highlightMode) {
          editor.chain().focus().setHighlight({ color: detail.value }).run();
        }
        return;
      }
      if (detail.kind === "clearHighlight") {
        editor.chain().focus().unsetHighlight().run();
        return;
      }
      if (detail.kind === "blockType") {
        if (detail.value === "title") editor.chain().focus().setHeading({ level: 1 }).run();
        if (detail.value === "subtitle") editor.chain().focus().setHeading({ level: 2 }).run();
        if (detail.value === "body") editor.chain().focus().clearNodes().setParagraph().run();
        if (detail.value === "quote") editor.chain().focus().clearNodes().setBlockquote().run();
        if (detail.value === "codeBlock") editor.chain().focus().setCodeBlock().run();
        return;
      }
      if (detail.kind === "pageSize") {
        // Page size selection is intentionally locked to A4.
        setPageSize("A4");
      }
    },
    [editor, highlightMode],
  );

  const handleLinkPrompt = useCallback(() => {
    if (!editor) return;
    const existing = editor.getAttributes("link").href as string | undefined;
    const nextValue = window.prompt("Enter link URL (leave blank to remove):", existing ?? "https://");
    if (nextValue === null) return;
    const trimmed = nextValue.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: trimmed }).run();
  }, [editor]);

  const handleImagePrompt = useCallback(() => {
    if (!editor) return;
    const imageUrl = window.prompt("Image URL:");
    if (!imageUrl) return;
    editor.chain().focus().setImage({ src: imageUrl }).run();
  }, [editor]);

  const openProjectPicker = useCallback(async () => {
    if (!editor) return;
    const projects = await listProjects();
    if (!projects.length) return;
    const promptText = projects
      .map((project, index) => `${index + 1}. ${project.title}`)
      .join("\n");
    const raw = window.prompt(`Choose project number:\n${promptText}`, "1");
    if (!raw) return;
    const index = Number.parseInt(raw, 10) - 1;
    if (index < 0 || index >= projects.length) return;
    const loaded = await getProject(projects[index].id);
    hydrateProject(loaded);
  }, [editor, hydrateProject]);

  const handleToolbarCommand = useCallback(
    async (command: EditorToolbarCommand) => {
      if (!editor) return;
      switch (command) {
        case "undo":
          editor.chain().focus().undo().run();
          return;
        case "redo":
          editor.chain().focus().redo().run();
          return;
        case "spellcheck":
          editor.commands.focus();
          return;
        case "bold":
          editor.chain().focus().toggleBold().run();
          return;
        case "italic":
          editor.chain().focus().toggleItalic().run();
          return;
        case "underline":
          editor.chain().focus().toggleUnderline().run();
          return;
        case "highlight":
          setHighlightMode((prev) => {
            const next = !prev;
            if (next) {
              editor.chain().focus().setHighlight({ color: highlightColor }).run();
            } else {
              editor.commands.focus();
              clearStoredHighlightMark();
            }
            return next;
          });
          return;
        case "comment": {
          const note = window.prompt("Comment text:");
          if (!note) return;
          editor.chain().focus().insertContent(`\n> ${note}\n`).run();
          return;
        }
        case "image":
          handleImagePrompt();
          return;
        case "alignLeft":
          editor.chain().focus().setTextAlign("left").run();
          return;
        case "lineSpacing": {
          const current = editor.getAttributes("textStyle").lineHeight as string | undefined;
          const next = current === "1.5" ? "2" : current === "2" ? "1" : "1.5";
          editor.chain().focus().setMark("textStyle", { lineHeight: next }).run();
          return;
        }
        case "bulletList":
          editor.chain().focus().toggleBulletList().run();
          return;
        case "orderedList":
          editor.chain().focus().toggleOrderedList().run();
          return;
        case "decreaseIndent":
          editor.chain().focus().liftListItem("listItem").run();
          return;
        case "paragraph":
          editor.chain().focus().setParagraph().run();
          return;
        case "focusEditor":
          editor.commands.focus();
          return;
        case "insertLink":
          handleLinkPrompt();
          return;
      }
    },
    [clearStoredHighlightMark, editor, handleImagePrompt, handleLinkPrompt, highlightColor],
  );

  const handleFileAction = useCallback(
    async (action: EditorFileAction) => {
      if (!editor) return;

      if (action === "new") {
        const created = await createProject({
          title: "Untitled Document",
          content: DEFAULT_CONTENT,
          page_size: pageSize,
        });
        hydrateProject(created);
        return;
      }

      if (action === "import") {
        fileInputRef.current?.click();
        return;
      }

      if (action === "save") {
        if (!projectId) return;
        const current = stripPaginationAttrs(unwrapPagedDoc(editor.getJSON()));
        const updated = await patchProjectWithRetry(projectId, {
          content: current,
          page_size: pageSize,
        });
        setWordCount(updated.word_count);
        await createVersion(projectId, current);
        setSaveStatus("saved");
        return;
      }

      if (action === "open") {
        await openProjectPicker();
        return;
      }

      if (action === "export") {
        if (!projectId) return;
        const blob = await exportProjectDocx(projectId);
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = "document.docx";
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        URL.revokeObjectURL(url);
        return;
      }

      if (action === "index") {
        if (!projectId) return;
        setIndexStatus("indexing");
        setIndexMessage("Indexing document...");
        try {
          const result = await indexProject(projectId);
          setIndexStatus("done");
          setIndexMessage(
            `Indexed ${result.chunks_total} chunks (${result.embedded_new} new, ${result.embedded_updated} updated).`,
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : "Indexing failed.";
          setIndexStatus("error");
          setIndexMessage(message);
        }
      }
    },
    [editor, hydrateProject, openProjectPicker, pageSize, patchProjectWithRetry, projectId],
  );

  const publishToolbarState = useCallback(() => {
    if (!editor) return;
    const state: EditorToolbarState = {
      projectId,
      projectTitle,
      wordCount,
      pageSize,
      activeFontFamily:
        (editor.getAttributes("textStyle").fontFamily as string | undefined) ?? "'Times New Roman', serif",
      activeFontSize: readFontSizeInPt(editor.getAttributes("textStyle").fontSize),
      activeHighlightColor: editor.isActive("highlight")
        ? ((editor.getAttributes("highlight").color as string | undefined) ?? highlightColor)
        : highlightColor,
      activeBlockType: getActiveBlockType(editor),
      activeCommands: {
        bold: editor.isActive("bold"),
        italic: editor.isActive("italic"),
        underline: editor.isActive("underline"),
        bulletList: editor.isActive("bulletList"),
        orderedList: editor.isActive("orderedList"),
        highlight: highlightMode,
        paragraph: editor.isActive("paragraph"),
      },
      disabledCommands: {
        undo: !editor.can().chain().focus().undo().run(),
        redo: !editor.can().chain().focus().redo().run(),
        spellcheck: false,
        bold: !editor.can().chain().focus().toggleBold().run(),
        italic: !editor.can().chain().focus().toggleItalic().run(),
        underline: !editor.can().chain().focus().toggleUnderline().run(),
        highlight: !editor.can().chain().focus().toggleHighlight({ color: "#fde047" }).run(),
        comment: false,
        image: false,
        lineSpacing: !editor.can().chain().focus().setMark("textStyle", { lineHeight: "1.5" }).run(),
        bulletList: !editor.can().chain().focus().toggleBulletList().run(),
        orderedList: !editor.can().chain().focus().toggleOrderedList().run(),
        decreaseIndent: !editor.can().chain().focus().liftListItem("listItem").run(),
        paragraph: !editor.can().chain().focus().setParagraph().run(),
      },
      currentAlignment: getCurrentAlignment(editor),
      saveStatus,
      indexStatus,
      indexMessage,
    };
    dispatchEditorToolbarState(state);
  }, [
    editor,
    highlightColor,
    highlightMode,
    indexMessage,
    indexStatus,
    pageSize,
    projectId,
    projectTitle,
    saveStatus,
    wordCount,
  ]);

  useEffect(() => {
    if (!editor) return;
    publishToolbarState();
    const onTransaction = () => {
      publishToolbarState();
    };
    editor.on("transaction", onTransaction);
    editor.on("selectionUpdate", onTransaction);
    return () => {
      editor.off("transaction", onTransaction);
      editor.off("selectionUpdate", onTransaction);
    };
  }, [editor, publishToolbarState]);

  useEffect(() => {
    publishToolbarState();
  }, [publishToolbarState, saveStatus, wordCount, pageSize]);

  useEffect(() => {
    if (!editor || !highlightMode) return;
    const onSelectionUpdate = () => {
      if (editor.state.selection.empty) return;
      editor.chain().focus().setHighlight({ color: highlightColor }).run();
    };
    editor.on("selectionUpdate", onSelectionUpdate);
    return () => {
      editor.off("selectionUpdate", onSelectionUpdate);
    };
  }, [editor, highlightColor, highlightMode]);

  useEffect(() => {
    if (!editor) return;
    const commandListener = (event: Event) => {
      const detail = (event as CustomEvent<EditorToolbarCommandDetail>).detail;
      handleToolbarCommand(detail.command);
    };
    const fileListener = (event: Event) => {
      const detail = (event as CustomEvent<EditorFileActionDetail>).detail;
      void handleFileAction(detail.action);
    };
    const formatListener = (event: Event) => {
      const detail = (event as CustomEvent<EditorFormatDetail>).detail;
      void handleFormatDetail(detail);
    };
    const projectTitleListener = (event: Event) => {
      const detail = (event as CustomEvent<EditorProjectTitleDetail>).detail;
      const title = detail.title.trim();
      if (!title || !projectId) return;
      setSaveStatus("saving");
      void patchProjectWithRetry(projectId, { title })
        .then((updated) => {
          setProjectTitle(updated.title);
          setSaveStatus("saved");
        })
        .catch(() => {
          setSaveStatus("saved");
        });
    };
    const alignListener = (event: Event) => {
      const detail = (event as CustomEvent<EditorAlignmentDetail>).detail;
      editor.chain().focus().setTextAlign(detail.alignment).run();
    };
    const searchListener = (event: Event) => {
      const detail = (event as CustomEvent<EditorDocumentSearchDetail>).detail;
      const finder = window as Window & {
        find?: (
          query: string,
          caseSensitive?: boolean,
          backwards?: boolean,
          wrapAround?: boolean,
        ) => boolean;
      };
      finder.find?.(detail.query, false, false, true);
    };

    window.addEventListener(EDITOR_TOOLBAR_COMMAND_EVENT, commandListener);
    window.addEventListener(EDITOR_FILE_ACTION_EVENT, fileListener);
    window.addEventListener(EDITOR_FORMAT_EVENT, formatListener);
    window.addEventListener(EDITOR_PROJECT_TITLE_EVENT, projectTitleListener);
    window.addEventListener(EDITOR_ALIGNMENT_EVENT, alignListener);
    window.addEventListener(EDITOR_DOCUMENT_SEARCH_EVENT, searchListener);

    return () => {
      window.removeEventListener(EDITOR_TOOLBAR_COMMAND_EVENT, commandListener);
      window.removeEventListener(EDITOR_FILE_ACTION_EVENT, fileListener);
      window.removeEventListener(EDITOR_FORMAT_EVENT, formatListener);
      window.removeEventListener(EDITOR_PROJECT_TITLE_EVENT, projectTitleListener);
      window.removeEventListener(EDITOR_ALIGNMENT_EVENT, alignListener);
      window.removeEventListener(EDITOR_DOCUMENT_SEARCH_EVENT, searchListener);
    };
  }, [editor, handleFileAction, handleFormatDetail, handleToolbarCommand, patchProjectWithRetry, projectId]);

  useEffect(() => {
    if (!editor || process.env.NODE_ENV === "production") return;
    const logParity = () => {
      const prose = editorShellRef.current?.querySelector(".ProseMirror") as HTMLElement | null;
      if (!prose) return;
      const computedPx = Number.parseFloat(window.getComputedStyle(prose).fontSize) || 16;
      const computedPt = Number((computedPx * 0.75).toFixed(2));
      const markPt = Number(parseFontSizeToPt(editor.getAttributes("textStyle").fontSize, 12).toFixed(2));
      const key = `${computedPt}:${markPt}`;
      if (key === fontDiagnosticRef.current) return;
      fontDiagnosticRef.current = key;
      console.info("[layout-font-diagnostic]", {
        computedPx,
        computedToPt: computedPt,
        markPt,
        deltaPt: Number((markPt - computedPt).toFixed(2)),
      });
    };

    editor.on("selectionUpdate", logParity);
    editor.on("transaction", logParity);
    logParity();

    return () => {
      editor.off("selectionUpdate", logParity);
      editor.off("transaction", logParity);
    };
  }, [editor]);

  const onImportFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    if (!projectId || !editor) return;
    const file = event.target.files?.[0];
    if (!file) return;
    const updated = await importProjectDocx(projectId, file);
    hydrateProject(updated);
    event.target.value = "";
  };

  const printClass = `print-page-${pageDimensions.sizeKey.toLowerCase()}`;

  return (
    <div
      className="document-canvas bg-[#f1f3f4]"
      style={{ paddingTop: `${CANVAS_PADDING_TOP_MM}mm`, paddingBottom: `${CANVAS_PADDING_BOTTOM_MM}mm` }}
    >
      <div
        className={`document-layout-root ${printClass} mx-auto`}
        style={{ width: `${pageDimensions.widthMm}mm` }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".docx"
          className="hidden"
          onChange={(event) => void onImportFileChange(event)}
        />
        <div
          ref={editorShellRef}
          className="document-editor-shell relative mx-auto"
          style={{ width: `${pageDimensions.widthMm}mm` }}
        >
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
}
