-- El cliente recién sentado puede pedir la clave de la mesa sin tenerla: se imprime en barra y avisa al camarero.
alter table service_requests drop constraint if exists service_requests_kind_check;
alter table service_requests add constraint service_requests_kind_check check (kind in ('pay','waiter','other','code'));
