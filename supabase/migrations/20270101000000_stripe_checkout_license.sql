alter table public.licenses
  add column if not exists stripe_checkout_session_id text;

create unique index if not exists licenses_stripe_checkout_session_id_unique
  on public.licenses (stripe_checkout_session_id);
