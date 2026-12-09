# Database Schema Reference

## 📋 Quick Reference

**Main Schema File:** `database/01_battery_optimization_schema.sql`  
**Setup Instructions:** See `database/README.md`

## 🗂️ Database Structure

### Tables Overview

```
battery_optimization_jobs (1) ──< (many) battery_cell_capacities
```

### Table Details

#### `battery_optimization_jobs`
Primary table for storing battery optimization project metadata.

| Column | Type | Description |
|--------|------|-------------|
| `id` | UUID | Primary key (auto-generated) |
| `user_id` | UUID | Foreign key → auth.users |
| `serial_number` | TEXT | Unique tracking serial number (format: AH-YYYYMMDD-XXXX) |
| `customer_name` | TEXT | Customer/client name |
| `job_card` | TEXT | Job card/reference number |
| `job_date` | DATE | Date of optimization |
| `battery_spec` | TEXT | Battery specifications |
| `series_count` | INTEGER | Number of series (S), default: 13 |
| `parallel_count` | INTEGER | Number of parallel (P), default: 7 |
| `tolerance` | INTEGER | Tolerance in mAh, default: 20 |
| `created_at` | TIMESTAMP | Auto-generated timestamp |
| `updated_at` | TIMESTAMP | Auto-updated on changes |

#### `battery_cell_capacities`
Stores individual cell capacity (mAh) and voltage (V) measurements for each series/parallel position.

| Column | Type | Description |
|--------|------|-------------|
| `id` | UUID | Primary key (auto-generated) |
| `optimization_job_id` | UUID | Foreign key → battery_optimization_jobs.id |
| `series_index` | INTEGER | Series position (0-based) |
| `parallel_index` | INTEGER | Parallel position (0-based) |
| `capacity_mah` | NUMERIC | Cell capacity in milliampere-hours (mAh) |
| `voltage` | NUMERIC | Recorded cell voltage in volts |
| `created_at` | TIMESTAMP | Auto-generated timestamp |

## 🔐 Security Policies

### Row Level Security (RLS)

**Enabled on:** `battery_optimization_jobs`, `battery_cell_capacities`

**Policy Pattern:**
- Users can only access their own data
- Based on `auth.uid() = user_id` matching
- Cascading policies for related tables

### Policy Names

**Battery Optimization Jobs:**
- `Users can view own optimization jobs` (SELECT)
- `Users can insert own optimization jobs` (INSERT)
- `Users can update own optimization jobs` (UPDATE)
- `Users can delete own optimization jobs` (DELETE)

**Battery Cell Capacities:**
- `Users can view own cell capacities` (SELECT)
- `Users can insert own cell capacities` (INSERT)
- `Users can update own cell capacities` (UPDATE)
- `Users can delete own cell capacities` (DELETE)

## 👥 Role & Permission Matrix

### Roles

| Role | Purpose |
|------|---------|
| `admin` | Full platform control including configuration, RBAC management, and all data access |
| `accountant` | Day-to-day accounting operations (contacts, sales, purchases, banking, compliance) |
| `creator` | Prepares AH Balancer jobs and supporting documentation |
| `verifier` | Reviews/approves AH Balancer jobs and provides feedback |
| `user` | Standard authenticated access with limited self-service capabilities |

### Accounting Permission Families *(added via `13_add_accounting_permissions.sql`)*

| Module | Key Permissions |
|--------|-----------------|
| Contacts | `view/create/edit` customers & vendors, assign owners, manage customer/vendor transactions |
| Sales & Estimates | Manage estimates, invoices, and manual sales transactions (`view/create/edit/approve`, send, convert, record payments, write-offs) |
| Purchases & Bills | Manage purchase orders and bills (`view/create/edit/approve`, convert PO→bill, record payments, apply credits) |
| Accounts & Payments | Receivables/payables dashboards, record customer/vendor payments, manage credit/debit notes |
| Banking | Maintain bank accounts, reconcile statements, record/import bank transactions |
| Tax & Compliance | Manage tax rates, tax categories, and mark filings complete |
| Financial Reports | Access P&L, sales, purchase, and cashflow reports |

> **Tip:** The Admin Panel now exposes these permissions in a Zoho-style matrix so administrators can tailor access per role.

