-- Platos «fuera de carta» del día: se muestran aparte, en una franja que parpadea en el móvil del camarero y en la carta del cliente.
alter table products add column off_menu boolean not null default false;
