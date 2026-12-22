import { Router } from "express";
import { authRoutes } from "../modules/auth/auth.route";
import { UserRoutes } from "../modules/user/user.route";
import { LeadRoutes } from "../modules/lead/lead.route";
import { ClientRoutes } from "../modules/clients/client.route";
import { ProjectRoutes } from "../modules/project/project.route";
import { TeamSalaryRoutes } from "../modules/team-salary/team-salary.route";
import { FinancialAccountRoutes } from "../modules/financial-account/financial-account.route";
import { ExpenseCategoryRoutes } from "../modules/expense-category/expense-category.route";
import { ExpenseRoutes } from "../modules/expense/expense.route";
import { FundTransferRoutes } from "../modules/fund-transfer/fund-transfer.route";
import { TransactionRoutes } from "../modules/transaction/transaction.route";
import { LoanRoutes } from "../modules/loan/loan.route";
import { DashboardRoutes } from "../modules/dashboard/dashboard.route";
import { DomainHostingRoutes } from "../modules/domain-hosting/domain-hosting.route";
import { LeaveRoutes } from "../modules/leave/leave.route";
import { NotificationRoutes } from "../modules/notification/notification.route";
import { AttendanceRoutes } from "../modules/attendance/attendance.route";
import { KpiRoutes } from "../modules/kpi/kpi.route";
import { KpiReportRoutes } from "../modules/kpi-report/kpi-report.route";
import { AiRoutes } from "../modules/ai/ai.route";
import { CommissionRoutes } from "../modules/commission/commission.route";
import { SocialPostRoutes } from "../modules/social-post/social-post.route";
import { RoleRoutes } from "../modules/role/role.route";
export const router = Router();

const moduleRoutes = [
  {
    path: "/user",
    route: UserRoutes,
  },
  {
    path: "/auth",
    route: authRoutes,
  },
  {
    path: "/leads",
    route: LeadRoutes,
  },
  {
    path: "/clients",
    route: ClientRoutes,
  },
   {
    path: "/projects",
    route: ProjectRoutes,
  },
  {
    path: "/team-salaries",
    route: TeamSalaryRoutes,
  },
  { path: "/financial-accounts", route: FinancialAccountRoutes },
{ path: "/expense-categories", route: ExpenseCategoryRoutes },
{ path: "/expenses", route: ExpenseRoutes },
{ path: "/fund-transfers", route: FundTransferRoutes },
   { path: "/transactions", route: TransactionRoutes },
  { path: "/loans", route: LoanRoutes },
{ path: "/dashboard", route: DashboardRoutes },
  { path: "/domain-hosting", route: DomainHostingRoutes },
  { path: "/leave", route: LeaveRoutes },
  { path: "/notifications", route: NotificationRoutes },
  { path: "/attendance", route: AttendanceRoutes },
  { path: "/kpis", route: KpiRoutes },
  { path: "/kpi-reports", route: KpiReportRoutes },
  { path: "/ai", route: AiRoutes },
  { path: "/commissions", route: CommissionRoutes },
  { path: "/social-posts", route: SocialPostRoutes },
  { path: "/role", route: RoleRoutes },
];

moduleRoutes.forEach((route) => {
  router.use(route.path, route.route);
});
