"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  closeDayPayroll,
  closePastDayPayroll,
  getPastDaySalesSummary,
  getTodaySalesSummary,
} from "@/actions/payroll";
import { calcularLiquidacion } from "@/lib/payroll";
import type { Empleado } from "@/lib/types";

function formatCOP(valor: number) {
  return valor.toLocaleString("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  });
}

function formatFecha(value: string) {
  return new Intl.DateTimeFormat("es-CO", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00.000Z`));
}

interface CloseDayModalProps {
  empleados: Empleado[];
  yaLiquidadoInicial?: boolean;
  fecha?: string;
  onSuccess?: () => void;
}

export function CloseDayModal({
  empleados,
  yaLiquidadoInicial = false,
  fecha,
  onSuccess,
}: CloseDayModalProps) {
  const [open, setOpen] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [seleccionados, setSeleccionados] = useState<Set<number>>(new Set());
  const [resumen, setResumen] = useState<{
    totalTiemple: number;
    totalNetas: number;
    yaLiquidado: boolean;
    empleadosLiquidados: number[];
    empleadosConVentas: number[];
  } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelado = false;
    async function cargarResumen() {
      setCargando(true);
      setMensaje(null);
      setResumen(null);
      try {
        const data = fecha
          ? await getPastDaySalesSummary(fecha)
          : await getTodaySalesSummary();
        if (!cancelado) {
          setResumen(data);
          setSeleccionados(
            new Set(data.yaLiquidado ? data.empleadosLiquidados : data.empleadosConVentas)
          );
        }
      } catch (error) {
        if (!cancelado) {
          setMensaje({
            tipo: "error",
            texto: error instanceof Error ? error.message : "No se pudo cargar el resumen del día.",
          });
        }
      } finally {
        if (!cancelado) setCargando(false);
      }
    }
    void cargarResumen();
    return () => {
      cancelado = true;
    };
  }, [fecha, open]);

  function toggleEmpleado(id: number) {
    setSeleccionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const preview = resumen
    ? calcularLiquidacion(resumen.totalTiemple, resumen.totalNetas, seleccionados.size)
    : null;

  async function confirmarLiquidacion() {
    setMensaje(null);
    if (seleccionados.size === 0) {
      setMensaje({ tipo: "error", texto: "Selecciona al menos un empleado asistente" });
      return;
    }
    setEnviando(true);
    try {
      const resultado = fecha
        ? await closePastDayPayroll(fecha, Array.from(seleccionados))
        : await closeDayPayroll(Array.from(seleccionados), resumen?.yaLiquidado ?? false);
      if (resultado.success) {
        setMensaje({
          tipo: "ok",
          texto: fecha
            ? `Liquidación del ${fecha} guardada correctamente.`
            : "Liquidacion del dia guardada correctamente",
        });
        setResumen((prev) => (prev ? { ...prev, yaLiquidado: true, empleadosLiquidados: Array.from(seleccionados) } : prev));
        onSuccess?.();
      } else {
        setMensaje({ tipo: "error", texto: resultado.error ?? "No se pudo liquidar el dia" });
      }
    } catch (error) {
      setMensaje({
        tipo: "error",
        texto: error instanceof Error ? error.message : "No se pudo liquidar el día.",
      });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            type="button"
            size={fecha ? "sm" : "default"}
            variant={fecha ? "outline" : "secondary"}
            className={fecha ? "h-7 w-full border-amber-300 px-2 text-[10px] text-amber-800 hover:bg-amber-50" : ""}
            aria-label={fecha ? `Calcular liquidación del ${formatFecha(fecha)}` : undefined}
            title={fecha ? `Calcular liquidación del ${formatFecha(fecha)}` : undefined}
          >
            {fecha ? "Calcular" : yaLiquidadoInicial ? "Recalcular Liquidacion" : "Cierre de Dia"}
          </Button>
        }
      />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {fecha ? `Liquidación del ${formatFecha(fecha)}` : "Cierre de Dia - Liquidacion de Nomina"}
          </DialogTitle>
          <DialogDescription>
            {fecha
              ? "Selecciona quiénes asistieron ese día. Esta operación solo registra esa fecha y no modifica las ventas ni la liquidación de hoy."
              : "Selecciona los empleados que asistieron hoy en ambas sedes para calcular el pago."}
          </DialogDescription>
        </DialogHeader>

        {cargando && (
          <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Cargando ventas del dia...
          </div>
        )}

        {!cargando && resumen && (
          <>
            {resumen.yaLiquidado && (
              <p className="rounded-md bg-muted p-3 text-sm">
                {fecha
                  ? `El día ${formatFecha(fecha)} ya fue liquidado y no se reemplazará desde esta opción.`
                  : "El día de hoy ya fue liquidado. Puedes ajustar los asistentes y recalcular; esto reemplazará la liquidación existente."}
              </p>
            )}

            <ScrollArea className="h-56 rounded-md border p-2">
              <ul className="space-y-1">
                {empleados.map((empleado) => (
                  <li key={empleado.id}>
                    <label className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                      <Checkbox
                        checked={seleccionados.has(empleado.id)}
                        onCheckedChange={() => toggleEmpleado(empleado.id)}
                      />
                      {empleado.nombre}
                    </label>
                  </li>
                ))}
              </ul>
            </ScrollArea>

            <Separator />

            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Asistentes</span>
                <span>{preview?.asistentesCount ?? 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total Codigos (tiemple)</span>
                <span>{formatCOP(resumen.totalTiemple)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Total Ventas Netas</span>
                <span>{formatCOP(resumen.totalNetas)}</span>
              </div>
              <Separator className="my-1" />
              <div className="flex justify-between font-semibold">
                <span>Pago por empleado</span>
                <span>{formatCOP(preview?.pagoTotalPorEmpleado ?? 0)}</span>
              </div>
            </div>

            {mensaje && (
              <p className={mensaje.tipo === "ok" ? "text-sm text-green-600" : "text-sm text-destructive"}>
                {mensaje.texto}
              </p>
            )}

            <DialogFooter>
              <Button
                type="button"
                className="w-full"
                disabled={enviando || seleccionados.size === 0}
                onClick={confirmarLiquidacion}
              >
                {enviando ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : resumen.yaLiquidado ? (
                  "Recalcular Liquidacion"
                ) : (
                  "Confirmar Liquidacion"
                )}
              </Button>
            </DialogFooter>
          </>
        )}
        {!cargando && !resumen && mensaje && (
          <p role="alert" className="text-sm text-destructive">{mensaje.texto}</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
