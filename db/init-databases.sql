-- One database per service. Nothing outside a service ever connects to its database.
-- Run automatically by Docker on the FIRST start of an empty volume.
-- With a PostgreSQL you installed yourself, run it once:
--   psql -U postgres -f db/init-databases.sql
-- (If a line fails with "already exists", that database is already there: ignore it.)
CREATE DATABASE identity_db;
CREATE DATABASE project_db;
CREATE DATABASE issue_db;
CREATE DATABASE notification_db;
