import { describe, expect, it } from 'vitest';
import {
  BUSINESS_TYPE_WORKFLOWS,
  ROLE_PERMISSIONS,
  calculateProfitPulse,
  convertUnitQuantity,
  hasPermission,
  roundMoney,
} from '../src/shared/business-rules.ts';
import {
  createIngredientSchema,
  createOrderSchema,
  createProductSchema,
  inviteUserSchema,
} from '../src/shared/validation.ts';
import { LOCALE_META, TRANSLATIONS, formatMoney } from '../src/shared/localization.ts';
import {
  generateLicenseKey,
  signOfflineLicenseToken,
  verifyOfflineLicenseToken,
} from '../src/server/licensing.ts';
import { buildEscPosReceiptPreview, getDefaultIntegrationAdapters } from '../src/server/adapters.ts';

describe('Profit Pulse Financial Engine', () => {
  it('excludes cancelled orders, treats tax as pass-through, separates Contribution Margin from Operating Profit, and prevents double-counting', () => {
    const summary = calculateProfitPulse(
      [
        {
          id: 'ord-1',
          branchId: 'br-1',
          status: 'completed',
          subtotal: 2000,
          discountAmount: 200,
          taxAmount: 288, // 16% on 1800 — must NOT inflate Net Sales or Profit
          totalAmount: 2088,
          refundedAmount: 0,
          items: [
            {
              productId: 'p-1',
              productName: 'Chicken Karahi',
              quantity: 2,
              lineTotal: 2000,
              unitRecipeCost: 420,
              unitPackagingCost: 30,
            },
          ],
        },
        {
          id: 'ord-2',
          branchId: 'br-1',
          status: 'cancelled', // must be completely excluded
          subtotal: 1500,
          discountAmount: 0,
          taxAmount: 240,
          totalAmount: 1740,
          refundedAmount: 0,
          items: [
            {
              productId: 'p-2',
              productName: 'Saffron Biryani',
              quantity: 3,
              lineTotal: 1500,
              unitRecipeCost: 200,
              unitPackagingCost: 20,
            },
          ],
        },
      ],
      [{ branchId: 'br-1', amount: 350 }],
      [{ id: 'br-1', name: 'Gulberg Flagship' }],
    );

    expect(summary.grossSales).toBe(2000);
    expect(summary.discounts).toBe(200);
    expect(summary.taxCollected).toBe(288);
    expect(summary.netSales).toBe(1800); // 2000 - 200; tax excluded!
    expect(summary.recipeCosts).toBe(840); // 2 * 420
    expect(summary.packagingCosts).toBe(60); // 2 * 30
    expect(summary.contributionMargin).toBe(900); // 1800 - 840 - 60
    expect(summary.recordedOperatingExpenses).toBe(350);
    expect(summary.estimatedOperatingProfit).toBe(550); // 900 - 350
    expect(summary.contributionMargin).not.toBe(summary.estimatedOperatingProfit);
    expect(summary.foodCostPercentage).toBe(roundMoney((840 / 1800) * 100));
  });

  it('scales recipe cost and net sales accurately on partial refunds', () => {
    const summary = calculateProfitPulse(
      [
        {
          id: 'ord-ref',
          branchId: 'br-1',
          status: 'completed',
          subtotal: 1000,
          discountAmount: 0,
          taxAmount: 0,
          totalAmount: 1000,
          refundedAmount: 500,
          items: [
            {
              productId: 'p-1',
              productName: 'Seekh Platter',
              quantity: 2,
              lineTotal: 1000,
              unitRecipeCost: 200,
              unitPackagingCost: 20,
            },
          ],
        },
      ],
      [],
      [{ id: 'br-1', name: 'Main' }],
    );

    expect(summary.netSales).toBe(500);
    expect(summary.recipeCosts).toBe(200);
    expect(summary.packagingCosts).toBe(20);
    expect(summary.contributionMargin).toBe(280);
  });
});

describe('Unit Conversions & Business Type Workflows', () => {
  it('converts metric mass and volume units deterministically', () => {
    expect(convertUnitQuantity(250, 'g', 'kg')).toBe(0.25);
    expect(convertUnitQuantity(1.5, 'kg', 'g')).toBe(1500);
    expect(convertUnitQuantity(500, 'ml', 'L')).toBe(0.5);
    expect(convertUnitQuantity(2, 'L', 'ml')).toBe(2000);
    expect(convertUnitQuantity(4, 'pcs', 'pcs')).toBe(4);
  });

  it('configures workflows for all 10 required food business types', () => {
    const expectedTypes = [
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
    ];
    for (const t of expectedTypes) {
      expect(BUSINESS_TYPE_WORKFLOWS[t]).toBeDefined();
      expect(BUSINESS_TYPE_WORKFLOWS[t]!.defaultStations.length).toBeGreaterThan(0);
    }
    expect(BUSINESS_TYPE_WORKFLOWS['cloud_kitchen']!.enableTables).toBe(false);
    expect(BUSINESS_TYPE_WORKFLOWS['full_service']!.enableTables).toBe(true);
    expect(BUSINESS_TYPE_WORKFLOWS['bakery']!.enableBatchBaking).toBe(true);
  });
});

