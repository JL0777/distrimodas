"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { getPool } from "@/lib/db";
import type { MetodoPago } from "@/lib/types";

const metodoPagoSchema = z.enum(["efectivo", "tarjeta", "transferencia"]);

const personSchema = z.object({
  nombre: z.string().trim().min(1).max(150),
  telefono: z.string().trim().max(40).optional(),
  direccion: z.string().trim().max(255).optional(),
  correo: z.union([z.string().trim().email().max(254), z.literal("")]).optional(),
  observaciones: z.string().trim().max(500).optional(),
  notasCargo: z.string().trim().max(500).optional(),
  abonoInicial: z.number().min(0).default(0),
  metodoPagoInicial: metodoPagoSchema.optional(),
  notasTransferenciaInicial: z.string().trim().max(255).optional(),
  items: z.array(z.object({
    productoId: z.number().int().positive(),
    cantidad: z.number().int().positive(),
    precioUnitario: z.number().positive(),
  })).min(1).max(50),
  empleadoId: z.number().int().positive(),
  sedeId: z.number().int().positive(),
}).superRefine((data, ctx) => {
  if (data.abonoInicial > 0 && !data.metodoPagoInicial) {
    ctx.addIssue({ code: "custom", message: "Selecciona el método del abono inicial.", path: ["metodoPagoInicial"] });
  }
  if (data.metodoPagoInicial === "transferencia" && data.abonoInicial > 0 && !data.notasTransferenciaInicial?.trim()) {
    ctx.addIssue({ code: "custom", message: "La nota de transferencia es obligatoria.", path: ["notasTransferenciaInicial"] });
  }
});

const chargeItemSchema = z.object({
  productoId: z.number().int().positive(),
  cantidad: z.number().int().positive(),
  precioUnitario: z.number().positive(),
});

const chargeSchema = z.object({
  personaId: z.number().int().positive(),
  empleadoId: z.number().int().positive(),
  items: z.array(chargeItemSchema).min(1).max(50),
  abonoInicial: z.number().min(0),
  metodoPago: metodoPagoSchema.optional(),
  notasTransferencia: z.string().trim().max(255).optional(),
  notas: z.string().trim().max(500).optional(),
}).superRefine((data, ctx) => {
  if (data.abonoInicial > 0) {
    if (!data.metodoPago) {
      ctx.addIssue({ code: "custom", message: "Selecciona el método del abono inicial.", path: ["metodoPago"] });
    }
    if (data.metodoPago === "transferencia" && !data.notasTransferencia?.trim()) {
      ctx.addIssue({ code: "custom", message: "La nota de transferencia es obligatoria.", path: ["notasTransferencia"] });
    }
  }
});

const paymentSchema = z.object({
  personaId: z.number().int().positive(),
  empleadoId: z.number().int().positive(),
  monto: z.number().positive(),
  metodoPago: metodoPagoSchema,
  notasTransferencia: z.string().trim().max(255).optional(),
}).superRefine((data, ctx) => {
  if (data.metodoPago === "transferencia" && !data.notasTransferencia?.trim()) {
    ctx.addIssue({ code: "custom", message: "La nota de transferencia es obligatoria.", path: ["notasTransferencia"] });
  }
});

async function requireCreditRole() {
  const session = await auth();
  if (session?.user?.rol !== "admin" && session?.user?.rol !== "vendedor") {
    throw new Error("No tienes permisos para gestionar créditos.");
  }
  return session.user.rol;
}

function refreshCreditPaths() {
  revalidatePath("/admin/creditos");
  revalidatePath("/vendedor/creditos");
  revalidatePath("/admin");
  revalidatePath("/vendedor");
  revalidatePath("/admin/ventas");
}

