'use client'

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  LayoutDashboard,
  NotebookPen,
  Settings,
  UserCircle,
  PanelRightClose,
  PanelLeftClose,
} from "lucide-react";
import { GiBookshelf, GiNotebook, GiArtificialIntelligence  } from "react-icons/gi";

type TopbarProps = {
  lockedCollapsed?: boolean;
};

export default function Topbar({ lockedCollapsed = false }: TopbarProps) {
  const [collapsed, setCollapsed] = useState(lockedCollapsed);
  const pathname = usePathname();
  const isCollapsed = lockedCollapsed || collapsed;
  const asideRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const updateLeftRailOffset = () => {
      const rail = asideRef.current;
      if (!rail) return;
      const rect = rail.getBoundingClientRect();
      const occupiedWidth = Math.max(0, rect.right + 12);
      document.documentElement.style.setProperty("--left-rail-offset", `${Math.round(occupiedWidth)}px`);
    };

    updateLeftRailOffset();
    const observer = new ResizeObserver(updateLeftRailOffset);
    if (asideRef.current) {
      observer.observe(asideRef.current);
    }
    window.addEventListener("resize", updateLeftRailOffset);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateLeftRailOffset);
    };
  }, [isCollapsed, pathname]);

  return (
    <aside
      ref={asideRef}
      style={{
        top: "calc(var(--top-nav-height, 56px) + 12px)",
        height: "calc(100vh - var(--top-nav-height, 56px) - 24px)",
      }}
      className={`app-ui fixed left-3 z-30 flex flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] transition-all duration-300 ${
        isCollapsed ? "w-[84px]" : "w-[250px]"
      }`}
    >
      {!lockedCollapsed ? (
        <div className="mb-6 flex items-center gap-2">
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-slate-50 text-slate-600 transition-all duration-300 hover:border-slate-400 hover:text-slate-900"
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            type="button"
          >
            {!isCollapsed && <PanelRightClose size={18} className="cursor-pointer" />}
            {isCollapsed && <PanelLeftClose size={18} className="cursor-pointer" />}
          </button>
        </div>
      ) : null}

      <div className="flex flex-col gap-6">
        {!isCollapsed && (
          <Link className="app-display block w-full text-3xl font-semibold tracking-tight text-black" href="/">
            Navigation
          </Link>
        )}
        {isCollapsed && (
          <Link
            className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-black hover:bg-slate-100"
            href="/"
            aria-label="Home"
          >
            <GiNotebook size={35} />
          </Link>
        )}

        <nav className="flex flex-col gap-2 text-sm">
          <div className="border-t border-slate-200" />

          <StaticNavItem href="/dashboard" collapsed={isCollapsed} icon={<LayoutDashboard size={18} />} label="Dashboard" active={pathname === "/dashboard"} />
          <StaticNavItem href="/projects" collapsed={isCollapsed} icon={<GiBookshelf size={18} />} label="Projects" active={pathname === "/projects"} />
          <StaticNavItem href="/write" collapsed={isCollapsed} icon={<NotebookPen size={18} />} label="Write" active={pathname === "/write"} />
          <StaticNavItem href="/bookmate" collapsed={isCollapsed} icon={<GiArtificialIntelligence size={18} />} label="Book Mate" active={pathname === "/bookmate"} />

          <div className="border-t border-slate-200" />
        </nav>
      </div>

      <div className="mt-auto flex flex-col gap-2">
        <StaticNavItem href="/account" collapsed={isCollapsed} icon={<UserCircle size={18} />} label="Account" active={pathname === "/account"} />
        <StaticNavItem href="/settings" collapsed={isCollapsed} icon={<Settings size={18} />} label="Settings" active={pathname === "/settings"} />
      </div>
    </aside>
  );
}

function StaticNavItem({
  href,
  icon,
  label,
  collapsed,
  active = false,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  collapsed: boolean;
  active?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-3 rounded-lg px-3 py-2 text-left transition-all duration-200
        ${
          active
            ? "border border-blue-500 bg-blue-300 text-black shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]"
            : "border border-transparent text-slate-600 hover:border-slate-200 hover:bg-slate-100 hover:text-black"
        }`}
    >
      {icon}
      {!collapsed && (
        <span
          className={`whitespace-nowrap transition-all duration-200 ${
            collapsed ? "opacity-0 w-0 overflow-hidden" : "opacity-100 ml-0"
          }`}
        >
          {label}
        </span>
      )}
    </Link>
  );
}
