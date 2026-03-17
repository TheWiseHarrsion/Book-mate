import StatelessChatPanel from "@/components/bookmate/stateless-chat-panel";

export default function BookMatePage() {
  return (
    <main
      className="app-ui min-h-screen bg-slate-100 p-4 md:pl-[280px]"
      style={{ paddingTop: "calc(var(--top-nav-height, 56px) + 16px)" }}
    >
      <StatelessChatPanel />
    </main>
  );
}
