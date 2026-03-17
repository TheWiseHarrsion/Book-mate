"use client";

import { MoonStar, Sun } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import type { ThemeName } from "@/lib/theme";

const THEME_OPTIONS: Array<{
  id: ThemeName;
  title: string;
  description: string;
}> = [
  {
    id: "default",
    title: "Default",
    description: "Current Book Mate theme.",
  },
  {
    id: "dark",
    title: "Dark Black",
    description: "Pure black interface for low-light focus.",
  },
];

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();

  return (
    <main
      className="app-ui min-h-screen bg-slate-100 p-4 md:pl-[280px]"
      style={{ paddingTop: "calc(var(--top-nav-height, 56px) + 16px)" }}
    >
      <section className="mx-auto w-full max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="app-display text-2xl font-semibold text-slate-900">Settings</h1>
        <p className="mt-2 text-sm text-slate-600">Choose your workspace theme.</p>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {THEME_OPTIONS.map((option) => {
            const active = theme === option.id;
            const isDark = option.id === "dark";
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setTheme(option.id)}
                className={`rounded-xl border p-4 text-left transition ${
                  active
                    ? "border-blue-500 bg-blue-50 shadow-[0_0_0_1px_rgba(59,130,246,0.25)]"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <div className="mb-3 flex items-center gap-2">
                  {isDark ? <MoonStar size={16} /> : <Sun size={16} />}
                  <p className="text-sm font-semibold text-slate-900">{option.title}</p>
                </div>
                <p className="text-xs text-slate-600">{option.description}</p>
                <div className="mt-3 flex items-center gap-2">
                  <span
                    className={`h-4 w-4 rounded-full border ${
                      isDark
                        ? "border-neutral-700 bg-black"
                        : "border-slate-300 bg-white"
                    }`}
                  />
                  <span className="text-[11px] text-slate-500">
                    {active ? "Active" : "Set theme"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </main>
  );
}
