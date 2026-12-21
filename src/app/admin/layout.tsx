import { requirePage } from "@/server/auth/page";
import { Navigation } from "./navigation";
import "./admin.css";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const actor = await requirePage("ADMIN");
  return (
    <div className="admin-shell">
      <Navigation profile={actor.adminProfile} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
