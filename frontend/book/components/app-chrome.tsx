"use client";

import { usePathname } from "next/navigation";
import Sidebar from "@/components/sidebar";
import Topbar from "@/components/topbar";
import Navbar from "@/components/navbar";

export default function AppChrome() {
  const pathname = usePathname();
  const isWriteRoute = pathname === "/write";

  if (isWriteRoute) {
    return (
      <>
        <Sidebar />
        <Topbar lockedCollapsed />
      </>
    );
  }

  return (
    <>
      <Navbar />
      <Topbar />
    </>
  );
}
