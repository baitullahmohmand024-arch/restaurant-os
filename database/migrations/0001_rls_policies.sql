-- RestaurantOS PostgreSQL Row Level Security (RLS) & Immutability Policies
-- Enables strict multi-tenant organization isolation at the database layer.
-- Session variables set per transaction by the API layer:
--   SET LOCAL app.current_org_id = '<uuid>';
--   SET LOCAL app.current_user_uid = '<uid>';

DO $$
DECLARE
  tbl TEXT;
  org_tables TEXT[] := ARRAY[
    'branches', 'memberships', 'devices', 'licenses', 'business_settings',
    'menu_categories', 'products', 'product_variants', 'modifiers',
    'ingredients', 'recipes', 'inventory_locations', 'inventory_lots',
    'stock_movements', 'stock_counts', 'waste_records',
    'customers', 'loyalty_accounts', 'loyalty_transactions',
    'tables', 'reservations', 'orders', 'payments', 'refunds',
    'cash_sessions', 'cash_transactions', 'kitchen_stations', 'kitchen_tickets',
    'suppliers', 'purchase_orders', 'goods_receipts',
    'employees', 'employee_shifts', 'attendance',
    'financial_categories', 'expenses',
    'audit_logs', 'idempotency_keys', 'sync_events', 'device_cursors', 'data_conflicts',
    'integration_accounts', 'integration_events', 'notification_jobs', 'ai_usage_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY org_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation_policy ON %I;', tbl);
    EXECUTE format(
      'CREATE POLICY org_isolation_policy ON %I USING (organization_id = NULLIF(current_setting(''app.current_org_id'', true), '''')::uuid);',
      tbl
    );
  END LOOP;
END $$;

-- Append-only protection for financial and audit history tables
CREATE OR REPLACE FUNCTION prevent_immutable_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Append-only ledger table % cannot be updated or deleted', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_immutable_payments ON payments;
CREATE TRIGGER trg_immutable_payments BEFORE UPDATE OR DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_immutable_stock_movements ON stock_movements;
CREATE TRIGGER trg_immutable_stock_movements BEFORE UPDATE OR DELETE ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_immutable_audit_logs ON audit_logs;
CREATE TRIGGER trg_immutable_audit_logs BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();
