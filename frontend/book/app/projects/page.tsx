"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createProject, deleteProject, listProjects, type ProjectRecord } from "@/lib/projects-api";
import { GiBookmark, GiSpellBook, GiBurningBook } from "react-icons/gi";

function formatDate(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Unknown";
  return parsed.toLocaleString();
}

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleCreateBook = async () => {
    if (isCreating) return;
    setIsCreating(true);
    setErrorMessage(null);

    try {
      const created = await createProject({
        title: "Untitled Document",
        content: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Start writing..." }] }],
        },
        page_size: "A4",
      });
      router.push(`/write?project=${created.id}`);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Failed to create a new project.");
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteProject = async (project: ProjectRecord) => {
    if (deletingProjectId) return;

    const confirmed = window.confirm(
      `Delete "${project.title}"?\n\nThis removes it from your bookshelf.`,
    );
    if (!confirmed) return;

    setErrorMessage(null);
    setDeletingProjectId(project.id);

    try {
      await deleteProject(project.id);
      setProjects((current) => current.filter((item) => item.id !== project.id));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Failed to delete project.");
    } finally {
      setDeletingProjectId(null);
    }
  };

  useEffect(() => {
    const user = getCurrentUser();
    if (!user) {
      router.replace("/account");
      return;
    }

    let cancelled = false;
    const loadProjects = async () => {
      try {
        const items = await listProjects();
        if (cancelled) return;
        setProjects(items);
      } catch (error) {
        if (cancelled) return;
        setErrorMessage(error instanceof Error ? error.message : "Failed to load projects.");
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadProjects();
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <main
      className="app-ui min-h-screen bg-slate-100 p-4 md:pl-[280px]"
      style={{ paddingTop: "calc(var(--top-nav-height, 56px) + 16px)" }}
    >
      <section className="mx-auto w-full max-w-5xl rounded-xl border border-slate-200 bg-white p-5 shadow-sm">

        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <h1 className="app-display text-2xl font-semibold text-slate-900">Bookshelf</h1>
            <p className="text-sm text-slate-600">All saved projects for your current dev account.</p>
          </div>
          <div className="flex gap-4">
            <button
              type="button"
              onClick={() => router.push("/write")}
              className="border border-blue-500 bg-blue-300 text-black shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] rounded-xl px-4 py-3 text-sm font-semibold transition hover:bg-blue-200"
            >
              Open Writer
            </button>
                      <button
              type="button"
              onClick={() => void handleCreateBook()}
              disabled={isCreating}
              className="border flex  gap-2 border-blue-500 bg-blue-300 text-black shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] rounded-xl px-4 py-3 text-sm font-semibold transition hover:bg-blue-200"
            >
              {isCreating ? "Creating..." : "New Book"}<GiSpellBook size={22}/>
            </button>
          </div>

        </div>

        {isLoading ? <p className="text-sm text-slate-500">Loading projects...</p> : null}
        {errorMessage ? <p className="text-sm text-red-600">{errorMessage}</p> : null}

        {!isLoading && !errorMessage && projects.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-slate-600">
            No projects yet. Open the writer to create your first document.
          </div>
        ) : null}

        {!isLoading && !errorMessage && projects.length > 0 ? (
          <div className="grid gap-3">
            {projects.map((project) => (
              
              <article
                key={project.id}
                className="rounded-lg border border-slate-200 bg-white p-4 transition hover:border-slate-300 hover:shadow-xl"
              >
                
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center p-2"><GiBookmark size={60}/></div>
                  <div className="min-w-0 flex-1">
                    
                    <h2 className="truncate text-base font-semibold text-slate-900">{project.title}</h2>
                    <p className="mt-1 text-xs text-slate-500">ID: {project.id}</p>
                    <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-600">
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-1">
                        {project.word_count} words
                      </span>
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-1">
                        {project.page_size}
                      </span>
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-1">
                        Updated {formatDate(project.updated_at)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => router.push(`/write?project=${project.id}`)}
                      disabled={deletingProjectId === project.id}
                      className="rounded-xl border border-slate-400 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteProject(project)}
                      disabled={deletingProjectId === project.id}
                      className="rounded-xl border border-red-300 bg-white px-3 py-2 text-sm font-medium text-red-700 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {deletingProjectId === project.id ? "Deleting..." : <GiBurningBook size={25} />}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : null}
      </section>
    </main>
  );
}
