import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { StaffNav } from "@/components/staff-nav";

export default async function ManageLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session.userId) redirect("/login");
  if (session.role !== "MANAGER" && session.role !== "ADMIN") redirect("/");

  return (
    <div className="min-h-screen">
      <StaffNav isAdmin={session.role === "ADMIN"} />
      {children}
    </div>
  );
}
