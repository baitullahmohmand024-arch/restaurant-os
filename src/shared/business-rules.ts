import type { BusinessRole, BusinessTypeWorkflow, Permission, ProfitPulseSummary } from './types.ts';

export const BUSINESS_TYPE_WORKFLOWS: Record<string, BusinessTypeWorkflow> = {
  full_service: {
    id: 'full_service',
    label: 'Full-Service Restaurant',
    labelUr: 'مکمل سروس ریسٹورنٹ',
    enableTables: true,
    enableDelivery: true,
    enableBatchBaking: false,
    defaultStations: ['grill', 'drinks', 'packing'],
    description: 'Table floor plans, waiter service, multi-station kitchen tickets & reservations.',
  },
  fast_food: {
    id: 'fast_food',
    label: 'Fast-Food Restaurant',
    labelUr: 'فاسٹ فوڈ ریسٹورنٹ',
    enableTables: false,
    enableDelivery: true,
    enableBatchBaking: false,
    defaultStations: ['grill', 'drinks', 'packing'],
    description: 'High-speed counter POS, combos, rapid KDS bump & delivery dispatch.',
  },
  cafe: {
    id: 'cafe',
    label: 'Café & Coffee Shop',
    labelUr: 'کیفے اور کافی شاپ',
    enableTables: true,
    enableDelivery: true,
    enableBatchBaking: true,
    defaultStations: ['drinks', 'bakery', 'packing'],
    description: 'Espresso & beverage modifiers, pastry batches & QR table ordering.',
  },
  bakery: {
    id: 'bakery',
    label: 'Artisan Bakery',
    labelUr: 'بیکری',
    enableTables: false,
    enableDelivery: true,
    enableBatchBaking: true,
    defaultStations: ['bakery', 'packing'],
    description: 'Batch yield recipes, expiry lot tracking & custom cake pre-orders.',
  },
  cloud_kitchen: {
    id: 'cloud_kitchen',
    label: 'Cloud Kitchen',
    labelUr: 'کلاؤڈ کچن',
    enableTables: false,
    enableDelivery: true,
    enableBatchBaking: false,
    defaultStations: ['grill', 'drinks', 'packing'],
    description: 'Multi-brand virtual menus, dispatch packing station & packaging costing.',
  },
  dhaba: {
    id: 'dhaba',
    label: 'Traditional Dhaba',
    labelUr: 'روایتی ڈھابہ',
    enableTables: true,
    enableDelivery: false,
    enableBatchBaking: false,
    defaultStations: ['grill', 'drinks'],
    description: 'Fast Urdu/English ticket flow, tandoor & karahi station timing, cash sessions.',
  },
  food_truck: {
    id: 'food_truck',
    label: 'Food Truck',
    labelUr: 'فوڈ ٹرک',
    enableTables: false,
    enableDelivery: false,
    enableBatchBaking: false,
    defaultStations: ['grill', 'drinks'],
    description: 'Offline-first mobile tablet POS, compact menu & daily prep stock counts.',
  },
  catering: {
    id: 'catering',
    label: 'Catering Business',
    labelUr: 'کیٹرنگ سروس',
    enableTables: false,
    enableDelivery: true,
    enableBatchBaking: true,
    defaultStations: ['grill', 'bakery', 'packing'],
    description: 'Bulk batch recipes, event deposits/partial payments & supplier PO planning.',
  },
  dessert_juice: {
    id: 'dessert_juice',
    label: 'Dessert & Juice Bar',
    labelUr: 'ڈیزرٹ اور جوس شاپ',
    enableTables: true,
    enableDelivery: true,
    enableBatchBaking: false,
    defaultStations: ['drinks', 'bakery', 'packing'],
    description: 'Size variants, toppings modifiers & perishable fruit lot expiry tracking.',
  },
  multi_branch: {
    id: 'multi_branch',
    label: 'Multi-Branch Group',
    labelUr: 'ملٹی برانچ گروپ',
    enableTables: true,
    enableDelivery: true,
    enableBatchBaking: true,
    defaultStations: ['grill', 'drinks', 'bakery', 'packing'],
    description: 'Centralized owner Profit Pulse, inter-branch stock transfers & branch RBAC.',
  },
};

