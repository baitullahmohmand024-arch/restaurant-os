import { db } from '../db/index.ts';
import {
  branches,
  customers,
  employees,
  employeeShifts,
  expenses,
  financialCategories,
  ingredients,
  inventoryLocations,
  kitchenStations,
  loyaltyAccounts,
  menuCategories,
  modifiers,
  productModifiers,
  products,
  productVariants,
  recipeItems,
  recipes,
  suppliers,
  tables,
} from '../db/schema.ts';
import type { BusinessType } from '../shared/types.ts';
import { BUSINESS_TYPE_WORKFLOWS } from '../shared/business-rules.ts';

const DISH_IMAGES = {
  karahi: '/src/assets/images/dish_chicken_karahi_1797079348534.jpg',
  seekh: '/src/assets/images/dish_seekh_platter_1797079348833.jpg',
  biryani: '/src/assets/images/dish_saffron_biryani_1797079349834.jpg',
  espresso: '/src/assets/images/dish_espresso_cardamom_1797079348536.jpg',
  kunafa: '/src/assets/images/dish_kunafa_dessert_1797079349379.jpg',
};

export async function seedOrganizationCatalog(params: {
  organizationId: string;
  primaryBranchId: string;
  businessType: BusinessType;
  currency: string;
  city: string;
}) {
  const { organizationId, primaryBranchId, businessType, currency, city } = params;
  const workflow = BUSINESS_TYPE_WORKFLOWS[businessType] ?? BUSINESS_TYPE_WORKFLOWS['full_service'];

  // Optional 2nd branch for multi-branch groups
  let branchIds = [primaryBranchId];
  if (businessType === 'multi_branch') {
    const [b2] = await db
      .insert(branches)
      .values({
        organizationId,
        name: 'DHA Phase 6 Express',
        code: 'DHA-02',
        city,
        currency,
        taxRatePercent: '16.00',
      })
      .returning();
    if (b2) branchIds.push(b2.id);
  }

  // Kitchen stations
  for (const bId of branchIds) {
    await db.insert(kitchenStations).values(
      workflow.defaultStations.map((code) => ({
        organizationId,
        branchId: bId,
        code,
        name:
          code === 'grill'
            ? 'Live Charcoal & Karahi Grill'
            : code === 'drinks'
              ? 'Beverage & Espresso Bar'
              : code === 'bakery'
                ? 'Artisan Oven & Dessert'
                : 'Dispatch & Packing',
        targetPrepMinutes: code === 'drinks' ? 5 : 14,
      })),
    );

    await db.insert(inventoryLocations).values([
      { organizationId, branchId: bId, name: 'Main Dry Store', locationType: 'dry_store' },
      { organizationId, branchId: bId, name: 'Walk-In Cold Room', locationType: 'cold_room' },
      { organizationId, branchId: bId, name: 'Line Prep Station', locationType: 'kitchen_prep' },
    ]);

    if (workflow.enableTables) {
      await db.insert(tables).values([
        { organizationId, branchId: bId, tableNumber: 'T-01', zone: 'Main Hall', capacity: 4, posX: 0, posY: 0 },
        { organizationId, branchId: bId, tableNumber: 'T-02', zone: 'Main Hall', capacity: 4, posX: 1, posY: 0 },
        { organizationId, branchId: bId, tableNumber: 'T-03', zone: 'Main Hall', capacity: 2, posX: 2, posY: 0 },
        { organizationId, branchId: bId, tableNumber: 'T-04', zone: 'Terrace', capacity: 6, posX: 0, posY: 1 },
        { organizationId, branchId: bId, tableNumber: 'T-05', zone: 'Terrace', capacity: 4, posX: 1, posY: 1 },
        { organizationId, branchId: bId, tableNumber: 'VIP-1', zone: 'Private Lounge', capacity: 8, posX: 2, posY: 1 },
      ]);
    }
  }

  // Categories
  const [catMains, catGrill, catDrinks, catDesserts] = await db
    .insert(menuCategories)
    .values([
      { organizationId, name: 'Signature Karahi & Handi', nameUr: 'اسپیشل کڑاہی اور ہانڈی', sortOrder: 1 },
      { organizationId, name: 'Charcoal BBQ & Biryani', nameUr: 'باربی کیو اور بریانی', sortOrder: 2 },
      { organizationId, name: 'Artisanal Café & Drinks', nameUr: 'کافی اور مشروبات', sortOrder: 3 },
      { organizationId, name: 'Royal Desserts', nameUr: 'میٹھے پکوان', sortOrder: 4 },
    ])
    .returning();

  // Products
  const insertedProducts = await db
    .insert(products)
    .values([
      {
        organizationId,
        categoryId: catMains.id,
        name: 'Peshawari Charsi Chicken Karahi',
        nameUr: 'پشاوری چرسی چکن کڑاہی',
        sku: 'KAR-001',
        description: 'Desi ghee wok-seared chicken with vine tomatoes, crushed black pepper & fresh ginger.',
        imageUrl: DISH_IMAGES.karahi,
        price: '2450.00',
        packagingCost: '85.00',
        currency,
        station: 'grill',
        menuType: 'all_day',
      },
      {
        organizationId,
        categoryId: catGrill.id,
        name: 'Charcoal Seekh & Malai Boti Platter',
        nameUr: 'سیخ کباب اور ملائی بوٹی پلیٹر',
        sku: 'BBQ-002',
        description: 'Hand-minced lamb seekh kabab paired with cardamom-marinated malai boti & mint chutney.',
        imageUrl: DISH_IMAGES.seekh,
        price: '2850.00',
        packagingCost: '110.00',
        currency,
        station: 'grill',
        menuType: 'all_day',
      },
      {
        organizationId,
        categoryId: catGrill.id,
        name: 'Royal Saffron Chicken Biryani',
        nameUr: 'زعفرانی چکن بریانی',
        sku: 'BIR-003',
        description: 'Aged Basmati rice layered with saffron infusion, caramelized onions & tender spiced chicken.',
        imageUrl: DISH_IMAGES.biryani,
        price: '1450.00',
        packagingCost: '65.00',
        currency,
        station: 'grill',
        menuType: 'all_day',
      },
      {
        organizationId,
        categoryId: catDrinks.id,
        name: 'Cardamom Pistachio Latte',
        nameUr: 'الائچی پستہ لاٹے',
        sku: 'CAF-004',
        description: 'Double-origin espresso pulled over steamed milk with green cardamom & crushed pistachio.',
        imageUrl: DISH_IMAGES.espresso,
        price: '780.00',
        packagingCost: '45.00',
        currency,
        station: 'drinks',
        menuType: 'all_day',
      },
      {
        organizationId,
        categoryId: catDesserts.id,
        name: 'Warm Pistachio Kunafa',
        nameUr: 'گرم پستہ کنافہ',
        sku: 'DES-005',
        description: 'Crisp golden kataifi pastry filled with sweet akkawi cream and Iranian pistachios.',
        imageUrl: DISH_IMAGES.kunafa,
        price: '1350.00',
        packagingCost: '60.00',
        currency,
        station: 'bakery',
        menuType: 'all_day',
      },
    ])
    .returning();

  // Variants & Modifiers
  const karahi = insertedProducts[0];
  if (karahi) {
    await db.insert(productVariants).values([
      { organizationId, productId: karahi.id, name: 'Half (500g)', priceDelta: '-800.00', isDefault: false },
      { organizationId, productId: karahi.id, name: 'Full (1kg)', priceDelta: '0.00', isDefault: true },
    ]);
  }

  const [modExtraGhee, modGarlicNaan, modRaita] = await db
    .insert(modifiers)
    .values([
      { organizationId, name: 'Extra Desi Ghee', price: '280.00', currency },
      { organizationId, name: 'Roghani Garlic Naan', price: '160.00', currency },
      { organizationId, name: 'Mint Zeera Raita', price: '140.00', currency },
    ])
    .returning();

  for (const prod of insertedProducts.slice(0, 3)) {
    await db.insert(productModifiers).values([
      { productId: prod.id, modifierId: modExtraGhee.id },
      { productId: prod.id, modifierId: modGarlicNaan.id },
      { productId: prod.id, modifierId: modRaita.id },
    ]);
  }

  // Ingredients & Recipes on Primary Branch (and secondary branch if multi-branch)
  for (const bId of branchIds) {
    const [ingChicken, ingBasmati, ingGhee, ingLamb, ingPistachio, ingCoffee] = await db
      .insert(ingredients)
      .values([
        { organizationId, branchId: bId, name: 'Fresh Chicken Boneless & Karahi Cut', sku: 'ING-CHK', unit: 'kg', currentStock: '45.000', reorderPoint: '12.000', unitCost: '680.00', currency },
        { organizationId, branchId: bId, name: 'Aged Super Kernel Basmati Rice', sku: 'ING-RICE', unit: 'kg', currentStock: '80.000', reorderPoint: '20.000', unitCost: '360.00', currency },
        { organizationId, branchId: bId, name: 'Pure Desi Ghee & Cold-Pressed Oil', sku: 'ING-GHEE', unit: 'L', currentStock: '18.000', reorderPoint: '6.000', unitCost: '1850.00', currency },
        { organizationId, branchId: bId, name: 'Prime Lamb Mince', sku: 'ING-LAMB', unit: 'kg', currentStock: '22.000', reorderPoint: '8.000', unitCost: '1950.00', currency },
        { organizationId, branchId: bId, name: 'Roasted Green Pistachio', sku: 'ING-PIST', unit: 'kg', currentStock: '3.200', reorderPoint: '4.000', unitCost: '4200.00', currency },
        { organizationId, branchId: bId, name: 'Single-Origin Arabica Espresso Beans', sku: 'ING-COF', unit: 'kg', currentStock: '9.500', reorderPoint: '3.000', unitCost: '3800.00', currency },
      ])
      .returning();

    if (bId === primaryBranchId) {
      // Recipes linked to products
      const recipeDefs = [
        {
          product: insertedProducts[0],
          name: 'Peshawari Chicken Karahi (1kg Standard)',
          items: [
            { ingredientId: ingChicken.id, quantity: '1.000', unit: 'kg' },
            { ingredientId: ingGhee.id, quantity: '0.180', unit: 'L' },
          ],
        },
        {
          product: insertedProducts[1],
          name: 'Charcoal Seekh & Malai Boti Platter',
          items: [
            { ingredientId: ingLamb.id, quantity: '0.350', unit: 'kg' },
            { ingredientId: ingChicken.id, quantity: '0.300', unit: 'kg' },
          ],
        },
        {
          product: insertedProducts[2],
          name: 'Royal Saffron Chicken Biryani',
          items: [
            { ingredientId: ingBasmati.id, quantity: '0.350', unit: 'kg' },
            { ingredientId: ingChicken.id, quantity: '0.400', unit: 'kg' },
            { ingredientId: ingGhee.id, quantity: '0.060', unit: 'L' },
          ],
        },
        {
          product: insertedProducts[3],
          name: 'Cardamom Pistachio Latte',
          items: [
            { ingredientId: ingCoffee.id, quantity: '0.022', unit: 'kg' },
            { ingredientId: ingPistachio.id, quantity: '0.015', unit: 'kg' },
          ],
        },
        {
          product: insertedProducts[4],
          name: 'Warm Pistachio Kunafa',
          items: [
            { ingredientId: ingGhee.id, quantity: '0.080', unit: 'L' },
            { ingredientId: ingPistachio.id, quantity: '0.045', unit: 'kg' },
          ],
        },
      ];

      for (const rDef of recipeDefs) {
        if (!rDef.product) continue;
        const [r] = await db
          .insert(recipes)
          .values({
            organizationId,
            productId: rDef.product.id,
            name: rDef.name,
            version: 1,
            yieldQuantity: '1.000',
            yieldUnit: 'portion',
          })
          .returning();
        await db.insert(recipeItems).values(
          rDef.items.map((it) => ({
            recipeId: r.id,
            ingredientId: it.ingredientId,
            quantity: it.quantity,
            unit: it.unit,
          })),
        );
      }
    }
  }

  // Suppliers
  await db.insert(suppliers).values([
    { organizationId, name: 'Al-Noor Poultry & Meats', contactPerson: 'Tariq Mahmood', phone: '+92 300 4128890', address: 'Tollinton Market, Lahore', currency },
    { organizationId, name: 'Indus Valley Grains & Spices', contactPerson: 'Salman Qureshi', phone: '+92 321 8451120', address: 'Akbari Mandi, Lahore', currency },
    { organizationId, name: 'RoastCraft Specialty Coffee Co.', contactPerson: 'Hina Siddiqui', phone: '+92 333 2190044', address: 'Clifton Block 4, Karachi', currency },
  ]);

  // Sample Loyalty Customer
  const [cust] = await db
    .insert(customers)
    .values({
      organizationId,
      fullName: 'Zainab Tariq',
      phone: '+92 301 5550192',
      email: 'zainab.tariq@example.pk',
      preferences: 'Extra ginger, low chili',
      marketingConsent: true,
      feedbackScore: 5,
      lastFeedback: 'Exceptional karahi and quick table service.',
    })
    .returning();

  if (cust) {
    await db.insert(loyaltyAccounts).values({
      organizationId,
      customerId: cust.id,
      pointsBalance: 420,
      tier: 'gold',
    });
  }

  // Sample Staff
  const [emp1, emp2] = await db
    .insert(employees)
    .values([
      { organizationId, branchId: primaryBranchId, fullName: 'Ustad Bilal Ahmed', role: 'kitchen_staff', phone: '+92 302 7781201', hourlyRate: '650.00' },
      { organizationId, branchId: primaryBranchId, fullName: 'Ayesha Kamran', role: 'cashier', phone: '+92 334 9902311', hourlyRate: '520.00' },
    ])
    .returning();

  if (emp1 && emp2) {
    await db.insert(employeeShifts).values([
      { organizationId, employeeId: emp1.id, shiftLabel: 'Dinner Grill Shift', startTime: '16:00', endTime: '00:00', daysOfWeek: ['Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] },
      { organizationId, employeeId: emp2.id, shiftLabel: 'Day POS Shift', startTime: '11:00', endTime: '19:00', daysOfWeek: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
    ]);
  }

  // Financial categories & initial operating expense template
  await db.insert(financialCategories).values([
    { organizationId, name: 'Branch Rent', categoryType: 'rent' },
    { organizationId, name: 'Electricity & Gas Utilities', categoryType: 'utility' },
    { organizationId, name: 'Staff Payroll', categoryType: 'payroll' },
    { organizationId, name: 'Marketing & Promotions', categoryType: 'marketing' },
  ]);

  await db.insert(expenses).values([
    {
      organizationId,
      branchId: primaryBranchId,
      categoryName: 'Electricity & Gas Utilities',
      description: 'Monthly commercial kitchen gas & WAPDA meter bill (Demo Baseline)',
      amount: '18500.00',
      currency,
    },
  ]);
}
