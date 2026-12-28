# admin-manage-user (Supabase Edge Function, KAN-256)

Admin Studio → **Users** → **Manage**:

- **Disable user** (anyone but yourself): sign-in is blocked and the roles are removed at once, so an open session
  loses access too. The removed roles are kept in the user's app metadata. History keeps the user's name.
- **Enable user**: sign-in allowed again and the kept roles given back.
- **Delete user**: only for an account that was never used. `admin_user_usage(uuid)` (migration
  `20261228110000_disable_delete_user`) lists every record that points to the user; if there is any, the delete is
  refused. A used account cannot be deleted safely: most of its records block the delete, others would lose the
  name, and its Job Optimizer jobs would be deleted with it.

Only signed-in **administrators** can call it. The service-role key stays on the server.

## Deploy
Apply the migration first, then:
```bash
npx supabase functions deploy admin-manage-user --remote=<project-ref> --use-api
```