export interface CreditoItem {
  id: number;
  productoId: number;
  nombreProducto: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

export interface CreditoCargo {
  id: number;
  empleadoId: number;
  empleado: string;
  sede: string;
  total: number;
  estado: "pendiente" | "pagado";
  fecha: string;
  notas: string | null;
  items: CreditoItem[];
  abonado: number;
  saldo: number;
}

export interface CreditoMovimiento {
  id: number;
  tipo: "cargo" | "abono";
  monto: number;
  metodoPago: MetodoPago | null;
  notasTransferencia: string | null;
  empleado: string;
  fecha: string;
  cargoId: number | null;
}

export interface CreditoPersona {
  id: number;
  nombre: string;
  telefono: string | null;
  direccion: string | null;
  correo: string | null;
  observaciones: string | null;
  empleadoId: number;
  empleado: string;
  sedeId: number;
  sede: string;
  estado: "pendiente" | "aprobado" | "rechazado";
  activo: boolean;
  creadoEn: string;
  aprobadoEn: string | null;
  totalCargo: number;
  totalAbonado: number;
  saldo: number;
  cargos: CreditoCargo[];
  movimientos: CreditoMovimiento[];
  solicitudItems: CreditoItem[];
}

export async function createCreditoPersona(input: z.infer<typeof personSchema>) {
  const role = await requireCreditRole();
  const parsed = personSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [employeeRows] = await conn.query(
      `SELECT sede_id FROM empleados WHERE id = ? AND activo = TRUE LIMIT 1`,
      [parsed.data.empleadoId]
    );
    const employee = (employeeRows as { sede_id: number }[])[0];
    if (!employee) throw new Error("El vendedor seleccionado no existe o está inactivo.");
    if (employee.sede_id !== parsed.data.sedeId) throw new Error("La sede no coincide con el vendedor.");

    const [duplicates] = await conn.query(
      `SELECT id FROM credito_personas
       WHERE sede_id = ? AND LOWER(TRIM(nombre)) = LOWER(TRIM(?))
       LIMIT 1`,
      [parsed.data.sedeId, parsed.data.nombre]
    );
    if ((duplicates as unknown[]).length > 0) {
      throw new Error("Ya existe una persona con este nombre en la sede.");
    }

    const estado = role === "admin" ? "aprobado" : "pendiente";
    const [result] = await conn.query(
      `INSERT INTO credito_personas
         (nombre, telefono, direccion, correo, observaciones, notas_cargo, abono_inicial,
          metodo_pago_inicial, notas_transferencia_inicial, empleado_creador_id, sede_id, estado, aprobado_en)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        parsed.data.nombre,
        parsed.data.telefono || null,
        parsed.data.direccion || null,
        parsed.data.correo || null,
        parsed.data.observaciones || null,
        parsed.data.notasCargo || null,
        parsed.data.abonoInicial,
        parsed.data.abonoInicial > 0 ? parsed.data.metodoPagoInicial ?? null : null,
        parsed.data.abonoInicial > 0 && parsed.data.metodoPagoInicial === "transferencia"
          ? parsed.data.notasTransferenciaInicial?.trim() ?? null
          : null,
        parsed.data.empleadoId,
        parsed.data.sedeId,
        estado,
        estado === "aprobado" ? new Date() : null,
      ]
    );
    const personaId = (result as { insertId: number }).insertId;

    const productIds = [...new Set(parsed.data.items.map((item) => item.productoId))];
    const [productRows] = await conn.query(
      `SELECT id, nombre FROM productos
       WHERE activo = TRUE AND id IN (${productIds.map(() => "?").join(",")})`,
      productIds
    );
    const products = new Map(
      (productRows as { id: number; nombre: string }[]).map((product) => [product.id, product])
    );
    if (products.size !== productIds.length) throw new Error("Uno o más productos no están disponibles.");

    for (const item of parsed.data.items) {
      const product = products.get(item.productoId);
      if (!product) throw new Error("No se encontró uno de los productos.");
      await conn.query(
        `INSERT INTO credito_solicitud_items
           (persona_id, producto_id, nombre_producto, cantidad, precio_unitario, subtotal)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          personaId,
          item.productoId,
          product.nombre,
          item.cantidad,
          item.precioUnitario,
          item.precioUnitario * item.cantidad,
        ]
      );
    }

    if (role === "admin") {
      const total = parsed.data.items.reduce(
        (sum, item) => sum + item.precioUnitario * item.cantidad,
        0
      );
      const [cargoResult] = await conn.query(
        `INSERT INTO credito_cargos
           (persona_id, empleado_id, sede_id, total, estado, notas)
         VALUES (?, ?, ?, ?, 'pendiente', ?)`,
        [personaId, parsed.data.empleadoId, parsed.data.sedeId, total, parsed.data.notasCargo || null]
      );
      const cargoId = (cargoResult as { insertId: number }).insertId;
      for (const item of parsed.data.items) {
        const product = products.get(item.productoId);
        if (!product) throw new Error("No se encontró uno de los productos.");
        await conn.query(
          `INSERT INTO credito_cargo_items
             (cargo_id, producto_id, nombre_producto, cantidad, precio_unitario, subtotal)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            cargoId,
            item.productoId,
            product.nombre,
            item.cantidad,
            item.precioUnitario,
            item.precioUnitario * item.cantidad,
          ]
        );
      }
      await conn.query(
        `INSERT INTO credito_movimientos
           (persona_id, cargo_id, venta_id, empleado_id, sede_id, tipo, monto, metodo_pago, notas_transferencia)
         VALUES (?, ?, NULL, ?, ?, 'cargo', ?, NULL, NULL)`,
        [personaId, cargoId, parsed.data.empleadoId, parsed.data.sedeId, total]
      );
      if (parsed.data.abonoInicial > 0) {
        const metodoPago = parsed.data.metodoPagoInicial as MetodoPago;
        const [saleResult] = await conn.query(
          `INSERT INTO ventas
             (empleado_id, sede_id, total, metodo_pago, pago_efectivo, pago_tarjeta,
              pago_transferencia, tipo_movimiento, credito_persona_id, credito_cargo_id,
              notas_transferencia)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'credito_abono', ?, ?, ?)`,
          [
            parsed.data.empleadoId,
            parsed.data.sedeId,
            parsed.data.abonoInicial,
            metodoPago,
            metodoPago === "efectivo" ? parsed.data.abonoInicial : 0,
            metodoPago === "tarjeta" ? parsed.data.abonoInicial : 0,
            metodoPago === "transferencia" ? parsed.data.abonoInicial : 0,
            personaId,
            cargoId,
            metodoPago === "transferencia" ? parsed.data.notasTransferenciaInicial?.trim() ?? null : null,
          ]
        );
        const ventaId = (saleResult as { insertId: number }).insertId;
        await conn.query(
          `INSERT INTO credito_movimientos
             (persona_id, cargo_id, venta_id, empleado_id, sede_id, tipo, monto, metodo_pago, notas_transferencia)
           VALUES (?, ?, ?, ?, ?, 'abono', ?, ?, ?)`,
          [
            personaId,
            cargoId,
            ventaId,
            parsed.data.empleadoId,
            parsed.data.sedeId,
            parsed.data.abonoInicial,
            metodoPago,
            metodoPago === "transferencia" ? parsed.data.notasTransferenciaInicial?.trim() ?? null : null,
          ]
        );
      }
      await actualizarEstadosCargos(conn, personaId);
    }
    await conn.commit();
    refreshCreditPaths();
    return {
      success: true as const,
      personaId,
      estado,
    };
  } catch (error) {
    await conn.rollback();
    return { success: false as const, error: error instanceof Error ? error.message : "No se pudo crear el crédito." };
  } finally {
    conn.release();
  }
}

export async function getCreditos(): Promise<CreditoPersona[]> {
  await requireCreditRole();
  const pool = getPool();
  const [personRows, cargoRows, itemRows, solicitationItemRows, movementRows] = await Promise.all([
    pool.query(
      `SELECT cp.id, cp.nombre, cp.telefono, cp.direccion, cp.correo, cp.observaciones,
              cp.empleado_creador_id, ec.nombre AS empleado, cp.sede_id, s.nombre AS sede,
              cp.estado, cp.activo,
              DATE_FORMAT(cp.creado_en, '%Y-%m-%d %H:%i:%s') AS creado_en,
              DATE_FORMAT(cp.aprobado_en, '%Y-%m-%d %H:%i:%s') AS aprobado_en
       FROM credito_personas cp
       INNER JOIN empleados ec ON ec.id = cp.empleado_creador_id
       INNER JOIN sedes s ON s.id = cp.sede_id
       WHERE cp.activo = TRUE
       ORDER BY (cp.estado = 'pendiente') DESC, cp.creado_en DESC`
    ),
    pool.query(
      `SELECT cc.id, cc.persona_id, cc.empleado_id, ec.nombre AS empleado, s.nombre AS sede,
              cc.total, cc.estado,
              DATE_FORMAT(cc.fecha, '%Y-%m-%d %H:%i:%s') AS fecha, cc.notas
       FROM credito_cargos cc
       INNER JOIN empleados ec ON ec.id = cc.empleado_id
       INNER JOIN sedes s ON s.id = cc.sede_id
       ORDER BY cc.fecha ASC, cc.id ASC`
    ),
    pool.query(
      `SELECT id, cargo_id, producto_id, nombre_producto, cantidad, precio_unitario, subtotal
       FROM credito_cargo_items
       ORDER BY id`
    ),
    pool.query(
      `SELECT id, persona_id, producto_id, nombre_producto, cantidad, precio_unitario, subtotal
       FROM credito_solicitud_items
       ORDER BY id`
    ),
    pool.query(
      `SELECT cm.id, cm.persona_id, cm.cargo_id, cm.tipo, cm.monto, cm.metodo_pago,
              cm.notas_transferencia, ec.nombre AS empleado,
              DATE_FORMAT(cm.creado_en, '%Y-%m-%d %H:%i:%s') AS fecha
       FROM credito_movimientos cm
       INNER JOIN empleados ec ON ec.id = cm.empleado_id
       ORDER BY cm.creado_en ASC, cm.id ASC`
    ),
  ]);

  const cargos = (cargoRows[0] as {
    id: number; persona_id: number; empleado_id: number; empleado: string; sede: string;
    total: number; estado: "pendiente" | "pagado"; fecha: string; notas: string | null;
  }[]);
  const items = itemRows[0] as {
    id: number; cargo_id: number; producto_id: number; nombre_producto: string;
    cantidad: number; precio_unitario: number; subtotal: number;
  }[];
  const solicitationItems = solicitationItemRows[0] as {
    id: number; persona_id: number; producto_id: number; nombre_producto: string;
    cantidad: number; precio_unitario: number; subtotal: number;
  }[];
  const movements = movementRows[0] as {
    id: number; persona_id: number; cargo_id: number | null; tipo: "cargo" | "abono";
    monto: number; metodo_pago: MetodoPago | null; notas_transferencia: string | null;
    empleado: string; fecha: string;
  }[];

  const itemsByCargo = new Map<number, CreditoItem[]>();
  for (const item of items) {
    const group = itemsByCargo.get(item.cargo_id) ?? [];
    group.push({
      id: item.id,
      productoId: item.producto_id,
      nombreProducto: item.nombre_producto,
      cantidad: Number(item.cantidad),
      precioUnitario: Number(item.precio_unitario),
      subtotal: Number(item.subtotal),
    });
    itemsByCargo.set(item.cargo_id, group);
  }

  const solicitudItemsByPersona = new Map<number, CreditoItem[]>();
  for (const item of solicitationItems) {
    const group = solicitudItemsByPersona.get(item.persona_id) ?? [];
    group.push({
      id: item.id,
      productoId: item.producto_id,
      nombreProducto: item.nombre_producto,
      cantidad: Number(item.cantidad),
      precioUnitario: Number(item.precio_unitario),
      subtotal: Number(item.subtotal),
    });
    solicitudItemsByPersona.set(item.persona_id, group);
  }

  const cargosByPersona = new Map<number, CreditoCargo[]>();
  for (const cargo of cargos) {
    const group = cargosByPersona.get(cargo.persona_id) ?? [];
    group.push({
      id: cargo.id,
      empleadoId: cargo.empleado_id,
      empleado: cargo.empleado,
      sede: cargo.sede,
      total: Number(cargo.total),
      estado: cargo.estado,
      fecha: cargo.fecha,
      notas: cargo.notas,
      items: itemsByCargo.get(cargo.id) ?? [],
      abonado: 0,
      saldo: Number(cargo.total),
    });
    cargosByPersona.set(cargo.persona_id, group);
  }

  const movementsByPersona = new Map<number, CreditoMovimiento[]>();
  for (const movement of movements) {
    const group = movementsByPersona.get(movement.persona_id) ?? [];
    group.push({
      id: movement.id,
      tipo: movement.tipo,
      monto: Number(movement.monto),
      metodoPago: movement.metodo_pago,
      notasTransferencia: movement.notas_transferencia,
      empleado: movement.empleado,
      fecha: movement.fecha,
      cargoId: movement.cargo_id,
    });
    movementsByPersona.set(movement.persona_id, group);
  }

  const persons = personRows[0] as {
    id: number; nombre: string; telefono: string | null; direccion: string | null;
    correo: string | null; observaciones: string | null; empleado_creador_id: number;
    empleado: string; sede_id: number; sede: string; estado: "pendiente" | "aprobado" | "rechazado";
    activo: number | boolean; creado_en: string; aprobado_en: string | null;
  }[];

  return persons.map((person) => {
    const cargosPerson = cargosByPersona.get(person.id) ?? [];
    const movementsPerson = movementsByPersona.get(person.id) ?? [];
    const totalCargo = cargosPerson.reduce((sum, cargo) => sum + cargo.total, 0);
    const totalAbonado = movementsPerson
      .filter((movement) => movement.tipo === "abono")
      .reduce((sum, movement) => sum + movement.monto, 0);
    let pagoPendiente = totalAbonado;
    for (const cargo of cargosPerson) {
      const abonadoCargo = Math.min(cargo.total, pagoPendiente);
      pagoPendiente = Math.max(0, pagoPendiente - cargo.total);
      cargo.abonado = abonadoCargo;
      cargo.saldo = cargo.total - abonadoCargo;
    }
    return {
      id: person.id,
      nombre: person.nombre,
      telefono: person.telefono,
      direccion: person.direccion,
      correo: person.correo,
      observaciones: person.observaciones,
      empleadoId: person.empleado_creador_id,
      empleado: person.empleado,
      sedeId: person.sede_id,
      sede: person.sede,
      estado: person.estado,
      activo: Boolean(person.activo),
      creadoEn: person.creado_en,
      aprobadoEn: person.aprobado_en,
      totalCargo,
      totalAbonado,
      saldo: Math.max(0, totalCargo - totalAbonado),
      cargos: cargosPerson,
      movimientos: movementsPerson,
      solicitudItems: solicitudItemsByPersona.get(person.id) ?? [],
    };
  });
}

export async function decideCreditoPersona(input: {
  personaId: number;
  decision: "aprobado" | "rechazado";
}) {
  await requireCreditRole();
  const session = await auth();
  if (session?.user?.rol !== "admin") {
    return { success: false as const, error: "Solo el administrador puede aprobar o rechazar solicitudes." };
  }
  const parsed = z.object({
    personaId: z.number().int().positive(),
    decision: z.enum(["aprobado", "rechazado"]),
  }).safeParse(input);
  if (!parsed.success) return { success: false as const, error: "La decisión no es válida." };

  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [personRows] = await conn.query(
      `SELECT id, empleado_creador_id, sede_id, notas_cargo, abono_inicial,
              metodo_pago_inicial, notas_transferencia_inicial
       FROM credito_personas
       WHERE id = ? AND estado = 'pendiente' LIMIT 1 FOR UPDATE`,
      [parsed.data.personaId]
    );
    const person = (personRows as {
      id: number; empleado_creador_id: number; sede_id: number; notas_cargo: string | null;
      abono_inicial: number; metodo_pago_inicial: MetodoPago | null;
      notas_transferencia_inicial: string | null;
    }[])[0];
    if (!person) throw new Error("La solicitud ya fue procesada o no existe.");

    await conn.query(
      `UPDATE credito_personas
       SET estado = ?, activo = CASE WHEN ? = 'rechazado' THEN FALSE ELSE activo END,
           aprobado_en = CASE WHEN ? = 'aprobado' THEN CURRENT_TIMESTAMP ELSE NULL END
       WHERE id = ?`,
      [parsed.data.decision, parsed.data.decision, parsed.data.decision, person.id]
    );

    if (parsed.data.decision === "aprobado") {
      const [itemRows] = await conn.query(
        `SELECT producto_id, nombre_producto, cantidad, precio_unitario
         FROM credito_solicitud_items WHERE persona_id = ? ORDER BY id`,
        [person.id]
      );
      const items = itemRows as {
        producto_id: number; nombre_producto: string; cantidad: number; precio_unitario: number;
      }[];
      if (items.length === 0) throw new Error("La solicitud no contiene productos.");
      const total = items.reduce(
        (sum, item) => sum + Number(item.precio_unitario) * Number(item.cantidad),
        0
      );
      const [cargoResult] = await conn.query(
        `INSERT INTO credito_cargos
           (persona_id, empleado_id, sede_id, total, estado, notas)
         VALUES (?, ?, ?, ?, 'pendiente', ?)`,
        [person.id, person.empleado_creador_id, person.sede_id, total, person.notas_cargo]
      );
      const cargoId = (cargoResult as { insertId: number }).insertId;
      for (const item of items) {
        await conn.query(
          `INSERT INTO credito_cargo_items
             (cargo_id, producto_id, nombre_producto, cantidad, precio_unitario, subtotal)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [
            cargoId,
            item.producto_id,
            item.nombre_producto,
            item.cantidad,
            item.precio_unitario,
            Number(item.precio_unitario) * Number(item.cantidad),
          ]
        );
      }
      await conn.query(
        `INSERT INTO credito_movimientos
           (persona_id, cargo_id, venta_id, empleado_id, sede_id, tipo, monto, metodo_pago, notas_transferencia)
         VALUES (?, ?, NULL, ?, ?, 'cargo', ?, NULL, NULL)`,
        [person.id, cargoId, person.empleado_creador_id, person.sede_id, total]
      );
      const abonoInicial = Number(person.abono_inicial);
      if (abonoInicial > 0 && person.metodo_pago_inicial) {
        const metodoPago = person.metodo_pago_inicial;
        const [saleResult] = await conn.query(
          `INSERT INTO ventas
             (empleado_id, sede_id, total, metodo_pago, pago_efectivo, pago_tarjeta,
              pago_transferencia, tipo_movimiento, credito_persona_id, credito_cargo_id,
              notas_transferencia)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'credito_abono', ?, ?, ?)`,
          [
            person.empleado_creador_id,
            person.sede_id,
            abonoInicial,
            metodoPago,
            metodoPago === "efectivo" ? abonoInicial : 0,
            metodoPago === "tarjeta" ? abonoInicial : 0,
            metodoPago === "transferencia" ? abonoInicial : 0,
            person.id,
            cargoId,
            metodoPago === "transferencia" ? person.notas_transferencia_inicial : null,
          ]
        );
        const ventaId = (saleResult as { insertId: number }).insertId;
        await conn.query(
          `INSERT INTO credito_movimientos
             (persona_id, cargo_id, venta_id, empleado_id, sede_id, tipo, monto, metodo_pago, notas_transferencia)
           VALUES (?, ?, ?, ?, ?, 'abono', ?, ?, ?)`,
          [
            person.id,
            cargoId,
            ventaId,
            person.empleado_creador_id,
            person.sede_id,
            abonoInicial,
            metodoPago,
            metodoPago === "transferencia" ? person.notas_transferencia_inicial : null,
          ]
        );
      }
      await actualizarEstadosCargos(conn, person.id);
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    return { success: false as const, error: error instanceof Error ? error.message : "No se pudo procesar la solicitud." };
  } finally {
    conn.release();
  }
  refreshCreditPaths();
  return { success: true as const };
}

