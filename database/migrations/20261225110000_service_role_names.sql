-- KAN-237: the Service admin role was created in Admin Studio as "Service_admin". Give it a readable name and
-- a description (only while it still has the name it was created with). No rights change.
UPDATE role_catalog
   SET label = 'Service admin',
       description = 'Runs the service module: job cards, Service set-up (service types, stages, checklists, technicians, prices) and the service admin actions (reopen a job card, move it back a phase, close without delivery with a reason).'
 WHERE role = 'service_admin' AND label = 'Service_admin';
UPDATE role_catalog
   SET description = 'Sees only My work and their own job cards on the phone: starts and finishes the stages assigned to them, does inspections and records spares and own time.'
 WHERE role = 'service_technician' AND (description IS NULL OR btrim(description) = '');
