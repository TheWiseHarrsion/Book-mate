export type EditorToolbarCommand =
  | "undo"
  | "redo"
  | "spellcheck"
  | "bold"
  | "italic"
  | "underline"
  | "highlight"
  | "comment"
  | "image"
  | "alignLeft"
  | "lineSpacing"
  | "bulletList"
  | "orderedList"
  | "decreaseIndent"
  | "paragraph"
  | "focusEditor"
  | "insertLink";

export type EditorFileAction = "new" | "import" | "save" | "open" | "export" | "index";
export type EditorTextAlign = "left" | "center" | "right" | "justify";
export type EditorBlockType = "title" | "subtitle" | "body" | "quote" | "codeBlock";
export type SaveStatus = "saved" | "saving";
export type IndexStatus = "idle" | "indexing" | "done" | "error";

export type ToolbarCommandState = Partial<Record<EditorToolbarCommand, boolean>>;

export type EditorFormatDetail =
  | { kind: "fontFamily"; value: string }
  | { kind: "fontSize"; value: string }
  | { kind: "highlightColor"; value: string }
  | { kind: "clearHighlight" }
  | { kind: "blockType"; value: EditorBlockType }
  | { kind: "pageSize"; value: string };

export type EditorToolbarState = {
  projectId: string | null;
  projectTitle: string;
  activeCommands: ToolbarCommandState;
  disabledCommands: ToolbarCommandState;
  currentAlignment: EditorTextAlign;
  saveStatus: SaveStatus;
  wordCount: number;
  pageSize: string;
  activeFontFamily: string;
  activeFontSize: string;
  activeHighlightColor: string | null;
  activeBlockType: EditorBlockType;
  indexStatus: IndexStatus;
  indexMessage: string | null;
};

export const EDITOR_TOOLBAR_COMMAND_EVENT = "editor-toolbar:command";
export const EDITOR_DOCUMENT_SEARCH_EVENT = "editor-toolbar:document-search";
export const EDITOR_FILE_ACTION_EVENT = "editor-toolbar:file-action";
export const EDITOR_ALIGNMENT_EVENT = "editor-toolbar:alignment";
export const EDITOR_TOOLBAR_STATE_EVENT = "editor-toolbar:state";
export const EDITOR_FORMAT_EVENT = "editor-toolbar:format";
export const EDITOR_PROJECT_TITLE_EVENT = "editor-toolbar:project-title";

export type EditorToolbarCommandDetail = {
  command: EditorToolbarCommand;
};

export type EditorDocumentSearchDetail = {
  query: string;
};

export type EditorFileActionDetail = {
  action: EditorFileAction;
};

export type EditorAlignmentDetail = {
  alignment: EditorTextAlign;
};

export type EditorToolbarStateDetail = {
  state: EditorToolbarState;
};

export type EditorFormatDetailEvent = {
  detail: EditorFormatDetail;
};

export type EditorProjectTitleDetail = {
  title: string;
};

export function dispatchEditorToolbarCommand(command: EditorToolbarCommand) {
  window.dispatchEvent(
    new CustomEvent<EditorToolbarCommandDetail>(EDITOR_TOOLBAR_COMMAND_EVENT, {
      detail: { command },
    }),
  );
}

export function dispatchEditorDocumentSearch(query: string) {
  window.dispatchEvent(
    new CustomEvent<EditorDocumentSearchDetail>(EDITOR_DOCUMENT_SEARCH_EVENT, {
      detail: { query },
    }),
  );
}

export function dispatchEditorFileAction(action: EditorFileAction) {
  window.dispatchEvent(
    new CustomEvent<EditorFileActionDetail>(EDITOR_FILE_ACTION_EVENT, {
      detail: { action },
    }),
  );
}

export function dispatchEditorAlignment(alignment: EditorTextAlign) {
  window.dispatchEvent(
    new CustomEvent<EditorAlignmentDetail>(EDITOR_ALIGNMENT_EVENT, {
      detail: { alignment },
    }),
  );
}

export function dispatchEditorToolbarState(state: EditorToolbarState) {
  window.dispatchEvent(
    new CustomEvent<EditorToolbarStateDetail>(EDITOR_TOOLBAR_STATE_EVENT, {
      detail: { state },
    }),
  );
}

export function dispatchEditorFormat(detail: EditorFormatDetail) {
  window.dispatchEvent(
    new CustomEvent<EditorFormatDetail>(EDITOR_FORMAT_EVENT, {
      detail,
    }),
  );
}

export function dispatchEditorProjectTitle(title: string) {
  window.dispatchEvent(
    new CustomEvent<EditorProjectTitleDetail>(EDITOR_PROJECT_TITLE_EVENT, {
      detail: { title },
    }),
  );
}
