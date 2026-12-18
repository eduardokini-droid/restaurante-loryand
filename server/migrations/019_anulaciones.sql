-- Anulaciones: cuentas cerradas sin cobrar (impago o invitación), invitaciones de productos
-- y facturas anuladas mediante factura rectificativa (la original nunca se borra).

-- Motivo de cierre de una cuenta que no se cobró (o cuya factura se anuló).
alter table accounts add column close_reason text check (close_reason in ('impago', 'invitacion', 'error'));
alter table accounts add column close_note text not null default '';
alter table accounts add column closed_by text;
-- Importe que se dejó de cobrar al cerrarla así (para la caja y los informes).
alter table accounts add column unpaid_cents integer not null default 0;

-- Invitaciones de productos sueltos: se guardan como un descuento de tipo «invitación».
alter table account_discounts add column kind text not null default 'coupon' check (kind in ('coupon', 'invitation'));
alter table account_discounts add column items jsonb not null default '[]'::jsonb;

-- Devoluciones: un cobro en negativo que anula otro (misma forma de pago).
alter table payments drop constraint payments_amount_cents_check;
alter table payments add constraint payments_amount_cents_check check (amount_cents <> 0);
alter table payments add column refund_of uuid references payments(id) on delete set null;
create unique index payments_one_refund on payments (refund_of) where refund_of is not null;

-- Factura rectificativa (serie R): importes en negativo, apunta a la factura que anula.
alter table documents drop constraint documents_type_check;
alter table documents add constraint documents_type_check check (type in ('proforma', 'simplified', 'full', 'rectifying'));
alter table documents add column rectifies_id uuid references documents(id);
create unique index documents_one_rectifying on documents (rectifies_id) where rectifies_id is not null;
