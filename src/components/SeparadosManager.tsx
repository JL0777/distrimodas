"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  Banknote,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  Loader2,
  PackagePlus,
  Plus,
  ReceiptText,
  Search,
  Trash2,
} from "lucide-react";
import { addSeparadoAbono, createSeparado, withdrawSeparado } from "@/actions/separados";
import type { Separado, SeparadoMovimiento } from "@/actions/separados";
import { searchProducts } from "@/actions/products";
import type { Empleado, MetodoPago, Producto } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { parseCodigoManualInput } from "@/lib/currency-input";

interface ItemNuevoSeparado {
  clientId: string;
  productoId: number | null;
  nombre: string;
  cantidad: number;
  precioUnitario: number;
  valorCodigo: number;
}

interface SeparadosManagerProps {
  empleados: Empleado[];
  separadosIniciales: Separado[];
  esAdmin: boolean;
}

const METODOS: { value: MetodoPago; label: string }[] = [
  { value: "efectivo", label: "Efectivo" },
  { value: "tarjeta", label: "Tarjeta" },
  { value: "transferencia", label: "Transferencia" },
];
const CODIGOS_RAPIDOS = [2, 3, 5, 8, 10];

function formatCOP(value: number) {
  return value.toLocaleString("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  });
}

function formatInput(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits ? Number(digits).toLocaleString("es-CO") : "";
}

function parseInput(value: string) {
  return Number(value.replace(/\D/g, "")) || 0;
}

function formatDate(value: string) {
  const parsed = new Date(value.replace(" ", "T"));
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
}

export function SeparadosManager({
  empleados,
  separadosIniciales,
  esAdmin,
}: SeparadosManagerProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [productos, setProductos] = useState<Producto[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [creandoProducto, setCreandoProducto] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [nuevoPrecio, setNuevoPrecio] = useState("");
  const [nuevoTieneCodigo, setNuevoTieneCodigo] = useState<"si" | "no" | "">("");
  const [nuevoCodigoValor, setNuevoCodigoValor] = useState<number | "">("");
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [empleadoId, setEmpleadoId] = useState(empleados[0] ? String(empleados[0].id) : "");
  const [nombreCliente, setNombreCliente] = useState("");
  const [telefono, setTelefono] = useState("");
  const [direccion, setDireccion] = useState("");
  const [correo, setCorreo] = useState("");
  const [abonoInicial, setAbonoInicial] = useState("");
  const [metodoInicial, setMetodoInicial] = useState<MetodoPago>("efectivo");
  const [notaInicial, setNotaInicial] = useState("");
  const [items, setItems] = useState<ItemNuevoSeparado[]>([]);
  const [mostrarRetirados, setMostrarRetirados] = useState(false);
  const [detalle, setDetalle] = useState<Separado | null>(null);
  const [movimiento, setMovimiento] = useState<{
    separado: Separado;
    tipo: "abono" | "retiro";
  } | null>(null);
  const [montoMovimiento, setMontoMovimiento] = useState("");
  const [metodoMovimiento, setMetodoMovimiento] = useState<MetodoPago>("efectivo");
  const [notaMovimiento, setNotaMovimiento] = useState("");

  const totalNuevo = useMemo(
    () => items.reduce((sum, item) => sum + item.precioUnitario * item.cantidad, 0),
    [items]
  );
  const separadosVisibles = separadosIniciales.filter((separado) =>
    mostrarRetirados ? separado.estado === "retirado" : separado.estado === "activo"
  );

  async function buscarProductos(value: string) {
    setQuery(value);
    setError(null);
    if (value.trim().length < 2) {
      setProductos([]);
      return;
    }
    setBuscando(true);
    try {
      setProductos(await searchProducts(value));
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "No se pudieron buscar productos.");
    } finally {
      setBuscando(false);
    }
  }

  function agregarProducto(producto: Producto) {
    setItems((current) => [
      ...current,
      {
        clientId: crypto.randomUUID(),
        productoId: producto.id,
        nombre: producto.nombre,
        cantidad: 1,
        precioUnitario: Number(producto.precio_base),
        valorCodigo: Number(producto.codigo_tiemple),
      },
    ]);
    setQuery("");
    setProductos([]);
  }

  function iniciarCreacionProducto() {
    setNuevoNombre(query.trim());
    setNuevoPrecio("");
    setNuevoTieneCodigo("");
    setNuevoCodigoValor("");
    setCreandoProducto(true);
  }

  function cancelarCreacionProducto() {
    setCreandoProducto(false);
    setNuevoNombre("");
    setNuevoPrecio("");
    setNuevoTieneCodigo("");
    setNuevoCodigoValor("");
  }

  function agregarNuevoProducto() {
    const precioUnitario = parseInput(nuevoPrecio);
    const valorCodigo = nuevoTieneCodigo === "si" ? Number(nuevoCodigoValor) : 0;
    if (
      !nuevoNombre.trim()
      || precioUnitario <= 0
      || !nuevoTieneCodigo
      || (nuevoTieneCodigo === "si" && (!nuevoCodigoValor || valorCodigo <= 0))
    ) {
      return;
    }

    setItems((current) => [
      ...current,
      {
        clientId: crypto.randomUUID(),
        productoId: null,
        nombre: nuevoNombre.trim(),
        cantidad: 1,
        precioUnitario,
        valorCodigo,
      },
    ]);
    setQuery("");
    setProductos([]);
    cancelarCreacionProducto();
  }

  function cambiarItem(clientId: string, changes: Partial<ItemNuevoSeparado>) {
    setItems((current) =>
      current.map((item) => (item.clientId === clientId ? { ...item, ...changes } : item))
    );
  }

  async function guardarSeparado() {
    setError(null);
    setExito(null);
    if (!empleadoId || !nombreCliente.trim() || items.length === 0) {
      setError("Selecciona el vendedor, escribe el nombre del cliente y agrega al menos un artículo.");
      return;
    }
    const montoInicial = parseInput(abonoInicial);
    if (montoInicial <= 0 || montoInicial >= totalNuevo) {
      setError("El abono inicial debe ser mayor a cero y menor que el total.");
      return;
    }
    if (items.some((item) => item.valorCodigo > 0 && item.precioUnitario <= item.valorCodigo)) {
      setError("Cada artículo con código debe tener un precio mayor que su código.");
      return;
    }
    if (metodoInicial === "transferencia" && !notaInicial.trim()) {
      setError("Escribe la nota de la transferencia del abono inicial.");
      return;
    }

    setGuardando(true);
    try {
      const result = await createSeparado({
        empleadoId: Number(empleadoId),
        nombreCliente: nombreCliente.trim(),
        telefono,
        direccion,
        correo,
        abonoInicial: montoInicial,
        metodoPago: metodoInicial,
        notasTransferencia: notaInicial,
        items: items.map(({ productoId, nombre, cantidad, precioUnitario, valorCodigo }) => ({
          productoId,
          nombre,
          cantidad,
          precioUnitario,
          valorCodigo,
        })),
      });
      if (!result.success) {
        setError(result.error);
        return;
      }

      setNombreCliente("");
      setTelefono("");
      setDireccion("");
      setCorreo("");
      setAbonoInicial("");
      setNotaInicial("");
      setItems([]);
      setExito("El separado quedó registrado y el abono aparece en las ventas de hoy.");
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo crear el separado.");
    } finally {
      setGuardando(false);
    }
  }

  function abrirMovimiento(separado: Separado, tipo: "abono" | "retiro") {
    setError(null);
    setMontoMovimiento(tipo === "retiro" ? formatInput(String(separado.saldo)) : "");
    setMetodoMovimiento("efectivo");
    setNotaMovimiento("");
    setMovimiento({ separado, tipo });
  }

  async function guardarMovimiento() {
    if (!movimiento) return;
    setError(null);
    const monto = parseInput(montoMovimiento);
    if (movimiento.tipo === "abono" && (monto <= 0 || monto >= movimiento.separado.saldo)) {
      setError("El abono debe ser mayor que cero y menor que el saldo. Para pagar el saldo completo, usa Retirar.");
      return;
    }
    if (movimiento.tipo === "retiro" && monto !== movimiento.separado.saldo) {
      setError("El retiro debe cubrir exactamente el saldo pendiente.");
      return;
    }
    if (metodoMovimiento === "transferencia" && !notaMovimiento.trim()) {
      setError("Escribe la nota de la transferencia.");
      return;
    }

    setGuardando(true);
    try {
      const result = movimiento.tipo === "abono"
        ? await addSeparadoAbono({
            separadoId: movimiento.separado.id,
            monto,
            metodoPago: metodoMovimiento,
            notasTransferencia: notaMovimiento,
          })
        : await withdrawSeparado({
            separadoId: movimiento.separado.id,
            metodoPago: metodoMovimiento,
            notasTransferencia: notaMovimiento,
          });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setMovimiento(null);
      setExito(
        movimiento.tipo === "abono"
          ? "Abono guardado y agregado a las ventas del día."
          : "Retiro confirmado. El saldo y los códigos ya cuentan desde hoy."
      );
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo guardar el movimiento.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-rose-100 bg-[linear-gradient(110deg,#fff7f8,#ffffff_65%,#f1f8ff)] p-5 sm:p-7">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
          <Archive className="size-4" /> Control de separados
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
          Aparta ahora, retira después
        </h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          Registra el abono, consulta el saldo y guarda cada movimiento. Los artículos y sus códigos
          solo se cargan a la venta y nómina cuando se confirma el retiro.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {exito && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {exito}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <PackagePlus className="size-5 text-primary" />
            Crear separado
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="cliente-separado">Nombre del cliente *</Label>
              <Input id="cliente-separado" value={nombreCliente} onChange={(event) => setNombreCliente(event.target.value)} maxLength={150} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="telefono-separado">Teléfono (opcional)</Label>
              <Input id="telefono-separado" value={telefono} onChange={(event) => setTelefono(event.target.value)} inputMode="tel" maxLength={40} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="correo-separado">Correo (opcional)</Label>
              <Input id="correo-separado" type="email" value={correo} onChange={(event) => setCorreo(event.target.value)} maxLength={254} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vendedor-separado">
                {esAdmin ? "Asignar vendedor *" : "Vendedor responsable *"}
              </Label>
              <select
                id="vendedor-separado"
                value={empleadoId}
                onChange={(event) => setEmpleadoId(event.target.value)}
                className="h-10 w-full rounded-xl border border-input bg-white px-3 text-sm outline-none focus:border-primary/50 focus:ring-4 focus:ring-primary/10"
              >
                <option value="">Selecciona un vendedor</option>
                {empleados.map((empleado) => (
                  <option key={empleado.id} value={String(empleado.id)}>
                    {empleado.nombre}{empleado.sede_nombre ? ` · ${empleado.sede_nombre}` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="direccion-separado">Dirección (opcional)</Label>
            <Input id="direccion-separado" value={direccion} onChange={(event) => setDireccion(event.target.value)} maxLength={255} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="buscar-producto-separado">Buscar artículos</Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="buscar-producto-separado"
                value={query}
                onChange={(event) => void buscarProductos(event.target.value)}
                placeholder="Escribe el nombre del producto..."
                className="h-11 pl-9"
              />
            </div>
            {(buscando || query.trim().length >= 2) && (
              <div className="max-h-56 overflow-y-auto rounded-xl border bg-white p-1">
                {buscando ? (
                  <p className="flex items-center gap-2 px-3 py-4 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> Buscando productos...
                  </p>
                ) : productos.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 px-3 py-4 text-center">
                    <p className="text-sm text-muted-foreground">
                      No se encontraron artículos activos para &quot;{query.trim()}&quot;.
                    </p>
                    <Button type="button" size="sm" variant="outline" onClick={iniciarCreacionProducto} className="gap-1.5">
                      <Plus className="size-4" /> Crear artículo
                    </Button>
                  </div>
                ) : productos.map((producto) => (
                  <button
                    key={producto.id}
                    type="button"
                    onClick={() => agregarProducto(producto)}
                    className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition hover:bg-rose-50"
                  >
                    <span className="min-w-0 truncate text-sm font-medium">{producto.nombre}</span>
                    <span className="shrink-0 text-xs text-slate-500">
                      {formatCOP(producto.precio_base)}{producto.codigo_tiemple > 0 ? ` · Código ${formatCOP(producto.codigo_tiemple)}` : ""}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {creandoProducto && (
            <div className="space-y-4 rounded-2xl border border-rose-200 bg-rose-50/40 p-4 sm:p-5">
              <div>
                <p className="font-semibold text-slate-950">Crear artículo nuevo</p>
                <p className="mt-1 text-xs text-slate-600">
                  Se agregará al catálogo cuando guardes el separado.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="separado-nuevo-nombre">Nombre del artículo *</Label>
                  <Input
                    id="separado-nuevo-nombre"
                    value={nuevoNombre}
                    onChange={(event) => setNuevoNombre(event.target.value)}
                    maxLength={200}
                    autoFocus
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="separado-nuevo-precio">Precio de venta *</Label>
                  <Input
                    id="separado-nuevo-precio"
                    inputMode="numeric"
                    value={nuevoPrecio}
                    onChange={(event) => setNuevoPrecio(formatInput(event.target.value))}
                    placeholder="Ej: 45.000"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>¿Tiene código? *</Label>
                  <div className="flex gap-2">
                    {(["si", "no"] as const).map((value) => (
                      <Button
                        key={value}
                        type="button"
                        variant={nuevoTieneCodigo === value ? "default" : "outline"}
                        onClick={() => {
                          setNuevoTieneCodigo(value);
                          if (value === "no") setNuevoCodigoValor("");
                        }}
                      >
                        {value === "si" ? "Sí" : "No"}
                      </Button>
                    ))}
                  </div>
                </div>
                {nuevoTieneCodigo === "si" && (
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="separado-nuevo-codigo">Código</Label>
                    <div className="flex flex-wrap gap-2">
                      {CODIGOS_RAPIDOS.map((codigo) => (
                        <Button
                          key={codigo}
                          type="button"
                          size="sm"
                          variant={nuevoCodigoValor === codigo * 1000 ? "default" : "outline"}
                          onClick={() => setNuevoCodigoValor(codigo * 1000)}
                        >
                          {codigo}
                        </Button>
                      ))}
                    </div>
                    <Input
                      id="separado-nuevo-codigo"
                      type="text"
                      inputMode="numeric"
                      value={nuevoCodigoValor === "" ? "" : formatInput(String(nuevoCodigoValor))}
                      onChange={(event) =>
                        setNuevoCodigoValor(
                          event.target.value ? parseCodigoManualInput(event.target.value) : ""
                        )
                      }
                      placeholder="10 = 10.000"
                    />
                  </div>
                )}
              </div>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={cancelarCreacionProducto}>
                  Cancelar
                </Button>
                <Button
                  type="button"
                  onClick={agregarNuevoProducto}
                  disabled={
                    !nuevoNombre.trim()
                    || parseInput(nuevoPrecio) <= 0
                    || !nuevoTieneCodigo
                    || (nuevoTieneCodigo === "si" && (!nuevoCodigoValor || Number(nuevoCodigoValor) <= 0))
                    || (nuevoTieneCodigo === "si" && parseInput(nuevoPrecio) <= Number(nuevoCodigoValor))
                  }
                >
                  Agregar al separado
                </Button>
              </div>
            </div>
          )}

          {items.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-slate-900">Artículos del separado</p>
              {items.map((item) => (
                <div key={item.clientId} className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[minmax(0,1.4fr)_5.5rem_minmax(8rem,1fr)_minmax(8rem,1fr)_2.5rem] sm:items-end">
                  <p className="truncate pb-2 text-sm font-semibold">{item.nombre}</p>
                  <div className="space-y-1">
                    <Label htmlFor={`separado-cantidad-${item.clientId}`} className="text-xs">Cantidad</Label>
                    <Input
                      id={`separado-cantidad-${item.clientId}`}
                      type="number"
                      min={1}
                      value={item.cantidad}
                      onChange={(event) => cambiarItem(item.clientId, { cantidad: Math.max(1, Number(event.target.value)) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`separado-precio-${item.clientId}`} className="text-xs">Precio unitario</Label>
                    <Input
                      id={`separado-precio-${item.clientId}`}
                      inputMode="numeric"
                      value={formatInput(String(item.precioUnitario))}
                      onChange={(event) => cambiarItem(item.clientId, { precioUnitario: parseInput(event.target.value) })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`separado-codigo-${item.clientId}`} className="text-xs">Código por unidad (COP)</Label>
                    <Input
                      id={`separado-codigo-${item.clientId}`}
                      type="text"
                      inputMode="numeric"
                      value={formatInput(String(item.valorCodigo))}
                      onChange={(event) =>
                        cambiarItem(item.clientId, {
                          valorCodigo: parseCodigoManualInput(event.target.value),
                        })
                      }
                      placeholder="10 = 10.000"
                    />
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={`Quitar ${item.nombre}`}
                    onClick={() => setItems((current) => current.filter((entry) => entry.clientId !== item.clientId))}
                  >
                    <Trash2 className="size-4 text-slate-500" />
                  </Button>
                  <p className="text-right text-xs font-semibold text-slate-600 sm:col-span-5">
                    Subtotal: {formatCOP(item.precioUnitario * item.cantidad)}
                  </p>
                </div>
              ))}
              <div className="flex justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm">
                <span className="font-medium text-slate-600">Total del separado</span>
                <span className="font-bold text-slate-950">{formatCOP(totalNuevo)}</span>
              </div>
            </div>
          )}

          <div className="grid gap-3 rounded-xl border border-rose-100 bg-rose-50/40 p-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="abono-inicial">Abono inicial *</Label>
              <Input
                id="abono-inicial"
                inputMode="numeric"
                value={abonoInicial}
                onChange={(event) => setAbonoInicial(formatInput(event.target.value))}
                placeholder="$ 0"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="metodo-inicial">Método de pago *</Label>
              <select
                id="metodo-inicial"
                value={metodoInicial}
                onChange={(event) => setMetodoInicial(event.target.value as MetodoPago)}
                className="h-10 w-full rounded-xl border border-input bg-white px-3 text-sm"
              >
                {METODOS.map((metodo) => <option key={metodo.value} value={metodo.value}>{metodo.label}</option>)}
              </select>
            </div>
            {metodoInicial === "transferencia" && (
              <div className="space-y-1.5 sm:col-span-3">
                <Label htmlFor="nota-inicial">Nota de transferencia *</Label>
                <Textarea id="nota-inicial" value={notaInicial} onChange={(event) => setNotaInicial(event.target.value)} placeholder="Ej: SONO QR, NEQUI ALEXANDRA..." className="min-h-16" />
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <Button type="button" onClick={() => void guardarSeparado()} disabled={guardando} className="min-h-11 gap-2">
              {guardando ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              Guardar separado
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2">
            <ReceiptText className="size-5 text-primary" />
            {mostrarRetirados ? "Separados retirados" : "Separados activos"}
            <Badge variant="secondary">{separadosVisibles.length}</Badge>
          </CardTitle>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant={!mostrarRetirados ? "default" : "outline"} onClick={() => setMostrarRetirados(false)}>
              Activos
            </Button>
            <Button type="button" size="sm" variant={mostrarRetirados ? "default" : "outline"} onClick={() => setMostrarRetirados(true)}>
              Retirados
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {separadosVisibles.length === 0 ? (
            <div className="rounded-xl border border-dashed px-4 py-12 text-center">
              <Archive className="mx-auto size-8 text-slate-300" />
              <p className="mt-3 text-sm font-medium text-slate-700">
                {mostrarRetirados ? "Aún no hay separados retirados." : "No hay separados activos."}
              </p>
            </div>
          ) : separadosVisibles.map((separado) => (
            <article key={separado.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <button type="button" onClick={() => setDetalle(separado)} className="min-w-0 text-left">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold text-slate-950">{separado.nombreCliente}</span>
                    <Badge className={separado.estado === "activo" ? "border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-50" : "border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-50"}>
                      {separado.estado === "activo" ? "Pendiente" : "Retirado"}
                    </Badge>
                  </span>
                  <span className="mt-1 block truncate text-sm text-slate-600">
                    {separado.items.map((item) => `${item.nombreProducto} × ${item.cantidad}`).join(" · ")}
                  </span>
                  <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-500">
                    <span>{separado.sede}</span>
                    <span>Vendedor: {separado.empleado}</span>
                    <span>{formatDate(separado.creadoEn)}</span>
                  </span>
                </button>
                <div className="flex shrink-0 items-center justify-between gap-4 sm:justify-end">
                  <div className="text-left sm:text-right">
                    <p className="text-xs text-slate-500">Abonado {formatCOP(separado.abonado)} / {formatCOP(separado.total)}</p>
                    <p className="mt-0.5 text-lg font-bold text-slate-950">
                      {separado.estado === "activo" ? `Saldo ${formatCOP(separado.saldo)}` : "Completado"}
                    </p>
                  </div>
                  {separado.estado === "activo" && (
                    <div className="flex gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => abrirMovimiento(separado, "abono")}>
                        <CircleDollarSign className="mr-1.5 size-4" /> Abonar
                      </Button>
                      <Button type="button" size="sm" onClick={() => abrirMovimiento(separado, "retiro")} className="bg-emerald-700 hover:bg-emerald-800">
                        <CheckCircle2 className="mr-1.5 size-4" /> Retirar
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </article>
          ))}
        </CardContent>
      </Card>

      <Dialog open={detalle !== null} onOpenChange={(open) => !open && setDetalle(null)}>
        <DialogContent className="max-h-[90dvh] w-[calc(100vw-1rem)] overflow-y-auto sm:max-w-2xl">
          {detalle && (
            <>
              <DialogHeader>
                <DialogTitle>Separado de {detalle.nombreCliente}</DialogTitle>
                <DialogDescription>
                  Creado {formatDate(detalle.creadoEn)} · {detalle.sede} · Vendedor {detalle.empleado}
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-2 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-2">
                <p><span className="text-slate-500">Teléfono: </span>{detalle.telefono || "No indicado"}</p>
                <p><span className="text-slate-500">Correo: </span>{detalle.correo || "No indicado"}</p>
                <p className="sm:col-span-2"><span className="text-slate-500">Dirección: </span>{detalle.direccion || "No indicada"}</p>
              </div>
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Artículos separados</h3>
                {detalle.items.map((item) => (
                  <div key={item.id} className="flex justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
                    <span>{item.nombreProducto} × {item.cantidad}{item.valorCodigo > 0 ? ` · Código ${formatCOP(item.valorCodigo)}/u.` : " · Neto"}</span>
                    <span className="shrink-0 font-semibold">{formatCOP(item.precioUnitario * item.cantidad)}</span>
                  </div>
                ))}
                <div className="flex justify-between border-t pt-2 text-sm font-bold">
                  <span>Total {formatCOP(detalle.total)} · Abonado {formatCOP(detalle.abonado)}</span>
                  <span>Saldo {formatCOP(detalle.saldo)}</span>
                </div>
              </section>
              <section className="space-y-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold"><Clock3 className="size-4" /> Historial de pagos</h3>
                {detalle.movimientos.map((pago: SeparadoMovimiento) => (
                  <div key={pago.id} className="flex justify-between gap-3 rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-slate-100">
                    <span className="min-w-0">
                      <span className="block font-medium capitalize">{pago.tipo} · {pago.metodoPago}</span>
                      <span className="block text-xs text-slate-500">{formatDate(pago.fecha)}{pago.notasTransferencia ? ` · ${pago.notasTransferencia}` : ""}</span>
                    </span>
                    <span className="shrink-0 font-semibold">{formatCOP(pago.monto)}</span>
                  </div>
                ))}
              </section>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={movimiento !== null} onOpenChange={(open) => !open && !guardando && setMovimiento(null)}>
        <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-md">
          {movimiento && (
            <>
              <DialogHeader>
                <DialogTitle>{movimiento.tipo === "abono" ? "Registrar abono" : "Confirmar retiro"}</DialogTitle>
                <DialogDescription>
                  {movimiento.separado.nombreCliente} · saldo actual {formatCOP(movimiento.separado.saldo)}
                </DialogDescription>
              </DialogHeader>
              {movimiento.tipo === "retiro" ? (
                <div className="rounded-xl bg-emerald-50 p-4 text-center">
                  <p className="text-xs font-medium uppercase tracking-wide text-emerald-800">Saldo que se cobrará al retirar</p>
                  <p className="mt-1 text-3xl font-bold text-emerald-950">{formatCOP(movimiento.separado.saldo)}</p>
                  <p className="mt-2 text-xs text-emerald-800">
                    El código y la comisión de estos artículos se registrarán hoy.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="monto-abono">Valor del abono</Label>
                  <Input
                    id="monto-abono"
                    inputMode="numeric"
                    value={montoMovimiento}
                    onChange={(event) => setMontoMovimiento(formatInput(event.target.value))}
                    placeholder="$ 0"
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="metodo-movimiento">Método de pago</Label>
                <select
                  id="metodo-movimiento"
                  value={metodoMovimiento}
                  onChange={(event) => setMetodoMovimiento(event.target.value as MetodoPago)}
                  className="h-10 w-full rounded-xl border border-input bg-white px-3 text-sm"
                >
                  {METODOS.map((metodo) => <option key={metodo.value} value={metodo.value}>{metodo.label}</option>)}
                </select>
              </div>
              {metodoMovimiento === "transferencia" && (
                <div className="space-y-1.5">
                  <Label htmlFor="nota-movimiento">Nota de transferencia *</Label>
                  <Textarea id="nota-movimiento" value={notaMovimiento} onChange={(event) => setNotaMovimiento(event.target.value)} placeholder="Ej: SONO QR..." className="min-h-20" />
                </div>
              )}
              {error && (
                <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
              )}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" disabled={guardando} onClick={() => setMovimiento(null)}>
                  Cancelar
                </Button>
                <Button
                  type="button"
                  disabled={guardando}
                  onClick={() => void guardarMovimiento()}
                  className={movimiento.tipo === "retiro" ? "bg-emerald-700 hover:bg-emerald-800" : ""}
                >
                  {guardando ? <Loader2 className="size-4 animate-spin" /> : <Banknote className="size-4" />}
                  {movimiento.tipo === "retiro" ? "Confirmar retiro" : "Guardar abono"}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
