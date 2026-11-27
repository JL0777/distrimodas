"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { createProduct } from "@/actions/products";
import { normalizarCodigo } from "@/lib/currency-input";
import { getPool } from "@/lib/db";
import type { MetodoPago } from "@/lib/types";

const metodoPagoSchema = z.enum(["efectivo", "tarjeta", "transferencia"]);

const itemSeparadoSchema = z.object({
  productoId: z.number().int().positive().nullable(),
  nombre: z.string().trim().min(1).max(200),
  cantidad: z.number().int().positive(),
  precioUnitario: z.number().positive(),
  valorCodigo: z.number().min(0).transform(normalizarCodigo),
}).refine(
  (item) => item.valorCodigo === 0 || item.precioUnitario > item.valorCodigo,
  { message: "El precio del artículo debe ser mayor que su código." }
);

const crearSeparadoSchema = z.object({
  empleadoId: z.number().int().positive(),
  nombreCliente: z.string().trim().min(1).max(150),
  telefono: z.string().trim().max(40).optional(),
  direccion: z.string().trim().max(255).optional(),
  correo: z.union([z.string().trim().email().max(254), z.literal("")]).optional(),
  abonoInicial: z.number().positive(),
  metodoPago: metodoPagoSchema,
  notasTransferencia: z.string().trim().max(255).optional(),
  items: z.array(itemSeparadoSchema).min(1).max(50),
}).superRefine((data, ctx) => {
  const total = data.items.reduce((sum, item) => sum + item.precioUnitario * item.cantidad, 0);
  if (data.abonoInicial >= total) {
    ctx.addIssue({
      code: "custom",
      message: "El abono inicial debe ser menor al valor total del separado.",
      path: ["abonoInicial"],
    });
  }
  if (data.metodoPago === "transferencia" && !data.notasTransferencia?.trim()) {
    ctx.addIssue({
      code: "custom",
      message: "Las notas son obligatorias para pagos por transferencia.",
      path: ["notasTransferencia"],
    });
  }
});

const movimientoBaseSchema = z.object({
  separadoId: z.number().int().positive(),
  metodoPago: metodoPagoSchema,
  notasTransferencia: z.string().trim().max(255).optional(),
});

const movimientoSchema = movimientoBaseSchema.extend({
  monto: z.number().positive(),
}).superRefine((data, ctx) => {
  if (data.metodoPago === "transferencia" && !data.notasTransferencia?.trim()) {
    ctx.addIssue({
      code: "custom",
      message: "Las notas son obligatorias para pagos por transferencia.",
      path: ["notasTransferencia"],
    });
  }
});

const retiroSeparadoSchema = movimientoBaseSchema.superRefine((data, ctx) => {
  if (data.metodoPago === "transferencia" && !data.notasTransferencia?.trim()) {
    ctx.addIssue({
      code: "custom",
      message: "Las notas son obligatorias para pagos por transferencia.",
      path: ["notasTransferencia"],
    });
  }
});

async function requireApartadosRole() {
  const session = await auth();
  const rol = session?.user?.rol;
  if (rol !== "admin" && rol !== "vendedor") {
    throw new Error("No tienes permisos para administrar separados.");
  }
  return rol;
}

function refreshApartadosPaths() {
  revalidatePath("/admin/separados");
  revalidatePath("/vendedor/separados");
  revalidatePath("/admin");
  revalidatePath("/vendedor");
  revalidatePath("/admin/ventas");
}

