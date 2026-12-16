-- Extend the matter people register to cover client-related contacts as well as case participants.
-- Every record remains attached to a matter so ethical-wall and matter-level access rules continue to apply.

alter table public.matter_parties
  drop constraint if exists matter_parties_role_check;

alter table public.matter_parties
  add constraint matter_parties_role_check
  check (role in (
    'co_accused', 'witness', 'complainant', 'prosecutor', 'police', 'expert',
    'family_member', 'friend', 'support_person', 'employer', 'other_contact', 'other'
  ));
