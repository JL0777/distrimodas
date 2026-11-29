"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Minus, Plus, Search, Trash2 } from "lucide-react";
import { searchProducts } from "@/actions/products";
import {
  getSaleDetail,
  updateSale,
  type VentaDetalle,
} from "@/actions/sales";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { Empleado, MetodoPago, Producto } from "@/lib/types";
import { formatCOPInput, parseCOPInput, parseCodigoManualInput } from "@/lib/currency-input";

const METODOS_PAGO: { value: MetodoPago; label: string }[] = [
  { value: "efectivo", label: "Efectivo" },
  { value: "tarjeta", label: "Tarjeta" },
  { value: "transferencia", label: "Transferencia" },
];

interface ItemEditable {
  clientId: string;
  detalleId: number | null;
  productoId: number;
  productoNombre: string;
  cantidad: number;
  precioUnitario: number;
  valorCodigo: number;
}

interface PagoEditable {
  clientId: string;
  metodoPago: MetodoPago;
  monto: string;
}

interface SaleEditDialogProps {
  ventaId: number | null;
  empleados: Empleado[];
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}

function formatCOP(value: number) {
  return value.toLocaleString("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  });
}

function paymentsFromDetail(detail: VentaDetalle): PagoEditable[] {
  return detail.pagosPorMetodo.map((pago) => ({
    clientId: crypto.randomUUID(),
    metodoPago: pago.metodoPago,
    monto: formatCOPInput(pago.total),
  }));
}

function ajustarPagosAlTotal(pagos: PagoEditable[], nuevoTotal: number): PagoEditable[] {
  const total = Math.round(nuevoTotal);
  if (pagos.length === 0 || total <= 0) return pagos;

  const montosActuales = pagos.map((pago) => parseCOPInput(pago.monto));
  const totalActual = montosActuales.reduce((sum, monto) => sum + monto, 0);
  if (pagos.length === 1) {
    return [{ ...pagos[0], monto: formatCOPInput(total) }];
  }
  if (totalActual <= 0) {
    return pagos.map((pago, index) => ({
      ...pago,
      monto: formatCOPInput(index === 0 ? total : 0),
    }));
  }

  const montosProporcionales = montosActuales.map((monto) => (total * monto) / totalActual);
  const montosNuevos = montosProporcionales.map(Math.floor);
  const restante = total - montosNuevos.reduce((sum, monto) => sum + monto, 0);
  const indicesPorResiduo = montosProporcionales
    .map((monto, index) => ({ index, residuo: monto - montosNuevos[index] }))
    .sort((a, b) => b.residuo - a.residuo);

  for (let index = 0; index < restante; index++) {
    montosNuevos[indicesPorResiduo[index].index]++;
  }

  return pagos.map((pago, index) => ({
    ...pago,
    monto: formatCOPInput(montosNuevos[index]),
  }));
}

export function SaleEditDialog({
  ventaId,
  empleados,
  onOpenChange,
  onSaved,
}: SaleEditDialogProps) {
  const [detail, setDetail] = useState<VentaDetalle | null>(null);
  const [items, setItems] = useState<ItemEditable[]>([]);
  const [employeeId, setEmployeeId] = useState("");
  const [payments, setPayments] = useState<PagoEditable[]>([]);
  const [notes, setNotes] = useState("");
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<Producto[]>([]);
  const [searchedQuery, setSearchedQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (ventaId === null) return;
    let cancelled = false;
    async function loadSale() {
      setLoading(true);
      setError(null);
      setDetail(null);
      try {
        const sale = await getSaleDetail(ventaId!);
        if (!sale) throw new Error("No se encontró la venta.");
        if (cancelled) return;
        setDetail(sale);
        setEmployeeId(String(sale.empleadoId));
        setItems(
          sale.items.map((item) => ({
            clientId: crypto.randomUUID(),
            detalleId: item.id,
            productoId: item.productoId,
            productoNombre: item.productoNombre,
            cantidad: item.cantidad,
            precioUnitario: item.precioUnitario,
            valorCodigo: item.valorCodigo,
          }))
        );
        setPayments(paymentsFromDetail(sale));
        setNotes(sale.notasTransferencia ?? "");
        setQuery("");
        setProducts([]);
        setSearchedQuery("");
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "No se pudo cargar la venta.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadSale();
    return () => {
      cancelled = true;
    };
  }, [ventaId]);

  const employeeOptions = useMemo(() => {
    const sameSite = empleados.filter((employee) => employee.sede_id === detail?.sedeId);
    if (
      detail &&
      !sameSite.some((employee) => employee.id === detail.empleadoId)
    ) {
      sameSite.push({
        id: detail.empleadoId,
        nombre: detail.empleado,
        sede_id: detail.sedeId,
        activo: false,
      });
    }
    return sameSite;
  }, [detail, empleados]);

  const saleTotal = items.reduce(
    (sum, item) => sum + item.precioUnitario * item.cantidad,
    0
  );
  const paymentsTotal = payments.reduce(
    (sum, payment) => sum + parseCOPInput(payment.monto),
    0
  );
  const paymentMethodsUsed = payments.map((payment) => payment.metodoPago);
  const availableMethods = METODOS_PAGO.filter(
    (method) => !paymentMethodsUsed.includes(method.value)
  );

  function replaceItems(nextItems: ItemEditable[], updatePayments = true) {
    setItems(nextItems);
    if (updatePayments) {
      const nextTotal = nextItems.reduce(
        (sum, item) => sum + item.precioUnitario * item.cantidad,
        0
      );
      setPayments((current) => ajustarPagosAlTotal(current, nextTotal));
    }
  }

  function updateItem(
    clientId: string,
    changes: Partial<ItemEditable>,
    updatePayments = true
  ) {
    replaceItems(
      items.map((item) => (item.clientId === clientId ? { ...item, ...changes } : item)),
      updatePayments
    );
  }

  async function findProducts() {
    if (!query.trim()) return;
    setSearching(true);
    setError(null);
    setSearchedQuery(query.trim());
    try {
      setProducts(await searchProducts(query.trim()));
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "No se pudieron buscar productos.");
    } finally {
      setSearching(false);
    }
  }

  function addProduct(product: Producto) {
    replaceItems([
      ...items,
      {
        clientId: crypto.randomUUID(),
        detalleId: null,
        productoId: product.id,
        productoNombre: product.nombre,
        cantidad: 1,
        precioUnitario: Number(product.precio_base),
        valorCodigo: Number(product.codigo_tiemple),
      },
    ]);
    setQuery("");
    setProducts([]);
    setSearchedQuery("");
  }

  function addPayment() {
    const method = availableMethods[0];
    if (!method) return;
    setPayments((current) => [
      ...current,
      { clientId: crypto.randomUUID(), metodoPago: method.value, monto: "" },
    ]);
  }

  async function saveSale() {
    setError(null);
    const parsedPayments = payments
      .map((payment) => ({
        metodoPago: payment.metodoPago,
        monto: parseCOPInput(payment.monto),
      }))
      .filter((payment) => payment.monto > 0);

    if (parsedPayments.length === 0) {
      setError("Ingresa al menos un método de pago con valor mayor a cero.");
      return;
    }
    if (Math.abs(saleTotal - parsedPayments.reduce((sum, payment) => sum + payment.monto, 0)) > 0.01) {
      setError("La suma de los métodos de pago debe coincidir con el total de la venta.");
      return;
    }

    setSaving(true);
    try {
      const result = await updateSale({
        ventaId: ventaId!,
        empleadoId: Number(employeeId),
        items: items.map((item) => ({
          detalleId: item.detalleId,
          productoId: item.productoId,
          cantidad: item.cantidad,
          precioUnitario: item.precioUnitario,
          valorCodigo: item.valorCodigo,
        })),
        pagos: parsedPayments,
        notasTransferencia: notes,
      });
      if (!result.success) {
        setError(result.error ?? "No se pudo actualizar la venta.");
        return;
      }
      onSaved();
      onOpenChange(false);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo actualizar la venta.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={ventaId !== null} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[94dvh] w-[calc(100%-1rem)] max-w-none flex-col gap-3 overflow-hidden rounded-2xl p-3 sm:w-full sm:max-w-3xl sm:gap-4 sm:p-4">
        <DialogHeader className="shrink-0">
          <DialogTitle className="pr-8 text-base sm:text-lg">Editar venta {ventaId ? `#${ventaId}` : ""}</DialogTitle>
          <DialogDescription>
            Corrige productos, cantidades, precios, códigos, vendedor y pagos. La fecha y la sede de la venta se conservan.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Cargando venta...
          </div>
        ) : detail ? (
          <ScrollArea className="min-h-0 flex-1 pr-3">
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="editar-venta-vendedor">Vendedor</Label>
                  <select
                    id="editar-venta-vendedor"
                    value={employeeId}
                    onChange={(event) => setEmployeeId(event.target.value)}
                    className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm xl:h-10"
                  >
                    {employeeOptions.map((employee) => (
                      <option
                        key={employee.id}
                        value={employee.id}
                        disabled={!employee.activo && employee.id !== detail.empleadoId}
                      >
                        {employee.nombre}{employee.activo ? "" : " (inactivo)"}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Sede y fecha</Label>
                  <p className="flex h-11 items-center rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground xl:h-10">
                    {detail.sede} · {new Date(detail.fecha).toLocaleDateString("es-CO", { timeZone: "America/Bogota" })}
                  </p>
                </div>
              </div>

              <section className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold">Productos</h3>
                    <p className="text-xs text-muted-foreground">Agrega productos del catálogo o quita los incorrectos.</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Input
                    className="h-11 xl:h-10"
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setProducts([]);
                      setSearchedQuery("");
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void findProducts();
                      }
                    }}
                    placeholder="Buscar producto para agregar"
                    aria-label="Buscar producto para agregar a la venta"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 min-w-11 px-3 xl:h-10"
                    aria-label="Buscar producto"
                    disabled={!query.trim() || searching}
                    onClick={() => void findProducts()}
                  >
                    {searching ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />}
                    <span className="sr-only sm:not-sr-only sm:ml-2">Buscar</span>
                  </Button>
                </div>
                {products.length > 0 && (
                  <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border p-2">
                    {products.map((product) => (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => addProduct(product)}
                        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-muted"
                      >
                        <span className="truncate">{product.nombre}</span>
                        <span className="shrink-0 text-muted-foreground">{formatCOP(Number(product.precio_base))}</span>
                      </button>
                    ))}
                  </div>
                )}
                {products.length === 0 && searchedQuery === query.trim() && searchedQuery && !searching && (
                  <p className="text-xs text-muted-foreground">No se encontraron productos activos.</p>
                )}

                <div className="space-y-2">
                  {items.map((item) => (
                    <div
                      key={item.clientId}
                      className="grid grid-cols-2 gap-3 rounded-xl border p-3 xl:grid-cols-[minmax(0,1.3fr)_4.5rem_7rem_7rem_2.5rem] xl:items-end xl:gap-2"
                    >
                      <div className="col-span-full flex min-w-0 items-center justify-between gap-2 xl:col-span-1 xl:col-start-1 xl:row-start-1">
                        <p className="min-w-0 text-sm font-medium leading-snug" title={item.productoNombre}>{item.productoNombre}</p>
                        <span className="shrink-0 text-xs font-medium text-muted-foreground xl:hidden">
                          {formatCOP(item.precioUnitario * item.cantidad)}
                        </span>
                      </div>
                      <div className="col-span-full flex items-center justify-between gap-3 xl:col-span-1 xl:col-start-2 xl:row-start-1 xl:block">
                        <Label htmlFor={`editar-cantidad-${item.clientId}`} className="hidden text-xs xl:block">Cantidad</Label>
                        <span className="text-xs font-medium text-muted-foreground xl:hidden">Cantidad</span>
                        <div className="flex items-center gap-2 xl:hidden">
                          <Button
                            type="button"
                            size="icon"
                            variant={item.cantidad === 1 ? "destructive" : "outline"}
                            className="size-11 touch-manipulation"
                            aria-label={
                              item.cantidad === 1
                                ? `Quitar ${item.productoNombre} de la venta`
                                : `Disminuir cantidad de ${item.productoNombre}`
                            }
                            title={item.cantidad === 1 ? "Quitar producto" : "Disminuir cantidad"}
                            onClick={() => {
                              if (item.cantidad === 1) {
                                replaceItems(items.filter((entry) => entry.clientId !== item.clientId));
                              } else {
                                updateItem(item.clientId, { cantidad: item.cantidad - 1 });
                              }
                            }}
                          >
                            {item.cantidad === 1 ? <Trash2 className="size-4" /> : <Minus className="size-4" />}
                          </Button>
                          <span className="min-w-8 text-center text-base font-semibold tabular-nums" aria-live="polite">
                            {item.cantidad}
                          </span>
                          <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            className="size-11 touch-manipulation"
                            aria-label={`Aumentar cantidad de ${item.productoNombre}`}
                            title="Aumentar cantidad"
                            onClick={() => updateItem(item.clientId, { cantidad: item.cantidad + 1 })}
                          >
                            <Plus className="size-4" />
                          </Button>
                        </div>
                        <Input
                          id={`editar-cantidad-${item.clientId}`}
                          type="number"
                          min={1}
                          step={1}
                          value={item.cantidad}
                          className="hidden xl:block"
                          onChange={(event) => updateItem(item.clientId, { cantidad: Math.max(1, Number(event.target.value) || 1) })}
                        />
                      </div>
                      <div className="space-y-1 xl:col-start-3 xl:row-start-1">
                        <Label htmlFor={`editar-precio-${item.clientId}`} className="text-xs">Precio unitario</Label>
                        <Input
                          id={`editar-precio-${item.clientId}`}
                          type="number"
                          min={1}
                          step={1}
                          value={item.precioUnitario}
                          className="h-11 xl:h-10"
                          onChange={(event) => updateItem(item.clientId, { precioUnitario: Math.round(Number(event.target.value)) })}
                        />
                      </div>
                      <div className="space-y-1 xl:col-start-4 xl:row-start-1">
                        <Label htmlFor={`editar-codigo-${item.clientId}`} className="text-xs">Código</Label>
                        <Input
                          id={`editar-codigo-${item.clientId}`}
                          type="text"
                          inputMode="numeric"
                          value={formatCOPInput(item.valorCodigo)}
                          className="h-11 xl:h-10"
                          onChange={(event) => updateItem(item.clientId, { valorCodigo: parseCodigoManualInput(event.target.value) }, false)}
                          placeholder="10 = 10.000"
                        />
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="hidden xl:col-start-5 xl:row-start-1 xl:inline-flex"
                        aria-label={`Quitar ${item.productoNombre}`}
                        onClick={() => replaceItems(items.filter((entry) => entry.clientId !== item.clientId))}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ))}
                  {items.length === 0 && (
                    <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
                      No quedan productos. Agrega al menos uno para guardar la venta.
                    </p>
                  )}
                </div>
              </section>

              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Pagos</h3>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-11 px-3 xl:h-9"
                    disabled={availableMethods.length === 0}
                    onClick={addPayment}
                  >
                    <Plus className="mr-1 size-4" /> Agregar método
                  </Button>
                </div>
                <div className="space-y-2">
                  {payments.map((payment) => (
                    <div
                      key={payment.clientId}
                      className="grid gap-2 rounded-xl border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end sm:border-0 sm:p-0"
                    >
                      <div className="space-y-1">
                        <Label htmlFor={`editar-metodo-${payment.clientId}`} className="text-xs">Método</Label>
                        <select
                          id={`editar-metodo-${payment.clientId}`}
                          value={payment.metodoPago}
                          onChange={(event) =>
                            setPayments((current) =>
                              current.map((entry) =>
                                entry.clientId === payment.clientId
                                  ? { ...entry, metodoPago: event.target.value as MetodoPago }
                                  : entry
                              )
                            )
                          }
                          className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm xl:h-10"
                        >
                          {METODOS_PAGO.map((method) => (
                            <option
                              key={method.value}
                              value={method.value}
                              disabled={method.value !== payment.metodoPago && paymentMethodsUsed.includes(method.value)}
                            >
                              {method.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`editar-monto-${payment.clientId}`} className="text-xs">Monto</Label>
                        <Input
                          id={`editar-monto-${payment.clientId}`}
                          inputMode="numeric"
                          value={payment.monto}
                          className="h-11 xl:h-10"
                          onChange={(event) =>
                            setPayments((current) =>
                              current.map((entry) =>
                                entry.clientId === payment.clientId
                                  ? { ...entry, monto: formatCOPInput(parseCOPInput(event.target.value)) }
                                  : entry
                              )
                            )
                          }
                        />
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-11 justify-self-end xl:size-8"
                        aria-label={`Quitar pago ${payment.metodoPago}`}
                        disabled={payments.length <= 1}
                        onClick={() => setPayments((current) => current.filter((entry) => entry.clientId !== payment.clientId))}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ))}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="editar-venta-notas">Notas de transferencia</Label>
                  <Input
                    id="editar-venta-notas"
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    maxLength={255}
                    placeholder="Obligatorias si hay transferencia"
                    className="h-11 xl:h-10"
                  />
                </div>
              </section>

              <div className="flex flex-wrap justify-between gap-2 border-t pt-3 text-sm font-semibold">
                <span>Total venta: {formatCOP(saleTotal)}</span>
                <span className={Math.abs(saleTotal - paymentsTotal) > 0.01 ? "text-destructive" : "text-emerald-700"}>
                  Pagado: {formatCOP(paymentsTotal)}
                </span>
              </div>
            </div>
          </ScrollArea>
        ) : null}

        {error && <p role="alert" className="shrink-0 break-words text-sm text-destructive">{error}</p>}
        <div className="flex shrink-0 flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" className="h-11 w-full sm:w-auto" disabled={saving} onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            type="button"
            className="h-11 w-full sm:w-auto"
            disabled={loading || saving || !detail || items.length === 0 || !employeeId}
            onClick={() => void saveSale()}
          >
            {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
            Guardar cambios
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
