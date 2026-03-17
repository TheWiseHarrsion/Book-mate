"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import TipTapEditor from "@/components/editor/TipTapEditor";
import { getCurrentUser } from "@/lib/auth";
import ChatBar from "@/components/chatbar";

/**
 * Editor tuning:
 * - Paper dimensions: components/editor/TipTapEditor.tsx -> PAGE_PRESETS in mm
 * - Margins: 25.4mm (1 inch) via DEFAULT_MARGIN_MM
 * - Body typography: Times New Roman, 12pt, line-height 1.5 (globals.css)
 * - Installed TipTap extensions: PageDocument, PageExtension, StarterKit, Underline, Highlight,
 *   TextAlign, Placeholder, Link, Image, TextStyle, FontFamily
 * - Autosave target: backend PATCH /api/projects/{id}
 */
export default function WritePage() {
  const router = useRouter();
  const user = getCurrentUser();
  const projectId =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("project")
      : null;

  useEffect(() => {
    if (!user) {
      router.replace("/account");
    }
  }, [router, user]);

  return (
    <main
      className="app-ui min-h-screen overflow-y-auto bg-[#f1f3f4] p-4 md:[padding-left:calc(var(--left-rail-offset,108px)+16px)] md:[padding-right:calc(var(--right-rail-offset,0px)+16px)]"
      style={{ paddingTop: "var(--top-nav-height, 56px)" }}
    >
      {user ? <TipTapEditor initialProjectId={projectId} /> : null}
      <ChatBar projectId={projectId} />
    </main>
  );
}
