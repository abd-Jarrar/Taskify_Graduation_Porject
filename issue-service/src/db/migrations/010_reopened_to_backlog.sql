-- Issues reopened after their sprint was completed used to stay in it, on no board and in no backlog.
-- From now on they return to the backlog at once (services/reopened.js); this frees the ones already stuck.
WITH stuck AS (
  SELECT i.id FROM issues i JOIN sprints s ON s.id = i.sprint_id
  WHERE s.status = 'COMPLETED' AND i.parent_id IS NULL AND i.status_category <> 'DONE'
)
UPDATE issues SET sprint_id = NULL
WHERE id IN (SELECT id FROM stuck) OR parent_id IN (SELECT id FROM stuck);