async function crearVentaMovimiento(
  conn: Awaited<ReturnType<ReturnType<typeof getPool>["getConnection"]>>,
  input: {
    empleadoId: number;
    sedeId: number;
    separadoId: number;
    tipo: "separado_abono" | "separado_retiro";
    monto: number;
    metodoPago: MetodoPago;
    notasTransferencia?: string;
  }
) {
  const [saleResult] = await conn.query(
    `INSERT INTO ventas
       (empleado_id, sede_id, total, metodo_pago, pago_efectivo, pago_tarjeta,
        pago_transferencia, tipo_movimiento, separado_id, notas_transferencia)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.empleadoId,
      input.sedeId,
      input.monto,
      input.metodoPago,
      input.metodoPago === "efectivo" ? input.monto : 0,
      input.metodoPago === "tarjeta" ? input.monto : 0,
      input.metodoPago === "transferencia" ? input.monto : 0,
      input.tipo,
      input.separadoId,
      input.metodoPago === "transferencia" ? input.notasTransferencia?.trim() ?? null : null,
    ]
  );
  return (saleResult as { insertId: number }).insertId;
}

export interface CrearSeparadoInput {
  empleadoId: number;
  nombreCliente: string;
  telefono?: string;
  direccion?: string;
  correo?: string;
  abonoInicial: number;
  metodoPago: MetodoPago;
  notasTransferencia?: string;
  items: {
    productoId: number | null;
    nombre: string;
    cantidad: number;
    precioUnitario: number;
    valorCodigo: number;
  }[];
}

export interface SeparadoItem {
  id: number;
  productoId: number;
  nombreProducto: string;
  cantidad: number;
  precioUnitario: number;
  esVentaNeta: boolean;
  valorCodigo: number;
}

export interface SeparadoMovimiento {
  id: number;
  tipo: "abono" | "retiro";
  monto: number;
  metodoPago: MetodoPago;
  notasTransferencia: string | null;
  fecha: string;
}

export interface Separado {
  id: number;
  empleadoId: number;
  empleado: string;
  sedeId: number;
  sede: string;
  nombreCliente: string;
  telefono: string | null;
  direccion: string | null;
  correo: string | null;
  total: number;
  abonado: number;
  saldo: number;
  estado: "activo" | "retirado";
  creadoEn: string;
  retiradoEn: string | null;
  items: SeparadoItem[];
  movimientos: SeparadoMovimiento[];
}

export async function createSeparado(input: CrearSeparadoInput) {
  await requireApartadosRole();
  const parsed = crearSeparadoSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const data = parsed.data;
  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [employeeRows] = await conn.query(
      `SELECT sede_id FROM empleados WHERE id = ? AND activo = TRUE LIMIT 1 FOR UPDATE`,
      [data.empleadoId]
    );
    const empleado = (employeeRows as { sede_id: number }[])[0];
    if (!empleado) throw new Error("El vendedor seleccionado no existe o está inactivo.");

    const productIds = [
      ...new Set(
        data.items
          .map((item) => item.productoId)
          .filter((productId): productId is number => productId !== null)
      ),
    ];
    const products = new Map<number, { id: number; nombre: string }>();
    if (productIds.length > 0) {
      const [productRows] = await conn.query(
        `SELECT id, nombre FROM productos WHERE activo = TRUE AND id IN (${productIds.map(() => "?").join(",")})`,
        productIds
      );
      for (const product of productRows as { id: number; nombre: string }[]) {
        products.set(product.id, product);
      }
    }
    if (products.size !== productIds.length) throw new Error("Uno o más productos no están disponibles.");

    const total = data.items.reduce((sum, item) => sum + item.precioUnitario * item.cantidad, 0);
    const [separationResult] = await conn.query(
      `INSERT INTO separados
         (empleado_id, sede_id, nombre_cliente, telefono, direccion, correo, total)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        data.empleadoId,
        empleado.sede_id,
        data.nombreCliente,
        data.telefono || null,
        data.direccion || null,
        data.correo || null,
        total,
      ]
    );
    const separadoId = (separationResult as { insertId: number }).insertId;

    for (const item of data.items) {
      let productoId = item.productoId;
      let nombreProducto = item.nombre;
      if (productoId === null) {
        productoId = await createProduct(
          {
            nombre: item.nombre,
            precioBase: item.precioUnitario,
            codigoTiemple: item.valorCodigo,
          },
          conn
        );
      } else {
        const producto = products.get(productoId);
        if (!producto) throw new Error("No se encontró uno de los productos seleccionados.");
        nombreProducto = producto.nombre;
      }
      await conn.query(
        `INSERT INTO separado_items
           (separado_id, producto_id, nombre_producto, cantidad, precio_unitario, es_venta_neta, valor_codigo)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          separadoId,
          productoId,
          nombreProducto,
          item.cantidad,
          item.precioUnitario,
          item.valorCodigo === 0,
          item.valorCodigo,
        ]
      );
    }

    const ventaId = await crearVentaMovimiento(conn, {
      empleadoId: data.empleadoId,
      sedeId: empleado.sede_id,
      separadoId,
      tipo: "separado_abono",
      monto: data.abonoInicial,
      metodoPago: data.metodoPago,
      notasTransferencia: data.notasTransferencia,
    });
    await conn.query(
      `INSERT INTO separado_movimientos
         (separado_id, venta_id, tipo, monto, metodo_pago, notas_transferencia)
       VALUES (?, ?, 'abono', ?, ?, ?)`,
      [
        separadoId,
        ventaId,
        data.abonoInicial,
        data.metodoPago,
        data.metodoPago === "transferencia" ? data.notasTransferencia?.trim() ?? null : null,
      ]
    );

    await conn.commit();
    refreshApartadosPaths();
    if (data.items.some((item) => item.productoId === null)) {
      revalidatePath("/admin/productos");
    }
    return { success: true as const, separadoId };
  } catch (error) {
    await conn.rollback();
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "No se pudo crear el separado.",
    };
  } finally {
    conn.release();
  }
}

export async function getSeparados(): Promise<Separado[]> {
  await requireApartadosRole();
  const pool = getPool();
  const [separationRows, itemRows, movementRows] = await Promise.all([
    pool.query(
      `SELECT sp.id, sp.empleado_id, e.nombre AS empleado, sp.sede_id, s.nombre AS sede,
              sp.nombre_cliente, sp.telefono, sp.direccion, sp.correo, sp.total, sp.estado,
              DATE_FORMAT(sp.creado_en, '%Y-%m-%d %H:%i:%s') AS creado_en,
              DATE_FORMAT(sp.retirado_en, '%Y-%m-%d %H:%i:%s') AS retirado_en,
              COALESCE(SUM(sm.monto), 0) AS abonado
       FROM separados sp
       INNER JOIN empleados e ON e.id = sp.empleado_id
       INNER JOIN sedes s ON s.id = sp.sede_id
       LEFT JOIN separado_movimientos sm ON sm.separado_id = sp.id
       GROUP BY sp.id, sp.empleado_id, e.nombre, sp.sede_id, s.nombre, sp.nombre_cliente,
                sp.telefono, sp.direccion, sp.correo, sp.total, sp.estado, sp.creado_en, sp.retirado_en
       ORDER BY (sp.estado = 'activo') DESC, sp.creado_en DESC, sp.id DESC`
    ),
    pool.query(
      `SELECT id, separado_id, producto_id, nombre_producto, cantidad, precio_unitario,
              es_venta_neta, valor_codigo
       FROM separado_items
       ORDER BY id`
    ),
    pool.query(
      `SELECT id, separado_id, tipo, monto, metodo_pago, notas_transferencia,
              DATE_FORMAT(creado_en, '%Y-%m-%d %H:%i:%s') AS fecha
       FROM separado_movimientos
       ORDER BY creado_en, id`
    ),
  ]);
  const separations = separationRows[0] as {
    id: number; empleado_id: number; empleado: string; sede_id: number; sede: string;
    nombre_cliente: string; telefono: string | null; direccion: string | null; correo: string | null;
    total: number; estado: "activo" | "retirado"; creado_en: string; retirado_en: string | null; abonado: number;
  }[];
  const items = itemRows[0] as {
    id: number; separado_id: number; producto_id: number; nombre_producto: string;
    cantidad: number; precio_unitario: number; es_venta_neta: number | boolean; valor_codigo: number;
  }[];
  const movements = movementRows[0] as {
    id: number; separado_id: number; tipo: "abono" | "retiro"; monto: number;
    metodo_pago: MetodoPago; notas_transferencia: string | null; fecha: string;
  }[];
  const itemsBySeparation = new Map<number, SeparadoItem[]>();
  const movementsBySeparation = new Map<number, SeparadoMovimiento[]>();

  for (const item of items) {
    const group = itemsBySeparation.get(item.separado_id) ?? [];
    group.push({
      id: item.id,
      productoId: item.producto_id,
      nombreProducto: item.nombre_producto,
      cantidad: Number(item.cantidad),
      precioUnitario: Number(item.precio_unitario),
      esVentaNeta: Boolean(item.es_venta_neta),
      valorCodigo: Number(item.valor_codigo),
    });
    itemsBySeparation.set(item.separado_id, group);
  }
  for (const movement of movements) {
    const group = movementsBySeparation.get(movement.separado_id) ?? [];
    group.push({
      id: movement.id,
      tipo: movement.tipo,
      monto: Number(movement.monto),
      metodoPago: movement.metodo_pago,
      notasTransferencia: movement.notas_transferencia,
      fecha: movement.fecha,
    });
    movementsBySeparation.set(movement.separado_id, group);
  }

  return separations.map((separation) => {
    const abonado = Number(separation.abonado);
    return {
      id: separation.id,
      empleadoId: separation.empleado_id,
      empleado: separation.empleado,
      sedeId: separation.sede_id,
      sede: separation.sede,
      nombreCliente: separation.nombre_cliente,
      telefono: separation.telefono,
      direccion: separation.direccion,
      correo: separation.correo,
      total: Number(separation.total),
      abonado,
      saldo: Math.max(0, Number(separation.total) - abonado),
      estado: separation.estado,
      creadoEn: separation.creado_en,
      retiradoEn: separation.retirado_en,
      items: itemsBySeparation.get(separation.id) ?? [],
      movimientos: movementsBySeparation.get(separation.id) ?? [],
    };
  });
}

export async function addSeparadoAbono(input: {
  separadoId: number;
  monto: number;
  metodoPago: MetodoPago;
  notasTransferencia?: string;
}) {
  await requireApartadosRole();
  const parsed = movimientoSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [separationRows] = await conn.query(
      `SELECT id, empleado_id, sede_id, total, estado
       FROM separados WHERE id = ? LIMIT 1 FOR UPDATE`,
      [parsed.data.separadoId]
    );
    const separation = (separationRows as {
      id: number; empleado_id: number; sede_id: number; total: number; estado: string;
    }[])[0];
    if (!separation || separation.estado !== "activo") throw new Error("Este separado ya no está activo.");

    const [payments] = await conn.query(
      `SELECT COALESCE(SUM(monto), 0) AS abonado
       FROM separado_movimientos WHERE separado_id = ? AND tipo = 'abono'`,
      [separation.id]
    );
    const abonado = Number((payments as { abonado: number }[])[0]?.abonado ?? 0);
    const saldo = Number(separation.total) - abonado;
    if (parsed.data.monto >= saldo) {
      throw new Error("El abono debe ser menor al saldo. Usa «Retirar» para completar el pago.");
    }

    const ventaId = await crearVentaMovimiento(conn, {
      empleadoId: separation.empleado_id,
      sedeId: separation.sede_id,
      separadoId: separation.id,
      tipo: "separado_abono",
      monto: parsed.data.monto,
      metodoPago: parsed.data.metodoPago,
      notasTransferencia: parsed.data.notasTransferencia,
    });
    await conn.query(
      `INSERT INTO separado_movimientos
         (separado_id, venta_id, tipo, monto, metodo_pago, notas_transferencia)
       VALUES (?, ?, 'abono', ?, ?, ?)`,
      [
        separation.id,
        ventaId,
        parsed.data.monto,
        parsed.data.metodoPago,
        parsed.data.metodoPago === "transferencia" ? parsed.data.notasTransferencia?.trim() ?? null : null,
      ]
    );
    await conn.commit();
    refreshApartadosPaths();
    return { success: true as const };
  } catch (error) {
    await conn.rollback();
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "No se pudo guardar el abono.",
    };
  } finally {
    conn.release();
  }
}

export async function withdrawSeparado(input: {
  separadoId: number;
  metodoPago: MetodoPago;
  notasTransferencia?: string;
}) {
  await requireApartadosRole();
  const parsed = retiroSeparadoSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  }

  const pool = getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [separationRows] = await conn.query(
      `SELECT id, empleado_id, sede_id, total, estado
       FROM separados WHERE id = ? LIMIT 1 FOR UPDATE`,
      [parsed.data.separadoId]
    );
    const separation = (separationRows as {
      id: number; empleado_id: number; sede_id: number; total: number; estado: string;
    }[])[0];
    if (!separation || separation.estado !== "activo") throw new Error("Este separado ya no está activo.");

    const [payments, itemRows] = await Promise.all([
      conn.query(
        `SELECT COALESCE(SUM(monto), 0) AS abonado
         FROM separado_movimientos WHERE separado_id = ? AND tipo = 'abono'`,
        [separation.id]
      ),
      conn.query(
        `SELECT producto_id, nombre_producto, cantidad, precio_unitario, es_venta_neta, valor_codigo
         FROM separado_items WHERE separado_id = ? ORDER BY id`,
        [separation.id]
      ),
    ]);
    const abonado = Number((payments[0] as { abonado: number }[])[0]?.abonado ?? 0);
    const saldo = Number(separation.total) - abonado;
    if (saldo <= 0) throw new Error("El separado no tiene saldo pendiente para retirar.");
    const items = itemRows[0] as {
      producto_id: number; nombre_producto: string; cantidad: number; precio_unitario: number;
      es_venta_neta: number | boolean; valor_codigo: number;
    }[];
    if (items.length === 0) throw new Error("El separado no tiene artículos registrados.");

    const ventaId = await crearVentaMovimiento(conn, {
      empleadoId: separation.empleado_id,
      sedeId: separation.sede_id,
      separadoId: separation.id,
      tipo: "separado_retiro",
      monto: saldo,
      metodoPago: parsed.data.metodoPago,
      notasTransferencia: parsed.data.notasTransferencia,
    });
    for (const item of items) {
      await conn.query(
        `INSERT INTO detalle_ventas
           (venta_id, producto_id, nombre_producto, cantidad, precio_unitario, es_venta_neta, valor_codigo)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          ventaId,
          item.producto_id,
          item.nombre_producto,
          item.cantidad,
          item.precio_unitario,
          item.es_venta_neta,
          item.valor_codigo,
        ]
      );
    }
    await conn.query(
      `INSERT INTO separado_movimientos
         (separado_id, venta_id, tipo, monto, metodo_pago, notas_transferencia)
       VALUES (?, ?, 'retiro', ?, ?, ?)`,
      [
        separation.id,
        ventaId,
        saldo,
        parsed.data.metodoPago,
        parsed.data.metodoPago === "transferencia" ? parsed.data.notasTransferencia?.trim() ?? null : null,
      ]
    );
    await conn.query(
      `UPDATE separados SET estado = 'retirado', retirado_en = CURRENT_TIMESTAMP WHERE id = ?`,
      [separation.id]
    );

    await conn.commit();
    refreshApartadosPaths();
    return { success: true as const, totalPagadoAlRetiro: saldo };
  } catch (error) {
    await conn.rollback();
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "No se pudo registrar el retiro.",
    };
  } finally {
    conn.release();
  }
}