describe('Multi-Role RBAC Enforcement', () => {
  it('restricts sensitive modules by role while granting owner full control', () => {
    expect(Object.keys(ROLE_PERMISSIONS)).toHaveLength(9);
    expect(hasPermission('owner', 'profit_pulse:view')).toBe(true);
    expect(hasPermission('owner', 'license:manage')).toBe(true);

    expect(hasPermission('cashier', 'pos:operate')).toBe(true);
    expect(hasPermission('cashier', 'profit_pulse:view')).toBe(false);
    expect(hasPermission('cashier', 'users:manage')).toBe(false);
    expect(hasPermission('cashier', 'orders:refund')).toBe(false);

    expect(hasPermission('kitchen_staff', 'kds:operate')).toBe(true);
    expect(hasPermission('kitchen_staff', 'finance:manage')).toBe(false);

    expect(hasPermission('accountant', 'profit_pulse:view')).toBe(true);
    expect(hasPermission('accountant', 'pos:operate')).toBe(false);
  });
});

describe('Perpetual Licensing & Offline HMAC Signing', () => {
  it('generates, signs, verifies, and rejects tampered perpetual license tokens', () => {
    const key = generateLicenseKey('karachi-grill');
    expect(key).toMatch(/^ROS-KARA-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/);

    const token = signOfflineLicenseToken({
      organizationId: 'org-123',
      licenseKey: key,
      edition: 'perpetual_core',
      maxBranches: 5,
      maxDevices: 50,
      issuedAt: new Date().toISOString(),
      perpetual: true,
    });

    const validResult = verifyOfflineLicenseToken(token);
    expect(validResult.valid).toBe(true);
    expect(validResult.payload?.organizationId).toBe('org-123');
    expect(validResult.payload?.perpetual).toBe(true);

    const tampered = `${token.slice(0, -4)}XXXX`;
    expect(verifyOfflineLicenseToken(tampered).valid).toBe(false);
  });
});

describe('Input Validation, Localization & Hardware Adapters', () => {
  it('rejects negative prices, empty orders, short idempotency keys, and invalid roles', () => {
    expect(
      createProductSchema.safeParse({ name: 'Bad Item', price: -50 }).success,
    ).toBe(false);

    expect(
      createIngredientSchema.safeParse({
        branchId: '550e8400-e29b-41d4-a716-446655440000',
        name: 'Flour',
        unit: 'kg',
        currentStock: -1,
      }).success,
    ).toBe(false);

    expect(
      createOrderSchema.safeParse({
        branchId: '550e8400-e29b-41d4-a716-446655440000',
        idempotencyKey: 'short',
        items: [],
      }).success,
    ).toBe(false);

    expect(
      inviteUserSchema.safeParse({
        email: 'staff@example.com',
        role: 'super_hacker',
      }).success,
    ).toBe(false);
  });

  it('supports English LTR, Urdu RTL, Pashto RTL scaffold, and PKR currency formatting', () => {
    expect(LOCALE_META['en'].dir).toBe('ltr');
    expect(LOCALE_META['ur'].dir).toBe('rtl');
    expect(LOCALE_META['ps'].dir).toBe('rtl');
    expect(TRANSLATIONS['ur'].brandName.length).toBeGreaterThan(0);

    const formatted = formatMoney(1450, 'PKR', 'en');
    expect(formatted).toContain('1,450');
  });

  it('builds ESC/POS thermal receipt previews and truthfully reports unconfigured hardware adapters', () => {
    const receipt = buildEscPosReceiptPreview({
      organizationName: 'Lahore Spice House',
      branchName: 'Gulberg Branch',
      orderNumber: 'ORD-1001',
      channel: 'dine_in',
      currency: 'PKR',
      items: [{ name: 'Chicken Karahi', qty: 1, total: 1850 }],
      subtotal: 1850,
      discount: 0,
      tax: 296,
      total: 2146,
      paidAmount: 2200,
      header: 'Welcome',
      footer: 'Thank you!',
      paperWidthMm: 80,
    });

    expect(receipt.textLines.some((l) => l.includes('ORD-1001'))).toBe(true);
    expect(receipt.textLines.some((l) => l.includes('2146.00'))).toBe(true);
    expect(receipt.escPosCommandsBase64.length).toBeGreaterThan(20);

    const adapters = getDefaultIntegrationAdapters();
    const escpos = adapters.find((a) => a.provider === 'escpos_printer');
    const fbr = adapters.find((a) => a.provider === 'tax_fbr');
    expect(escpos?.configured).toBe(false);
    expect(fbr?.configured).toBe(false);
  });
});
