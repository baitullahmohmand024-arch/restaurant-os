import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// ============================================================================
// BUSINESS & IDENTITY DOMAIN
// ============================================================================

export const organizations = pgTable('organizations', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  businessType: text('business_type').notNull(), // full_service, fast_food, cafe, bakery, cloud_kitchen, dhaba, food_truck, catering, dessert_juice, multi_branch
  country: text('country').notNull().default('PK'),
  defaultCurrency: text('default_currency').notNull().default('PKR'),
  defaultLanguage: text('default_language').notNull().default('en'),
  taxRatePercent: numeric('tax_rate_percent', { precision: 6, scale: 2 }).notNull().default('16.00'),
  taxRegistrationNumber: text('tax_registration_number'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const branches = pgTable(
  'branches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    code: text('code').notNull(),
    address: text('address'),
    city: text('city').default('Lahore'),
    phone: text('phone'),
    timezone: text('timezone').notNull().default('Asia/Karachi'),
    currency: text('currency').notNull().default('PKR'),
    taxRatePercent: numeric('tax_rate_percent', { precision: 6, scale: 2 }).notNull().default('16.00'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    index('idx_branches_org').on(table.organizationId),
    uniqueIndex('uq_branches_org_code').on(table.organizationId, table.code),
  ],
);

export const profiles = pgTable('profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  fullName: text('full_name'),
  phone: text('phone'),
  preferredLanguage: text('preferred_language').notNull().default('en'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const memberships = pgTable(
  'memberships',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id').references(() => branches.id, { onDelete: 'set null' }),
    profileId: uuid('profile_id').references(() => profiles.id, { onDelete: 'cascade' }),
    invitedEmail: text('invited_email').notNull(),
    role: text('role').notNull(), // owner, admin, branch_manager, cashier, waiter, kitchen_staff, inventory_manager, accountant, delivery_staff
    permissions: jsonb('permissions').$type<string[]>().notNull().default([]),
    status: text('status').notNull().default('active'), // active, invited, suspended
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_memberships_org').on(table.organizationId),
    index('idx_memberships_profile').on(table.profileId),
    uniqueIndex('uq_memberships_org_email').on(table.organizationId, table.invitedEmail),
  ],
);

export const devices = pgTable(
  'devices',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    deviceName: text('device_name').notNull(),
    deviceType: text('device_type').notNull(), // pos_tablet, kitchen_display, owner_web, handheld
    fingerprint: text('fingerprint').notNull(),
    isAuthorized: boolean('is_authorized').notNull().default(true),
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_devices_org').on(table.organizationId),
    uniqueIndex('uq_devices_org_fp').on(table.organizationId, table.fingerprint),
  ],
);

export const licenses = pgTable(
  'licenses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    licenseKey: text('license_key').notNull().unique(),
    edition: text('edition').notNull().default('perpetual_core'), // perpetual_core, multi_branch_pro
    maxBranches: integer('max_branches').notNull().default(10),
    maxDevices: integer('max_devices').notNull().default(25),
    signedToken: text('signed_token').notNull(),
    status: text('status').notNull().default('active'), // active, transferred, revoked
    activatedAt: timestamp('activated_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_licenses_org').on(table.organizationId)],
);

export const businessSettings = pgTable(
  'business_settings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' })
      .unique(),
    receiptHeader: text('receipt_header').notNull().default('Thank you for dining with us'),
    receiptFooter: text('receipt_footer').notNull().default('Powered by RestaurantOS'),
    showTaxBreakdown: boolean('show_tax_breakdown').notNull().default(true),
    serviceChargePercent: numeric('service_charge_percent', { precision: 6, scale: 2 }).notNull().default('0.00'),
    packagingDefaultCost: numeric('packaging_default_cost', { precision: 12, scale: 2 }).notNull().default('0.00'),
    printerPaperWidthMm: integer('printer_paper_width_mm').notNull().default(80),
    autoDeductInventory: boolean('auto_deduct_inventory').notNull().default(true),
    liveMenuGuardianEnabled: boolean('live_menu_guardian_enabled').notNull().default(true),
    notificationPrefs: jsonb('notification_prefs').$type<Record<string, boolean>>().notNull().default({}),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
);

// ============================================================================
// MENU DOMAIN
// ============================================================================

