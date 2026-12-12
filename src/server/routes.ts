import express from 'express';
import crypto from 'node:crypto';
import { and, desc, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  branches,
  businessSettings,
  cashSessions,
  cashTransactions,
  customers,
  employees,
  expenses,
  ingredients,
  kitchenTicketItems,
  kitchenTickets,
  licenses,
  loyaltyAccounts,
  loyaltyTransactions,
  memberships,
  menuCategories,
  modifiers,
  notificationJobs,
  orderItemModifiers,
  orderItems,
  orders,
  orderStatusHistory,
  organizations,
  payments,
  products,
  productVariants,
  profiles,
  recipeItems,
  recipes,
  refunds,
  tables,
} from '../db/schema.ts';
import { rateLimit, requireAuth, requireOrgPermission, type AuthRequest } from '../middleware/auth.ts';
import {
  addPaymentSchema,
  createBranchSchema,
  createOrderSchema,
  createOrganizationSchema,
  createProductSchema,
  createRecipeSchema,
  inviteUserSchema,
  refundSchema,
  updateOrderStatusSchema,
} from '../shared/validation.ts';
import { createOrReplayOrder } from './orderService.ts';
import { generateLicenseKey, signOfflineLicenseToken } from './licensing.ts';
import { seedOrganizationCatalog } from './seedDemo.ts';
import { buildEscPosReceiptPreview } from './adapters.ts';
import { calculateProfitPulse, convertUnitQuantity } from '../shared/business-rules.ts';
import { registerOpsRoutes } from './routesOps.ts';

