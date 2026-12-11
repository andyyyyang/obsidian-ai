export type SubordinateRow = {
  id: string;
  employeeNo: string;
  name: string;
  email: string;
  role: "EMPLOYEE" | "MANAGER" | "ADMIN";
  department: string | null;
  jobTitle: string | null;
  employmentType: string;
  hireDate: string;
  active: boolean;
  annualLeaveEnabled: boolean;
  /** HR 手動指定的特休例外：ON = 強制享有但雇用類型預設不享有；OFF = 反之；null = 無例外 */
  leaveException: "ON" | "OFF" | null;
  archivedAt: string | null;
  balance: {
    entitlement: number;
    adjustments: number;
    used: number;
    pending: number;
    remaining: number;
    yearStart: string | null;
    yearEnd: string | null;
    annualLeaveEnabled: boolean;
  };
  /** 上一週期尚未結算的折發天數；沒有則 null */
  payoutPending: number | null;
  pendingCount: number;
  thisMonthUsed: number;
};

export type SubordinateLeave = {
  id: string;
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  halfDayPeriod: "AM" | "PM" | null;
  days: number;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  reason: string;
  createdAt: string;
  decidedAt: string | null;
};