export const menuCategories = pgTable(
  'menu_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id').references(() => branches.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    nameUr: text('name_ur'),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [index('idx_menu_cat_org').on(table.organizationId)],
);

export const products = pgTable(
  'products',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id').references(() => branches.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').references(() => menuCategories.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    nameUr: text('name_ur'),
    sku: text('sku'),
    description: text('description'),
    imageUrl: text('image_url'),
    price: numeric('price', { precision: 14, scale: 2 }).notNull(),
    promotionalPrice: numeric('promotional_price', { precision: 14, scale: 2 }),
    packagingCost: numeric('packaging_cost', { precision: 12, scale: 2 }).notNull().default('0.00'),
    currency: text('currency').notNull().default('PKR'),
    station: text('station').notNull().default('grill'), // grill, drinks, bakery, packing, main
    menuType: text('menu_type').notNull().default('all_day'), // all_day, breakfast, dinner, ramadan_special
    isCombo: boolean('is_combo').notNull().default(false),
    isAvailable: boolean('is_available').notNull().default(true),
    guardianStatus: text('guardian_status').notNull().default('ok'), // ok, at_risk, suspended_pending_approval, suspended
    availabilitySchedule: jsonb('availability_schedule').$type<{ startHour?: number; endHour?: number; days?: string[] }>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    index('idx_products_org').on(table.organizationId),
    index('idx_products_cat').on(table.categoryId),
  ],
);

export const productVariants = pgTable(
  'product_variants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    priceDelta: numeric('price_delta', { precision: 12, scale: 2 }).notNull().default('0.00'),
    isDefault: boolean('is_default').notNull().default(false),
  },
  (table) => [index('idx_variants_product').on(table.productId)],
);

export const modifiers = pgTable(
  'modifiers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    price: numeric('price', { precision: 12, scale: 2 }).notNull().default('0.00'),
    currency: text('currency').notNull().default('PKR'),
    isRequired: boolean('is_required').notNull().default(false),
  },
  (table) => [index('idx_modifiers_org').on(table.organizationId)],
);

export const productModifiers = pgTable(
  'product_modifiers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    modifierId: uuid('modifier_id')
      .notNull()
      .references(() => modifiers.id, { onDelete: 'cascade' }),
  },
  (table) => [uniqueIndex('uq_prod_mod').on(table.productId, table.modifierId)],
);

// ============================================================================
// RECIPES & INVENTORY DOMAIN
// ============================================================================

export const ingredients = pgTable(
  'ingredients',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    sku: text('sku'),
    unit: text('unit').notNull(), // kg, g, L, ml, pcs
    currentStock: numeric('current_stock', { precision: 14, scale: 3 }).notNull().default('0.000'),
    reorderPoint: numeric('reorder_point', { precision: 14, scale: 3 }).notNull().default('5.000'),
    unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull().default('0.00'),
    currency: text('currency').notNull().default('PKR'),
    expiryDate: timestamp('expiry_date', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    index('idx_ingredients_org_branch').on(table.organizationId, table.branchId),
  ],
);

export const recipes = pgTable(
  'recipes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    version: integer('version').notNull().default(1),
    isBatch: boolean('is_batch').notNull().default(false),
    yieldQuantity: numeric('yield_quantity', { precision: 12, scale: 3 }).notNull().default('1.000'),
    yieldUnit: text('yield_unit').notNull().default('portion'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_recipes_org').on(table.organizationId),
    index('idx_recipes_product').on(table.productId),
  ],
);

export const recipeItems = pgTable(
  'recipe_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    recipeId: uuid('recipe_id')
      .notNull()
      .references(() => recipes.id, { onDelete: 'cascade' }),
    ingredientId: uuid('ingredient_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'restrict' }),
    quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
    unit: text('unit').notNull(),
  },
  (table) => [index('idx_recipe_items_recipe').on(table.recipeId)],
);

export const inventoryLocations = pgTable(
  'inventory_locations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    locationType: text('location_type').notNull().default('dry_store'), // dry_store, cold_room, kitchen_prep, bar
  },
  (table) => [index('idx_inv_loc_branch').on(table.branchId)],
);