export const ROLE_PERMISSIONS: Record<BusinessRole, Permission[]> = {
  owner: [
    'org:manage', 'branch:manage', 'users:manage', 'pos:operate', 'orders:view', 'orders:manage',
    'orders:refund', 'kds:operate', 'tables:manage', 'menu:manage', 'recipes:manage',
    'inventory:view', 'inventory:manage', 'purchasing:manage', 'customers:manage',
    'employees:manage', 'finance:view', 'finance:manage', 'profit_pulse:view',
    'ai:query', 'reports:view', 'settings:manage', 'license:manage',
  ],
  admin: [
    'branch:manage', 'users:manage', 'pos:operate', 'orders:view', 'orders:manage',
    'orders:refund', 'kds:operate', 'tables:manage', 'menu:manage', 'recipes:manage',
    'inventory:view', 'inventory:manage', 'purchasing:manage', 'customers:manage',
    'employees:manage', 'finance:view', 'finance:manage', 'profit_pulse:view',
    'ai:query', 'reports:view', 'settings:manage',
  ],
  branch_manager: [
    'pos:operate', 'orders:view', 'orders:manage', 'orders:refund', 'kds:operate',
    'tables:manage', 'menu:manage', 'recipes:manage', 'inventory:view', 'inventory:manage',
    'purchasing:manage', 'customers:manage', 'employees:manage', 'finance:view',
    'finance:manage', 'profit_pulse:view', 'ai:query', 'reports:view',
  ],
  cashier: ['pos:operate', 'orders:view', 'orders:manage', 'tables:manage', 'customers:manage', 'finance:view'],
  waiter: ['pos:operate', 'orders:view', 'tables:manage', 'customers:manage'],
  kitchen_staff: ['orders:view', 'kds:operate', 'inventory:view'],
  inventory_manager: ['inventory:view', 'inventory:manage', 'recipes:manage', 'purchasing:manage', 'menu:manage'],
  accountant: ['orders:view', 'finance:view', 'finance:manage', 'profit_pulse:view', 'reports:view', 'ai:query'],
  delivery_staff: ['orders:view', 'orders:manage'],
};

export function hasPermission(role: BusinessRole, permission: Permission, customPermissions: string[] = []): boolean {
  const base = ROLE_PERMISSIONS[role] ?? [];
  return base.includes(permission) || customPermissions.includes(permission);
}

/**
 * Deterministic unit conversion for recipe costing and stock deduction.
 * Supports mass (kg <-> g), volume (L <-> ml), and discrete counts (pcs).
 */
