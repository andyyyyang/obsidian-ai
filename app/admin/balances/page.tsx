import { redirect } from "next/navigation";

// 餘額調整已併入員工總覽（可篩「剩餘不足」）與個人頁「特休」分頁
export default function AdminBalancesRedirect() {
  redirect("/manage?f=low");
}