export const inventoryLots = pgTable(
  'inventory_lots',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    ingredientId: uuid('ingredient_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'cascade' }),
    locationId: uuid('location_id').references(() => inventoryLocations.id, { onDelete: 'set null' }),
    batchNumber: text('batch_number').notNull(),
    quantityRemaining: numeric('quantity_remaining', { precision: 14, scale: 3 }).notNull(),
    unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull(),
    expiryDate: timestamp('expiry_date', { withTimezone: true }),
    receivedAt: timestamp('received_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_inv_lots_ing').on(table.ingredientId)],
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    ingredientId: uuid('ingredient_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'cascade' }),
    movementType: text('movement_type').notNull(), // purchase_in, order_deduction, waste, damaged, transfer_out, transfer_in, stock_count_adjustment
    quantityDelta: numeric('quantity_delta', { precision: 14, scale: 3 }).notNull(),
    unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull().default('0.00'),
    referenceType: text('reference_type'), // order, purchase_order, transfer, stock_count, manual
    referenceId: text('reference_id'),
    idempotencyKey: text('idempotency_key'),
    notes: text('notes'),
    createdByUid: text('created_by_uid'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_stock_mov_org_branch').on(table.organizationId, table.branchId),
    uniqueIndex('uq_stock_mov_idem').on(table.organizationId, table.idempotencyKey),
  ],
);

export const stockCounts = pgTable(
  'stock_counts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('completed'),
    countedByUid: text('counted_by_uid'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_stock_counts_org').on(table.organizationId)],
);

export const stockCountItems = pgTable(
  'stock_count_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    stockCountId: uuid('stock_count_id')
      .notNull()
      .references(() => stockCounts.id, { onDelete: 'cascade' }),
    ingredientId: uuid('ingredient_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'cascade' }),
    expectedQty: numeric('expected_qty', { precision: 14, scale: 3 }).notNull(),
    countedQty: numeric('counted_qty', { precision: 14, scale: 3 }).notNull(),
    varianceQty: numeric('variance_qty', { precision: 14, scale: 3 }).notNull(),
  },
);

export const wasteRecords = pgTable(
  'waste_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    ingredientId: uuid('ingredient_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'cascade' }),
    quantity: numeric('quantity', { precision: 14, scale: 3 }).notNull(),
    estimatedCost: numeric('estimated_cost', { precision: 14, scale: 2 }).notNull(),
    reason: text('reason').notNull(), // spoiled, expired, kitchen_error, damaged
    createdByUid: text('created_by_uid'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_waste_org_branch').on(table.organizationId, table.branchId)],
);

// ============================================================================
// CUSTOMERS, TABLES & RESERVATIONS DOMAIN
// ============================================================================

export const customers = pgTable(
  'customers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull(),
    email: text('email'),
    preferences: text('preferences'),
    marketingConsent: boolean('marketing_consent').notNull().default(false),
    feedbackScore: integer('feedback_score'),
    lastFeedback: text('last_feedback'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_customers_org').on(table.organizationId),
    uniqueIndex('uq_customers_org_phone').on(table.organizationId, table.phone),
  ],
);

export const loyaltyAccounts = pgTable(
  'loyalty_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' })
      .unique(),
    pointsBalance: integer('points_balance').notNull().default(0),
    tier: text('tier').notNull().default('bronze'), // bronze, silver, gold, royal
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
);

export const loyaltyTransactions = pgTable(
  'loyalty_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    loyaltyAccountId: uuid('loyalty_account_id')
      .notNull()
      .references(() => loyaltyAccounts.id, { onDelete: 'cascade' }),
    pointsDelta: integer('points_delta').notNull(),
    reason: text('reason').notNull(),
    orderId: uuid('order_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
);

export const tables = pgTable(
  'tables',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    tableNumber: text('table_number').notNull(),
    zone: text('zone').notNull().default('Main Hall'),
    capacity: integer('capacity').notNull().default(4),
    status: text('status').notNull().default('available'), // available, occupied, reserved, merged
    mergedIntoTableId: uuid('merged_into_table_id'),
    posX: integer('pos_x').notNull().default(0),
    posY: integer('pos_y').notNull().default(0),
    activeOrderId: uuid('active_order_id'),
  },
  (table) => [
    index('idx_tables_branch').on(table.branchId),
    uniqueIndex('uq_tables_branch_num').on(table.branchId, table.tableNumber),
  ],
);

