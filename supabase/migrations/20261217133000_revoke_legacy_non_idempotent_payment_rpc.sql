-- Retire the legacy non-idempotent payment RPC overload.
-- All supported application callers use the UUID idempotency-key overload.
revoke all on function public.record_invoice_payment(uuid, uuid, bigint, text, date)
  from public, anon, authenticated;

comment on function public.record_invoice_payment(uuid, uuid, bigint, text, date) is
  'Legacy non-idempotent overload retained for migration compatibility; execution revoked from API roles. Use the idempotent six-argument overload.';
