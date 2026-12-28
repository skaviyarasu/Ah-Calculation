# admin-set-password (Supabase Edge Function, KAN-254)

Admin Studio → **Users** → **Manage** → **Reset password** calls this function. The administrator types a new
password for the user and gives it to them in person; the user signs in with it straight away.

- Only signed-in **administrators** can call it (checked against `user_roles`).
- The service-role key stays on the server.
- Rules: at least 8 characters, at most 72, no space at the start or end (`check.ts`, tested in `tests/admin`).
- The password is never logged. The function log records who reset whose password and when.

## Deploy
```bash
npx supabase functions deploy admin-set-password --remote=<project-ref> --use-api
```
Leave **Verify JWT** on (the default).