export const reservations = pgTable(
  'reservations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    tableId: uuid('table_id').references(() => tables.id, { onDelete: 'set null' }),
    customerName: text('customer_name').notNull(),
    customerPhone: text('customer_phone').notNull(),
    partySize: integer('party_size').notNull(),
    reservedFor: timestamp('reserved_for', { withTimezone: true }).notNull(),
    status: text('status').notNull().default('confirmed'), // confirmed, seated, completed, cancelled
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_reservations_branch').on(table.branchId)],
);

// ============================================================================
// ORDERS, PAYMENTS & KITCHEN DOMAIN
// ============================================================================

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    orderNumber: text('order_number').notNull(),
    channel: text('channel').notNull().default('dine_in'), // dine_in, takeaway, delivery, qr_ordering
    status: text('status').notNull().default('new'), // new, accepted, preparing, ready, completed, cancelled
    tableId: uuid('table_id').references(() => tables.id, { onDelete: 'set null' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    customerName: text('customer_name'),
    customerPhone: text('customer_phone'),
    subtotal: numeric('subtotal', { precision: 14, scale: 2 }).notNull(),
    discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    taxAmount: numeric('tax_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    serviceCharge: numeric('service_charge', { precision: 14, scale: 2 }).notNull().default('0.00'),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
    paidAmount: numeric('paid_amount', { precision: 14, scale: 2 }).notNull().default('0.00'),
    currency: text('currency').notNull().default('PKR'),
    cancellationReason: text('cancellation_reason'),
    idempotencyKey: text('idempotency_key'),
    deviceId: uuid('device_id'),
    inventoryDeducted: boolean('inventory_deducted').notNull().default(false),
    createdOffline: boolean('created_offline').notNull().default(false),
    notes: text('notes'),
    createdByUid: text('created_by_uid'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_orders_org_branch_created').on(table.organizationId, table.branchId, table.createdAt),
    uniqueIndex('uq_orders_org_idem').on(table.organizationId, table.idempotencyKey),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
    variantId: uuid('variant_id'),
    productName: text('product_name').notNull(),
    variantName: text('variant_name'),
    station: text('station').notNull().default('grill'),
    quantity: integer('quantity').notNull(),
    unitPrice: numeric('unit_price', { precision: 14, scale: 2 }).notNull(),
    unitRecipeCost: numeric('unit_recipe_cost', { precision: 14, scale: 2 }).notNull().default('0.00'),
    unitPackagingCost: numeric('unit_packaging_cost', { precision: 14, scale: 2 }).notNull().default('0.00'),
    lineTotal: numeric('line_total', { precision: 14, scale: 2 }).notNull(),
    prepStatus: text('prep_status').notNull().default('queued'), // queued, preparing, ready
    notes: text('notes'),
  },
  (table) => [index('idx_order_items_order').on(table.orderId)],
);

export const orderItemModifiers = pgTable(
  'order_item_modifiers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id, { onDelete: 'cascade' }),
    modifierId: uuid('modifier_id'),
    name: text('name').notNull(),
    price: numeric('price', { precision: 12, scale: 2 }).notNull(),
  },
);

export const orderStatusHistory = pgTable(
  'order_status_history',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    previousStatus: text('previous_status'),
    newStatus: text('new_status').notNull(),
    changedByUid: text('changed_by_uid'),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_order_history_order').on(table.orderId)],
);

export const payments = pgTable(
  'payments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    method: text('method').notNull(), // cash, card, easypaisa, jazzcash, bank_transfer, split
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('PKR'),
    reference: text('reference'),
    idempotencyKey: text('idempotency_key'),
    createdByUid: text('created_by_uid'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_payments_order').on(table.orderId),
    uniqueIndex('uq_payments_org_idem').on(table.organizationId, table.idempotencyKey),
  ],
);

export const refunds = pgTable(
  'refunds',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    paymentId: uuid('payment_id').references(() => payments.id, { onDelete: 'set null' }),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('PKR'),
    reason: text('reason').notNull(),
    approvedByUid: text('approved_by_uid'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_refunds_order').on(table.orderId)],
);

export const cashSessions = pgTable(
  'cash_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    openedByUid: text('opened_by_uid').notNull(),
    closedByUid: text('closed_by_uid'),
    openingBalance: numeric('opening_balance', { precision: 14, scale: 2 }).notNull(),
    expectedClosingBalance: numeric('expected_closing_balance', { precision: 14, scale: 2 }),
    actualClosingBalance: numeric('actual_closing_balance', { precision: 14, scale: 2 }),
    currency: text('currency').notNull().default('PKR'),
    status: text('status').notNull().default('open'), // open, closed
    openedAt: timestamp('opened_at', { withTimezone: true }).defaultNow().notNull(),
    closedAt: timestamp('closed_at', { withTimezone: true }),
  },
  (table) => [index('idx_cash_sessions_branch').on(table.branchId)],
);

export const cashTransactions = pgTable(
  'cash_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    cashSessionId: uuid('cash_session_id')
      .notNull()
      .references(() => cashSessions.id, { onDelete: 'cascade' }),
    transactionType: text('transaction_type').notNull(), // sale_in, cash_in, cash_out, refund_out
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    notes: text('notes'),
    createdByUid: text('created_by_uid'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_cash_tx_session').on(table.cashSessionId)],
);

export const kitchenStations = pgTable(
  'kitchen_stations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    code: text('code').notNull(), // grill, drinks, bakery, packing
    name: text('name').notNull(),
    targetPrepMinutes: integer('target_prep_minutes').notNull().default(12),
  },
  (table) => [index('idx_kds_stations_branch').on(table.branchId)],
);

export const kitchenTickets = pgTable(
  'kitchen_tickets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    stationCode: text('station_code').notNull(),
    status: text('status').notNull().default('queued'), // queued, preparing, ready, bumped
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    readyAt: timestamp('ready_at', { withTimezone: true }),
  },
  (table) => [index('idx_kds_tickets_branch').on(table.branchId)],
);

