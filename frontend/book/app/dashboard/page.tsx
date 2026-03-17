import Link from "next/link";
import { Feather, NotebookPen, Sparkles } from "lucide-react";
import RecentProjects from "@/components/dashboard/recent-projects";
import AuthorShowcase from "@/components/dashboard/author-showcase";

export default function DashboardPage() {
  return (
    <main
      className="app-ui min-h-screen bg-slate-100 p-4 md:pl-[280px]"
      style={{ paddingTop: "calc(var(--top-nav-height, 56px) + 16px)" }}
    >
      <section className="mx-auto w-full max-w-6xl space-y-5">
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
          <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-blue-100/70 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-sky-100/70 blur-3xl" />

          <div className="relative grid gap-6 md:grid-cols-[1.2fr_0.8fr] md:items-center">
            <div>
              <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600">
                <Sparkles size={14} />
                Writer-first workspace
              </p>
              <h1 className="app-display text-4xl leading-tight text-slate-900 md:text-5xl">Book Mate</h1>
              <p className="mt-3 max-w-2xl text-lg text-slate-700">
                A simple, nice alternative for focused writing. Built to be your best writing friend, from
                first idea to final draft.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Link
                  href="/write"
                  className="inline-flex items-center gap-2 rounded-xl border border-blue-500 bg-blue-300 px-4 py-2.5 text-sm font-semibold text-black transition hover:bg-blue-200"
                >
                  <NotebookPen size={16} />
                  Start Writing
                </Link>
                <Link
                  href="/projects"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
                >
                  <Feather size={16} />
                  Open Projects
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex">
                  <p className="text-2xl font-semibold text-slate-900">Distraction <i>free</i></p>
                </div>
                <p className="mt-1 text-sm text-slate-600">Clean pages, steady flow, and fast autosave.</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-2xl font-semibold text-slate-900">Writer-centric</p>
                <p className="mt-1 text-sm text-slate-600">Built for chapters, revisions, and momentum.</p>
              </div>
            </div>
          </div>
        </div>

        <RecentProjects />

        <AuthorShowcase />
      </section>
    </main>
  );
}
