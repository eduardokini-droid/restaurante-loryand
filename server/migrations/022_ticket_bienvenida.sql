-- Ticket de bienvenida al sentar a un grupo (QR de la carta y clave de la mesa).
alter table print_jobs drop constraint print_jobs_kind_check;
alter table print_jobs add constraint print_jobs_kind_check check (kind in ('kitchen','bar','ticket','proforma','test','fire','drawer','closing','welcome'));
