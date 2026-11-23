-- Seguimiento de la liberación de artículos del socio en créditos.
-- Se ejecuta después de 20261121_creditos.sql si esa migración ya estuvo aplicada.

ALTER TABLE credito_cargos
  ADD COLUMN socio_liberado_en TIMESTAMP NULL AFTER fecha;
