import { listAllEmployees } from "@/actions/employees";
import { getAdminSalesCalendar } from "@/actions/sales";
import { AdminSalesCalendar } from "@/components/AdminSalesCalendar";

export const dynamic = "force-dynamic";

export default async function VentasPage() {
  const [calendar, empleados] = await Promise.all([
    getAdminSalesCalendar(),
    listAllEmployees(),
  ]);

  return <AdminSalesCalendar initialData={calendar} empleados={empleados} />;
}
