-- The product is now called Taskify. Only the old default name is replaced:
-- a name an admin chose in the system settings is kept.
ALTER TABLE system_settings ALTER COLUMN system_name SET DEFAULT 'Taskify';
UPDATE system_settings SET system_name = 'Taskify', updated_at = now() WHERE system_name = 'Mini Jira';
