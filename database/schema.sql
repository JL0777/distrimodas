-- =====================================================================
-- DISTRIMODAS LA SEXTA - Esquema de Base de Datos (MySQL / MariaDB)
-- Sistema POS + Liquidacion de Nomina Solidaria
-- =====================================================================

CREATE DATABASE IF NOT EXISTS distrimodas
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE distrimodas;

-- ---------------------------------------------------------------------
-- Tabla: sedes
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sedes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(100) NOT NULL UNIQUE
) ENGINE=InnoDB;

INSERT INTO sedes (nombre) VALUES
  ('Distrimodas La Sexta'),
  ('Punto Intimo')
ON DUPLICATE KEY UPDATE nombre = nombre;

-- ---------------------------------------------------------------------
-- Tabla: empleados
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS empleados (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL,
  sede_id INT NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_empleados_sede
    FOREIGN KEY (sede_id) REFERENCES sedes(id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE INDEX idx_empleados_sede ON empleados(sede_id);
CREATE INDEX idx_empleados_activo ON empleados(activo);

CREATE TABLE IF NOT EXISTS separados (
  id INT AUTO_INCREMENT PRIMARY KEY,
  empleado_id INT NOT NULL,
  sede_id INT NOT NULL,
  nombre_cliente VARCHAR(150) NOT NULL,
  telefono VARCHAR(40) NULL,
  direccion VARCHAR(255) NULL,
  correo VARCHAR(254) NULL,
  total DECIMAL(12,2) NOT NULL,
  estado ENUM('activo', 'retirado') NOT NULL DEFAULT 'activo',
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  retirado_en TIMESTAMP NULL,
  CONSTRAINT fk_separados_empleado FOREIGN KEY (empleado_id) REFERENCES empleados(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_separados_sede FOREIGN KEY (sede_id) REFERENCES sedes(id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE INDEX idx_separados_estado_fecha ON separados(estado, creado_en);
CREATE INDEX idx_separados_empleado ON separados(empleado_id);
CREATE INDEX idx_separados_sede ON separados(sede_id);

-- ---------------------------------------------------------------------
-- Tabla: productos
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS productos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(200) NOT NULL,
  precio_base DECIMAL(12,2) NOT NULL,
  codigo_tiemple DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE INDEX idx_productos_nombre ON productos(nombre);
CREATE INDEX idx_productos_activo ON productos(activo);

CREATE TABLE IF NOT EXISTS separado_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  separado_id INT NOT NULL,
  producto_id INT NOT NULL,
  nombre_producto VARCHAR(200) NOT NULL,
  cantidad INT NOT NULL,
  precio_unitario DECIMAL(12,2) NOT NULL,
  es_venta_neta BOOLEAN NOT NULL,
  valor_codigo DECIMAL(12,2) NOT NULL DEFAULT 0,
  CONSTRAINT fk_separado_items_separado FOREIGN KEY (separado_id) REFERENCES separados(id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_separado_items_producto FOREIGN KEY (producto_id) REFERENCES productos(id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE INDEX idx_separado_items_separado ON separado_items(separado_id);

CREATE TABLE IF NOT EXISTS credito_personas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL,
  telefono VARCHAR(40) NULL,
  direccion VARCHAR(255) NULL,
  correo VARCHAR(254) NULL,
  observaciones VARCHAR(500) NULL,
  notas_cargo VARCHAR(500) NULL,
  abono_inicial DECIMAL(12,2) NOT NULL DEFAULT 0,
  metodo_pago_inicial ENUM('efectivo', 'tarjeta', 'transferencia') NULL,
  notas_transferencia_inicial VARCHAR(255) NULL,
  empleado_creador_id INT NOT NULL,
  sede_id INT NOT NULL,
  estado ENUM('pendiente', 'aprobado', 'rechazado') NOT NULL DEFAULT 'pendiente',
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  aprobado_en TIMESTAMP NULL,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_credito_personas_empleado FOREIGN KEY (empleado_creador_id)
    REFERENCES empleados(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_credito_personas_sede FOREIGN KEY (sede_id)
    REFERENCES sedes(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  UNIQUE KEY uq_credito_persona_nombre_sede (nombre, sede_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS credito_solicitud_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  persona_id INT NOT NULL,
  producto_id INT NOT NULL,
  nombre_producto VARCHAR(200) NOT NULL,
  cantidad INT NOT NULL,
  precio_unitario DECIMAL(12,2) NOT NULL,
  subtotal DECIMAL(12,2) NOT NULL,
  CONSTRAINT fk_credito_solicitud_persona FOREIGN KEY (persona_id)
    REFERENCES credito_personas(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_credito_solicitud_producto FOREIGN KEY (producto_id)
    REFERENCES productos(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  INDEX idx_credito_solicitud_persona (persona_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS credito_cargos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  persona_id INT NOT NULL,
  empleado_id INT NOT NULL,
  sede_id INT NOT NULL,
  total DECIMAL(12,2) NOT NULL,
  estado ENUM('pendiente', 'pagado') NOT NULL DEFAULT 'pendiente',
  fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  socio_liberado_en TIMESTAMP NULL,
  notas VARCHAR(500) NULL,
  CONSTRAINT fk_credito_cargos_persona FOREIGN KEY (persona_id)
    REFERENCES credito_personas(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_credito_cargos_empleado FOREIGN KEY (empleado_id)
    REFERENCES empleados(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_credito_cargos_sede FOREIGN KEY (sede_id)
    REFERENCES sedes(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  INDEX idx_credito_cargos_persona_fecha (persona_id, fecha)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS credito_cargo_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cargo_id INT NOT NULL,
  producto_id INT NOT NULL,
  nombre_producto VARCHAR(200) NOT NULL,
  cantidad INT NOT NULL,
  precio_unitario DECIMAL(12,2) NOT NULL,
  subtotal DECIMAL(12,2) NOT NULL,
  CONSTRAINT fk_credito_cargo_items_cargo FOREIGN KEY (cargo_id)
    REFERENCES credito_cargos(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_credito_cargo_items_producto FOREIGN KEY (producto_id)
    REFERENCES productos(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  INDEX idx_credito_cargo_items_cargo (cargo_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS credito_movimientos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  persona_id INT NOT NULL,
  cargo_id INT NULL,
  venta_id INT NULL,
  empleado_id INT NOT NULL,
  sede_id INT NOT NULL,
  tipo ENUM('cargo', 'abono') NOT NULL,
  monto DECIMAL(12,2) NOT NULL,
  metodo_pago ENUM('efectivo', 'tarjeta', 'transferencia') NULL,
  notas_transferencia VARCHAR(255) NULL,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_credito_movimientos_persona FOREIGN KEY (persona_id)
    REFERENCES credito_personas(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_credito_movimientos_cargo FOREIGN KEY (cargo_id)
    REFERENCES credito_cargos(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_credito_movimientos_empleado FOREIGN KEY (empleado_id)
    REFERENCES empleados(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_credito_movimientos_sede FOREIGN KEY (sede_id)
    REFERENCES sedes(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  UNIQUE KEY uq_credito_movimiento_venta (venta_id),
  INDEX idx_credito_movimientos_persona_fecha (persona_id, creado_en)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Tabla: ventas (cabecera)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ventas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  empleado_id INT NOT NULL,
  sede_id INT NOT NULL,
  total DECIMAL(12,2) NOT NULL,
  metodo_pago ENUM('efectivo', 'tarjeta', 'transferencia') NOT NULL,
  pago_efectivo DECIMAL(12,2) NULL,
  pago_tarjeta DECIMAL(12,2) NULL,
  pago_transferencia DECIMAL(12,2) NULL,
  tipo_movimiento ENUM('venta', 'separado_abono', 'separado_retiro', 'credito_abono') NOT NULL DEFAULT 'venta',
  separado_id INT NULL,
  credito_persona_id INT NULL,
  credito_cargo_id INT NULL,
  notas_transferencia VARCHAR(255) NULL,
  fecha TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ventas_empleado
    FOREIGN KEY (empleado_id) REFERENCES empleados(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ventas_sede
    FOREIGN KEY (sede_id) REFERENCES sedes(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ventas_separado
    FOREIGN KEY (separado_id) REFERENCES separados(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ventas_credito_persona
    FOREIGN KEY (credito_persona_id) REFERENCES credito_personas(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ventas_credito_cargo
    FOREIGN KEY (credito_cargo_id) REFERENCES credito_cargos(id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE INDEX idx_ventas_fecha ON ventas(fecha);
CREATE INDEX idx_ventas_empleado ON ventas(empleado_id);
CREATE INDEX idx_ventas_sede ON ventas(sede_id);
CREATE INDEX idx_ventas_metodo_pago ON ventas(metodo_pago);
CREATE INDEX idx_ventas_tipo_fecha ON ventas(tipo_movimiento, fecha);

ALTER TABLE credito_movimientos
  ADD CONSTRAINT fk_credito_movimientos_venta FOREIGN KEY (venta_id)
    REFERENCES ventas(id) ON UPDATE CASCADE ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS separado_movimientos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  separado_id INT NOT NULL,
  venta_id INT NULL,
  tipo ENUM('abono', 'retiro') NOT NULL,
  monto DECIMAL(12,2) NOT NULL,
  metodo_pago ENUM('efectivo', 'tarjeta', 'transferencia') NOT NULL,
  notas_transferencia VARCHAR(255) NULL,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_separado_movimientos_separado FOREIGN KEY (separado_id) REFERENCES separados(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_separado_movimientos_venta FOREIGN KEY (venta_id) REFERENCES ventas(id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  UNIQUE KEY uq_separado_movimiento_venta (venta_id),
  INDEX idx_separado_movimientos_separado_fecha (separado_id, creado_en)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Tabla: detalle_ventas (items de cada venta)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS detalle_ventas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  venta_id INT NOT NULL,
  producto_id INT NOT NULL,
  nombre_producto VARCHAR(200) NOT NULL,
  cantidad INT NOT NULL DEFAULT 1,
  precio_unitario DECIMAL(12,2) NOT NULL,
  es_venta_neta BOOLEAN NOT NULL DEFAULT TRUE,
  valor_codigo DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  CONSTRAINT fk_detalle_venta
    FOREIGN KEY (venta_id) REFERENCES ventas(id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_detalle_producto
    FOREIGN KEY (producto_id) REFERENCES productos(id)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE INDEX idx_detalle_venta ON detalle_ventas(venta_id);
CREATE INDEX idx_detalle_producto ON detalle_ventas(producto_id);
CREATE INDEX idx_detalle_es_venta_neta ON detalle_ventas(es_venta_neta);

-- ---------------------------------------------------------------------
-- Tabla: liquidaciones (cierre de dia)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS liquidaciones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  fecha DATE NOT NULL UNIQUE,
  asistentes_count INT NOT NULL,
  total_tiemple DECIMAL(12,2) NOT NULL,
  total_netas DECIMAL(12,2) NOT NULL,
  pago_por_empleado DECIMAL(12,2) NOT NULL,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Tabla: liquidacion_empleados (detalle de a quien se le pago)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS liquidacion_empleados (
  id INT AUTO_INCREMENT PRIMARY KEY,
  liquidacion_id INT NOT NULL,
  empleado_id INT NOT NULL,
  pago_total DECIMAL(12,2) NOT NULL,
  CONSTRAINT fk_liq_empleados_liquidacion
    FOREIGN KEY (liquidacion_id) REFERENCES liquidaciones(id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_liq_empleados_empleado
    FOREIGN KEY (empleado_id) REFERENCES empleados(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  UNIQUE KEY uq_liquidacion_empleado (liquidacion_id, empleado_id)
) ENGINE=InnoDB;

CREATE INDEX idx_liq_empleados_empleado ON liquidacion_empleados(empleado_id);

-- ---------------------------------------------------------------------
-- Tabla: usuarios (cuentas de acceso al sistema)
-- Nota: no es 1 a 1 con empleados. El usuario "vendedor" es compartido por
-- el personal de venta (se elige al empleado en el terminal). El rol "jose"
-- solo tiene acceso al reporte de artículos del socio.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(50) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  rol ENUM('admin', 'vendedor', 'jose') NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Usuarios por defecto (CAMBIAR LAS CONTRASEÑAS DESPUES DEL PRIMER INGRESO):
--   username: admin     password: admin123
--   username: vendedor  password: vendedor123
--   La cuenta jose se provisiona con `npm run provision:jose` para no guardar
--   su contraseña inicial ni su hash en este archivo.
INSERT INTO usuarios (username, password_hash, rol) VALUES
  ('admin', '$2b$10$tmwrpA.wt/7FJ5PpdFPJsecEk8NHnh.rcL5Ii8UsIFrPoh6/2M1re', 'admin'),
  ('vendedor', '$2b$10$5mVxX4c2DgrsSnBwx6de..dtMVgf/yve93EP23dMzRkk8s9SyZjkO', 'vendedor')
ON DUPLICATE KEY UPDATE username = username;

-- ---------------------------------------------------------------------
-- Datos de ejemplo (opcional, comentar si no se desea)
-- ---------------------------------------------------------------------
-- INSERT INTO empleados (nombre, sede_id) VALUES
--   ('Ana Perez', 1),
--   ('Luis Gomez', 2);
