-- atlas:import ../tables/battery_cell_capacities.sql
-- atlas:import ../tables/battery_optimization_jobs.sql

-- create "battery_optimization_summary" view
CREATE VIEW "battery_optimization_summary" (
  "id",
  "user_id",
  "customer_name",
  "job_card",
  "job_date",
  "battery_spec",
  "series_count",
  "parallel_count",
  "tolerance",
  "created_at",
  "updated_at",
  "total_cells",
  "avg_capacity_mah",
  "min_capacity_mah",
  "max_capacity_mah"
) AS SELECT job.id,
    job.user_id,
    job.customer_name,
    job.job_card,
    job.job_date,
    job.battery_spec,
    job.series_count,
    job.parallel_count,
    job.tolerance,
    job.created_at,
    job.updated_at,
    count(cell.id) AS total_cells,
    COALESCE(avg(cell.capacity_mah), 0::numeric) AS avg_capacity_mah,
    COALESCE(min(cell.capacity_mah), 0::numeric) AS min_capacity_mah,
    COALESCE(max(cell.capacity_mah), 0::numeric) AS max_capacity_mah
   FROM battery_optimization_jobs job
     LEFT JOIN battery_cell_capacities cell ON job.id = cell.optimization_job_id
  GROUP BY job.id;
