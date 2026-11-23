-- Flujo de créditos a clientes conocidos.
-- El cargo aumenta la deuda; los abonos generan un movimiento de caja
-- tipo credito_abono sin afectar nómina, comisiones ni artículos vendidos.

CREATE TABLE credito_personas (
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

CREATE TABLE credito_solicitud_items (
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

CREATE TABLE credito_cargos (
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

CREATE TABLE credito_cargo_items (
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

CREATE TABLE credito_movimientos (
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
  CONSTRAINT fk_credito_movimientos_venta FOREIGN KEY (venta_id)
    REFERENCES ventas(id) ON UPDATE CASCADE ON DELETE SET NULL,
  UNIQUE KEY uq_credito_movimiento_venta (venta_id),
  INDEX idx_credito_movimientos_persona_fecha (persona_id, creado_en)
) ENGINE=InnoDB;

ALTER TABLE ventas
  MODIFY COLUMN tipo_movimiento ENUM(
    'venta',
    'separado_abono',
    'separado_retiro',
    'credito_abono'
  ) NOT NULL DEFAULT 'venta',
  ADD COLUMN credito_persona_id INT NULL AFTER separado_id,
  ADD COLUMN credito_cargo_id INT NULL AFTER credito_persona_id,
  ADD CONSTRAINT fk_ventas_credito_persona FOREIGN KEY (credito_persona_id)
    REFERENCES credito_personas(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  ADD CONSTRAINT fk_ventas_credito_cargo FOREIGN KEY (credito_cargo_id)
    REFERENCES credito_cargos(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  ADD INDEX idx_ventas_tipo_credito_fecha (tipo_movimiento, fecha);