### Vehicle Service *(Atlas migrations `20261209092601_vehicle_service.sql` KAN-58/82, `20261209093040_job_card_inspection.sql` KAN-81, `20261209110000_service_types.sql` KAN-84, `20261209120000_vehicle_unit_register.sql` KAN-85)*
Role `service_advisor`; permissions on resource `vehicle_service`:

| Permission | Roles | Allows |
|---|---|---|
| `view_job_cards` | admin, service_advisor, accountant | Read job cards and everything on them |
| `manage_job_cards` | admin, service_advisor | Create job cards; edit details, problems and stage logs while **open**; mark completed |
| `record_job_charges` | admin, accountant | Spares and labour while **completed**; close |
| `manage_service_setup` | admin | Service types, and per type the stages, problem types, checklists and technicians |

| Table | Holds |
|---|---|
| `vs_service_types` | Vehicle service (VS), Electronics service (ES), Battery service (BS): number prefix `code`, `phases` used (ordered subset of inspection → in_service), `needs_vehicle` (a vehicle) / `needs_serial` (a unit), active |
| `vs_service_type_counters` | Last job card number per service type and year (written only by the insert trigger; no policies) |
| `vs_stages` | Admin-editable stage list per service type (name unique within the type, sort_order, active) |
| `vs_technicians` | Technicians (no login); `vs_technician_service_types` says which service types each works on |
| `vs_problem_types` / `vs_checklist_items` | Problem catalog per service type with checklists; checklist items with `problem_type_id` NULL and `service_type_id` set are that type's general checklist |
| `vs_vehicles` | Vehicle register: `registration_type` registered (RTO `reg_no`) or unregistered (`chassis_no` only); numbers stored upper case without spaces or dashes, each unique; make / model |
| `vs_units` | Unit register (battery pack, controller, charger, motor, other): `tag_no` on our QR sticker, never changes — app-generated `U-000001` or the number of a pre-printed sticker; optional `manufacturer_serial`; `vehicle_id` it came from; `label_printed_at` (null = app sticker not printed yet; pre-printed tags count as printed) |
| `vs_unit_tag_counter` | Last app-generated tag number (one row, no policies; written by the `vs_units` trigger, skipping numbers taken by pre-printed tags) |
| `vs_job_cards` | One per visit; `service_type_id` (fixed once created); `job_card_no` per type and year, e.g. VS-2026-0001 (older cards keep JC-…); `vehicle_id` required when the type needs a vehicle, `unit_id` when it needs a unit; `phase` within the type's phases; status open → completed → closed; never deleted |
| `vs_job_card_problems` | Problems reported, diagnosis, technician, result |
| `vs_job_card_stage_logs` | Stage, technician, optional problem, started/ended, `minutes` (generated) |
| `vs_job_card_spares` | Spares per problem; written only by `vs_add_job_card_spare` / `vs_remove_job_card_spare`, which post `inventory_transactions` (`reference_type = 'job_card'`) |
| `vs_job_card_labour` | Labour lines per problem |
| `vs_job_card_checks` | Inspection checks of a job card (general checklist, and each problem's type checklist) |

Service types *(KAN-84)*: triggers refuse a stage, problem type or technician of another service type on a job card. `vs_set_job_card_phase` walks the type's own phases, and the inspection check (a problem, every check answered) applies when leaving Inspection. Taking a phase out of a type moves its open job cards to the next phase it uses (`vs_fit_phase`); so does reopening a card. The prefix cannot change once a type has job cards.

RPCs: `vs_complete_job_card`, `vs_close_job_card`, `vs_reopen_job_card` (admin, one step back), `vs_add_job_card_spare`, `vs_remove_job_card_spare`, `vehicle_service_can`.

Delivery dates *(same migration)*: `vs_job_cards.expected_delivery_at` (original promise; editable only until the first revision), `revised_delivery_at` (latest revision), `delivered_at` / `delivered_by`. Every revision is kept in `vs_job_card_delivery_revisions` (previous date, new date, reason, who, when). RPCs: `vs_revise_job_card_delivery` (until delivered, not on closed cards), `vs_record_job_card_delivery` (completed or closed cards; NULL clears it).

## 📊 Indexes

1. **`battery_optimization_jobs_user_id_idx`** - User job queries
2. **`battery_optimization_jobs_created_at_idx`** - Sorted listings (DESC)
3. **`battery_cell_capacities_job_id_idx`** - Cell data retrieval by job
4. **`battery_cell_capacities_position_idx`** - Grid position lookups (series_index, parallel_index)

## 🎯 Views

### `battery_optimization_summary`
Aggregated statistics view joining optimization jobs and cell capacities.

**Columns:**
- All job columns from `battery_optimization_jobs`
- `total_cells` - Number of cells in the optimization
- `avg_capacity_mah` - Average cell capacity in mAh
- `min_capacity_mah` - Minimum cell capacity in mAh
- `max_capacity_mah` - Maximum cell capacity in mAh

## ⚙️ Functions & Triggers

### Function: `update_updated_at_column()`
Automatically updates `updated_at` timestamp when a record is modified.

### Function: `admin_get_all_users()`
Security-definer RPC that returns basic directory information (id, email, full name, last sign-in) for all Supabase auth users. Executable only by authenticated admins (checks `user_roles` for `admin` role). Used by the Admin Panel to display user names/emails.

### Trigger: `update_battery_optimization_jobs_updated_at`
Fires before UPDATE on `battery_optimization_jobs` table to automatically update the `updated_at` timestamp.

## 🔄 Migration Guide

### Initial Setup
Run `database/01_battery_optimization_schema.sql` in Supabase SQL Editor.

### Future Changes
1. Create migration file in `database/migrations/`
2. Update `01_battery_optimization_schema.sql` with new structure (or create new numbered migration files like `02_`, `03_`, etc.)
3. Document changes in this file
4. Test in development before production

## 📝 Example Queries

### Get all optimization jobs for current user
```sql
SELECT * FROM battery_optimization_jobs 
WHERE user_id = auth.uid()
ORDER BY created_at DESC;
```

### Search job by serial number
```sql
SELECT * FROM battery_optimization_jobs 
WHERE user_id = auth.uid()
  AND serial_number = 'AH-20250126-0001';
```

### Get jobs by serial number pattern (partial match)
```sql
SELECT * FROM battery_optimization_jobs 
WHERE user_id = auth.uid()
  AND serial_number LIKE 'AH-20250126-%'
ORDER BY serial_number;
```

### Get job with cell capacity data
```sql
SELECT job.*, cell.* 
FROM battery_optimization_jobs job
LEFT JOIN battery_cell_capacities cell 
  ON job.id = cell.optimization_job_id
WHERE job.id = 'job-uuid-here'
ORDER BY cell.series_index, cell.parallel_index;
```

### Use optimization summary view
```sql
SELECT * FROM battery_optimization_summary 
WHERE user_id = auth.uid()
ORDER BY created_at DESC;
```

### Get job statistics
```sql
SELECT 
  customer_name,
  job_card,
  total_cells,
  avg_capacity_mah,
  min_capacity_mah,
  max_capacity_mah,
  (max_capacity_mah - min_capacity_mah) as capacity_spread
FROM battery_optimization_summary
WHERE user_id = auth.uid();
```

## 🔧 Maintenance

### Check RLS Status
```sql
SELECT tablename, rowsecurity 
FROM pg_tables 
WHERE schemaname = 'public' 
AND tablename IN ('battery_optimization_jobs', 'battery_cell_capacities');
```

### View All Policies
```sql
SELECT * FROM pg_policies 
WHERE tablename IN ('battery_optimization_jobs', 'battery_cell_capacities');
```

### Check Indexes
```sql
SELECT indexname, tablename 
FROM pg_indexes 
WHERE schemaname = 'public' 
AND tablename IN ('battery_optimization_jobs', 'battery_cell_capacities');
```

### Check Table Sizes
```sql
SELECT 
  schemaname,
  tablename,
  pg_size_pretty(pg_total_relation_size(schemaname||'.'||tablename)) AS size
FROM pg_tables
WHERE schemaname = 'public'
AND tablename IN ('battery_optimization_jobs', 'battery_cell_capacities');
```

## 📚 Naming Convention

### Table Names
- **`battery_optimization_jobs`** - Descriptive name indicating it stores battery optimization project metadata
- **`battery_cell_capacities`** - Descriptive name indicating it stores individual cell capacity measurements

### Column Names
- **`optimization_job_id`** - Foreign key referencing the optimization job
- **`capacity_mah`** - Explicit unit (milliampere-hours) for clarity
- **`series_index`** / **`parallel_index`** - Clear position indicators

### Benefits of Meaningful Names
- ✅ Self-documenting code
- ✅ Easier for new developers to understand
- ✅ Better database query readability
- ✅ Clearer API documentation
- ✅ Reduced confusion in team collaboration