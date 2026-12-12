import { z } from 'zod';

export const businessTypeSchema = z.enum([
  'full_service',
  'fast_food',
  'cafe',
  'bakery',
  'cloud_kitchen',
  'dhaba',
  'food_truck',
  'catering',
  'dessert_juice',
  'multi_branch',
]);

export const roleSchema = z.enum([
  'owner',
  'admin',
  'branch_manager',
  'cashier',
  'waiter',
  'kitchen_staff',
  'inventory_manager',
  'accountant',
  'delivery_staff',
]);

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(120),
  businessType: businessTypeSchema,
  country: z.string().trim().min(2).max(4).default('PK'),
  defaultCurrency: z.string().trim().min(3).max(4).default('PKR'),
  defaultLanguage: z.enum(['en', 'ur', 'ps']).default('en'),
  taxRatePercent: z.coerce.number().min(0).max(50).default(16),
  branchName: z.string().trim().min(2).max(80).default('Main Branch'),
  branchCity: z.string().trim().min(2).max(60).default('Lahore'),
  seedDemoCatalog: z.boolean().default(true),
});

export const createBranchSchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().min(2).max(16),
  city: z.string().trim().min(2).max(60).default('Lahore'),
  address: z.string().trim().max(240).optional(),
  phone: z.string().trim().max(40).optional(),
  currency: z.string().trim().min(3).max(4).default('PKR'),
  taxRatePercent: z.coerce.number().min(0).max(50).default(16),
});

export const createOrderSchema = z.object({
  id: z.string().uuid().optional(),
  branchId: z.string().uuid(),
  channel: z.enum(['dine_in', 'takeaway', 'delivery', 'qr_ordering']).default('dine_in'),
  tableId: z.string().uuid().nullable().optional(),
  customerId: z.string().uuid().nullable().optional(),
  customerName: z.string().trim().max(120).optional(),
  customerPhone: z.string().trim().max(40).optional(),
  discountAmount: z.coerce.number().min(0).default(0),
  notes: z.string().trim().max(400).optional(),
  idempotencyKey: z.string().trim().min(8).max(128),
  deviceId: z.string().uuid().optional(),
  createdOffline: z.boolean().default(false),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        variantId: z.string().uuid().nullable().optional(),
        quantity: z.coerce.number().int().min(1).max(200),
        notes: z.string().trim().max(200).optional(),
        modifierIds: z.array(z.string().uuid()).default([]),
      }),
    )
    .min(1),
  payments: z
    .array(
      z.object({
        method: z.enum(['cash', 'card', 'easypaisa', 'jazzcash', 'bank_transfer', 'split']),
        amount: z.coerce.number().positive(),
        reference: z.string().trim().max(120).optional(),
        idempotencyKey: z.string().trim().min(8).max(128).optional(),
      }),
    )
    .default([]),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(['new', 'accepted', 'preparing', 'ready', 'completed', 'cancelled']),
  reason: z.string().trim().max(240).optional(),
});

export const addPaymentSchema = z.object({
  method: z.enum(['cash', 'card', 'easypaisa', 'jazzcash', 'bank_transfer', 'split']),
  amount: z.coerce.number().positive(),
  reference: z.string().trim().max(120).optional(),
  idempotencyKey: z.string().trim().min(8).max(128),
});

export const refundSchema = z.object({
  amount: z.coerce.number().positive(),
  reason: z.string().trim().min(3).max(240),
  paymentId: z.string().uuid().optional(),
});

export const createProductSchema = z.object({
  categoryId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1).max(120),
  nameUr: z.string().trim().max(120).optional(),
  description: z.string().trim().max(400).optional(),
  imageUrl: z.string().trim().max(500).optional(),
  price: z.coerce.number().min(0),
  promotionalPrice: z.coerce.number().min(0).nullable().optional(),
  packagingCost: z.coerce.number().min(0).default(0),
  station: z.enum(['grill', 'drinks', 'bakery', 'packing']).default('grill'),
  menuType: z.string().trim().max(40).default('all_day'),
  isCombo: z.boolean().default(false),
  isAvailable: z.boolean().default(true),
});

export const createIngredientSchema = z.object({
  branchId: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  unit: z.enum(['kg', 'g', 'L', 'ml', 'pcs']),
  currentStock: z.coerce.number().min(0).default(0),
  reorderPoint: z.coerce.number().min(0).default(5),
  unitCost: z.coerce.number().min(0).default(0),
});

export const stockMovementSchema = z.object({
  branchId: z.string().uuid(),
  ingredientId: z.string().uuid(),
  movementType: z.enum([
    'purchase_in',
    'waste',
    'damaged',
    'transfer_out',
    'transfer_in',
    'stock_count_adjustment',
  ]),
  quantityDelta: z.coerce.number(),
  notes: z.string().trim().max(240).optional(),
  reason: z.string().trim().max(120).optional(),
  targetBranchId: z.string().uuid().optional(),
  idempotencyKey: z.string().trim().min(8).max(128),
});

export const createRecipeSchema = z.object({
  productId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(2).max(120),
  isBatch: z.boolean().default(false),
  yieldQuantity: z.coerce.number().positive().default(1),
  yieldUnit: z.string().trim().min(1).max(30).default('portion'),
  items: z
    .array(
      z.object({
        ingredientId: z.string().uuid(),
        quantity: z.coerce.number().positive(),
        unit: z.enum(['kg', 'g', 'L', 'ml', 'pcs']),
      }),
    )
    .min(1),
});

export const createExpenseSchema = z.object({
  branchId: z.string().uuid(),
  categoryName: z.string().trim().min(2).max(80),
  description: z.string().trim().min(2).max(240),
  amount: z.coerce.number().positive(),
});

export const inviteUserSchema = z.object({
  email: z.string().email(),
  role: roleSchema,
  branchId: z.string().uuid().nullable().optional(),
});

export const aiQuerySchema = z.object({
  question: z.string().trim().min(3).max(500),
  branchId: z.string().uuid().optional(),
  language: z.enum(['en', 'ur', 'ps']).default('en'),
});

export const licenseActivateSchema = z.object({
  licenseKey: z.string().trim().min(8).max(80),
  edition: z.enum(['perpetual_core', 'multi_branch_pro']).default('perpetual_core'),
});
