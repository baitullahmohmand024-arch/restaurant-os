# Database Migration & Rollback Guide

## Schema Management
RestaurantOS uses Drizzle ORM (`src/db/schema.ts`) targeting PostgreSQL 16+.
All monetary values use `NUMERIC(14,2)` (never `FLOAT`/`DOUBLE PRECISION`), primary keys are UUIDs, and all timestamps are stored in UTC (`TIMESTAMPTZ`).

## Applying Migrations
1. Push core schema via Drizzle Kit (`src/db/drizzle.config.ts`).
2. Apply Row Level Security & append-only triggers from `database/migrations/0001_rls_policies.sql`.

## Rollback Procedure
To roll back RLS policies & immutability triggers without losing business records:
```sql
DROP TRIGGER IF EXISTS trg_immutable_payments ON payments;
DROP TRIGGER IF EXISTS trg_immutable_stock_movements ON stock_movements;
DROP TRIGGER IF EXISTS trg_immutable_audit_logs ON audit_logs;
DROP FUNCTION IF EXISTS prevent_immutable_mutation();
```
To disable RLS on a table in an emergency maintenance window:
```sql
ALTER TABLE <table_name> DISABLE ROW LEVEL SECURITY;
```
Always take a logical `pg_dump` snapshot before running destructive `DROP TABLE` rollbacks.