export async function addCreditoCargo(input: z.infer<typeof chargeSchema>) {
  await requireCreditRole();
  const parsed = chargeSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [personRows] = await conn.query(
      `SELECT id, sede_id, estado, activo FROM credito_personas WHERE id = ? LIMIT 1 FOR UPDATE`,
      [parsed.data.personaId]
    );
    const person = (personRows as { id: number; sede_id: number; estado: string; activo: number }[])[0];
    if (!person || !person.activo || person.estado !== "aprobado") {
      throw new Error("La persona no tiene un crédito aprobado.");
    }

    const [employeeRows] = await conn.query(
      `SELECT sede_id FROM empleados WHERE id = ? AND activo = TRUE LIMIT 1`,
      [parsed.data.empleadoId]
    );
    const employee = (employeeRows as { sede_id: number }[])[0];
    if (!employee) throw new Error("El vendedor seleccionado no existe o está activo.");
    if (employee.sede_id !== person.sede_id) throw new Error("El vendedor no pertenece a la sede del crédito.");

    const productIds = [...new Set(parsed.data.items.map((item) => item.productoId))];
    const [productRows] = await conn.query(
      `SELECT id, nombre, precio_base FROM productos
       WHERE activo = TRUE AND id IN (${productIds.map(() => "?").join(",")})`,
      productIds
    );
    const products = new Map(
      (productRows as { id: number; nombre: string; precio_base: number }[])
        .map((product) => [product.id, product])
    );
    if (products.size !== productIds.length) throw new Error("Uno o más productos no están disponibles.");

    const resolvedItems = parsed.data.items.map((item) => {
      const product = products.get(item.productoId);
      if (!product) throw new Error("No se encontró uno de los productos.");
      const precioUnitario = item.precioUnitario;
      return {
        productoId: item.productoId,
        nombre: product.nombre,
        cantidad: item.cantidad,
        precioUnitario,
        subtotal: precioUnitario * item.cantidad,
      };
    });
    const total = resolvedItems.reduce((sum, item) => sum + item.subtotal, 0);
    if (parsed.data.abonoInicial > total) {
      throw new Error("El abono inicial no puede ser mayor que el cargo.");
    }

    const [cargoResult] = await conn.query(
      `INSERT INTO credito_cargos
         (persona_id, empleado_id, sede_id, total, estado, notas)
       VALUES (?, ?, ?, ?, 'pendiente', ?)`,
      [
        person.id,
        parsed.data.empleadoId,
        person.sede_id,
        total,
        parsed.data.notas || null,
      ]
    );
    const cargoId = (cargoResult as { insertId: number }).insertId;
    for (const item of resolvedItems) {
      await conn.query(
        `INSERT INTO credito_cargo_items
           (cargo_id, producto_id, nombre_producto, cantidad, precio_unitario, subtotal)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [cargoId, item.productoId, item.nombre, item.cantidad, item.precioUnitario, item.subtotal]
      );
    }
    await conn.query(
      `INSERT INTO credito_movimientos
         (persona_id, cargo_id, venta_id, empleado_id, sede_id, tipo, monto, metodo_pago, notas_transferencia)
       VALUES (?, ?, NULL, ?, ?, 'cargo', ?, NULL, NULL)`,
      [person.id, cargoId, parsed.data.empleadoId, person.sede_id, total]
    );

    if (parsed.data.abonoInicial > 0) {
      const metodoPago = parsed.data.metodoPago as MetodoPago;
      const [saleResult] = await conn.query(
        `INSERT INTO ventas
           (empleado_id, sede_id, total, metodo_pago, pago_efectivo, pago_tarjeta,
            pago_transferencia, tipo_movimiento, credito_persona_id, credito_cargo_id,
            notas_transferencia)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'credito_abono', ?, ?, ?)`,
        [
          parsed.data.empleadoId,
          person.sede_id,
          parsed.data.abonoInicial,
          metodoPago,
          metodoPago === "efectivo" ? parsed.data.abonoInicial : 0,
          metodoPago === "tarjeta" ? parsed.data.abonoInicial : 0,
          metodoPago === "transferencia" ? parsed.data.abonoInicial : 0,
          person.id,
          cargoId,
          metodoPago === "transferencia" ? parsed.data.notasTransferencia?.trim() ?? null : null,
        ]
      );
      const ventaId = (saleResult as { insertId: number }).insertId;
      await conn.query(
        `INSERT INTO credito_movimientos
           (persona_id, cargo_id, venta_id, empleado_id, sede_id, tipo, monto, metodo_pago, notas_transferencia)
         VALUES (?, ?, ?, ?, ?, 'abono', ?, ?, ?)`,
        [
          person.id,
          cargoId,
          ventaId,
          parsed.data.empleadoId,
          person.sede_id,
          parsed.data.abonoInicial,
          metodoPago,
          metodoPago === "transferencia" ? parsed.data.notasTransferencia?.trim() ?? null : null,
        ]
      );
    }

    await actualizarEstadosCargos(conn, person.id);
    await conn.commit();
    refreshCreditPaths();
    return { success: true as const, cargoId };
  } catch (error) {
    await conn.rollback();
    return { success: false as const, error: error instanceof Error ? error.message : "No se pudo agregar el cargo." };
  } finally {
    conn.release();
  }
}

async function actualizarEstadosCargos(
  conn: Awaited<ReturnType<ReturnType<typeof getPool>["getConnection"]>>,
  personaId: number
) {
  const [cargoRows, paymentRows] = await Promise.all([
    conn.query(
      `SELECT cc.id, cc.total, cc.socio_liberado_en,
              COALESCE(SUM(CASE
                WHEN LOWER(ci.nombre_producto) LIKE '%gorra%'
                  OR LOWER(ci.nombre_producto) LIKE '%sombrero%'
                  OR LOWER(ci.nombre_producto) LIKE '%pava%'
                  OR LOWER(ci.nombre_producto) LIKE '%guante%' THEN
                  CASE
                    WHEN LOWER(ci.nombre_producto) NOT LIKE '%guante cocina%'
                     AND LOWER(ci.nombre_producto) NOT LIKE '%guante de cocina%'
                     AND LOWER(ci.nombre_producto) NOT LIKE '%guantes cocina%'
                     AND LOWER(ci.nombre_producto) NOT LIKE '%guantes de cocina%'
                     AND LOWER(ci.nombre_producto) NOT LIKE '%gorra cocina%'
                     AND LOWER(ci.nombre_producto) NOT LIKE '%gorra de cocina%'
                     AND LOWER(ci.nombre_producto) NOT LIKE '%gorras cocina%'
                     AND LOWER(ci.nombre_producto) NOT LIKE '%gorras de cocina%'
                    THEN ci.subtotal ELSE 0 END
                ELSE 0 END), 0) AS total_socio
       FROM credito_cargos cc
       LEFT JOIN credito_cargo_items ci ON ci.cargo_id = cc.id
       WHERE cc.persona_id = ?
       GROUP BY cc.id, cc.total, cc.socio_liberado_en
       ORDER BY cc.fecha ASC, cc.id ASC
       FOR UPDATE`,
      [personaId]
    ),
    conn.query(
      `SELECT COALESCE(SUM(monto), 0) AS abonado
       FROM credito_movimientos WHERE persona_id = ? AND tipo = 'abono'`,
      [personaId]
    ),
  ]);
  const abonado = Number((paymentRows[0] as { abonado: number }[])[0]?.abonado ?? 0);
  let saldoAbonado = abonado;
  for (const cargo of cargoRows[0] as {
    id: number;
    total: number;
    socio_liberado_en: string | Date | null;
    total_socio: number;
  }[]) {
    const totalCargo = Number(cargo.total);
    const abonadoEnCargo = Math.min(totalCargo, saldoAbonado);
    saldoAbonado = Math.max(0, saldoAbonado - totalCargo);
    const estado = abonadoEnCargo >= totalCargo ? "pagado" : "pendiente";
    await conn.query(`UPDATE credito_cargos SET estado = ? WHERE id = ?`, [estado, cargo.id]);

    const totalSocio = Number(cargo.total_socio);
    if (!cargo.socio_liberado_en && totalSocio > 0 && abonadoEnCargo >= totalSocio) {
      await conn.query(
        `UPDATE credito_cargos SET socio_liberado_en = CURRENT_TIMESTAMP WHERE id = ?`,
        [cargo.id]
      );
    }
  }
}

export async function addCreditoAbono(input: z.infer<typeof paymentSchema>) {
  await requireCreditRole();
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [personRows] = await conn.query(
      `SELECT id, sede_id, estado, activo FROM credito_personas WHERE id = ? LIMIT 1 FOR UPDATE`,
      [parsed.data.personaId]
    );
    const person = (personRows as { id: number; sede_id: number; estado: string; activo: number }[])[0];
    if (!person || !person.activo || person.estado !== "aprobado") {
      throw new Error("La persona no tiene un crédito aprobado.");
    }
    const [totals] = await conn.query(
      `SELECT
         (SELECT COALESCE(SUM(total), 0) FROM credito_cargos WHERE persona_id = ?) AS cargos,
         (SELECT COALESCE(SUM(monto), 0) FROM credito_movimientos WHERE persona_id = ? AND tipo = 'abono') AS abonado`,
      [person.id, person.id]
    );
    const totalsRow = (totals as { cargos: number; abonado: number }[])[0];
    const saldo = Number(totalsRow?.cargos ?? 0) - Number(totalsRow?.abonado ?? 0);
    if (parsed.data.monto > saldo) throw new Error("El abono no puede ser mayor que el saldo.");

    const [employeeRows] = await conn.query(
      `SELECT sede_id FROM empleados WHERE id = ? AND activo = TRUE LIMIT 1`,
      [parsed.data.empleadoId]
    );
    const employee = (employeeRows as { sede_id: number }[])[0];
    if (!employee) throw new Error("El vendedor seleccionado no existe o está inactivo.");
    if (employee.sede_id !== person.sede_id) throw new Error("El vendedor no pertenece a la sede del crédito.");

    const [saleResult] = await conn.query(
      `INSERT INTO ventas
         (empleado_id, sede_id, total, metodo_pago, pago_efectivo, pago_tarjeta,
          pago_transferencia, tipo_movimiento, credito_persona_id, notas_transferencia)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'credito_abono', ?, ?)`,
      [
        parsed.data.empleadoId,
        person.sede_id,
        parsed.data.monto,
        parsed.data.metodoPago,
        parsed.data.metodoPago === "efectivo" ? parsed.data.monto : 0,
        parsed.data.metodoPago === "tarjeta" ? parsed.data.monto : 0,
        parsed.data.metodoPago === "transferencia" ? parsed.data.monto : 0,
        person.id,
        parsed.data.metodoPago === "transferencia" ? parsed.data.notasTransferencia?.trim() ?? null : null,
      ]
    );
    const ventaId = (saleResult as { insertId: number }).insertId;
    await conn.query(
      `INSERT INTO credito_movimientos
         (persona_id, cargo_id, venta_id, empleado_id, sede_id, tipo, monto, metodo_pago, notas_transferencia)
       VALUES (?, NULL, ?, ?, ?, 'abono', ?, ?, ?)`,
      [
        person.id,
        ventaId,
        parsed.data.empleadoId,
        person.sede_id,
        parsed.data.monto,
        parsed.data.metodoPago,
        parsed.data.metodoPago === "transferencia" ? parsed.data.notasTransferencia?.trim() ?? null : null,
      ]
    );
    await actualizarEstadosCargos(conn, person.id);
    await conn.commit();
    refreshCreditPaths();
    return { success: true as const, saldoActual: Math.max(0, saldo - parsed.data.monto) };
  } catch (error) {
    await conn.rollback();
    return { success: false as const, error: error instanceof Error ? error.message : "No se pudo registrar el abono." };
  } finally {
    conn.release();
  }
}
