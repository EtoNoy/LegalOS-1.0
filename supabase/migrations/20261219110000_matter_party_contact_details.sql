-- Store contact details for people already linked to a matter.
-- The existing matter-level RLS and restrictive ethical-wall policy continue to govern access.
alter table public.matter_parties
  add column if not exists email text,
  add column if not exists phone text;

alter table public.matter_parties
  drop constraint if exists matter_parties_email_length,
  add constraint matter_parties_email_length
    check (email is null or char_length(email) <= 254),
  drop constraint if exists matter_parties_phone_length,
  add constraint matter_parties_phone_length
    check (phone is null or char_length(phone) <= 40);
