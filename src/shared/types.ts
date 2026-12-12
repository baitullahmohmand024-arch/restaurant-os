export type BusinessType =
  | 'full_service'
  | 'fast_food'
  | 'cafe'
  | 'bakery'
  | 'cloud_kitchen'
  | 'dhaba'
  | 'food_truck'
  | 'catering'
  | 'dessert_juice'
  | 'multi_branch';

export type BusinessRole =
  | 'owner'
  | 'admin'
  | 'branch_manager'
  | 'cashier'
  | 'waiter'
  | 'kitchen_staff'
  | 'inventory_manager'
  | 'accountant'
  | 'delivery_staff';

export type Permission =
  | 'org:manage'
  | 'branch:manage'
  | 'users:manage'
  | 'pos:operate'
  | 'orders:view'
  | 'orders:manage'
  | 'orders:refund'
  | 'kds:operate'
  | 'tables:manage'
  | 'menu:manage'
  | 'recipes:manage'
  | 'inventory:view'
  | 'inventory:manage'
  | 'purchasing:manage'
  | 'customers:manage'
  | 'employees:manage'
  | 'finance:view'
  | 'finance:manage'
  | 'profit_pulse:view'
  | 'ai:query'
  | 'reports:view'
  | 'settings:manage'
  | 'license:manage';

export type OrderChannel = 'dine_in' | 'takeaway' | 'delivery' | 'qr_ordering';
export type OrderStatus = 'new' | 'accepted' | 'preparing' | 'ready' | 'completed' | 'cancelled';
export type KitchenStationCode = 'grill' | 'drinks' | 'bakery' | 'packing';
export type PaymentMethod = 'cash' | 'card' | 'easypaisa' | 'jazzcash' | 'bank_transfer' | 'split';
export type SupportedLocale = 'en' | 'ur' | 'ps';

export interface BusinessTypeWorkflow {
  id: BusinessType;
  label: string;
  labelUr: string;
  enableTables: boolean;
  enableDelivery: boolean;
  enableBatchBaking: boolean;
  defaultStations: KitchenStationCode[];
  description: string;
}

export interface ProfitPulseSummary {
  grossSales: number;
  discounts: number;
  refunds: number;
  taxCollected: number;
  netSales: number;
  recipeCosts: number;
  packagingCosts: number;
  foodCostPercentage: number;
  contributionMargin: number;
  contributionMarginPercentage: number;
  recordedOperatingExpenses: number;
  estimatedOperatingProfit: number;
  assumptions: string[];
  productProfitability: Array<{
    productId: string;
    productName: string;
    unitsSold: number;
    netRevenue: number;
    recipeCost: number;
    packagingCost: number;
    contributionMargin: number;
    marginPercent: number;
  }>;
  branchProfitability: Array<{
    branchId: string;
    branchName: string;
    netSales: number;
    recipeAndPackagingCost: number;
    operatingExpenses: number;
    estimatedOperatingProfit: number;
  }>;
}

export interface OfflineSyncQueueItem {
  id: string;
  idempotencyKey: string;
  organizationId: string;
  branchId: string;
  deviceId: string;
  eventType: 'CREATE_ORDER' | 'UPDATE_ORDER_STATUS' | 'ADD_PAYMENT' | 'STOCK_MOVEMENT' | 'KDS_UPDATE';
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  lastError?: string;
  status: 'pending' | 'syncing' | 'failed' | 'acknowledged';
}