export function createApiRouter() {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'restaurantos-api', timestamp: new Date().toISOString() });
  });

  // ============================================================================
  // AUTH & ORGANIZATION ONBOARDING
  // ============================================================================
  router.get('/auth/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const fullName = req.user!.name ?? email.split('@')[0] ?? 'Operator';

      const [profile] = await db
        .insert(profiles)
        .values({ uid, email, fullName })
        .onConflictDoUpdate({
          target: profiles.uid,
          set: { email, updatedAt: new Date() },
        })
        .returning();

      // Auto-attach any pending invited memberships matching email
      if (email) {
        await db
          .update(memberships)
          .set({ profileId: profile.id, status: 'active', updatedAt: new Date() })
          .where(and(eq(memberships.invitedEmail, email.toLowerCase()), isNull(memberships.profileId)));
      }

      const userMemberships = await db
        .select()
        .from(memberships)
        .where(and(eq(memberships.profileId, profile.id), eq(memberships.status, 'active')));

      const orgIds = userMemberships.map((m) => m.organizationId);
      const orgRows =
        orgIds.length > 0
          ? await db
              .select()
              .from(organizations)
              .where(and(inArray(organizations.id, orgIds), isNull(organizations.deletedAt)))
          : [];

      const branchRows =
        orgIds.length > 0
          ? await db
              .select()
              .from(branches)
              .where(and(inArray(branches.organizationId, orgIds), isNull(branches.deletedAt)))
          : [];

      const licenseRows =
        orgIds.length > 0
          ? await db.select().from(licenses).where(inArray(licenses.organizationId, orgIds))
          : [];

      res.json({
        profile,
        organizations: orgRows.map((org) => {
          const m = userMemberships.find((mb) => mb.organizationId === org.id);
          const lic = licenseRows.find((l) => l.organizationId === org.id && l.status === 'active');
          return {
            ...org,
            role: m?.role ?? 'staff',
            permissions: m?.permissions ?? [],
            branches: branchRows.filter((b) => b.organizationId === org.id),
            license: lic ?? null,
          };
        }),
      });
    } catch (error) {
      console.error('Failed to sync auth session:', error);
      res.status(500).json({ error: 'Failed to load user workspace' });
    }
  });

  router.post('/organizations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const parsed = createOrganizationSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid organization input', details: parsed.error.flatten() });
        return;
      }
      const data = parsed.data;
      const uid = req.user!.uid;
      const email = (req.user!.email ?? '').toLowerCase();

      const [profile] = await db
        .insert(profiles)
        .values({ uid, email, fullName: req.user!.name ?? 'Owner' })
        .onConflictDoUpdate({ target: profiles.uid, set: { email, updatedAt: new Date() } })
        .returning();

      const slugBase = data.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
        .slice(0, 40) || 'restaurant';
      const slug = `${slugBase}-${crypto.randomBytes(3).toString('hex')}`;

      const [org] = await db
        .insert(organizations)
        .values({
          name: data.name,
          slug,
          businessType: data.businessType,
          country: data.country,
          defaultCurrency: data.defaultCurrency,
          defaultLanguage: data.defaultLanguage,
          taxRatePercent: data.taxRatePercent.toFixed(2),
          isDemo: data.seedDemoCatalog,
        })
        .returning();

      const [branch] = await db
        .insert(branches)
        .values({
          organizationId: org.id,
          name: data.branchName,
          code: 'MAIN-01',
          city: data.branchCity,
          currency: data.defaultCurrency,
          taxRatePercent: data.taxRatePercent.toFixed(2),
        })
        .returning();

      await db.insert(memberships).values({
        organizationId: org.id,
        branchId: null,
        profileId: profile.id,
        invitedEmail: email || `${uid}@restaurantos.local`,
        role: 'owner',
        status: 'active',
      });

      await db.insert(businessSettings).values({
        organizationId: org.id,
        receiptHeader: `${data.name} — Welcome`,
        receiptFooter: 'Thank you for dining with us · RestaurantOS',
      });

      const licenseKey = generateLicenseKey(slug);
      const issuedAt = new Date().toISOString();
      const signedToken = signOfflineLicenseToken({
        organizationId: org.id,
        licenseKey,
        edition: data.businessType === 'multi_branch' ? 'multi_branch_pro' : 'perpetual_core',
        maxBranches: data.businessType === 'multi_branch' ? 25 : 5,
        maxDevices: 25,
        issuedAt,
        perpetual: true,
      });

      const [license] = await db
        .insert(licenses)
        .values({
          organizationId: org.id,
          licenseKey,
          edition: data.businessType === 'multi_branch' ? 'multi_branch_pro' : 'perpetual_core',
          maxBranches: data.businessType === 'multi_branch' ? 25 : 5,
          maxDevices: 25,
          signedToken,
          status: 'active',
        })
        .returning();

      if (data.seedDemoCatalog) {
        await seedOrganizationCatalog({
          organizationId: org.id,
          primaryBranchId: branch.id,
          businessType: data.businessType,
          currency: data.defaultCurrency,
          city: data.branchCity,
        });
      }

      res.status(201).json({
        organization: {
          ...org,
          role: 'owner',
          branches: [branch],
          license,
        },
      });
    } catch (error) {
      console.error('Create organization failed:', error);
      res.status(500).json({ error: 'Failed to create food business workspace' });
    }
  });

  router.post(
    '/organizations/:orgId/branches',
    requireAuth,
    requireOrgPermission('branch:manage'),
    async (req: AuthRequest, res) => {
      try {
        const parsed = createBranchSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid branch data', details: parsed.error.flatten() });
          return;
        }
        const orgId = req.authContext!.organizationId;
        const [branch] = await db
          .insert(branches)
          .values({
            organizationId: orgId,
            name: parsed.data.name,
            code: parsed.data.code.toUpperCase(),
            city: parsed.data.city,
            address: parsed.data.address ?? null,
            phone: parsed.data.phone ?? null,
            currency: parsed.data.currency,
            taxRatePercent: parsed.data.taxRatePercent.toFixed(2),
          })
          .returning();

        res.status(201).json({ branch });
      } catch (error) {
        console.error('Create branch failed:', error);
        res.status(500).json({ error: 'Failed to create branch' });
      }
    },
  );

  // ============================================================================
  // TEAM & RBAC MANAGEMENT
  // ============================================================================
  router.get(
    '/organizations/:orgId/team',
    requireAuth,
    requireOrgPermission('users:manage'),
    async (req: AuthRequest, res) => {
      try {
        const rows = await db
          .select()
          .from(memberships)
          .where(eq(memberships.organizationId, req.authContext!.organizationId));
        res.json({ members: rows });
      } catch (error) {
        console.error('Fetch team failed:', error);
        res.status(500).json({ error: 'Failed to load team members' });
      }
    },
  );

  router.post(
    '/organizations/:orgId/team/invite',
    requireAuth,
    requireOrgPermission('users:manage'),
    async (req: AuthRequest, res) => {
      try {
        const parsed = inviteUserSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: 'Invalid invite payload' });
          return;
        }
        const orgId = req.authContext!.organizationId;
        const emailLower = parsed.data.email.toLowerCase();

        const [existingProfile] = await db
          .select()
          .from(profiles)
          .where(eq(profiles.email, emailLower))
          .limit(1);

        const [member] = await db
          .insert(memberships)
          .values({
            organizationId: orgId,
            branchId: parsed.data.branchId ?? null,
            profileId: existingProfile?.id ?? null,
            invitedEmail: emailLower,
            role: parsed.data.role,
            status: existingProfile ? 'active' : 'invited',
          })
          .onConflictDoUpdate({
            target: [memberships.organizationId, memberships.invitedEmail],
            set: { role: parsed.data.role, branchId: parsed.data.branchId ?? null, updatedAt: new Date() },
          })
          .returning();

        await db.insert(auditLogs).values({
          organizationId: orgId,
          actorUid: req.user!.uid,
          actorRole: req.authContext!.role,
          action: 'USER_INVITED',
          entityType: 'membership',
          entityId: member.id,
          metadata: { email: emailLower, role: parsed.data.role },
        });

        res.status(201).json({ member });
      } catch (error) {
        console.error('Invite user failed:', error);
        res.status(500).json({ error: 'Failed to invite team member' });
      }
    },
  );

  // ============================================================================
  // MENU STUDIO & RECIPES
  // ============================================================================
  router.get('/organizations/:orgId/menu', requireAuth, requireOrgPermission('orders:view'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const [cats, prods, vars, mods] = await Promise.all([
        db.select().from(menuCategories).where(and(eq(menuCategories.organizationId, orgId), isNull(menuCategories.deletedAt))),
        db.select().from(products).where(and(eq(products.organizationId, orgId), isNull(products.deletedAt))),
        db.select().from(productVariants).where(eq(productVariants.organizationId, orgId)),
        db.select().from(modifiers).where(eq(modifiers.organizationId, orgId)),
      ]);
      res.json({ categories: cats, products: prods, variants: vars, modifiers: mods });
    } catch (error) {
      console.error('Load menu failed:', error);
      res.status(500).json({ error: 'Failed to load menu catalog' });
    }
  });

  router.post('/organizations/:orgId/menu/categories', requireAuth, requireOrgPermission('menu:manage'), async (req: AuthRequest, res) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      if (!name) {
        res.status(400).json({ error: 'Category name is required' });
        return;
      }
      const [category] = await db
        .insert(menuCategories)
        .values({
          organizationId: req.authContext!.organizationId,
          name,
          nameUr: req.body?.nameUr ? String(req.body.nameUr) : null,
          sortOrder: Number(req.body?.sortOrder ?? 10),
        })
        .returning();
      res.status(201).json({ category });
    } catch (error) {
      console.error('Create category failed:', error);
      res.status(500).json({ error: 'Failed to create category' });
    }
  });

  router.post('/organizations/:orgId/menu/products', requireAuth, requireOrgPermission('menu:manage'), async (req: AuthRequest, res) => {
    try {
      const parsed = createProductSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid product data', details: parsed.error.flatten() });
        return;
      }
      const d = parsed.data;
      const [product] = await db
        .insert(products)
        .values({
          organizationId: req.authContext!.organizationId,
          categoryId: d.categoryId ?? null,
          name: d.name,
          nameUr: d.nameUr ?? null,
          description: d.description ?? null,
          imageUrl: d.imageUrl ?? null,
          price: d.price.toFixed(2),
          promotionalPrice: d.promotionalPrice != null ? d.promotionalPrice.toFixed(2) : null,
          packagingCost: d.packagingCost.toFixed(2),
          station: d.station,
          menuType: d.menuType,
          isCombo: d.isCombo,
          isAvailable: d.isAvailable,
        })
        .returning();
      res.status(201).json({ product });
    } catch (error) {
      console.error('Create product failed:', error);
      res.status(500).json({ error: 'Failed to create product' });
    }
  });

  router.patch('/organizations/:orgId/menu/products/:productId', requireAuth, requireOrgPermission('menu:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const productId = req.params['productId']!;
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.isAvailable === 'boolean') updates['isAvailable'] = req.body.isAvailable;
      if (typeof req.body?.guardianStatus === 'string') updates['guardianStatus'] = req.body.guardianStatus;
      if (typeof req.body?.price === 'number') updates['price'] = req.body.price.toFixed(2);
      if (req.body?.promotionalPrice !== undefined) {
        updates['promotionalPrice'] = req.body.promotionalPrice === null ? null : Number(req.body.promotionalPrice).toFixed(2);
      }

      const [product] = await db
        .update(products)
        .set(updates)
        .where(and(eq(products.id, productId), eq(products.organizationId, orgId)))
        .returning();

      if (!product) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }
      res.json({ product });
    } catch (error) {
      console.error('Update product failed:', error);
      res.status(500).json({ error: 'Failed to update product' });
    }
  });

  router.get('/organizations/:orgId/recipes', requireAuth, requireOrgPermission('recipes:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const [recRows, ingRows] = await Promise.all([
        db.select().from(recipes).where(eq(recipes.organizationId, orgId)).orderBy(desc(recipes.createdAt)),
        db.select().from(ingredients).where(and(eq(ingredients.organizationId, orgId), isNull(ingredients.deletedAt))),
      ]);
      const recIds = recRows.map((r) => r.id);
      const itemRows = recIds.length > 0 ? await db.select().from(recipeItems).where(inArray(recipeItems.recipeId, recIds)) : [];
      const ingMap = new Map(ingRows.map((i) => [i.id, i]));

      const enriched = recRows.map((r) => {
        const rItems = itemRows.filter((ri) => ri.recipeId === r.id);
        let batchCost = 0;
        const lines = rItems.map((ri) => {
          const ing = ingMap.get(ri.ingredientId);
          const converted = ing ? convertUnitQuantity(Number(ri.quantity), ri.unit, ing.unit) : Number(ri.quantity);
          const lineCost = ing ? converted * Number(ing.unitCost) : 0;
          batchCost += lineCost;
          return {
            ...ri,
            ingredientName: ing?.name ?? 'Unknown',
            unitCost: ing ? Number(ing.unitCost) : 0,
            lineCost: Number(lineCost.toFixed(2)),
          };
        });
        const yieldQty = Math.max(0.001, Number(r.yieldQuantity));
        return {
          ...r,
          batchCost: Number(batchCost.toFixed(2)),
          unitCost: Number((batchCost / yieldQty).toFixed(2)),
          items: lines,
        };
      });

      res.json({ recipes: enriched });
    } catch (error) {
      console.error('Load recipes failed:', error);
      res.status(500).json({ error: 'Failed to load recipes' });
    }
  });

  router.post('/organizations/:orgId/recipes', requireAuth, requireOrgPermission('recipes:manage'), async (req: AuthRequest, res) => {
    try {
      const parsed = createRecipeSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid recipe data', details: parsed.error.flatten() });
        return;
      }
      const orgId = req.authContext!.organizationId;
      const d = parsed.data;

      // Version preservation: mark previous active versions for the same product inactive (never delete old versions)
      let nextVersion = 1;
      if (d.productId) {
        const prev = await db
          .select()
          .from(recipes)
          .where(and(eq(recipes.organizationId, orgId), eq(recipes.productId, d.productId)));
        if (prev.length > 0) {
          nextVersion = Math.max(...prev.map((p) => p.version)) + 1;
          await db
            .update(recipes)
            .set({ isActive: false })
            .where(and(eq(recipes.organizationId, orgId), eq(recipes.productId, d.productId)));
        }
      }

      const [recipe] = await db
        .insert(recipes)
        .values({
          organizationId: orgId,
          productId: d.productId ?? null,
          name: d.name,
          version: nextVersion,
          isBatch: d.isBatch,
          yieldQuantity: d.yieldQuantity.toFixed(3),
          yieldUnit: d.yieldUnit,
          isActive: true,
        })
        .returning();

      await db.insert(recipeItems).values(
        d.items.map((it) => ({
          recipeId: recipe.id,
          ingredientId: it.ingredientId,
          quantity: it.quantity.toFixed(3),
          unit: it.unit,
        })),
      );

      res.status(201).json({ recipe });
    } catch (error) {
      console.error('Create recipe failed:', error);
      res.status(500).json({ error: 'Failed to create recipe version' });
    }
  });

  // ============================================================================
  // ORDERS, POS, PAYMENTS & REFUNDS
  // ============================================================================
  router.get('/organizations/:orgId/orders', requireAuth, requireOrgPermission('orders:view'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const branchId = req.query['branchId'] as string | undefined;
      const statusFilter = req.query['status'] as string | undefined;
      const fromDate = req.query['from'] as string | undefined;
      const toDate = req.query['to'] as string | undefined;

      const conditions = [eq(orders.organizationId, orgId)];
      if (branchId && branchId !== 'all') conditions.push(eq(orders.branchId, branchId));
      if (statusFilter && statusFilter !== 'all') conditions.push(eq(orders.status, statusFilter));
      if (fromDate) conditions.push(gte(orders.createdAt, new Date(fromDate)));
      if (toDate) conditions.push(lte(orders.createdAt, new Date(toDate)));

      const orderRows = await db
        .select()
        .from(orders)
        .where(and(...conditions))
        .orderBy(desc(orders.createdAt))
        .limit(150);

      const orderIds = orderRows.map((o) => o.id);
      const [itemRows, payRows, histRows] =
        orderIds.length > 0
          ? await Promise.all([
              db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
              db.select().from(payments).where(inArray(payments.orderId, orderIds)),
              db.select().from(orderStatusHistory).where(inArray(orderStatusHistory.orderId, orderIds)),
            ])
          : [[], [], []];

      const itemIds = itemRows.map((i) => i.id);
      const modRows =
        itemIds.length > 0
          ? await db.select().from(orderItemModifiers).where(inArray(orderItemModifiers.orderItemId, itemIds))
          : [];

      const enriched = orderRows.map((o) => ({
        ...o,
        items: itemRows
          .filter((i) => i.orderId === o.id)
          .map((i) => ({ ...i, modifiers: modRows.filter((m) => m.orderItemId === i.id) })),
        payments: payRows.filter((p) => p.orderId === o.id),
        history: histRows.filter((h) => h.orderId === o.id),
      }));

      res.json({ orders: enriched });
    } catch (error) {
      console.error('List orders failed:', error);
      res.status(500).json({ error: 'Failed to load orders' });
    }
  });

  router.post('/organizations/:orgId/orders', requireAuth, requireOrgPermission('pos:operate'), async (req: AuthRequest, res) => {
    try {
      const parsed = createOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid order payload', details: parsed.error.flatten() });
        return;
      }

      const result = await createOrReplayOrder({
        organizationId: req.authContext!.organizationId,
        actorUid: req.user!.uid,
        actorRole: req.authContext!.role,
        input: parsed.data,
      });

      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to create order';
      if (msg === 'BRANCH_NOT_FOUND' || msg === 'PRODUCT_NOT_FOUND') {
        res.status(404).json({ error: msg });
        return;
      }
      console.error('Create order failed:', error);
      res.status(500).json({ error: 'Failed to create order' });
    }
  });

  router.patch('/organizations/:orgId/orders/:orderId/status', requireAuth, requireOrgPermission('orders:manage'), async (req: AuthRequest, res) => {
    try {
      const parsed = updateOrderStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid status update' });
        return;
      }
      const orgId = req.authContext!.organizationId;
      const orderId = req.params['orderId']!;

      const [existing] = await db
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.organizationId, orgId)))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      if (existing.status === 'completed' && parsed.data.status !== 'completed') {
        res.status(409).json({ error: 'Completed orders cannot be reverted. Issue a refund instead.' });
        return;
      }

      const [updated] = await db
        .update(orders)
        .set({
          status: parsed.data.status,
          cancellationReason: parsed.data.status === 'cancelled' ? parsed.data.reason ?? 'Cancelled by staff' : existing.cancellationReason,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, orderId))
        .returning();

      if ((parsed.data.status === 'completed' || parsed.data.status === 'cancelled') && existing.tableId) {
        await db
          .update(tables)
          .set({ status: 'available', activeOrderId: null })
          .where(eq(tables.id, existing.tableId));
      }

      await db.insert(orderStatusHistory).values({
        orderId,
        previousStatus: existing.status,
        newStatus: parsed.data.status,
        changedByUid: req.user!.uid,
        reason: parsed.data.reason ?? null,
      });

      await db.insert(auditLogs).values({
        organizationId: orgId,
        branchId: existing.branchId,
        actorUid: req.user!.uid,
        actorRole: req.authContext!.role,
        action: 'ORDER_STATUS_UPDATED',
        entityType: 'order',
        entityId: orderId,
        metadata: { from: existing.status, to: parsed.data.status, reason: parsed.data.reason },
      });

      res.json({ order: updated });
    } catch (error) {
      console.error('Update order status failed:', error);
      res.status(500).json({ error: 'Failed to update order status' });
    }
  });

  router.post('/organizations/:orgId/orders/:orderId/payments', requireAuth, requireOrgPermission('pos:operate'), async (req: AuthRequest, res) => {
    try {
      const parsed = addPaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid payment payload' });
        return;
      }
      const orgId = req.authContext!.organizationId;
      const orderId = req.params['orderId']!;

      const result = await db.transaction(async (tx) => {
        const [order] = await tx
          .select()
          .from(orders)
          .where(and(eq(orders.id, orderId), eq(orders.organizationId, orgId)))
          .limit(1);

        if (!order) throw new Error('ORDER_NOT_FOUND');

        const [existingPay] = await tx
          .select()
          .from(payments)
          .where(and(eq(payments.organizationId, orgId), eq(payments.idempotencyKey, parsed.data.idempotencyKey)))
          .limit(1);

        if (existingPay) return { payment: existingPay, order, deduplicated: true };

        const [payment] = await tx
          .insert(payments)
          .values({
            organizationId: orgId,
            branchId: order.branchId,
            orderId: order.id,
            method: parsed.data.method,
            amount: parsed.data.amount.toFixed(2),
            currency: order.currency,
            reference: parsed.data.reference ?? null,
            idempotencyKey: parsed.data.idempotencyKey,
            createdByUid: req.user!.uid,
          })
          .returning();

        const newPaid = Number(order.paidAmount) + parsed.data.amount;
        const [updatedOrder] = await tx
          .update(orders)
          .set({
            paidAmount: newPaid.toFixed(2),
            status: newPaid >= Number(order.totalAmount) && order.status !== 'cancelled' ? 'completed' : order.status,
            updatedAt: new Date(),
          })
          .where(eq(orders.id, order.id))
          .returning();

        if (parsed.data.method === 'cash') {
          const [openCash] = await tx
            .select()
            .from(cashSessions)
            .where(and(eq(cashSessions.branchId, order.branchId), eq(cashSessions.status, 'open')))
            .limit(1);
          if (openCash) {
            await tx.insert(cashTransactions).values({
              organizationId: orgId,
              cashSessionId: openCash.id,
              transactionType: 'sale_in',
              amount: parsed.data.amount.toFixed(2),
              notes: `Payment on ${order.orderNumber}`,
              createdByUid: req.user!.uid,
            });
          }
        }

        return { payment, order: updatedOrder, deduplicated: false };
      });

      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (error) {
      if (error instanceof Error && error.message === 'ORDER_NOT_FOUND') {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      console.error('Add payment failed:', error);
      res.status(500).json({ error: 'Failed to record payment' });
    }
  });

  router.post('/organizations/:orgId/orders/:orderId/refunds', requireAuth, requireOrgPermission('orders:refund'), async (req: AuthRequest, res) => {
    try {
      const parsed = refundSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid refund payload' });
        return;
      }
      const orgId = req.authContext!.organizationId;
      const orderId = req.params['orderId']!;

      const [order] = await db
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.organizationId, orgId)))
        .limit(1);

      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }

      const [refund] = await db
        .insert(refunds)
        .values({
          organizationId: orgId,
          branchId: order.branchId,
          orderId: order.id,
          paymentId: parsed.data.paymentId ?? null,
          amount: parsed.data.amount.toFixed(2),
          currency: order.currency,
          reason: parsed.data.reason,
          approvedByUid: req.user!.uid,
        })
        .returning();

      await db.insert(auditLogs).values({
        organizationId: orgId,
        branchId: order.branchId,
        actorUid: req.user!.uid,
        actorRole: req.authContext!.role,
        action: 'REFUND_ISSUED',
        entityType: 'refund',
        entityId: refund.id,
        metadata: { orderId, amount: parsed.data.amount, reason: parsed.data.reason },
      });

      res.status(201).json({ refund });
    } catch (error) {
      console.error('Issue refund failed:', error);
      res.status(500).json({ error: 'Failed to process refund' });
    }
  });

  router.get('/organizations/:orgId/orders/:orderId/receipt', requireAuth, requireOrgPermission('orders:view'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const orderId = req.params['orderId']!;
      const [order] = await db.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.organizationId, orgId))).limit(1);
      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId)).limit(1);
      const [branch] = await db.select().from(branches).where(eq(branches.id, order.branchId)).limit(1);
      const [settings] = await db.select().from(businessSettings).where(eq(businessSettings.organizationId, orgId)).limit(1);
      const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));

      const preview = buildEscPosReceiptPreview({
        organizationName: org?.name ?? 'RestaurantOS',
        branchName: branch?.name ?? 'Main Branch',
        orderNumber: order.orderNumber,
        channel: order.channel,
        currency: order.currency,
        items: items.map((i) => ({ name: i.productName, qty: i.quantity, total: Number(i.lineTotal) })),
        subtotal: Number(order.subtotal),
        discount: Number(order.discountAmount),
        tax: Number(order.taxAmount),
        total: Number(order.totalAmount),
        paidAmount: Number(order.paidAmount),
        header: settings?.receiptHeader ?? '',
        footer: settings?.receiptFooter ?? '',
        paperWidthMm: settings?.printerPaperWidthMm ?? 80,
      });

      res.json(preview);
    } catch (error) {
      console.error('Receipt generation failed:', error);
      res.status(500).json({ error: 'Failed to generate receipt' });
    }
  });

  // ============================================================================
  // KITCHEN DISPLAY SYSTEM (KitchenFlow)
  // ============================================================================
  router.get('/organizations/:orgId/kds', requireAuth, requireOrgPermission('kds:operate'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const branchId = req.query['branchId'] as string | undefined;
      const cond = [eq(kitchenTickets.organizationId, orgId)];
      if (branchId && branchId !== 'all') cond.push(eq(kitchenTickets.branchId, branchId));

      const tickets = await db.select().from(kitchenTickets).where(and(...cond)).orderBy(desc(kitchenTickets.startedAt)).limit(80);
      const ticketIds = tickets.map((t) => t.id);
      const orderIds = Array.from(new Set(tickets.map((t) => t.orderId)));

      const [tItems, oRows, oiRows] = await Promise.all([
        ticketIds.length > 0 ? db.select().from(kitchenTicketItems).where(inArray(kitchenTicketItems.kitchenTicketId, ticketIds)) : [],
        orderIds.length > 0 ? db.select().from(orders).where(inArray(orders.id, orderIds)) : [],
        orderIds.length > 0 ? db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)) : [],
      ]);

      const orderMap = new Map(oRows.map((o) => [o.id, o]));
      const oiMap = new Map(oiRows.map((oi) => [oi.id, oi]));

      res.json({
        tickets: tickets.map((t) => {
          const ord = orderMap.get(t.orderId);
          return {
            ...t,
            orderNumber: ord?.orderNumber ?? 'ORD',
            channel: ord?.channel ?? 'dine_in',
            orderNotes: ord?.notes ?? null,
            items: tItems
              .filter((ti) => ti.kitchenTicketId === t.id)
              .map((ti) => {
                const oi = oiMap.get(ti.orderItemId);
                return {
                  ...ti,
                  productName: oi?.productName ?? 'Dish',
                  variantName: oi?.variantName ?? null,
                  quantity: oi?.quantity ?? 1,
                  notes: oi?.notes ?? null,
                };
              }),
          };
        }),
      });
    } catch (error) {
      console.error('Load KDS tickets failed:', error);
      res.status(500).json({ error: 'Failed to load kitchen display tickets' });
    }
  });

  router.patch('/organizations/:orgId/kds/tickets/:ticketId/items/:itemId', requireAuth, requireOrgPermission('kds:operate'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const ticketId = req.params['ticketId']!;
      const itemId = req.params['itemId']!;
      const nextStatus = String(req.body?.status ?? 'ready');

      const [ticket] = await db
        .select()
        .from(kitchenTickets)
        .where(and(eq(kitchenTickets.id, ticketId), eq(kitchenTickets.organizationId, orgId)))
        .limit(1);

      if (!ticket) {
        res.status(404).json({ error: 'Kitchen ticket not found' });
        return;
      }

      await db
        .update(kitchenTicketItems)
        .set({ status: nextStatus })
        .where(and(eq(kitchenTicketItems.id, itemId), eq(kitchenTicketItems.kitchenTicketId, ticketId)));

      const allItems = await db
        .select()
        .from(kitchenTicketItems)
        .where(eq(kitchenTicketItems.kitchenTicketId, ticketId));

      const allReady = allItems.every((i) => i.status === 'ready');
      const anyPreparing = allItems.some((i) => i.status === 'preparing' || i.status === 'ready');
      const ticketStatus = allReady ? 'ready' : anyPreparing ? 'preparing' : 'queued';

      const [updatedTicket] = await db
        .update(kitchenTickets)
        .set({ status: ticketStatus, readyAt: allReady ? new Date() : null })
        .where(eq(kitchenTickets.id, ticketId))
        .returning();

      if (allReady) {
        await db
          .update(orders)
          .set({ status: 'ready', updatedAt: new Date() })
          .where(and(eq(orders.id, ticket.orderId), eq(orders.organizationId, orgId)));

        await db.insert(notificationJobs).values({
          organizationId: orgId,
          channel: 'in_app',
          title: 'Order Ready for Pickup/Serve',
          body: `Station ${ticket.stationCode} completed ticket for order.`,
        });
      }

      res.json({ ticket: updatedTicket });
    } catch (error) {
      console.error('Update KDS item failed:', error);
      res.status(500).json({ error: 'Failed to update kitchen ticket item' });
    }
  });

  // ============================================================================
  // OWNER DASHBOARD & PROFIT PULSE
  // ============================================================================
  router.get('/organizations/:orgId/profit-pulse', requireAuth, requireOrgPermission('profit_pulse:view'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const branchId = req.query['branchId'] as string | undefined;
      const fromDate = req.query['from'] as string | undefined;
      const toDate = req.query['to'] as string | undefined;

      const orderCond = [eq(orders.organizationId, orgId)];
      const expCond = [eq(expenses.organizationId, orgId)];
      if (branchId && branchId !== 'all') {
        orderCond.push(eq(orders.branchId, branchId));
        expCond.push(eq(expenses.branchId, branchId));
      }
      if (fromDate) {
        orderCond.push(gte(orders.createdAt, new Date(fromDate)));
        expCond.push(gte(expenses.expenseDate, new Date(fromDate)));
      }
      if (toDate) {
        orderCond.push(lte(orders.createdAt, new Date(toDate)));
        expCond.push(lte(expenses.expenseDate, new Date(toDate)));
      }

      const [orgOrders, orgExpenses, orgBranches] = await Promise.all([
        db.select().from(orders).where(and(...orderCond)),
        db.select().from(expenses).where(and(...expCond)),
        db.select().from(branches).where(and(eq(branches.organizationId, orgId), isNull(branches.deletedAt))),
      ]);

      const orderIds = orgOrders.map((o) => o.id);
      const [oItems, oRefunds] =
        orderIds.length > 0
          ? await Promise.all([
              db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
              db.select().from(refunds).where(inArray(refunds.orderId, orderIds)),
            ])
          : [[], []];

      const refundByOrder = new Map<string, number>();
      for (const r of oRefunds) {
        refundByOrder.set(r.orderId, (refundByOrder.get(r.orderId) ?? 0) + Number(r.amount));
      }

      const summary = calculateProfitPulse(
        orgOrders.map((o) => ({
          id: o.id,
          branchId: o.branchId,
          status: o.status,
          subtotal: Number(o.subtotal),
          discountAmount: Number(o.discountAmount),
          taxAmount: Number(o.taxAmount),
          totalAmount: Number(o.totalAmount),
          refundedAmount: refundByOrder.get(o.id) ?? 0,
          items: oItems
            .filter((i) => i.orderId === o.id)
            .map((i) => ({
              productId: i.productId,
              productName: i.productName,
              quantity: i.quantity,
              lineTotal: Number(i.lineTotal),
              unitRecipeCost: Number(i.unitRecipeCost),
              unitPackagingCost: Number(i.unitPackagingCost),
            })),
        })),
        orgExpenses.map((e) => ({ branchId: e.branchId, amount: Number(e.amount) })),
        orgBranches.map((b) => ({ id: b.id, name: b.name })),
      );

      res.json({ profitPulse: summary });
    } catch (error) {
      console.error('Profit Pulse calculation failed:', error);
      res.status(500).json({ error: 'Failed to calculate Profit Pulse' });
    }
  });

  // ============================================================================
  // PUBLIC CUSTOMER QR ORDERING (Rate Limited & Org-Slug Scoped)
  // ============================================================================
  router.get('/public/qr/:orgSlug/:branchId', rateLimit(60, 60_000), async (req, res) => {
    try {
      const { orgSlug, branchId } = req.params;
      const [org] = await db
        .select()
        .from(organizations)
        .where(and(eq(organizations.slug, orgSlug!), isNull(organizations.deletedAt)))
        .limit(1);

      if (!org) {
        res.status(404).json({ error: 'Restaurant not found' });
        return;
      }

      const [branch] = await db
        .select()
        .from(branches)
        .where(and(eq(branches.id, branchId!), eq(branches.organizationId, org.id)))
        .limit(1);

      if (!branch) {
        res.status(404).json({ error: 'Branch not found' });
        return;
      }

      const [cats, prods, mods, vars] = await Promise.all([
        db.select().from(menuCategories).where(and(eq(menuCategories.organizationId, org.id), isNull(menuCategories.deletedAt))),
        db.select().from(products).where(and(eq(products.organizationId, org.id), eq(products.isAvailable, true), isNull(products.deletedAt))),
        db.select().from(modifiers).where(eq(modifiers.organizationId, org.id)),
        db.select().from(productVariants).where(eq(productVariants.organizationId, org.id)),
      ]);

      res.json({
        restaurant: { id: org.id, name: org.name, slug: org.slug, currency: branch.currency, taxRatePercent: branch.taxRatePercent },
        branch: { id: branch.id, name: branch.name, city: branch.city },
        categories: cats,
        products: prods,
        modifiers: mods,
        variants: vars,
      });
    } catch (error) {
      console.error('Load QR menu failed:', error);
      res.status(500).json({ error: 'Failed to load digital menu' });
    }
  });

  router.post('/public/qr/:orgSlug/:branchId/orders', rateLimit(20, 60_000), async (req, res) => {
    try {
      const { orgSlug, branchId } = req.params;
      const [org] = await db
        .select()
        .from(organizations)
        .where(and(eq(organizations.slug, orgSlug!), isNull(organizations.deletedAt)))
        .limit(1);

      if (!org) {
        res.status(404).json({ error: 'Restaurant not found' });
        return;
      }

      const parsed = createOrderSchema.safeParse({
        ...req.body,
        branchId,
        channel: 'qr_ordering',
        createdOffline: false,
      });
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid QR order submission', details: parsed.error.flatten() });
        return;
      }

      const result = await createOrReplayOrder({
        organizationId: org.id,
        actorUid: 'qr_guest',
        actorRole: 'customer',
        input: parsed.data,
      });

      res.status(201).json({
        order: {
          id: result.order.id,
          orderNumber: result.order.orderNumber,
          status: result.order.status,
          totalAmount: result.order.totalAmount,
          currency: result.order.currency,
        },
      });
    } catch (error) {
      console.error('QR order failed:', error);
      res.status(500).json({ error: 'Failed to submit QR order' });
    }
  });

  router.get('/public/qr/orders/:orderId', rateLimit(60, 60_000), async (req, res) => {
    try {
      const [order] = await db
        .select({
          id: orders.id,
          orderNumber: orders.orderNumber,
          status: orders.status,
          totalAmount: orders.totalAmount,
          currency: orders.currency,
          createdAt: orders.createdAt,
        })
        .from(orders)
        .where(eq(orders.id, req.params['orderId']!))
        .limit(1);

      if (!order) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      res.json({ order });
    } catch (error) {
      console.error('QR order status failed:', error);
      res.status(500).json({ error: 'Failed to fetch order status' });
    }
  });

  // Register Inventory, Purchasing, Tables, Customers, Employees, Finance, Sync, AI, and Settings routes
  registerOpsRoutes(router);

  return router;
}
