-- Búsqueda de logs por email, usuario o venta (ADR-021). Columnas calculadas a partir de `atributos`, con índice:
-- no ocupan lugar en la tabla (VIRTUAL) y la búsqueda no recorre todos los logs. Los servicios no cambian: siguen
-- insertando las mismas columnas. LEFT evita que un valor largo haga fallar el INSERT de la línea.
ALTER TABLE app_logs
  ADD COLUMN email      VARCHAR(254) GENERATED ALWAYS AS (LEFT(LOWER(atributos->>'$.email'), 254)) VIRTUAL,
  ADD COLUMN usuario_id VARCHAR(100) GENERATED ALWAYS AS (LEFT(atributos->>'$.usuario_id', 100)) VIRTUAL,
  ADD COLUMN venta_id   VARCHAR(100) GENERATED ALWAYS AS (LEFT(atributos->>'$.venta_id', 100)) VIRTUAL,
  ADD INDEX idx_app_logs_email (email, created_at),
  ADD INDEX idx_app_logs_usuario (usuario_id, created_at),
  ADD INDEX idx_app_logs_venta (venta_id);
