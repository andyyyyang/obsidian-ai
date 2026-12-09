import { redirect } from "next/navigation";

// 員工列表已併入「管理工具」(/manage)，保留舊網址避免書籤失效
export default function AdminUsersPage() {
  redirect("/manage");
}
