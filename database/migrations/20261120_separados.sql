CREATE TABLE separados (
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

CREATE TABLE separado_items (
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

ALTER TABLE ventas
  ADD COLUMN tipo_movimiento ENUM('venta', 'separado_abono', 'separado_retiro') NOT NULL DEFAULT 'venta'
    AFTER pago_transferencia,
  ADD COLUMN separado_id INT NULL AFTER tipo_movimiento,
  ADD CONSTRAINT fk_ventas_separado FOREIGN KEY (separado_id) REFERENCES separados(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  ADD INDEX idx_ventas_tipo_fecha (tipo_movimiento, fecha);

CREATE TABLE separado_movimientos (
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
