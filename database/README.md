# Database Schema Management

This directory contains all database schema files for the AH Balancer application.

## Atlas (from KAN-78, Dec 2026)

The `public` schema is managed with [Atlas](https://atlasgo.io) (versioned workflow). Run every
`atlas` command from this directory. Supabase's own schemas (`auth`, `storage`, ...) are not managed.

| Path | What it is |
|------|------------|
| `atlas.hcl` | Atlas project: env `local`, dev database `postgres:17` with `dev-baseline.sql` |
| `schema/` | **The desired state.** One SQL file per table, view, function, trigger, policy; `schema/main.sql` imports them |
| `migrations/` | Versioned migrations. `20261207113121_baseline.sql` = the schema as built by `01`–`25` |
| `dev-baseline.sql` | Stubs of the Supabase objects the schema uses (roles, `auth.users`, `auth.uid()`, pgcrypto), for Atlas's sandbox only |
| `seed.sql` | Seed rows (roles, permissions, default organization/branch) for a **new** local database |
| `storage-setup.sql` | The `cell-grouping-runs` bucket and its 3 `storage.objects` policies (Supabase owns `storage`) |

Atlas needs Docker running and `atlas login` (org `duriyam-motors`).

**Changing the schema**

1. Edit or add files in `schema/`. A new file needs an `-- atlas:import <path>` line in the block at the top of `schema/main.sql`.
2. `atlas migrate diff --env local <short_name>` writes the next migration file. Review it.
3. `atlas migrate lint --env local --latest 1`, then open a PR with both the `schema/` change and the migration.
4. Never edit a migration that has been applied. After editing an unapplied one: `atlas migrate hash --env local`.
5. **Privileges are written by hand.** Atlas does not track `GRANT` / `REVOKE` here, so `migrate diff`
   never writes them. A new function that signed-out users must not call needs, in its migration:
   `REVOKE EXECUTE ON FUNCTION ... FROM PUBLIC, anon;` and `GRANT EXECUTE ... TO authenticated, service_role;`
   (see `migrations/20261209082929_function_privileges.sql`), then `atlas migrate hash --env local`.
   Rows every database needs (roles, permissions, default lists) are `INSERT ... ON CONFLICT DO NOTHING`
   in the migration that adds the feature; `seed.sql` is only for a new local database.

**New local database** (with `supabase start`, `LOCAL_DATABASE_URL` set to its database URL):

```bash
supabase db reset                       # empty local database
atlas migrate apply --env local         # schema
psql "$LOCAL_DATABASE_URL" -f seed.sql  # seed rows
psql "$LOCAL_DATABASE_URL" -f storage-setup.sql
```

The hosted Supabase project is still updated by hand until Atlas deployments are set up (epic KAN-77).

**Hosted is not the baseline** (found 9 Dec 2026). It never got the Inventory & Accounting module (files
06–17), and it holds a separate job card system that is not in this repo (`job_cards`, `job_card_problems`,
`purchase_orders`, `purchase_order_items`, `users`, `customers`, `vehicles`, `locations`, `problems`, `fn_*`
functions...). So:
- our purchase order tables are `inv_purchase_orders` / `inv_purchase_order_items`, and the vehicle service
  objects start with `vs_`; new objects must not reuse that system's names;
- one-off scripts for hosted live in `hosted/` (e.g. `hosted/20261209_install_inventory_accounting.sql`, run once
  before the vehicle service migrations);
- before running any migration on hosted, check first with a read-only query that the objects it creates are free
  and the objects it needs exist; reference `auth.users` explicitly, never a bare `users`.
The numbered files `01_`–`25_` below are **history only**: do not add new numbered files, and do not
run them on a new database (`11_` fails on an empty database because `estimates` references
`invoices` before it is created; the baseline migration has the right order).

## 📁 Files (history, before Atlas)

- **`01_battery_optimization_schema.sql`** - Complete database schema (tables, indexes, policies, triggers)
- **`02_add_serial_number_migration.sql`** - Migration to add serial_number column to existing databases
- **`03_add_role_based_access_control.sql`** - Migration to add role-based access control (RBAC) system
- **`04_fix_rls_recursion.sql`** - Fix for RLS infinite recursion error in user_roles policies
- **`05_add_workflow_status.sql`** - Migration to add workflow status tracking and creator/verifier roles
- **`06_add_inventory_management.sql`** - Migration to add inventory management system (items, transactions, stock tracking)
- **`07_add_inventory_images_and_serial.sql`** - Migration to add image_url and serial_number fields for 5S tracking and barcode generation
- **`08_update_inventory_permissions.sql`** - Update permissions to allow all authenticated users to add inventory items
- **`09_add_inventory_permissions.sql`** - Add inventory module permissions to RBAC system
- **`10_add_cogs_and_pl_system.sql`** - Add COGS (Cost of Goods Sold) tracking and P&L (Profit & Loss) reporting system
- **`11_create_accounting_system.sql`** - Comprehensive accounting system (invoicing, purchases, payments, banking, contacts, tax management)
- **`12_create_user_directory.sql`** - Admin-only function to list Supabase auth users (id, name, email, last sign-in) for the Admin Panel
- **`13_add_accounting_permissions.sql`** - Seeds role permissions for accounting modules and recognises the new accountant role in RBAC helpers
- **`14_add_voltage_to_cell_capacities.sql`** - Adds a voltage column so AH balancer jobs can store per-cell voltage readings
- **`19_add_cell_grouping.sql`** - Adds the `operator` role, the `manage_grouping_rules` (admin) and `process_grading_reports` (admin, operator) permissions, and the `cell_grouping_rules` table holding published LFP/NMC YAML versions
- **`20_cell_grouping_office_network.sql`** - Group cells only from the office network: `cell_grouping_office_ips` (admin-managed list of office IPs; empty = restriction off), `cell_grouping_office_status()` and an office-IP condition on reading `cell_grouping_rules` (admins exempt)
- **`21_cell_grouping_runs.sql`** - Grading history: `cell_grouping_runs` (one row per Assign groups; processors insert, admins read, no updates/deletes) and the private storage bucket `cell-grouping-runs` for the saved input and grouping report
- **`22_cell_grouping_devices.sql`** - Approved devices for Group cells: `cell_grouping_devices` (hash of a browser key; pending/active/rejected/revoked, switches on with the first approval), request/decide functions, and rules/runs only through checked functions (`cell_grouping_published_rules`, `cell_grouping_record_run`)
- **`23_cell_grouping_function_privileges.sql`** - The Cell Grouping functions (migrations 19-22) can only be called by signed-in users (revoked from PUBLIC/anon)
- **`24_cell_grouping_raw_inputs.sql`** - Grading history also keeps the raw LFP per-cell files: `raw_input_path` on `cell_grouping_runs` (one ZIP per run), stored by `cell_grouping_record_run` and accepted by `cell_grouping_run_upload_allowed`
- **`migrations/`** - Version-controlled migration files (if needed in future)

### File Naming Convention

SQL files are prefixed with sequential numbers (`01_`, `02_`, `03_`, etc.) to ensure proper execution order:
- **`01_battery_optimization_schema.sql`** - Initial schema setup (run this first for new databases)
- **`02_add_serial_number_migration.sql`** - Add serial_number column (run this if you have an existing database)
- **`03_add_role_based_access_control.sql`** - Add role-based access control system (run this to enable admin/user roles)
- **`04_fix_rls_recursion.sql`** - Fix infinite recursion error in RLS policies (run this if you get recursion errors)
- **`05_add_workflow_status.sql`** - Add workflow status and creator/verifier roles (run this to enable job review workflow)
- **`06_add_inventory_management.sql`** - Add inventory management system (run this to enable stock tracking and inventory management)
- **`07_add_inventory_images_and_serial.sql`** - Add image and serial number support (run this to enable 5S tracking with images and barcodes)
- **`08_update_inventory_permissions.sql`** - Update permissions (run this to allow all authenticated users to add items and transactions)
- **`09_add_inventory_permissions.sql`** - Add inventory permissions to RBAC (run this to enable role-based inventory access control)
- **`10_add_cogs_and_pl_system.sql`** - Add COGS and P&L system (run this to enable cost tracking, sales transactions, and profit & loss reporting)
- **`11_create_accounting_system.sql`** - Add comprehensive accounting system (run this to enable invoicing, purchases, payments, banking, contacts, and tax management)
- **`12_create_user_directory.sql`** - Adds `admin_get_all_users()` RPC so the Admin Panel can display user names and emails
- **`13_add_accounting_permissions.sql`** - Adds default permissions for contacts, sales, purchases, banking, and tax modules and updates role precedence (admin > accountant > creator > verifier > user)
- **`14_add_voltage_to_cell_capacities.sql`** - Adds a `voltage` column to `battery_cell_capacities` for storing cell voltage measurements alongside AH

This numbering system ensures files are executed in the correct order when running multiple SQL scripts.

## 🚀 Quick Setup

### For New Supabase Projects (Fresh Installation):

1. **Copy the schema:**
   - Open `01_battery_optimization_schema.sql` in this directory
   - Copy the entire contents

2. **Run in Supabase:**
   - Go to your Supabase Dashboard
   - Navigate to **SQL Editor**
   - Click **"New query"**
   - Paste the entire `01_battery_optimization_schema.sql` contents
   - Click **"Run"**

3. **Verify:**
   - Check **Table Editor** → You should see:
     - `battery_optimization_jobs` table
     - `battery_cell_capacities` table
   - Check **Authentication** → **Policies** → RLS policies should be active

## 📊 Database Structure

### Tables

#### `battery_optimization_jobs`
Stores AH optimization project metadata:
- `id` - UUID primary key
- `user_id` - Foreign key to auth.users
- `serial_number` - Unique tracking serial number (format: AH-YYYYMMDD-XXXX)
- `customer_name` - Customer information
- `job_card` - Job card/reference number
- `job_date` - Date of the job
- `battery_spec` - Battery specifications
- `series_count` - Number of series (S)
- `parallel_count` - Number of parallel (P)
- `tolerance` - Tolerance in mAh
- `created_at` - Timestamp
- `updated_at` - Auto-updated timestamp

#### `battery_cell_capacities`
Stores individual cell capacity measurements:
- `id` - UUID primary key
- `optimization_job_id` - Foreign key to battery_optimization_jobs table
- `series_index` - Series position (0-based)
- `parallel_index` - Parallel position (0-based)
- `capacity_mah` - Cell capacity in milliampere-hours (mAh)
- `created_at` - Timestamp

### Security (Row Level Security)

All tables have RLS enabled with policies ensuring:
- Users can only see their own jobs
- Users can only modify their own data
- Automatic data isolation per user

### Indexes

- `battery_optimization_jobs_user_id_idx` - Fast user job queries
- `battery_optimization_jobs_created_at_idx` - Sorted job listings
- `battery_optimization_jobs_serial_number_idx` - Fast serial number lookups
- `battery_cell_capacities_job_id_idx` - Fast cell data retrieval
- `battery_cell_capacities_position_idx` - Optimized grid lookups

### Views

- `battery_optimization_summary` - Aggregated job statistics view

## 🔄 Schema Updates

When making schema changes:

1. **Update `01_battery_optimization_schema.sql`** with new changes (or create new numbered migration files)
2. **Document changes** in this README
3. **Test changes** in a development Supabase project first
4. **Run migration** in production Supabase project

## 📝 Schema Version

**Current Version:** 4.0.0  
**Last Updated:** 2025-01-26  
**Compatible With:** AH Balancer v1.0+  
**Changes:** 
- Added serial_number column for job tracking (v2.0.0)
- Added role-based access control system (v3.0.0)
- Added workflow status tracking and creator/verifier roles (v4.0.0)

## 🔒 Security Notes

- Row Level Security (RLS) is enabled on all tables
- All policies use `auth.uid()` for user isolation
- Foreign key constraints ensure data integrity
- Cascade deletes maintain referential integrity
