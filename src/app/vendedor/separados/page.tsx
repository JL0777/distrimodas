import { listActiveEmployees } from "@/actions/employees";
import { getSeparados } from "@/actions/separados";
import { SeparadosManager } from "@/components/SeparadosManager";

export const dynamic = "force-dynamic";

export default async function VendedorSeparadosPage() {
  const [empleados, separados] = await Promise.all([listActiveEmployees(), getSeparados()]);
  return <SeparadosManager empleados={empleados} separadosIniciales={separados} esAdmin={false} />;
}