export const kitchenTicketItems = pgTable(
  'kitchen_ticket_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    kitchenTicketId: uuid('kitchen_ticket_id')
      .notNull()
      .references(() => kitchenTickets.id, { onDelete: 'cascade' }),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('queued'), // queued, preparing, ready
  },
);

// ============================================================================
// SUPPLIERS & PURCHASING DOMAIN
// ============================================================================

export const suppliers = pgTable(
  'suppliers',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    contactPerson: text('contact_person'),
    phone: text('phone'),
    email: text('email'),
    address: text('address'),
    balancePayable: numeric('balance_payable', { precision: 14, scale: 2 }).notNull().default('0.00'),
    currency: text('currency').notNull().default('PKR'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_suppliers_org').on(table.organizationId)],
);

export const purchaseOrders = pgTable(
  'purchase_orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    poNumber: text('po_number').notNull(),
    status: text('status').notNull().default('draft'), // draft, ordered, received, cancelled
    totalCost: numeric('total_cost', { precision: 14, scale: 2 }).notNull().default('0.00'),
    currency: text('currency').notNull().default('PKR'),
    orderedAt: timestamp('ordered_at', { withTimezone: true }).defaultNow().notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }),
  },
  (table) => [index('idx_po_org_branch').on(table.organizationId, table.branchId)],
);

export const purchaseOrderItems = pgTable(
  'purchase_order_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    purchaseOrderId: uuid('purchase_order_id')
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: 'cascade' }),
    ingredientId: uuid('ingredient_id')
      .notNull()
      .references(() => ingredients.id, { onDelete: 'restrict' }),
    quantityOrdered: numeric('quantity_ordered', { precision: 14, scale: 3 }).notNull(),
    quantityReceived: numeric('quantity_received', { precision: 14, scale: 3 }).notNull().default('0.000'),
    unitCost: numeric('unit_cost', { precision: 14, scale: 2 }).notNull(),
  },
);

export const goodsReceipts = pgTable(
  'goods_receipts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    purchaseOrderId: uuid('purchase_order_id')
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: 'cascade' }),
    receivedByUid: text('received_by_uid'),
    invoiceNumber: text('invoice_number'),
    notes: text('notes'),
    receivedAt: timestamp('received_at', { withTimezone: true }).defaultNow().notNull(),
  },
);

// ============================================================================
// EMPLOYEES & FINANCE DOMAIN
// ============================================================================

