"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { listProjects, type ProjectRecord } from "@/lib/projects-api";

function getSortTimestamp(project: ProjectRecord): number {
  const lastOpened = project.last_opened_at ? Date.parse(project.last_opened_at) : Number.NaN;
  if (!Number.isNaN(lastOpened)) return lastOpened;
  const updated = Date.parse(project.updated_at);
  if (!Number.isNaN(updated)) return updated;
  return 0;
}

function formatDate(value: string | null): string {
  if (!value) return "Never opened";
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return "Unknown";
  return new Date(parsed).toLocaleString();
}

export default function RecentProjects() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const user = getCurrentUser();
    if (!user) {
      router.replace("/account");
      return;
    }

    let cancelled = false;
    const load = async () => {
      try {
        const items = await listProjects();
        if (cancelled) return;
        setProjects(items);
      } catch (error) {
        if (cancelled) return;
        setErrorMessage(error instanceof Error ? error.message : "Failed to load recent books.");
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const recentProjects = useMemo(() => {
    return [...projects].sort((a, b) => getSortTimestamp(b) - getSortTimestamp(a)).slice(0, 4);
  }, [projects]);

  return (
    <section className="app-ui rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="app-display text-xl font-semibold text-slate-900">Recently Opened Books</h2>
          <p className="text-sm text-slate-600">Jump back into your latest projects.</p>
        </div>
      </div>

      {isLoading ? <p className="text-sm text-slate-500">Loading recent books...</p> : null}
      {errorMessage ? <p className="text-sm text-red-600">{errorMessage}</p> : null}

      {!isLoading && !errorMessage && recentProjects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-slate-600">
          No books yet. Create one and it will show up here.
        </div>
      ) : null}

      {!isLoading && !errorMessage && recentProjects.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2">
          {recentProjects.map((project) => (
            <article
              key={project.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">{project.title}</p>
                <p className="mt-1 text-xs text-slate-500">Last opened: {formatDate(project.last_opened_at)}</p>
              </div>
              <button
                type="button"
                onClick={() => router.push(`/write?project=${project.id}`)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                <BookOpen size={14} />
                Open
              </button>
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}
