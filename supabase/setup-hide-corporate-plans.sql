-- Planos empresariais ficam ocultos no site até o Admin ativar.
-- O limite de funcionários de cada conta continua valendo.

update public.corporate_settings
set show_plans_on_site = false,
    updated_at = now()
where id = 1;