export const employees = pgTable(
  'employees',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    fullName: text('full_name').notNull(),
    role: text('role').notNull(),
    phone: text('phone'),
    email: text('email'),
    hourlyRate: numeric('hourly_rate', { precision: 12, scale: 2 }).notNull().default('0.00'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_employees_org_branch').on(table.organizationId, table.branchId)],
);

export const employeeShifts = pgTable(
  'employee_shifts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    shiftLabel: text('shift_label').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    daysOfWeek: jsonb('days_of_week').$type<string[]>().notNull().default([]),
  },
);

export const attendance = pgTable(
  'attendance',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    clockInAt: timestamp('clock_in_at', { withTimezone: true }).defaultNow().notNull(),
    clockOutAt: timestamp('clock_out_at', { withTimezone: true }),
    status: text('status').notNull().default('present'), // present, late, absent
  },
  (table) => [index('idx_attendance_emp').on(table.employeeId)],
);

export const financialCategories = pgTable(
  'financial_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    categoryType: text('category_type').notNull(), // operating_expense, utility, rent, payroll, marketing
  },
);

export const expenses = pgTable(
  'expenses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').references(() => financialCategories.id, { onDelete: 'set null' }),
    categoryName: text('category_name').notNull(),
    description: text('description').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('PKR'),
    expenseDate: timestamp('expense_date', { withTimezone: true }).defaultNow().notNull(),
    recordedByUid: text('recorded_by_uid'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_expenses_org_branch').on(table.organizationId, table.branchId)],
);

// ============================================================================
// SECURITY, SYNC & INTEGRATIONS DOMAIN
// ============================================================================

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id'),
    actorUid: text('actor_uid').notNull(),
    actorRole: text('actor_role').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_audit_org_created').on(table.organizationId, table.createdAt)],
);

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    endpoint: text('endpoint').notNull(),
    responseStatus: integer('response_status').notNull(),
    responseBody: jsonb('response_body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_idem_org_key').on(table.organizationId, table.key)],
);

export const syncEvents = pgTable(
  'sync_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id')
      .notNull()
      .references(() => branches.id, { onDelete: 'cascade' }),
    deviceId: uuid('device_id'),
    eventType: text('event_type').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    status: text('status').notNull().default('acknowledged'),
    payload: jsonb('payload').notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_sync_org_idem').on(table.organizationId, table.idempotencyKey)],
);

export const deviceCursors = pgTable(
  'device_cursors',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' })
      .unique(),
    lastPulledAt: timestamp('last_pulled_at', { withTimezone: true }).defaultNow().notNull(),
  },
);

export const dataConflicts = pgTable(
  'data_conflicts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    branchId: uuid('branch_id').references(() => branches.id, { onDelete: 'cascade' }),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    conflictReason: text('conflict_reason').notNull(),
    clientPayload: jsonb('client_payload').notNull(),
    serverPayload: jsonb('server_payload').notNull(),
    resolutionStatus: text('resolution_status').notNull().default('pending'), // pending, resolved_server, resolved_client
    resolvedByUid: text('resolved_by_uid'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (table) => [index('idx_conflicts_org').on(table.organizationId)],
);

export const integrationAccounts = pgTable(
  'integration_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(), // escpos_printer, fcm_push, jazzcash, easypaisa, tax_fbr, supabase_storage, barcode_scanner, customer_display
    displayName: text('display_name').notNull(),
    status: text('status').notNull().default('unconfigured'), // unconfigured, configured, error
    config: jsonb('config').$type<Record<string, unknown>>().notNull().default({}),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_int_org_provider').on(table.organizationId, table.provider)],
);

export const integrationEvents = pgTable(
  'integration_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    eventType: text('event_type').notNull(),
    status: text('status').notNull(),
    details: jsonb('details').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
);

export const notificationJobs = pgTable(
  'notification_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    channel: text('channel').notNull(), // in_app, fcm, email
    title: text('title').notNull(),
    body: text('body').notNull(),
    status: text('status').notNull().default('queued'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
);

export const aiUsageLogs = pgTable(
  'ai_usage_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    actorUid: text('actor_uid').notNull(),
    model: text('model').notNull(),
    promptSummary: text('prompt_summary').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
);
