import { listActiveEmployees } from "@/actions/employees";
import { getCreditos } from "@/actions/creditos";
import { CreditosManager } from "@/components/CreditosManager";

export const dynamic = "force-dynamic";

export default async function VendedorCreditosPage() {
  const [empleados, creditos] = await Promise.all([listActiveEmployees(), getCreditos()]);
  return <CreditosManager empleados={empleados} creditosIniciales={creditos} esAdmin={false} />;
}