export function convertUnitQuantity(quantity: number, fromUnit: string, toUnit: string): number {
  const f = fromUnit.trim().toLowerCase();
  const t = toUnit.trim().toLowerCase();
  if (f === t) return quantity;

  if (f === 'g' && t === 'kg') return quantity / 1000;
  if (f === 'kg' && t === 'g') return quantity * 1000;
  if (f === 'ml' && t === 'l') return quantity / 1000;
  if (f === 'l' && t === 'ml') return quantity * 1000;

  return quantity;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface ProfitPulseOrderInput {
  id: string;
  branchId: string;
  status: string;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  refundedAmount: number;
  items: Array<{
    productId: string | null;
    productName: string;
    quantity: number;
    lineTotal: number;
    unitRecipeCost: number;
    unitPackagingCost: number;
  }>;
}

export interface ProfitPulseExpenseInput {
  branchId: string;
  amount: number;
}

export interface ProfitPulseBranchInput {
  id: string;
  name: string;
}

/**
 * Profit Pulse Financial Intelligence Engine
 * Rules enforced:
 * 1. Cancelled orders are excluded from sales and COGS.
 * 2. Tax collected is never counted as Net Sales or Profit (pass-through liability).
 * 3. Discounts and Refunds are subtracted once from Gross Sales to compute Net Sales.
 * 4. Contribution Margin = Net Sales - Recipe Costs - Packaging Costs (distinct from Operating Profit).
 * 5. Estimated Operating Profit = Contribution Margin - Recorded Operating Expenses (expenses never double-counted with COGS).
 */
export function calculateProfitPulse(
  orders: ProfitPulseOrderInput[],
  expenses: ProfitPulseExpenseInput[],
  branches: ProfitPulseBranchInput[],
): ProfitPulseSummary {
  const activeOrders = orders.filter((o) => o.status !== 'cancelled');

  let grossSales = 0;
  let discounts = 0;
  let refunds = 0;
  let taxCollected = 0;
  let recipeCosts = 0;
  let packagingCosts = 0;

  const productMap = new Map<
    string,
    {
      productId: string;
      productName: string;
      unitsSold: number;
      grossRevenue: number;
      recipeCost: number;
      packagingCost: number;
    }
  >();

  const branchSalesMap = new Map<string, { netSales: number; cogs: number; expenses: number }>();
  for (const b of branches) {
    branchSalesMap.set(b.id, { netSales: 0, cogs: 0, expenses: 0 });
  }

  for (const order of activeOrders) {
    grossSales += order.subtotal;
    discounts += order.discountAmount;
    refunds += order.refundedAmount;
    taxCollected += order.taxAmount;

    const orderNetSales = Math.max(0, order.subtotal - order.discountAmount - order.refundedAmount);
    const refundRatio = order.totalAmount > 0 ? Math.min(1, order.refundedAmount / order.totalAmount) : 0;

    let orderRecipeCost = 0;
    let orderPackagingCost = 0;

    for (const item of order.items) {
      const effectiveQty = item.quantity * (1 - refundRatio);
      const itemRecipe = item.unitRecipeCost * effectiveQty;
      const itemPackaging = item.unitPackagingCost * effectiveQty;
      orderRecipeCost += itemRecipe;
      orderPackagingCost += itemPackaging;

      const pid = item.productId ?? item.productName;
      const existing = productMap.get(pid) ?? {
        productId: pid,
        productName: item.productName,
        unitsSold: 0,
        grossRevenue: 0,
        recipeCost: 0,
        packagingCost: 0,
      };
      existing.unitsSold += item.quantity;
      existing.grossRevenue += item.lineTotal * (1 - refundRatio);
      existing.recipeCost += itemRecipe;
      existing.packagingCost += itemPackaging;
      productMap.set(pid, existing);
    }

    recipeCosts += orderRecipeCost;
    packagingCosts += orderPackagingCost;

    const bStats = branchSalesMap.get(order.branchId) ?? { netSales: 0, cogs: 0, expenses: 0 };
    bStats.netSales += orderNetSales;
    bStats.cogs += orderRecipeCost + orderPackagingCost;
    branchSalesMap.set(order.branchId, bStats);
  }

  let recordedOperatingExpenses = 0;
  for (const exp of expenses) {
    recordedOperatingExpenses += exp.amount;
    const bStats = branchSalesMap.get(exp.branchId) ?? { netSales: 0, cogs: 0, expenses: 0 };
    bStats.expenses += exp.amount;
    branchSalesMap.set(exp.branchId, bStats);
  }

  const netSales = Math.max(0, roundMoney(grossSales - discounts - refunds));
  const roundedRecipeCosts = roundMoney(recipeCosts);
  const roundedPackagingCosts = roundMoney(packagingCosts);
  const foodCostPercentage = netSales > 0 ? roundMoney((roundedRecipeCosts / netSales) * 100) : 0;
  const contributionMargin = roundMoney(netSales - roundedRecipeCosts - roundedPackagingCosts);
  const contributionMarginPercentage = netSales > 0 ? roundMoney((contributionMargin / netSales) * 100) : 0;
  const roundedExpenses = roundMoney(recordedOperatingExpenses);
  const estimatedOperatingProfit = roundMoney(contributionMargin - roundedExpenses);

  const productProfitability = Array.from(productMap.values())
    .map((p) => {
      const rev = roundMoney(p.grossRevenue);
      const rCost = roundMoney(p.recipeCost);
      const pkCost = roundMoney(p.packagingCost);
      const margin = roundMoney(rev - rCost - pkCost);
      return {
        productId: p.productId,
        productName: p.productName,
        unitsSold: p.unitsSold,
        netRevenue: rev,
        recipeCost: rCost,
        packagingCost: pkCost,
        contributionMargin: margin,
        marginPercent: rev > 0 ? roundMoney((margin / rev) * 100) : 0,
      };
    })
    .sort((a, b) => b.contributionMargin - a.contributionMargin);

  const branchProfitability = branches.map((b) => {
    const s = branchSalesMap.get(b.id) ?? { netSales: 0, cogs: 0, expenses: 0 };
    return {
      branchId: b.id,
      branchName: b.name,
      netSales: roundMoney(s.netSales),
      recipeAndPackagingCost: roundMoney(s.cogs),
      operatingExpenses: roundMoney(s.expenses),
      estimatedOperatingProfit: roundMoney(s.netSales - s.cogs - s.expenses),
    };
  });

  return {
    grossSales: roundMoney(grossSales),
    discounts: roundMoney(discounts),
    refunds: roundMoney(refunds),
    taxCollected: roundMoney(taxCollected),
    netSales,
    recipeCosts: roundedRecipeCosts,
    packagingCosts: roundedPackagingCosts,
    foodCostPercentage,
    contributionMargin,
    contributionMarginPercentage,
    recordedOperatingExpenses: roundedExpenses,
    estimatedOperatingProfit,
    assumptions: [
      'Net Sales = Gross Subtotal - Discounts - Refunds (Sales Tax excluded as pass-through liability).',
      'Recipe Costs are locked per order line item from active recipe versions at order creation.',
      'Contribution Margin = Net Sales - Recipe Costs - Packaging Costs (not net profit).',
      'Estimated Operating Profit = Contribution Margin - Recorded Operating Expenses (rent, utilities, payroll, wastage).',
    ],
    productProfitability,
    branchProfitability,
  };
}
