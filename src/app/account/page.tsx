import { dashboardUser } from "@/lib/authorization";
import { roles } from "@/modules/auth/roles";
import { redirect } from "next/navigation";
export default async function AccountPage() {
  redirect(roles[(await dashboardUser()).role].path);
}
