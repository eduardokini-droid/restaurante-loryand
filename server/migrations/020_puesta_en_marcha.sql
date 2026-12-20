-- Puesta en marcha de un local: antes se pueden borrar los datos de prueba; desde ese momento, no.
alter table establishments add column live_since timestamptz;
