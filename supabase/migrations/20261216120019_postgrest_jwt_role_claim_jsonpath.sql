-- PostgREST v16 uses RFC 9535 JSONPath for jwt-role-claim-key.
-- Preserve the existing top-level JWT role claim while replacing deprecated JSPath syntax.
alter role authenticator set pgrst.jwt_role_claim_key = '$.role';
notify pgrst, 'reload config';
