"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Banknote,
  CheckCircle2,
  Clock3,
  HandCoins,
  Loader2,
  PackagePlus,
  Plus,
  Search,
  Trash2,
  UserRound,
  XCircle,
} from "lucide-react";
import {
  addCreditoAbono,
  addCreditoCargo,
  createCreditoPersona,
  decideCreditoPersona,
  type CreditoCargo,
  type CreditoPersona,
} from "@/actions/creditos";
import { searchProducts } from "@/actions/products";
import type { Empleado, MetodoPago, Producto } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatCOPInput, parseCOPInput } from "@/lib/currency-input";

interface CargoItem {
  clientId: string;
  productoId: number;
  nombre: string;
  cantidad: number;
  precioUnitario: number;
}

interface CreditosManagerProps {
  empleados: Empleado[];
  creditosIniciales: CreditoPersona[];
  esAdmin: boolean;
}

const METODOS: { value: MetodoPago; label: string }[] = [
  { value: "efectivo", label: "Efectivo" },
  { value: "tarjeta", label: "Tarjeta" },
  { value: "transferencia", label: "Transferencia" },
];

function formatCOP(value: number) {
  return value.toLocaleString("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  });
}

function formatDate(value: string) {
  const parsed = new Date(value.replace(" ", "T"));
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleString("es-CO", { dateStyle: "medium", timeStyle: "short" });
}

export function CreditosManager({
  empleados,
  creditosIniciales,
  esAdmin,
}: CreditosManagerProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [vista, setVista] = useState<"aprobados" | "pendientes">("aprobados");

  const [creandoPersona, setCreandoPersona] = useState(false);
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [direccion, setDireccion] = useState("");
  const [correo, setCorreo] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [notasCargo, setNotasCargo] = useState("");
  const [abonoInicialPersona, setAbonoInicialPersona] = useState("");
  const [metodoInicialPersona, setMetodoInicialPersona] = useState<MetodoPago>("efectivo");
  const [notaInicialPersona, setNotaInicialPersona] = useState("");
  const [solicitudQuery, setSolicitudQuery] = useState("");
  const [solicitudProductos, setSolicitudProductos] = useState<Producto[]>([]);
  const [buscandoSolicitud, setBuscandoSolicitud] = useState(false);
  const [solicitudItems, setSolicitudItems] = useState<CargoItem[]>([]);
  const [empleadoId, setEmpleadoId] = useState(empleados[0] ? String(empleados[0].id) : "");

  const [personaDetalle, setPersonaDetalle] = useState<CreditoPersona | null>(null);
  const [cargoPersona, setCargoPersona] = useState<CreditoPersona | null>(null);
  const [cargoEmpleadoId, setCargoEmpleadoId] = useState("");
  const [cargoQuery, setCargoQuery] = useState("");
  const [cargoProductos, setCargoProductos] = useState<Producto[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [cargoItems, setCargoItems] = useState<CargoItem[]>([]);
  const [cargoAbono, setCargoAbono] = useState("");
  const [cargoMetodo, setCargoMetodo] = useState<MetodoPago>("efectivo");
  const [cargoNota, setCargoNota] = useState("");
  const [cargoNotas, setCargoNotas] = useState("");

  const [abonoPersona, setAbonoPersona] = useState<CreditoPersona | null>(null);
  const [abonoEmpleadoId, setAbonoEmpleadoId] = useState("");
  const [abonoMonto, setAbonoMonto] = useState("");
  const [abonoMetodo, setAbonoMetodo] = useState<MetodoPago>("efectivo");
  const [abonoNota, setAbonoNota] = useState("");

  const personasVisibles = creditosIniciales.filter((persona) =>
    vista === "pendientes"
      ? persona.estado === "pendiente"
      : persona.estado === "aprobado"
  );
  const solicitudesPendientes = creditosIniciales.filter((persona) => persona.estado === "pendiente").length;

  const cargoTotal = useMemo(
    () => cargoItems.reduce((sum, item) => sum + item.precioUnitario * item.cantidad, 0),
    [cargoItems]
  );

  function limpiarPersona() {
    setNombre("");
    setTelefono("");
    setDireccion("");
    setCorreo("");
    setObservaciones("");
    setNotasCargo("");
    setAbonoInicialPersona("");
    setMetodoInicialPersona("efectivo");
    setNotaInicialPersona("");
    setSolicitudQuery("");
    setSolicitudProductos([]);
    setSolicitudItems([]);
  }

  async function buscarSolicitud(value: string) {
    setSolicitudQuery(value);
    if (value.trim().length < 2) {
      setSolicitudProductos([]);
      return;
    }
    setBuscandoSolicitud(true);
    try {
      setSolicitudProductos(await searchProducts(value));
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "No se pudieron buscar productos.");
    } finally {
      setBuscandoSolicitud(false);
    }
  }

  function agregarSolicitudProducto(producto: Producto) {
    setSolicitudItems((current) => [
      ...current,
      {
        clientId: crypto.randomUUID(),
        productoId: producto.id,
        nombre: producto.nombre,
        cantidad: 1,
        precioUnitario: Number(producto.precio_base),
      },
    ]);
    setSolicitudQuery("");
    setSolicitudProductos([]);
  }

  async function guardarPersona() {
    setError(null);
    setExito(null);
    if (!nombre.trim() || !empleadoId) {
      setError("Escribe el nombre y selecciona el vendedor responsable.");
      return;
    }
    if (solicitudItems.length === 0) {
      setError("Agrega al menos un producto a la solicitud.");
      return;
    }
    const abonoInicial = parseCOPInput(abonoInicialPersona);
    if (abonoInicial > solicitudItems.reduce((sum, item) => sum + item.precioUnitario * item.cantidad, 0)) {
      setError("El abono inicial no puede ser mayor que el total solicitado.");
      return;
    }
    if (abonoInicial > 0 && metodoInicialPersona === "transferencia" && !notaInicialPersona.trim()) {
      setError("Escribe la nota de la transferencia inicial.");
      return;
    }
    const empleado = empleados.find((item) => String(item.id) === empleadoId);
    if (!empleado) {
      setError("El vendedor seleccionado no es válido.");
      return;
    }
    setGuardando(true);
    try {
      const result = await createCreditoPersona({
        nombre: nombre.trim(),
        telefono,
        direccion,
        correo,
        observaciones,
        notasCargo,
        abonoInicial,
        metodoPagoInicial: abonoInicial > 0 ? metodoInicialPersona : undefined,
        notasTransferenciaInicial: abonoInicial > 0 ? notaInicialPersona : undefined,
        items: solicitudItems.map((item) => ({
          productoId: item.productoId,
          cantidad: item.cantidad,
          precioUnitario: item.precioUnitario,
        })),
        empleadoId: empleado.id,
        sedeId: empleado.sede_id,
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setCreandoPersona(false);
      limpiarPersona();
      setExito(
        result.estado === "pendiente"
          ? "Solicitud enviada al administrador para aprobación."
          : "La persona quedó aprobada y puede recibir productos a crédito."
      );
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo crear la persona.");
    } finally {
      setGuardando(false);
    }
  }

  async function decidir(persona: CreditoPersona, decision: "aprobado" | "rechazado") {
    setError(null);
    setGuardando(true);
    try {
      const result = await decideCreditoPersona({ personaId: persona.id, decision });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setExito(decision === "aprobado" ? "Crédito aprobado." : "Solicitud rechazada.");
      router.refresh();
    } catch (decisionError) {
      setError(decisionError instanceof Error ? decisionError.message : "No se pudo procesar la decisión.");
    } finally {
      setGuardando(false);
    }
  }

  async function buscarCargo(value: string) {
    setCargoQuery(value);
    if (value.trim().length < 2) {
      setCargoProductos([]);
      return;
    }
    setBuscando(true);
    try {
      setCargoProductos(await searchProducts(value));
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "No se pudieron buscar productos.");
    } finally {
      setBuscando(false);
    }
  }

  function abrirCargo(persona: CreditoPersona) {
    setError(null);
    setCargoPersona(persona);
    setCargoEmpleadoId(String(persona.empleadoId));
    setCargoQuery("");
    setCargoProductos([]);
    setCargoItems([]);
    setCargoAbono("");
    setCargoMetodo("efectivo");
    setCargoNota("");
    setCargoNotas("");
  }

  function agregarCargoProducto(producto: Producto) {
    setCargoItems((current) => [
      ...current,
      {
        clientId: crypto.randomUUID(),
        productoId: producto.id,
        nombre: producto.nombre,
        cantidad: 1,
        precioUnitario: Number(producto.precio_base),
      },
    ]);
    setCargoQuery("");
    setCargoProductos([]);
  }

  async function guardarCargo() {
    if (!cargoPersona) return;
    setError(null);
    const abonoInicial = parseCOPInput(cargoAbono);
    if (cargoItems.length === 0) {
      setError("Agrega al menos un producto.");
      return;
    }
    if (abonoInicial > cargoTotal) {
      setError("El abono inicial no puede ser mayor que el cargo.");
      return;
    }
    if (abonoInicial > 0 && cargoMetodo === "transferencia" && !cargoNota.trim()) {
      setError("Escribe la nota de la transferencia.");
      return;
    }
    setGuardando(true);
    try {
      const result = await addCreditoCargo({
        personaId: cargoPersona.id,
        empleadoId: Number(cargoEmpleadoId),
        items: cargoItems.map((item) => ({
          productoId: item.productoId,
          cantidad: item.cantidad,
          precioUnitario: item.precioUnitario,
        })),
        abonoInicial,
        metodoPago: abonoInicial > 0 ? cargoMetodo : undefined,
        notasTransferencia: abonoInicial > 0 ? cargoNota : undefined,
        notas: cargoNotas,
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setCargoPersona(null);
      setExito("Productos cargados. La deuda quedó registrada en el libro de la persona.");
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo registrar el cargo.");
    } finally {
      setGuardando(false);
    }
  }

  function abrirAbono(persona: CreditoPersona) {
    setError(null);
    setAbonoPersona(persona);
    setAbonoEmpleadoId(String(persona.empleadoId));
    setAbonoMonto("");
    setAbonoMetodo("efectivo");
    setAbonoNota("");
  }

  async function guardarAbono() {
    if (!abonoPersona) return;
    setError(null);
    const monto = parseCOPInput(abonoMonto);
    if (monto <= 0 || monto > abonoPersona.saldo) {
      setError("El abono debe ser mayor a cero y no superar el saldo.");
      return;
    }
    if (abonoMetodo === "transferencia" && !abonoNota.trim()) {
      setError("Escribe la nota de la transferencia.");
      return;
    }
    setGuardando(true);
    try {
      const result = await addCreditoAbono({
        personaId: abonoPersona.id,
        empleadoId: Number(abonoEmpleadoId),
        monto,
        metodoPago: abonoMetodo,
        notasTransferencia: abonoNota,
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setAbonoPersona(null);
      setExito(
        result.saldoActual === 0
          ? "Abono registrado. La deuda quedó saldada."
          : "Abono registrado y agregado a las ventas del día."
      );
      router.refresh();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "No se pudo registrar el abono.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-amber-100 bg-[linear-gradient(110deg,#fffaf0,#ffffff_65%,#fff1f2)] p-5 sm:p-7">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-amber-700">
          <HandCoins className="size-4" /> Créditos de clientes
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
          Libro de deuda por persona
        </h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          Los productos se cargan al precio mínimo y no generan código ni comisión. Los abonos solo registran el dinero recibido.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">{error}</p>
      )}
      {exito && (
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{exito}</p>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="flex items-center gap-2">
            <UserRound className="size-5 text-amber-700" />
            Personas
            <Badge variant="secondary">{personasVisibles.length}</Badge>
          </CardTitle>
          <div className="flex flex-wrap gap-2">
            {esAdmin && solicitudesPendientes > 0 && (
              <Button type="button" size="sm" variant={vista === "pendientes" ? "default" : "outline"} onClick={() => setVista("pendientes")}>
                Solicitudes <Badge variant="secondary" className="ml-1">{solicitudesPendientes}</Badge>
              </Button>
            )}
            <Button type="button" size="sm" variant={vista === "aprobados" ? "default" : "outline"} onClick={() => setVista("aprobados")}>
              Aprobados
            </Button>
            <Button type="button" size="sm" onClick={() => setCreandoPersona(true)} className="gap-1.5">
              <Plus className="size-4" /> Nueva persona
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {personasVisibles.length === 0 ? (
            <div className="rounded-xl border border-dashed px-4 py-12 text-center">
              <HandCoins className="mx-auto size-8 text-slate-300" />
              <p className="mt-3 text-sm font-medium text-slate-700">
                {vista === "pendientes" ? "No hay solicitudes pendientes." : "No hay personas aprobadas."}
              </p>
            </div>
          ) : personasVisibles.map((persona) => (
            <article key={persona.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <button type="button" className="min-w-0 text-left" onClick={() => setPersonaDetalle(persona)}>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold text-slate-950">{persona.nombre}</span>
                    <Badge className={
                      persona.estado === "pendiente"
                        ? "border border-amber-200 bg-amber-50 text-amber-800"
                        : persona.estado === "aprobado"
                          ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border border-slate-200 bg-slate-50 text-slate-700"
                    }>
                      {persona.estado === "pendiente" ? "Pendiente" : persona.estado === "aprobado" ? "Aprobado" : "Rechazado"}
                    </Badge>
                  </span>
                  <span className="mt-1 block text-sm text-slate-600">
                    {persona.sede} · Vendedor: {persona.empleado}
                  </span>
                  {persona.telefono && <span className="mt-1 block text-xs text-slate-500">{persona.telefono}</span>}
                  {persona.estado === "pendiente" && persona.solicitudItems.length > 0 && (
                    <span className="mt-2 block text-xs font-medium text-amber-800">
                      {persona.solicitudItems.map((item) => `${item.nombreProducto} × ${item.cantidad}`).join(" · ")}
                    </span>
                  )}
                </button>
                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  {persona.estado === "pendiente" && esAdmin ? (
                    <>
                      <Button type="button" size="sm" className="bg-emerald-700 hover:bg-emerald-800" disabled={guardando} onClick={() => decidir(persona, "aprobado")}>
                        <CheckCircle2 className="mr-1.5 size-4" /> Aprobar
                      </Button>
                      <Button type="button" size="sm" variant="outline" disabled={guardando} onClick={() => decidir(persona, "rechazado")}>
                        <XCircle className="mr-1.5 size-4" /> Rechazar
                      </Button>
                    </>
                  ) : persona.estado === "aprobado" ? (
                    <>
                      <div className="mr-2 text-right">
                        <p className="text-xs text-slate-500">Debe</p>
                        <p className="text-lg font-bold text-rose-700">{formatCOP(persona.saldo)}</p>
                      </div>
                      <Button type="button" size="sm" variant="outline" onClick={() => abrirCargo(persona)}>
                        <PackagePlus className="mr-1.5 size-4" /> Sacó productos
                      </Button>
                      <Button type="button" size="sm" onClick={() => abrirAbono(persona)} disabled={persona.saldo <= 0}>
                        <Banknote className="mr-1.5 size-4" /> Abonar
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            </article>
          ))}
        </CardContent>
      </Card>

      <Dialog open={creandoPersona} onOpenChange={(open) => !open && !guardando && setCreandoPersona(false)}>
        <DialogContent className="max-h-[90dvh] w-[calc(100vw-1rem)] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Crear persona para crédito</DialogTitle>
            <DialogDescription>
              {esAdmin ? "El crédito quedará aprobado de inmediato." : "La solicitud quedará pendiente hasta que el administrador la aprueba."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="credito-nombre">Nombre completo *</Label>
              <Input id="credito-nombre" value={nombre} onChange={(event) => setNombre(event.target.value)} maxLength={150} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="credito-telefono">Teléfono</Label>
              <Input id="credito-telefono" value={telefono} onChange={(event) => setTelefono(event.target.value)} inputMode="tel" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="credito-correo">Correo</Label>
              <Input id="credito-correo" type="email" value={correo} onChange={(event) => setCorreo(event.target.value)} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="credito-direccion">Dirección</Label>
              <Input id="credito-direccion" value={direccion} onChange={(event) => setDireccion(event.target.value)} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="credito-observaciones">Observaciones</Label>
              <Textarea id="credito-observaciones" value={observaciones} onChange={(event) => setObservaciones(event.target.value)} className="min-h-20" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="credito-empleado">{esAdmin ? "Asignar vendedor *" : "Vendedor responsable *"}</Label>
              <select id="credito-empleado" value={empleadoId} onChange={(event) => setEmpleadoId(event.target.value)} className="h-10 w-full rounded-xl border border-input bg-white px-3 text-sm">
                <option value="">Selecciona un vendedor</option>
                {empleados.map((empleado) => (
                  <option key={empleado.id} value={String(empleado.id)}>
                    {empleado.nombre}{empleado.sede_nombre ? ` · ${empleado.sede_nombre}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label>Productos solicitados *</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={solicitudQuery}
                  onChange={(event) => void buscarSolicitud(event.target.value)}
                  placeholder="Buscar producto..."
                  className="pl-9"
                />
              </div>
              {buscandoSolicitud ? (
                <p className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Buscando...
                </p>
              ) : solicitudQuery.trim().length >= 2 && solicitudProductos.length === 0 ? (
                <p className="px-3 py-3 text-sm text-muted-foreground">No se encontraron productos activos.</p>
              ) : solicitudProductos.map((producto) => (
                <button
                  key={producto.id}
                  type="button"
                  onClick={() => agregarSolicitudProducto(producto)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left hover:bg-amber-50"
                >
                  <span className="truncate text-sm font-medium">{producto.nombre}</span>
                  <span className="text-xs font-semibold text-amber-700">{formatCOP(producto.precio_base)} mínimo</span>
                </button>
              ))}
              {solicitudItems.length > 0 && (
                <div className="space-y-2">
                  {solicitudItems.map((item) => (
                    <div key={item.clientId} className="grid gap-2 rounded-xl border p-3 sm:grid-cols-[minmax(0,1fr)_5.5rem_9rem_2.5rem] sm:items-end">
                      <p className="truncate text-sm font-semibold">{item.nombre}</p>
                      <div className="space-y-1">
                        <Label className="text-xs">Cantidad</Label>
                        <Input
                          type="number"
                          min={1}
                          value={item.cantidad}
                          onChange={(event) => setSolicitudItems((current) =>
                            current.map((entry) => entry.clientId === item.clientId
                              ? { ...entry, cantidad: Math.max(1, Number(event.target.value)) }
                              : entry)
                          )}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Precio</Label>
                        <Input
                          inputMode="numeric"
                          value={formatCOPInput(item.precioUnitario)}
                          onChange={(event) => setSolicitudItems((current) =>
                            current.map((entry) => entry.clientId === item.clientId
                              ? { ...entry, precioUnitario: parseCOPInput(event.target.value) }
                              : entry)
                          )}
                        />
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => setSolicitudItems((current) => current.filter((entry) => entry.clientId !== item.clientId))}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="credito-abono-inicial">Abono inicial</Label>
              <Input
                id="credito-abono-inicial"
                inputMode="numeric"
                value={abonoInicialPersona}
                onChange={(event) => setAbonoInicialPersona(formatCOPInput(event.target.value))}
                placeholder="$ 0"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="credito-metodo-inicial">Método inicial</Label>
              <select
                id="credito-metodo-inicial"
                value={metodoInicialPersona}
                onChange={(event) => setMetodoInicialPersona(event.target.value as MetodoPago)}
                className="h-10 w-full rounded-xl border border-input bg-white px-3 text-sm"
              >
                {METODOS.map((metodo) => <option key={metodo.value} value={metodo.value}>{metodo.label}</option>)}
              </select>
            </div>
            {metodoInicialPersona === "transferencia" && parseCOPInput(abonoInicialPersona) > 0 && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="credito-nota-inicial">Nota de transferencia *</Label>
                <Textarea
                  id="credito-nota-inicial"
                  value={notaInicialPersona}
                  onChange={(event) => setNotaInicialPersona(event.target.value)}
                  className="min-h-16"
                />
              </div>
            )}
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="credito-notas-cargo">Nota del cargo</Label>
              <Textarea
                id="credito-notas-cargo"
                value={notasCargo}
                onChange={(event) => setNotasCargo(event.target.value)}
                className="min-h-16"
              />
            </div>
          </div>
          {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreandoPersona(false)}>Cancelar</Button>
            <Button type="button" disabled={guardando} onClick={() => void guardarPersona()}>
              {guardando ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              {esAdmin ? "Crear y aprobar" : "Enviar solicitud"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={cargoPersona !== null} onOpenChange={(open) => !open && !guardando && setCargoPersona(null)}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] overflow-y-auto sm:max-w-2xl">
          {cargoPersona && (
            <>
              <DialogHeader>
                <DialogTitle>Cargar productos a crédito</DialogTitle>
                <DialogDescription>{cargoPersona.nombre} · deuda actual {formatCOP(cargoPersona.saldo)}</DialogDescription>
              </DialogHeader>
              <div className="space-y-2">
                <Label htmlFor="credito-cargo-busqueda">Buscar productos</Label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input id="credito-cargo-busqueda" value={cargoQuery} onChange={(event) => void buscarCargo(event.target.value)} placeholder="Nombre del producto..." className="pl-9" />
                </div>
                {buscando ? (
                  <p className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Buscando...</p>
                ) : cargoQuery.trim().length >= 2 && cargoProductos.length === 0 ? (
                  <p className="px-3 py-3 text-sm text-muted-foreground">No se encontraron productos activos.</p>
                ) : cargoProductos.map((producto) => (
                  <button key={producto.id} type="button" onClick={() => agregarCargoProducto(producto)} className="flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left hover:bg-amber-50">
                    <span className="truncate text-sm font-medium">{producto.nombre}</span>
                    <span className="text-xs font-semibold text-amber-700">{formatCOP(producto.precio_base)} mínimo</span>
                  </button>
                ))}
              </div>
              {cargoItems.length > 0 && (
                <div className="space-y-2">
                  {cargoItems.map((item) => (
                    <div key={item.clientId} className="grid gap-2 rounded-xl border p-3 sm:grid-cols-[minmax(0,1fr)_6rem_8rem_2.5rem] sm:items-end">
                      <p className="truncate text-sm font-semibold">{item.nombre}</p>
                      <div className="space-y-1">
                        <Label className="text-xs">Cantidad</Label>
                        <Input type="number" min={1} value={item.cantidad} onChange={(event) => setCargoItems((current) => current.map((entry) => entry.clientId === item.clientId ? { ...entry, cantidad: Math.max(1, Number(event.target.value)) } : entry))} />
                      </div>
                      <div>
                        <Label className="text-xs">Precio mínimo</Label>
                        <Input
                          inputMode="numeric"
                          value={formatCOPInput(item.precioUnitario)}
                          onChange={(event) =>
                            setCargoItems((current) =>
                              current.map((entry) =>
                                entry.clientId === item.clientId
                                  ? { ...entry, precioUnitario: parseCOPInput(event.target.value) }
                                  : entry
                              )
                            )
                          }
                          className="mt-1 h-10"
                        />
                      </div>
                      <Button type="button" size="icon" variant="ghost" onClick={() => setCargoItems((current) => current.filter((entry) => entry.clientId !== item.clientId))}>
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ))}
                  <div className="flex justify-between rounded-xl bg-amber-50 px-4 py-3 text-sm">
                    <span className="font-medium text-amber-900">Total a crédito</span>
                    <span className="font-bold text-amber-950">{formatCOP(cargoTotal)}</span>
                  </div>
                </div>
              )}
              <div className="grid gap-3 rounded-xl border p-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cargo-empleado">Vendedor</Label>
                  <select id="cargo-empleado" value={cargoEmpleadoId} onChange={(event) => setCargoEmpleadoId(event.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm">
                    {empleados.map((empleado) => <option key={empleado.id} value={String(empleado.id)}>{empleado.nombre}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cargo-abono">Abono inicial</Label>
                  <Input id="cargo-abono" inputMode="numeric" value={cargoAbono} onChange={(event) => setCargoAbono(formatCOPInput(event.target.value))} placeholder="$ 0" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cargo-metodo">Método</Label>
                  <select id="cargo-metodo" value={cargoMetodo} onChange={(event) => setCargoMetodo(event.target.value as MetodoPago)} className="h-10 w-full rounded-xl border px-3 text-sm">
                    {METODOS.map((metodo) => <option key={metodo.value} value={metodo.value}>{metodo.label}</option>)}
                  </select>
                </div>
                {cargoMetodo === "transferencia" && parseCOPInput(cargoAbono) > 0 && (
                  <div className="space-y-1.5 sm:col-span-3">
                    <Label htmlFor="cargo-nota">Nota de transferencia *</Label>
                    <Textarea id="cargo-nota" value={cargoNota} onChange={(event) => setCargoNota(event.target.value)} className="min-h-16" />
                  </div>
                )}
                <div className="space-y-1.5 sm:col-span-3">
                  <Label htmlFor="cargo-notas">Nota del cargo</Label>
                  <Textarea id="cargo-notas" value={cargoNotas} onChange={(event) => setCargoNotas(event.target.value)} className="min-h-16" />
                </div>
              </div>
              {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setCargoPersona(null)}>Cancelar</Button>
                <Button type="button" disabled={guardando} onClick={() => void guardarCargo()}>
                  {guardando ? <Loader2 className="size-4 animate-spin" /> : <HandCoins className="size-4" />} Guardar cargo
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={abonoPersona !== null} onOpenChange={(open) => !open && !guardando && setAbonoPersona(null)}>
        <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-md">
          {abonoPersona && (
            <>
              <DialogHeader>
                <DialogTitle>Registrar abono</DialogTitle>
                <DialogDescription>{abonoPersona.nombre} · saldo {formatCOP(abonoPersona.saldo)}</DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="abono-credito-empleado">Vendedor</Label>
                  <select id="abono-credito-empleado" value={abonoEmpleadoId} onChange={(event) => setAbonoEmpleadoId(event.target.value)} className="h-10 w-full rounded-xl border px-3 text-sm">
                    {empleados.map((empleado) => <option key={empleado.id} value={String(empleado.id)}>{empleado.nombre}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="abono-credito-monto">Valor del abono</Label>
                  <Input id="abono-credito-monto" inputMode="numeric" value={abonoMonto} onChange={(event) => setAbonoMonto(formatCOPInput(event.target.value))} placeholder="$ 0" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="abono-credito-metodo">Método de pago</Label>
                  <select id="abono-credito-metodo" value={abonoMetodo} onChange={(event) => setAbonoMetodo(event.target.value as MetodoPago)} className="h-10 w-full rounded-xl border px-3 text-sm">
                    {METODOS.map((metodo) => <option key={metodo.value} value={metodo.value}>{metodo.label}</option>)}
                  </select>
                </div>
                {abonoMetodo === "transferencia" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="abono-credito-nota">Nota de transferencia *</Label>
                    <Textarea id="abono-credito-nota" value={abonoNota} onChange={(event) => setAbonoNota(event.target.value)} className="min-h-16" />
                  </div>
                )}
              </div>
              {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setAbonoPersona(null)}>Cancelar</Button>
                <Button type="button" disabled={guardando} onClick={() => void guardarAbono()}>
                  {guardando ? <Loader2 className="size-4 animate-spin" /> : <Banknote className="size-4" />} Guardar abono
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={personaDetalle !== null} onOpenChange={(open) => !open && setPersonaDetalle(null)}>
        <DialogContent className="max-h-[92dvh] w-[calc(100vw-1rem)] overflow-y-auto sm:max-w-3xl">
          {personaDetalle && (
            <>
              <DialogHeader>
                <DialogTitle>{personaDetalle.nombre}</DialogTitle>
                <DialogDescription>{personaDetalle.sede} · vendedor {personaDetalle.empleado}</DialogDescription>
              </DialogHeader>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Total cargado</p><p className="mt-1 font-bold">{formatCOP(personaDetalle.totalCargo)}</p></div>
                <div className="rounded-xl bg-emerald-50 p-3"><p className="text-xs text-emerald-700">Abonado</p><p className="mt-1 font-bold text-emerald-900">{formatCOP(personaDetalle.totalAbonado)}</p></div>
                <div className="rounded-xl bg-rose-50 p-3"><p className="text-xs text-rose-700">Saldo</p><p className="mt-1 font-bold text-rose-900">{formatCOP(personaDetalle.saldo)}</p></div>
              </div>
              <div className="grid gap-2 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-2">
                <p><span className="text-slate-500">Teléfono: </span>{personaDetalle.telefono || "No indicado"}</p>
                <p><span className="text-slate-500">Correo: </span>{personaDetalle.correo || "No indicado"}</p>
                <p className="sm:col-span-2"><span className="text-slate-500">Dirección: </span>{personaDetalle.direccion || "No indicada"}</p>
                {personaDetalle.observaciones && <p className="sm:col-span-2"><span className="text-slate-500">Notas: </span>{personaDetalle.observaciones}</p>}
              </div>
              {personaDetalle.solicitudItems.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold">Productos solicitados</h3>
                  {personaDetalle.solicitudItems.map((item) => (
                    <div key={item.id} className="flex justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
                      <span>{item.nombreProducto} × {item.cantidad}</span>
                      <span className="font-medium">{formatCOP(item.subtotal)}</span>
                    </div>
                  ))}
                </section>
              )}
              <section className="space-y-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold"><PackagePlus className="size-4" /> Cargos y productos</h3>
                {personaDetalle.cargos.length === 0 ? (
                  <p className="rounded-lg border border-dashed py-6 text-center text-sm text-slate-500">Aún no hay productos cargados.</p>
                ) : personaDetalle.cargos.map((cargo: CreditoCargo) => (
                  <div key={cargo.id} className="rounded-xl border p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold">{formatCOP(cargo.total)}</p>
                        <p className="text-xs text-slate-500">{formatDate(cargo.fecha)} · {cargo.empleado}</p>
                      </div>
                      <Badge variant={cargo.estado === "pagado" ? "secondary" : "outline"}>{cargo.estado === "pagado" ? "Pagado" : "Pendiente"}</Badge>
                    </div>
                    {cargo.notas && <p className="mt-2 text-xs text-slate-600">{cargo.notas}</p>}
                    <div className="mt-2 space-y-1">
                      {cargo.items.map((item) => (
                        <p key={item.id} className="flex justify-between gap-3 text-sm"><span>{item.nombreProducto} × {item.cantidad}</span><span className="font-medium">{formatCOP(item.subtotal)}</span></p>
                      ))}
                    </div>
                  </div>
                ))}
              </section>
              <section className="space-y-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold"><Clock3 className="size-4" /> Libro de movimientos</h3>
                {personaDetalle.movimientos.length === 0 ? (
                  <p className="rounded-lg border border-dashed py-6 text-center text-sm text-slate-500">Sin movimientos registrados.</p>
                ) : personaDetalle.movimientos.map((movement) => (
                  <div key={movement.id} className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                    <span>
                      <span className="block font-medium">{movement.tipo === "cargo" ? "Cargo de productos" : "Abono"} · {movement.metodoPago ?? "Sin pago"}</span>
                      <span className="block text-xs text-slate-500">{formatDate(movement.fecha)} · {movement.empleado}{movement.notasTransferencia ? ` · ${movement.notasTransferencia}` : ""}</span>
                    </span>
                    <span className={movement.tipo === "cargo" ? "font-semibold text-rose-700" : "font-semibold text-emerald-700"}>
                      {movement.tipo === "cargo" ? "+" : "-"} {formatCOP(movement.monto)}
                    </span>
                  </div>
                ))}
              </section>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
