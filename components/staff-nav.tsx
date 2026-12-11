import { getSession } from "@/lib/session";
import { getSubsidyAccess } from "@/lib/subsidy-access";
import { TopNav } from "@/components/ui/top-nav";
import { NavLink } from "@/components/ui/nav-link";
import {
  BriefcaseIcon,
  ClipboardListIcon,
  DashboardIcon,
  DownloadIcon,
  GiftIcon,
  UsersIcon,
  WalletIcon,
} from "@/components/icons/glass-icons";

/** 員工管理共用導覽：/manage 與 /admin 兩邊同一組，不再各有一套 */
export async function StaffNav({ isAdmin }: { isAdmin: boolean }) {
  // 「補助」只給被指定的人（尚未有人設定時，HR 看得到入口才能去認領）
  let showSubsidy = false;
  if (isAdmin) {
    const session = await getSession();
    if (session.userId) {
      const access = await getSubsidyAccess(session.userId);
      showSubsidy = access.allowed || access.unclaimed;
    }
  }
  return (
    <TopNav brandIcon={<BriefcaseIcon className="h-5 w-5" />} brandLabel="員工管理" brandHref="/manage">
      <NavLink href="/manage" icon={<UsersIcon className="h-4 w-4" />} activeMatch="exact">
        員工
      </NavLink>
      <NavLink href="/approvals" icon={<ClipboardListIcon className="h-4 w-4" />} activeMatch="prefix">
        待審
      </NavLink>
      {isAdmin && (
        <>
          <NavLink href="/admin" icon={<DashboardIcon className="h-4 w-4" />} activeMatch="exact">
            報表
          </NavLink>
          <NavLink href="/admin/payouts" icon={<WalletIcon className="h-4 w-4" />} activeMatch="prefix">
            折發
          </NavLink>
          {showSubsidy && (
            <NavLink href="/admin/subsidy" icon={<GiftIcon className="h-4 w-4" />} activeMatch="prefix">
              補助
            </NavLink>
          )}
          <NavLink href="/admin/export" icon={<DownloadIcon className="h-4 w-4" />} activeMatch="prefix">
            匯出
          </NavLink>
        </>
      )}
    </TopNav>
  );
}
