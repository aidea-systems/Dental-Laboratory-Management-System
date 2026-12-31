-- A fifth role: the system administrator (the owner of the platform, 2026-12-31: "Create
-- admin profile that is able to create accounts and manage all accounts").
--
-- Only the value is added here. A new value of an enum cannot be used in the transaction
-- that adds it, so everything that speaks of 'admin' is in the next migration.

alter type public.user_role add value 'admin';
