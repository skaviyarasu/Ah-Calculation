#!/bin/sh
# KAN-136 race test: two sessions start a stage for the same technician at the same moment.
# Usage: tests/kan136_race.sh <psql command for the SCRATCH database>, e.g.
#   tests/kan136_race.sh "docker exec -i kan136pg psql -U postgres -d mig"
# SCRATCH DATABASE ONLY: it commits test data and removes it at the end.
PSQL="$1"
T=20000000-0000-0000-0000-000000000236
$PSQL -q -v ON_ERROR_STOP=1 <<SQL
INSERT INTO auth.users (id) VALUES ('00000000-0000-0000-0000-0000000236a1');
INSERT INTO vs_service_types (id, code, name) VALUES ('10000000-0000-0000-0000-000000000236', 'RCE', 'Race');
INSERT INTO vs_vehicles (id, reg_no) VALUES ('60000000-0000-0000-0000-000000000236', 'TN01RC0236');
INSERT INTO vs_technicians (id, name) VALUES ('$T', 'Tech Race');
INSERT INTO vs_technician_service_types VALUES ('$T', '10000000-0000-0000-0000-000000000236');
INSERT INTO vs_stages (id, service_type_id, name) VALUES ('70000000-0000-0000-0000-000000000236', '10000000-0000-0000-0000-000000000236', 'Repair');
INSERT INTO vs_job_cards (id, customer_name, customer_phone, service_type_id, vehicle_id, created_by) VALUES
  ('30000000-0000-0000-0000-000000000236', 'Race A', '9000000236', '10000000-0000-0000-0000-000000000236', '60000000-0000-0000-0000-000000000236', '00000000-0000-0000-0000-0000000236a1'),
  ('30000000-0000-0000-0000-000000000237', 'Race B', '9000000237', '10000000-0000-0000-0000-000000000236', '60000000-0000-0000-0000-000000000236', '00000000-0000-0000-0000-0000000236a1');
SQL
start() { # session that starts a stage, then holds its transaction open for 2 s before committing
  printf "BEGIN;\nINSERT INTO vs_job_card_stage_logs (job_card_id, stage_id, technician_id, entered_by) VALUES ('%s', '70000000-0000-0000-0000-000000000236', '$T', '00000000-0000-0000-0000-0000000236a1');\nSELECT pg_sleep(2);\nCOMMIT;\n" "$1" | $PSQL -q -v ON_ERROR_STOP=1 2>&1
}
start 30000000-0000-0000-0000-000000000236 > /tmp/kan136_a.txt &
start 30000000-0000-0000-0000-000000000237 > /tmp/kan136_b.txt &
wait
RUNNING=$($PSQL -At -c "SELECT count(*) FROM vs_job_card_stage_logs WHERE technician_id = '$T' AND ended_at IS NULL")
REFUSED=$(cat /tmp/kan136_a.txt /tmp/kan136_b.txt | grep -c "already has a stage running")
[ "$RUNNING" = 1 ] && echo "PASS race: one running stage after two simultaneous starts" || echo "FAIL race: $RUNNING running stages"
[ "$REFUSED" = 1 ] && echo "PASS race: the other start got the usual message" || { echo "FAIL race: messages:"; cat /tmp/kan136_a.txt /tmp/kan136_b.txt; }
$PSQL -q <<SQL
SET session_replication_role = replica;
DELETE FROM vs_job_card_stage_logs WHERE technician_id = '$T';
DELETE FROM vs_job_card_phase_log WHERE job_card_id IN ('30000000-0000-0000-0000-000000000236', '30000000-0000-0000-0000-000000000237');
DELETE FROM vs_job_cards WHERE id IN ('30000000-0000-0000-0000-000000000236', '30000000-0000-0000-0000-000000000237');
DELETE FROM vs_service_type_counters WHERE service_type_id = '10000000-0000-0000-0000-000000000236';
DELETE FROM vs_job_card_checks WHERE job_card_id IN ('30000000-0000-0000-0000-000000000236', '30000000-0000-0000-0000-000000000237');
DELETE FROM vs_job_card_problems WHERE job_card_id IN ('30000000-0000-0000-0000-000000000236', '30000000-0000-0000-0000-000000000237');
DELETE FROM vs_technician_service_types WHERE technician_id = '$T';
DELETE FROM vs_technicians WHERE id = '$T';
DELETE FROM vs_stages WHERE service_type_id = '10000000-0000-0000-0000-000000000236';
DELETE FROM vs_problem_types WHERE service_type_id = '10000000-0000-0000-0000-000000000236';
DELETE FROM vs_vehicles WHERE id = '60000000-0000-0000-0000-000000000236';
DELETE FROM vs_service_types WHERE id = '10000000-0000-0000-0000-000000000236';
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-0000000236a1';
SQL
