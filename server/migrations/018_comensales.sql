-- Comensales sentados en cada mesa (se muestran en el plano y en la lista de mesas).
alter table tables add column guests integer check (guests between 1 and 200);
alter table table_occupancy add column guests integer;
