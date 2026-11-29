"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Eye, Loader2, Pencil, Radio, Tag, Trash2, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TodaySalesDialog } from "@/components/TodaySalesDialog";
import { SaleDetailDialog } from "@/components/SaleDetailDialog";
import { SaleEditDialog } from "@/components/SaleEditDialog";
import { deleteSale, getTodaySalesList } from "@/actions/sales";
import type { VentaFeedItem } from "@/actions/sales";
import type { Empleado, Sede } from "@/lib/types";

const POLL_MS = 4000;

function formatCOP(valor: number) {
  return valor.toLocaleString("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  });
}

function formatFechaHora(fecha: string) {
  return new Date(fecha).toLocaleString("es-CO", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Bogota",
  });
}

interface LiveSalesTableProps {
  sedeId: number | null;
  sedes: Sede[];
  empleados: Empleado[];
  onSedeChange: (sedeId: number | null) => void;
}

function getSedeLabel(nombre: string) {
  const nombreNormalizado = nombre.toLocaleLowerCase("es-CO");
  if (nombreNormalizado.includes("punto intimo")) return "Punto Intimo";
  if (nombreNormalizado.includes("distrimodas")) return "Distrimodas";
  return nombre;
}

export function LiveSalesTable({ sedeId, sedes, empleados, onSedeChange }: LiveSalesTableProps) {
  const [ventas, setVentas] = useState<VentaFeedItem[]>([]);
  const [resaltarNoEfectivo, setResaltarNoEfectivo] = useState(false);
  const [resaltarArticulosSocio, setResaltarArticulosSocio] = useState(false);
  const [detalleId, setDetalleId] = useState<number | null>(null);
  const [editarId, setEditarId] = useState<number | null>(null);
  const [confirmarId, setConfirmarId] = useState<number | null>(null);
  const [eliminandoId, setEliminandoId] = useState<number | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  async function refrescarVentas() {
    try {
      setVentas(await getTodaySalesList(sedeId));
      setErrorAccion(null);
    } catch (error) {
      setErrorAccion(error instanceof Error ? error.message : "No se pudieron cargar las ventas.");
    }
  }

  useEffect(() => {
    let cancelado = false;
    async function cargar() {
      try {
        const data = await getTodaySalesList(sedeId);
        if (!cancelado) setVentas(data);
      } catch (error) {
        if (!cancelado) {
          setErrorAccion(error instanceof Error ? error.message : "No se pudieron cargar las ventas.");
        }
      }
    }
    void cargar();
    intervalRef.current = setInterval(cargar, POLL_MS);
    return () => {
      cancelado = true;
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [sedeId]);

  async function confirmarEliminar(id: number) {
    setErrorAccion(null);
    setEliminandoId(id);
    try {
      const result = await deleteSale(id);
      if (!result.success) {
        setErrorAccion(result.error ?? "No se pudo eliminar la venta.");
        return;
      }
      setVentas((current) => current.filter((sale) => sale.id !== id));
      setConfirmarId(null);
    } catch (error) {
      setErrorAccion(error instanceof Error ? error.message : "No se pudo eliminar la venta.");
    } finally {
      setEliminandoId(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <Radio className="size-5 text-primary" /> Ventas en Vivo (hoy)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <TodaySalesDialog sedes={sedes} />
            <Button
              type="button"
              size="sm"
              variant={resaltarNoEfectivo ? "default" : "outline"}
              aria-pressed={resaltarNoEfectivo}
              aria-label="Resaltar ventas con tarjeta o transferencia"
              onClick={() => setResaltarNoEfectivo((current) => !current)}
              className={resaltarNoEfectivo ? "bg-emerald-700 text-white hover:bg-emerald-800" : ""}
            >
              Transferencias
            </Button>
            <Button
              type="button"
              size="sm"
              variant={resaltarArticulosSocio ? "default" : "outline"}
              aria-pressed={resaltarArticulosSocio}
              aria-label="Resaltar gorras, pavas y guantes del socio"
              onClick={() => setResaltarArticulosSocio((current) => !current)}
              className={resaltarArticulosSocio ? "bg-sky-600 text-white hover:bg-sky-700" : ""}
            >
              <Tag className="mr-1.5 size-4" />
              Gorras
            </Button>
            <select
              aria-label="Filtrar ventas en vivo por sede"
              value={sedeId === null ? "ambos" : String(sedeId)}
              onChange={(event) =>
                onSedeChange(event.target.value === "ambos" ? null : Number(event.target.value))
              }
              className="h-9 rounded-xl border border-input bg-white px-3 text-sm font-medium shadow-sm outline-none transition focus:border-primary/50 focus:ring-4 focus:ring-primary/10"
            >
              {sedes.map((sede) => (
                <option key={sede.id} value={String(sede.id)}>
                  {getSedeLabel(sede.nombre)}
                </option>
              ))}
              <option value="ambos">Ambos</option>
            </select>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {errorAccion && (
          <p role="alert" className="mb-3 text-sm text-destructive">{errorAccion}</p>
        )}
        {ventas.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay ventas registradas para esta selección.</p>
        ) : (
          <ScrollArea className="h-96">
            <Table className="min-w-[1120px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Vendedor</TableHead>
                  <TableHead>Sede</TableHead>
                  <TableHead>Articulo</TableHead>
                  <TableHead>Metodo</TableHead>
                  <TableHead>Nota</TableHead>
                  <TableHead>Codigo</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ventas.map((venta) => (
                  <TableRow
                    key={venta.id}
                    className={
                      venta.tipoMovimiento === "separado_abono"
                        ? "bg-amber-50 hover:bg-amber-100/70"
                        : venta.tipoMovimiento === "separado_retiro"
                          ? "bg-rose-50 hover:bg-rose-100/70"
                          : resaltarArticulosSocio && venta.incluyeArticuloSocio
                            ? "bg-sky-100/80 hover:bg-sky-100"
                            : resaltarNoEfectivo &&
                                venta.pagosPorMetodo.some((pago) => pago.metodoPago !== "efectivo")
                              ? "bg-emerald-100/75 hover:bg-emerald-100"
                              : ""
                    }
                  >
                    <TableCell>{formatFechaHora(venta.fecha)}</TableCell>
                    <TableCell>{venta.empleado}</TableCell>
                    <TableCell>{venta.sede}</TableCell>
                    <TableCell className="max-w-48 truncate" title={venta.articulos}>
                      {venta.articulos}
                    </TableCell>
                    <TableCell
                      className={`capitalize ${
                        venta.pagosPorMetodo.some((pago) => pago.metodoPago !== "efectivo")
                          ? "font-semibold text-emerald-700"
                          : ""
                      }`}
                    >
                      {venta.pagosPorMetodo.length > 1
                        ? venta.pagosPorMetodo
                            .map(({ metodoPago, total }) => `${metodoPago} ${formatCOP(total)}`)
                            .join(" · ")
                        : venta.pagosPorMetodo[0]?.metodoPago ?? venta.metodoPago}
                    </TableCell>
                    <TableCell className="max-w-40 truncate" title={venta.notasTransferencia ?? undefined}>
                      {venta.notasTransferencia ?? "-"}
                    </TableCell>
                    <TableCell>
                      {venta.totalCodigo > 0 ? (
                        <Badge variant="outline">{formatCOP(venta.totalCodigo)}</Badge>
                      ) : (
                        "-"
                      )}
                    </TableCell>
                    <TableCell className="text-right font-medium">{formatCOP(venta.total)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`Ver detalle de venta ${venta.id}`}
                          title="Ver detalle"
                          onClick={() => setDetalleId(venta.id)}
                        >
                          <Eye className="size-4" />
                        </Button>
                        {venta.tipoMovimiento === "venta" && (
                          <>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={`Editar venta ${venta.id}`}
                              title="Editar venta"
                              onClick={() => setEditarId(venta.id)}
                            >
                              <Pencil className="size-4" />
                            </Button>
                            {confirmarId === venta.id ? (
                              <>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="destructive"
                                  aria-label={`Confirmar eliminación de venta ${venta.id}`}
                                  title="Confirmar eliminar"
                                  disabled={eliminandoId === venta.id}
                                  onClick={() => void confirmarEliminar(venta.id)}
                                >
                                  {eliminandoId === venta.id
                                    ? <Loader2 className="size-4 animate-spin" />
                                    : <Check className="size-4" />}
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  aria-label={`Cancelar eliminación de venta ${venta.id}`}
                                  title="Cancelar"
                                  onClick={() => setConfirmarId(null)}
                                >
                                  <X className="size-4" />
                                </Button>
                              </>
                            ) : (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                aria-label={`Eliminar venta ${venta.id}`}
                                title="Eliminar venta"
                                onClick={() => setConfirmarId(venta.id)}
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <ScrollBar orientation="horizontal" />
          </ScrollArea>
        )}
      </CardContent>
      <SaleDetailDialog ventaId={detalleId} onOpenChange={(open) => !open && setDetalleId(null)} />
      <SaleEditDialog
        ventaId={editarId}
        empleados={empleados}
        onOpenChange={(open) => !open && setEditarId(null)}
        onSaved={() => void refrescarVentas()}
      />
    </Card>
  );
}
