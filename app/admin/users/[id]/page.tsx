import { redirect } from "next/navigation";

// 員工個人頁已併入員工總覽：/manage/[id]
export default async function AdminUserRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/manage/${id}`);
}
