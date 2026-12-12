import type { Router } from 'express';
import { and, desc, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  aiUsageLogs,
  attendance,
  auditLogs,
  branches,
  businessSettings,
  cashSessions,
  cashTransactions,
  customers,
  dataConflicts,
  deviceCursors,
  devices,
  employees,
  employeeShifts,
  expenses,
  goodsReceipts,
  ingredients,
  integrationAccounts,
  licenses,
  loyaltyAccounts,
  loyaltyTransactions,
  notificationJobs,
  orderItems,
  orders,
  products,
  purchaseOrderItems,
  purchaseOrders,
  refunds,
  reservations,
  stockMovements,
  suppliers,
  syncEvents,
  tables,
  wasteRecords,
} from '../db/schema.ts';
import { rateLimit, requireAuth, requireOrgPermission, type AuthRequest } from '../middleware/auth.ts';
import {
  aiQuerySchema,
  createExpenseSchema,
  createIngredientSchema,
  createOrderSchema,
  licenseActivateSchema,
  stockMovementSchema,
} from '../shared/validation.ts';
import { createOrReplayOrder } from './orderService.ts';
import { calculateProfitPulse } from '../shared/business-rules.ts';
import { queryRestaurantIntelligence } from './gemini.ts';
import { getDefaultIntegrationAdapters } from './adapters.ts';
import { generateLicenseKey, signOfflineLicenseToken } from './licensing.ts';

export function registerOpsRoutes(router: Router) {
  // ============================================================================
  // INVENTORY, WASTAGE, TRANSFERS & LIVE MENU GUARDIAN
  // ============================================================================
  router.get('/organizations/:orgId/inventory', requireAuth, requireOrgPermission('inventory:view'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const branchId = req.query['branchId'] as string | undefined;

      const ingCond = [eq(ingredients.organizationId, orgId), isNull(ingredients.deletedAt)];
      const movCond = [eq(stockMovements.organizationId, orgId)];
      const wasteCond = [eq(wasteRecords.organizationId, orgId)];
      if (branchId && branchId !== 'all') {
        ingCond.push(eq(ingredients.branchId, branchId));
        movCond.push(eq(stockMovements.branchId, branchId));
        wasteCond.push(eq(wasteRecords.branchId, branchId));
      }

      const [ingRows, movRows, wasteRows, guardianProds, notifRows] = await Promise.all([
        db.select().from(ingredients).where(and(...ingCond)),
        db.select().from(stockMovements).where(and(...movCond)).orderBy(desc(stockMovements.createdAt)).limit(80),
        db.select().from(wasteRecords).where(and(...wasteCond)).orderBy(desc(wasteRecords.createdAt)).limit(50),
        db.select().from(products).where(and(eq(products.organizationId, orgId), isNull(products.deletedAt))),
        db.select().from(notificationJobs).where(eq(notificationJobs.organizationId, orgId)).orderBy(desc(notificationJobs.createdAt)).limit(20),
      ]);

      const lowStock = ingRows.filter((i) => Number(i.currentStock) <= Number(i.reorderPoint));
      const valuation = ingRows.reduce((acc, i) => acc + Number(i.currentStock) * Number(i.unitCost), 0);
      const guardianImpacted = guardianProds.filter((p) => p.guardianStatus !== 'ok' || !p.isAvailable);

      res.json({
        ingredients: ingRows,
        movements: movRows,
        wasteRecords: wasteRows,
        lowStockCount: lowStock.length,
        inventoryValuation: Number(valuation.toFixed(2)),
        guardianImpacted,
        notifications: notifRows,
      });
    } catch (error) {
      console.error('Load inventory failed:', error);
      res.status(500).json({ error: 'Failed to load inventory' });
    }
  });

  router.post('/organizations/:orgId/inventory/ingredients', requireAuth, requireOrgPermission('inventory:manage'), async (req: AuthRequest, res) => {
    try {
      const parsed = createIngredientSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid ingredient data', details: parsed.error.flatten() });
        return;
      }
      const d = parsed.data;
      const orgId = req.authContext!.organizationId;
      const [ingredient] = await db
        .insert(ingredients)
        .values({
          organizationId: orgId,
          branchId: d.branchId,
          name: d.name,
          unit: d.unit,
          currentStock: d.currentStock.toFixed(3),
          reorderPoint: d.reorderPoint.toFixed(3),
          unitCost: d.unitCost.toFixed(2),
        })
        .returning();
      res.status(201).json({ ingredient });
    } catch (error) {
      console.error('Create ingredient failed:', error);
      res.status(500).json({ error: 'Failed to add ingredient' });
    }
  });

  router.post('/organizations/:orgId/inventory/movements', requireAuth, requireOrgPermission('inventory:manage'), async (req: AuthRequest, res) => {
    try {
      const parsed = stockMovementSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid stock movement', details: parsed.error.flatten() });
        return;
      }
      const d = parsed.data;
      const orgId = req.authContext!.organizationId;

      const result = await db.transaction(async (tx) => {
        const [existingMov] = await tx
          .select()
          .from(stockMovements)
          .where(and(eq(stockMovements.organizationId, orgId), eq(stockMovements.idempotencyKey, d.idempotencyKey)))
          .limit(1);

        if (existingMov) return { movement: existingMov, deduplicated: true };

        const [ing] = await tx
          .select()
          .from(ingredients)
          .where(and(eq(ingredients.id, d.ingredientId), eq(ingredients.organizationId, orgId)))
          .limit(1);

        if (!ing) throw new Error('INGREDIENT_NOT_FOUND');

        const signedDelta =
          d.movementType === 'waste' || d.movementType === 'damaged' || d.movementType === 'transfer_out'
            ? -Math.abs(d.quantityDelta)
            : d.quantityDelta;

        const [mov] = await tx
          .insert(stockMovements)
          .values({
            organizationId: orgId,
            branchId: d.branchId,
            ingredientId: ing.id,
            movementType: d.movementType,
            quantityDelta: signedDelta.toFixed(3),
            unitCost: ing.unitCost,
            referenceType: d.movementType === 'transfer_out' ? 'transfer' : 'manual',
            idempotencyKey: d.idempotencyKey,
            notes: d.notes ?? null,
            createdByUid: req.user!.uid,
          })
          .returning();

        const [updatedIng] = await tx
          .update(ingredients)
          .set({
            currentStock: sql`GREATEST(0, ${ingredients.currentStock} + ${signedDelta.toFixed(3)}::numeric)`,
            updatedAt: new Date(),
          })
          .where(eq(ingredients.id, ing.id))
          .returning();

        if (d.movementType === 'waste' || d.movementType === 'damaged') {
          const absQty = Math.abs(signedDelta);
          await tx.insert(wasteRecords).values({
            organizationId: orgId,
            branchId: d.branchId,
            ingredientId: ing.id,
            quantity: absQty.toFixed(3),
            estimatedCost: (absQty * Number(ing.unitCost)).toFixed(2),
            reason: d.reason ?? d.movementType,
            createdByUid: req.user!.uid,
          });
        }

        // Atomic inter-branch stock transfer
        if (d.movementType === 'transfer_out' && d.targetBranchId) {
          const transferQty = Math.abs(signedDelta);
          const [targetIng] = await tx
            .select()
            .from(ingredients)
            .where(
              and(
                eq(ingredients.organizationId, orgId),
                eq(ingredients.branchId, d.targetBranchId),
                eq(ingredients.name, ing.name),
              ),
            )
            .limit(1);

          let destIngId = targetIng?.id;
          if (!destIngId) {
            const [createdTarget] = await tx
              .insert(ingredients)
              .values({
                organizationId: orgId,
                branchId: d.targetBranchId,
                name: ing.name,
                sku: ing.sku,
                unit: ing.unit,
                currentStock: transferQty.toFixed(3),
                reorderPoint: ing.reorderPoint,
                unitCost: ing.unitCost,
                currency: ing.currency,
              })
              .returning();
            destIngId = createdTarget.id;
          } else {
            await tx
              .update(ingredients)
              .set({
                currentStock: sql`${ingredients.currentStock} + ${transferQty.toFixed(3)}::numeric`,
                updatedAt: new Date(),
              })
              .where(eq(ingredients.id, destIngId));
          }

          await tx.insert(stockMovements).values({
            organizationId: orgId,
            branchId: d.targetBranchId,
            ingredientId: destIngId,
            movementType: 'transfer_in',
            quantityDelta: transferQty.toFixed(3),
            unitCost: ing.unitCost,
            referenceType: 'transfer',
            referenceId: mov.id,
            idempotencyKey: `${d.idempotencyKey}:in`,
            notes: `Transfer in from branch ${d.branchId}`,
            createdByUid: req.user!.uid,
          });
        }

        return { movement: mov, ingredient: updatedIng, deduplicated: false };
      });

      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (error) {
      if (error instanceof Error && error.message === 'INGREDIENT_NOT_FOUND') {
        res.status(404).json({ error: 'Ingredient not found' });
        return;
      }
      console.error('Stock movement failed:', error);
      res.status(500).json({ error: 'Failed to record stock movement' });
    }
  });

  router.post('/organizations/:orgId/inventory/guardian/resolve', requireAuth, requireOrgPermission('menu:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const productId = String(req.body?.productId ?? '');
      const action = String(req.body?.action ?? 'pause'); // pause | restore

      const [updated] = await db
        .update(products)
        .set({
          isAvailable: action === 'restore',
          guardianStatus: action === 'restore' ? 'ok' : 'suspended',
          updatedAt: new Date(),
        })
        .where(and(eq(products.id, productId), eq(products.organizationId, orgId)))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Product not found' });
        return;
      }

      await db.insert(auditLogs).values({
        organizationId: orgId,
        actorUid: req.user!.uid,
        actorRole: req.authContext!.role,
        action: action === 'restore' ? 'GUARDIAN_RESTORED' : 'GUARDIAN_PAUSED',
        entityType: 'product',
        entityId: productId,
        metadata: { productName: updated.name },
      });

      res.json({ product: updated });
    } catch (error) {
      console.error('Guardian resolve failed:', error);
      res.status(500).json({ error: 'Failed to update Live Menu Guardian status' });
    }
  });

  // ============================================================================
  // SUPPLIERS & PURCHASING
  // ============================================================================
  router.get('/organizations/:orgId/purchasing', requireAuth, requireOrgPermission('purchasing:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const [supRows, poRows, receiptRows] = await Promise.all([
        db.select().from(suppliers).where(eq(suppliers.organizationId, orgId)),
        db.select().from(purchaseOrders).where(eq(purchaseOrders.organizationId, orgId)).orderBy(desc(purchaseOrders.orderedAt)),
        db.select().from(goodsReceipts).where(eq(goodsReceipts.organizationId, orgId)).orderBy(desc(goodsReceipts.receivedAt)),
      ]);
      const poIds = poRows.map((p) => p.id);
      const poItems = poIds.length > 0 ? await db.select().from(purchaseOrderItems).where(inArray(purchaseOrderItems.purchaseOrderId, poIds)) : [];
      res.json({
        suppliers: supRows,
        purchaseOrders: poRows.map((po) => ({ ...po, items: poItems.filter((i) => i.purchaseOrderId === po.id) })),
        receipts: receiptRows,
      });
    } catch (error) {
      console.error('Load purchasing failed:', error);
      res.status(500).json({ error: 'Failed to load purchasing records' });
    }
  });

  router.post('/organizations/:orgId/purchasing/suppliers', requireAuth, requireOrgPermission('purchasing:manage'), async (req: AuthRequest, res) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      if (!name) {
        res.status(400).json({ error: 'Supplier name is required' });
        return;
      }
      const [supplier] = await db
        .insert(suppliers)
        .values({
          organizationId: req.authContext!.organizationId,
          name,
          contactPerson: req.body?.contactPerson ?? null,
          phone: req.body?.phone ?? null,
          email: req.body?.email ?? null,
          address: req.body?.address ?? null,
        })
        .returning();
      res.status(201).json({ supplier });
    } catch (error) {
      console.error('Create supplier failed:', error);
      res.status(500).json({ error: 'Failed to create supplier' });
    }
  });

  router.post('/organizations/:orgId/purchasing/purchase-orders', requireAuth, requireOrgPermission('purchasing:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const { branchId, supplierId, items } = req.body as {
        branchId: string;
        supplierId: string;
        items: Array<{ ingredientId: string; quantityOrdered: number; unitCost: number }>;
      };
      if (!branchId || !supplierId || !Array.isArray(items) || items.length === 0) {
        res.status(400).json({ error: 'Branch, supplier, and at least one item are required' });
        return;
      }
      const totalCost = items.reduce((acc, it) => acc + Number(it.quantityOrdered) * Number(it.unitCost), 0);
      const poNumber = `PO-${Date.now().toString().slice(-6)}`;

      const [po] = await db
        .insert(purchaseOrders)
        .values({
          organizationId: orgId,
          branchId,
          supplierId,
          poNumber,
          status: 'ordered',
          totalCost: totalCost.toFixed(2),
        })
        .returning();

      await db.insert(purchaseOrderItems).values(
        items.map((it) => ({
          purchaseOrderId: po.id,
          ingredientId: it.ingredientId,
          quantityOrdered: Number(it.quantityOrdered).toFixed(3),
          unitCost: Number(it.unitCost).toFixed(2),
        })),
      );
      res.status(201).json({ purchaseOrder: po });
    } catch (error) {
      console.error('Create PO failed:', error);
      res.status(500).json({ error: 'Failed to create purchase order' });
    }
  });

  router.post('/organizations/:orgId/purchasing/purchase-orders/:poId/receive', requireAuth, requireOrgPermission('purchasing:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const poId = req.params['poId']!;

      const receipt = await db.transaction(async (tx) => {
        const [po] = await tx
          .select()
          .from(purchaseOrders)
          .where(and(eq(purchaseOrders.id, poId), eq(purchaseOrders.organizationId, orgId)))
          .limit(1);
        if (!po) throw new Error('PO_NOT_FOUND');
        if (po.status === 'received') throw new Error('PO_ALREADY_RECEIVED');

        const items = await tx.select().from(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, po.id));

        for (const it of items) {
          const qty = Number(it.quantityOrdered);
          await tx
            .update(purchaseOrderItems)
            .set({ quantityReceived: qty.toFixed(3) })
            .where(eq(purchaseOrderItems.id, it.id));

          await tx.insert(stockMovements).values({
            organizationId: orgId,
            branchId: po.branchId,
            ingredientId: it.ingredientId,
            movementType: 'purchase_in',
            quantityDelta: qty.toFixed(3),
            unitCost: it.unitCost,
            referenceType: 'purchase_order',
            referenceId: po.id,
            idempotencyKey: `po:${po.id}:ing:${it.ingredientId}`,
            notes: `Goods received for ${po.poNumber}`,
            createdByUid: req.user!.uid,
          });

          await tx
            .update(ingredients)
            .set({
              currentStock: sql`${ingredients.currentStock} + ${qty.toFixed(3)}::numeric`,
              unitCost: it.unitCost,
              updatedAt: new Date(),
            })
            .where(eq(ingredients.id, it.ingredientId));
        }

        await tx
          .update(purchaseOrders)
          .set({ status: 'received', receivedAt: new Date() })
          .where(eq(purchaseOrders.id, po.id));

        const [gr] = await tx
          .insert(goodsReceipts)
          .values({
            organizationId: orgId,
            branchId: po.branchId,
            purchaseOrderId: po.id,
            receivedByUid: req.user!.uid,
            invoiceNumber: req.body?.invoiceNumber ?? po.poNumber,
            notes: req.body?.notes ?? null,
          })
          .returning();

        return gr;
      });

      res.status(201).json({ goodsReceipt: receipt });
    } catch (error) {
      console.error('Receive PO failed:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to receive purchase order' });
    }
  });

  // ============================================================================
  // TABLES & RESERVATIONS
  // ============================================================================
  router.get('/organizations/:orgId/tables', requireAuth, requireOrgPermission('tables:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const branchId = req.query['branchId'] as string | undefined;
      const tCond = [eq(tables.organizationId, orgId)];
      const rCond = [eq(reservations.organizationId, orgId)];
      if (branchId && branchId !== 'all') {
        tCond.push(eq(tables.branchId, branchId));
        rCond.push(eq(reservations.branchId, branchId));
      }
      const [tableRows, resRows] = await Promise.all([
        db.select().from(tables).where(and(...tCond)),
        db.select().from(reservations).where(and(...rCond)).orderBy(desc(reservations.reservedFor)),
      ]);
      res.json({ tables: tableRows, reservations: resRows });
    } catch (error) {
      console.error('Load tables failed:', error);
      res.status(500).json({ error: 'Failed to load tables & reservations' });
    }
  });

  router.post('/organizations/:orgId/tables/transfer', requireAuth, requireOrgPermission('tables:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const { fromTableId, toTableId } = req.body as { fromTableId: string; toTableId: string };
      await db.transaction(async (tx) => {
        const [fromTbl] = await tx.select().from(tables).where(and(eq(tables.id, fromTableId), eq(tables.organizationId, orgId))).limit(1);
        const [toTbl] = await tx.select().from(tables).where(and(eq(tables.id, toTableId), eq(tables.organizationId, orgId))).limit(1);
        if (!fromTbl || !toTbl) throw new Error('TABLE_NOT_FOUND');

        if (fromTbl.activeOrderId) {
          await tx.update(orders).set({ tableId: toTbl.id, updatedAt: new Date() }).where(eq(orders.id, fromTbl.activeOrderId));
        }
        await tx.update(tables).set({ status: 'available', activeOrderId: null }).where(eq(tables.id, fromTbl.id));
        await tx.update(tables).set({ status: 'occupied', activeOrderId: fromTbl.activeOrderId }).where(eq(tables.id, toTbl.id));
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('Transfer table failed:', error);
      res.status(500).json({ error: 'Failed to transfer table' });
    }
  });

  router.post('/organizations/:orgId/tables/merge', requireAuth, requireOrgPermission('tables:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const { primaryTableId, secondaryTableId } = req.body as { primaryTableId: string; secondaryTableId: string };
      await db
        .update(tables)
        .set({ status: 'merged', mergedIntoTableId: primaryTableId })
        .where(and(eq(tables.id, secondaryTableId), eq(tables.organizationId, orgId)));
      res.json({ ok: true });
    } catch (error) {
      console.error('Merge tables failed:', error);
      res.status(500).json({ error: 'Failed to merge tables' });
    }
  });

  router.post('/organizations/:orgId/reservations', requireAuth, requireOrgPermission('tables:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const { branchId, tableId, customerName, customerPhone, partySize, reservedFor, notes } = req.body;
      const [reservation] = await db
        .insert(reservations)
        .values({
          organizationId: orgId,
          branchId,
          tableId: tableId ?? null,
          customerName,
          customerPhone,
          partySize: Number(partySize),
          reservedFor: new Date(reservedFor),
          notes: notes ?? null,
        })
        .returning();
      res.status(201).json({ reservation });
    } catch (error) {
      console.error('Create reservation failed:', error);
      res.status(500).json({ error: 'Failed to create reservation' });
    }
  });

  // ============================================================================
  // CUSTOMERS, EMPLOYEES & FINANCE
  // ============================================================================
  router.get('/organizations/:orgId/customers', requireAuth, requireOrgPermission('customers:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const [custRows, loyRows] = await Promise.all([
        db.select().from(customers).where(eq(customers.organizationId, orgId)),
        db.select().from(loyaltyAccounts).where(eq(loyaltyAccounts.organizationId, orgId)),
      ]);
      const loyMap = new Map(loyRows.map((l) => [l.customerId, l]));
      res.json({
        customers: custRows.map((c) => ({ ...c, loyalty: loyMap.get(c.id) ?? null })),
      });
    } catch (error) {
      console.error('Load customers failed:', error);
      res.status(500).json({ error: 'Failed to load customers' });
    }
  });

  router.post('/organizations/:orgId/customers', requireAuth, requireOrgPermission('customers:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const { fullName, phone, email, preferences, marketingConsent } = req.body;
      const [customer] = await db
        .insert(customers)
        .values({
          organizationId: orgId,
          fullName,
          phone,
          email: email ?? null,
          preferences: preferences ?? null,
          marketingConsent: Boolean(marketingConsent),
        })
        .returning();
      await db.insert(loyaltyAccounts).values({ organizationId: orgId, customerId: customer.id, pointsBalance: 50, tier: 'bronze' });
      res.status(201).json({ customer });
    } catch (error) {
      console.error('Create customer failed:', error);
      res.status(500).json({ error: 'Failed to add customer' });
    }
  });

  router.post('/organizations/:orgId/customers/:customerId/loyalty', requireAuth, requireOrgPermission('customers:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const customerId = req.params['customerId']!;
      const delta = Number(req.body?.pointsDelta ?? 0);
      const reason = String(req.body?.reason ?? 'Manual adjustment');

      const [account] = await db
        .select()
        .from(loyaltyAccounts)
        .where(and(eq(loyaltyAccounts.customerId, customerId), eq(loyaltyAccounts.organizationId, orgId)))
        .limit(1);

      if (!account) {
        res.status(404).json({ error: 'Loyalty account not found' });
        return;
      }

      const nextPoints = Math.max(0, account.pointsBalance + delta);
      const nextTier = nextPoints >= 1000 ? 'royal' : nextPoints >= 500 ? 'gold' : nextPoints >= 200 ? 'silver' : 'bronze';

      const [updated] = await db
        .update(loyaltyAccounts)
        .set({ pointsBalance: nextPoints, tier: nextTier, updatedAt: new Date() })
        .where(eq(loyaltyAccounts.id, account.id))
        .returning();

      await db.insert(loyaltyTransactions).values({
        organizationId: orgId,
        loyaltyAccountId: account.id,
        pointsDelta: delta,
        reason,
      });

      res.json({ loyaltyAccount: updated });
    } catch (error) {
      console.error('Loyalty update failed:', error);
      res.status(500).json({ error: 'Failed to update loyalty points' });
    }
  });

  router.get('/organizations/:orgId/employees', requireAuth, requireOrgPermission('employees:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const [empRows, shiftRows, attRows] = await Promise.all([
        db.select().from(employees).where(eq(employees.organizationId, orgId)),
        db.select().from(employeeShifts).where(eq(employeeShifts.organizationId, orgId)),
        db.select().from(attendance).where(eq(attendance.organizationId, orgId)).orderBy(desc(attendance.clockInAt)).limit(50),
      ]);
      res.json({ employees: empRows, shifts: shiftRows, attendance: attRows });
    } catch (error) {
      console.error('Load employees failed:', error);
      res.status(500).json({ error: 'Failed to load employee records' });
    }
  });

  router.post('/organizations/:orgId/employees', requireAuth, requireOrgPermission('employees:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const { branchId, fullName, role, phone, hourlyRate } = req.body;
      const [emp] = await db
        .insert(employees)
        .values({
          organizationId: orgId,
          branchId,
          fullName,
          role,
          phone: phone ?? null,
          hourlyRate: Number(hourlyRate ?? 0).toFixed(2),
        })
        .returning();
      res.status(201).json({ employee: emp });
    } catch (error) {
      console.error('Create employee failed:', error);
      res.status(500).json({ error: 'Failed to add employee' });
    }
  });

  router.post('/organizations/:orgId/employees/:employeeId/attendance', requireAuth, requireOrgPermission('employees:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const employeeId = req.params['employeeId']!;
      const { branchId, action } = req.body as { branchId: string; action: 'clock_in' | 'clock_out' };
      if (action === 'clock_in') {
        const [record] = await db
          .insert(attendance)
          .values({ organizationId: orgId, branchId, employeeId, status: 'present' })
          .returning();
        res.status(201).json({ attendance: record });
      } else {
        const [latest] = await db
          .select()
          .from(attendance)
          .where(and(eq(attendance.employeeId, employeeId), eq(attendance.organizationId, orgId), isNull(attendance.clockOutAt)))
          .orderBy(desc(attendance.clockInAt))
          .limit(1);
        if (!latest) {
          res.status(404).json({ error: 'No active clock-in found' });
          return;
        }
        const [updated] = await db
          .update(attendance)
          .set({ clockOutAt: new Date() })
          .where(eq(attendance.id, latest.id))
          .returning();
        res.json({ attendance: updated });
      }
    } catch (error) {
      console.error('Attendance update failed:', error);
      res.status(500).json({ error: 'Failed to record attendance' });
    }
  });

  router.get('/organizations/:orgId/finance', requireAuth, requireOrgPermission('finance:view'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const branchId = req.query['branchId'] as string | undefined;
      const expCond = [eq(expenses.organizationId, orgId)];
      const csCond = [eq(cashSessions.organizationId, orgId)];
      if (branchId && branchId !== 'all') {
        expCond.push(eq(expenses.branchId, branchId));
        csCond.push(eq(cashSessions.branchId, branchId));
      }

      const [expRows, sessionRows, txRows] = await Promise.all([
        db.select().from(expenses).where(and(...expCond)).orderBy(desc(expenses.expenseDate)),
        db.select().from(cashSessions).where(and(...csCond)).orderBy(desc(cashSessions.openedAt)).limit(20),
        db.select().from(cashTransactions).where(eq(cashTransactions.organizationId, orgId)).orderBy(desc(cashTransactions.createdAt)).limit(50),
      ]);

      res.json({ expenses: expRows, cashSessions: sessionRows, cashTransactions: txRows });
    } catch (error) {
      console.error('Load finance failed:', error);
      res.status(500).json({ error: 'Failed to load financial records' });
    }
  });

  router.post('/organizations/:orgId/finance/expenses', requireAuth, requireOrgPermission('finance:manage'), async (req: AuthRequest, res) => {
    try {
      const parsed = createExpenseSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid expense payload' });
        return;
      }
      const orgId = req.authContext!.organizationId;
      const [expense] = await db
        .insert(expenses)
        .values({
          organizationId: orgId,
          branchId: parsed.data.branchId,
          categoryName: parsed.data.categoryName,
          description: parsed.data.description,
          amount: parsed.data.amount.toFixed(2),
          recordedByUid: req.user!.uid,
        })
        .returning();
      res.status(201).json({ expense });
    } catch (error) {
      console.error('Create expense failed:', error);
      res.status(500).json({ error: 'Failed to record expense' });
    }
  });

  router.post('/organizations/:orgId/finance/cash-sessions/open', requireAuth, requireOrgPermission('pos:operate'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const branchId = String(req.body?.branchId ?? '');
      const openingBalance = Number(req.body?.openingBalance ?? 0);

      const [session] = await db
        .insert(cashSessions)
        .values({
          organizationId: orgId,
          branchId,
          openedByUid: req.user!.uid,
          openingBalance: openingBalance.toFixed(2),
          status: 'open',
        })
        .returning();

      res.status(201).json({ cashSession: session });
    } catch (error) {
      console.error('Open cash session failed:', error);
      res.status(500).json({ error: 'Failed to open cash session' });
    }
  });

  router.post('/organizations/:orgId/finance/cash-sessions/:sessionId/close', requireAuth, requireOrgPermission('finance:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const sessionId = req.params['sessionId']!;
      const actualClosing = Number(req.body?.actualClosingBalance ?? 0);

      const [session] = await db
        .select()
        .from(cashSessions)
        .where(and(eq(cashSessions.id, sessionId), eq(cashSessions.organizationId, orgId)))
        .limit(1);

      if (!session) {
        res.status(404).json({ error: 'Cash session not found' });
        return;
      }

      const txs = await db.select().from(cashTransactions).where(eq(cashTransactions.cashSessionId, sessionId));
      const netCashFlow = txs.reduce((acc, t) => {
        const amt = Number(t.amount);
        return t.transactionType === 'sale_in' || t.transactionType === 'cash_in' ? acc + amt : acc - amt;
      }, 0);
      const expected = Number(session.openingBalance) + netCashFlow;

      const [closed] = await db
        .update(cashSessions)
        .set({
          status: 'closed',
          closedByUid: req.user!.uid,
          expectedClosingBalance: expected.toFixed(2),
          actualClosingBalance: actualClosing.toFixed(2),
          closedAt: new Date(),
        })
        .where(eq(cashSessions.id, sessionId))
        .returning();

      res.json({ cashSession: closed });
    } catch (error) {
      console.error('Close cash session failed:', error);
      res.status(500).json({ error: 'Failed to close cash session' });
    }
  });

  // ============================================================================
  // OFFLINE SYNC ENGINE (Batch Queue, Idempotency & Conflict Detection)
  // ============================================================================
  router.get('/organizations/:orgId/sync/status', requireAuth, requireOrgPermission('orders:view'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const [events, conflicts, deviceRows] = await Promise.all([
        db.select().from(syncEvents).where(eq(syncEvents.organizationId, orgId)).orderBy(desc(syncEvents.processedAt)).limit(40),
        db.select().from(dataConflicts).where(eq(dataConflicts.organizationId, orgId)).orderBy(desc(dataConflicts.createdAt)).limit(20),
        db.select().from(devices).where(eq(devices.organizationId, orgId)),
      ]);
      res.json({ events, conflicts, devices: deviceRows });
    } catch (error) {
      console.error('Load sync status failed:', error);
      res.status(500).json({ error: 'Failed to load synchronization status' });
    }
  });

  router.post('/organizations/:orgId/sync', requireAuth, requireOrgPermission('pos:operate'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const { deviceId, branchId, events } = req.body as {
        deviceId: string;
        branchId: string;
        events: Array<{ idempotencyKey: string; eventType: string; payload: Record<string, unknown> }>;
      };

      if (!Array.isArray(events)) {
        res.status(400).json({ error: 'Events array required' });
        return;
      }

      const acknowledgements: Array<{ idempotencyKey: string; status: string; orderId?: string }> = [];

      for (const ev of events) {
        const [alreadySynced] = await db
          .select()
          .from(syncEvents)
          .where(and(eq(syncEvents.organizationId, orgId), eq(syncEvents.idempotencyKey, ev.idempotencyKey)))
          .limit(1);

        if (alreadySynced) {
          acknowledgements.push({ idempotencyKey: ev.idempotencyKey, status: 'acknowledged' });
          continue;
        }

        if (ev.eventType === 'CREATE_ORDER') {
          const parsed = createOrderSchema.safeParse({
            ...ev.payload,
            idempotencyKey: ev.idempotencyKey,
            createdOffline: true,
          });
          if (!parsed.success) {
            await db.insert(dataConflicts).values({
              organizationId: orgId,
              branchId,
              entityType: 'order',
              entityId: String(ev.payload['id'] ?? ev.idempotencyKey),
              conflictReason: 'Validation mismatch during offline order sync',
              clientPayload: ev.payload,
              serverPayload: { error: parsed.error.flatten() },
            });
            acknowledgements.push({ idempotencyKey: ev.idempotencyKey, status: 'conflict' });
            continue;
          }

          const resOrder = await createOrReplayOrder({
            organizationId: orgId,
            actorUid: req.user!.uid,
            actorRole: req.authContext!.role,
            input: parsed.data,
          });

          await db.insert(syncEvents).values({
            organizationId: orgId,
            branchId,
            deviceId: deviceId || null,
            eventType: ev.eventType,
            idempotencyKey: ev.idempotencyKey,
            status: 'acknowledged',
            payload: ev.payload,
          });

          acknowledgements.push({
            idempotencyKey: ev.idempotencyKey,
            status: 'acknowledged',
            orderId: resOrder.order.id,
          });
        } else if (ev.eventType === 'UPDATE_ORDER_STATUS') {
          const orderId = String(ev.payload['orderId'] ?? '');
          const nextStatus = String(ev.payload['status'] ?? '');
          const [existingOrder] = await db
            .select()
            .from(orders)
            .where(and(eq(orders.id, orderId), eq(orders.organizationId, orgId)))
            .limit(1);

          if (existingOrder && existingOrder.status === 'completed' && nextStatus !== 'completed') {
            await db.insert(dataConflicts).values({
              organizationId: orgId,
              branchId,
              entityType: 'order',
              entityId: orderId,
              conflictReason: 'Offline terminal attempted to mutate an already completed order.',
              clientPayload: ev.payload,
              serverPayload: existingOrder as unknown as Record<string, unknown>,
            });
            acknowledgements.push({ idempotencyKey: ev.idempotencyKey, status: 'conflict' });
            continue;
          }

          if (existingOrder) {
            await db.update(orders).set({ status: nextStatus, updatedAt: new Date() }).where(eq(orders.id, orderId));
          }
          await db.insert(syncEvents).values({
            organizationId: orgId,
            branchId,
            deviceId: deviceId || null,
            eventType: ev.eventType,
            idempotencyKey: ev.idempotencyKey,
            status: 'acknowledged',
            payload: ev.payload,
          });
          acknowledgements.push({ idempotencyKey: ev.idempotencyKey, status: 'acknowledged' });
        }
      }

      if (deviceId) {
        await db
          .insert(deviceCursors)
          .values({ organizationId: orgId, deviceId, lastPulledAt: new Date() })
          .onConflictDoUpdate({ target: deviceCursors.deviceId, set: { lastPulledAt: new Date() } });
      }

      res.json({ acknowledgements, syncedAt: new Date().toISOString() });
    } catch (error) {
      console.error('Offline sync processing failed:', error);
      res.status(500).json({ error: 'Sync batch processing failed' });
    }
  });

  // ============================================================================
  // RESTAURANT INTELLIGENCE AI (Gemini Backend-Mediated)
  // ============================================================================
  router.post('/organizations/:orgId/ai/query', requireAuth, requireOrgPermission('ai:query'), rateLimit(15, 60_000), async (req: AuthRequest, res) => {
    try {
      const parsed = aiQuerySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid AI query payload' });
        return;
      }
      const orgId = req.authContext!.organizationId;
      const now = new Date();
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

      const [orgRow] = await db.select().from(orders).where(eq(orders.organizationId, orgId)).limit(1);
      void orgRow;
      const [allBranches, allOrders, allExpenses, allIngs, allWaste] = await Promise.all([
        db.select().from(branches).where(and(eq(branches.organizationId, orgId), isNull(branches.deletedAt))),
        db.select().from(orders).where(and(eq(orders.organizationId, orgId), gte(orders.createdAt, fourteenDaysAgo))),
        db.select().from(expenses).where(and(eq(expenses.organizationId, orgId), gte(expenses.expenseDate, fourteenDaysAgo))),
        db.select().from(ingredients).where(and(eq(ingredients.organizationId, orgId), isNull(ingredients.deletedAt))),
        db.select().from(wasteRecords).where(and(eq(wasteRecords.organizationId, orgId), gte(wasteRecords.createdAt, fourteenDaysAgo))),
      ]);

      const orderIds = allOrders.map((o) => o.id);
      const [oItems, oRefunds] =
        orderIds.length > 0
          ? await Promise.all([
              db.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
              db.select().from(refunds).where(inArray(refunds.orderId, orderIds)),
            ])
          : [[], []];

      const refundMap = new Map<string, number>();
      for (const r of oRefunds) refundMap.set(r.orderId, (refundMap.get(r.orderId) ?? 0) + Number(r.amount));

      const curOrders = allOrders.filter((o) => new Date(o.createdAt) >= sevenDaysAgo);
      const prevOrders = allOrders.filter((o) => new Date(o.createdAt) < sevenDaysAgo);

      const mapOrders = (list: typeof allOrders) =>
        list.map((o) => ({
          id: o.id,
          branchId: o.branchId,
          status: o.status,
          subtotal: Number(o.subtotal),
          discountAmount: Number(o.discountAmount),
          taxAmount: Number(o.taxAmount),
          totalAmount: Number(o.totalAmount),
          refundedAmount: refundMap.get(o.id) ?? 0,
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
        }));

      const curExp = allExpenses.filter((e) => new Date(e.expenseDate) >= sevenDaysAgo);
      const prevExp = allExpenses.filter((e) => new Date(e.expenseDate) < sevenDaysAgo);

      const curSummary = calculateProfitPulse(
        mapOrders(curOrders),
        curExp.map((e) => ({ branchId: e.branchId, amount: Number(e.amount) })),
        allBranches.map((b) => ({ id: b.id, name: b.name })),
      );
      const prevSummary = calculateProfitPulse(
        mapOrders(prevOrders),
        prevExp.map((e) => ({ branchId: e.branchId, amount: Number(e.amount) })),
        allBranches.map((b) => ({ id: b.id, name: b.name })),
      );

      const ingMap = new Map(allIngs.map((i) => [i.id, i]));
      const lowStock = allIngs
        .filter((i) => Number(i.currentStock) <= Number(i.reorderPoint))
        .map((i) => ({
          name: i.name,
          currentStock: Number(i.currentStock),
          reorderPoint: Number(i.reorderPoint),
          unit: i.unit,
        }));

      const wasteSummary = allWaste.slice(0, 10).map((w) => ({
        ingredientName: ingMap.get(w.ingredientId)?.name ?? 'Ingredient',
        totalQuantity: Number(w.quantity),
        totalCost: Number(w.estimatedCost),
        reason: w.reason,
      }));

      const aiResult = await queryRestaurantIntelligence(parsed.data.question, parsed.data.language, {
        organizationName: allBranches[0]?.name ?? 'RestaurantOS',
        businessType: 'Food Business',
        currency: allBranches[0]?.currency ?? 'PKR',
        currentWeek: {
          netSales: curSummary.netSales,
          ordersCount: curOrders.length,
          recipeCosts: curSummary.recipeCosts,
          foodCostPercent: curSummary.foodCostPercentage,
          operatingExpenses: curSummary.recordedOperatingExpenses,
          estimatedOperatingProfit: curSummary.estimatedOperatingProfit,
        },
        previousWeek: {
          netSales: prevSummary.netSales,
          ordersCount: prevOrders.length,
          recipeCosts: prevSummary.recipeCosts,
          operatingExpenses: prevSummary.recordedOperatingExpenses,
        },
        topDishes: curSummary.productProfitability.slice(0, 5).map((p) => ({
          name: p.productName,
          unitsSold: p.unitsSold,
          contributionMargin: p.contributionMargin,
        })),
        slowMovingDishes: curSummary.productProfitability.slice(-5).map((p) => ({
          name: p.productName,
          unitsSold: p.unitsSold,
          netRevenue: p.netRevenue,
        })),
        lowStockIngredients: lowStock,
        frequentWaste: wasteSummary,
        branches: curSummary.branchProfitability.map((b) => ({
          branchName: b.branchName,
          netSales: b.netSales,
          estimatedOperatingProfit: b.estimatedOperatingProfit,
        })),
      });

      await db.insert(aiUsageLogs).values({
        organizationId: orgId,
        actorUid: req.user!.uid,
        model: aiResult.model,
        promptSummary: parsed.data.question.slice(0, 160),
      });

      res.json(aiResult);
    } catch (error) {
      console.error('Restaurant Intelligence AI error:', error);
      const message = error instanceof Error ? error.message : 'AI query failed';
      res.status(502).json({ error: message });
    }
  });

  // ============================================================================
  // SETTINGS, LICENSING, INTEGRATIONS, AUDIT LOGS & DATA EXPORT
  // ============================================================================
  router.get('/organizations/:orgId/settings', requireAuth, requireOrgPermission('settings:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const [settingsRows, licenseRows, deviceRows, auditRows, intRows] = await Promise.all([
        db.select().from(businessSettings).where(eq(businessSettings.organizationId, orgId)).limit(1),
        db.select().from(licenses).where(eq(licenses.organizationId, orgId)),
        db.select().from(devices).where(eq(devices.organizationId, orgId)),
        db.select().from(auditLogs).where(eq(auditLogs.organizationId, orgId)).orderBy(desc(auditLogs.createdAt)).limit(60),
        db.select().from(integrationAccounts).where(eq(integrationAccounts.organizationId, orgId)),
      ]);

      const defaultAdapters = getDefaultIntegrationAdapters();
      const savedMap = new Map(intRows.map((i) => [i.provider, i]));
      const adapters = defaultAdapters.map((a) => {
        const saved = savedMap.get(a.provider);
        return saved ? { ...a, configured: saved.status === 'configured', savedConfig: saved.config } : a;
      });

      res.json({
        settings: settingsRows[0] ?? null,
        licenses: licenseRows,
        devices: deviceRows,
        auditLogs: auditRows,
        integrations: adapters,
      });
    } catch (error) {
      console.error('Load settings failed:', error);
      res.status(500).json({ error: 'Failed to load settings' });
    }
  });

  router.patch('/organizations/:orgId/settings', requireAuth, requireOrgPermission('settings:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof req.body?.receiptHeader === 'string') updates['receiptHeader'] = req.body.receiptHeader;
      if (typeof req.body?.receiptFooter === 'string') updates['receiptFooter'] = req.body.receiptFooter;
      if (typeof req.body?.autoDeductInventory === 'boolean') updates['autoDeductInventory'] = req.body.autoDeductInventory;
      if (typeof req.body?.liveMenuGuardianEnabled === 'boolean') updates['liveMenuGuardianEnabled'] = req.body.liveMenuGuardianEnabled;
      if (typeof req.body?.printerPaperWidthMm === 'number') updates['printerPaperWidthMm'] = req.body.printerPaperWidthMm;

      const [updated] = await db
        .update(businessSettings)
        .set(updates)
        .where(eq(businessSettings.organizationId, orgId))
        .returning();

      res.json({ settings: updated });
    } catch (error) {
      console.error('Update settings failed:', error);
      res.status(500).json({ error: 'Failed to update settings' });
    }
  });

  router.post('/organizations/:orgId/devices', requireAuth, requireOrgPermission('settings:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const { branchId, deviceName, deviceType, fingerprint } = req.body;
      const [device] = await db
        .insert(devices)
        .values({ organizationId: orgId, branchId, deviceName, deviceType, fingerprint, isAuthorized: true })
        .onConflictDoUpdate({
          target: [devices.organizationId, devices.fingerprint],
          set: { deviceName, deviceType, lastSyncAt: new Date() },
        })
        .returning();
      res.status(201).json({ device });
    } catch (error) {
      console.error('Register device failed:', error);
      res.status(500).json({ error: 'Failed to register device' });
    }
  });

  router.post('/organizations/:orgId/license/activate', requireAuth, requireOrgPermission('license:manage'), async (req: AuthRequest, res) => {
    try {
      const parsed = licenseActivateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid license key format' });
        return;
      }
      const orgId = req.authContext!.organizationId;
      const signedToken = signOfflineLicenseToken({
        organizationId: orgId,
        licenseKey: parsed.data.licenseKey,
        edition: parsed.data.edition,
        maxBranches: parsed.data.edition === 'multi_branch_pro' ? 50 : 5,
        maxDevices: 50,
        issuedAt: new Date().toISOString(),
        perpetual: true,
      });

      await db.update(licenses).set({ status: 'transferred', updatedAt: new Date() }).where(eq(licenses.organizationId, orgId));

      const [license] = await db
        .insert(licenses)
        .values({
          organizationId: orgId,
          licenseKey: parsed.data.licenseKey,
          edition: parsed.data.edition,
          maxBranches: parsed.data.edition === 'multi_branch_pro' ? 50 : 5,
          maxDevices: 50,
          signedToken,
          status: 'active',
        })
        .returning();

      await db.insert(auditLogs).values({
        organizationId: orgId,
        actorUid: req.user!.uid,
        actorRole: req.authContext!.role,
        action: 'LICENSE_ACTIVATED',
        entityType: 'license',
        entityId: license.id,
        metadata: { edition: parsed.data.edition, licenseKey: parsed.data.licenseKey },
      });

      res.status(201).json({ license });
    } catch (error) {
      console.error('License activation failed:', error);
      res.status(500).json({ error: 'Failed to activate perpetual license' });
    }
  });

  router.post('/organizations/:orgId/license/transfer', requireAuth, requireOrgPermission('license:manage'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const newKey = generateLicenseKey('XFER');
      const signedToken = signOfflineLicenseToken({
        organizationId: orgId,
        licenseKey: newKey,
        edition: 'multi_branch_pro',
        maxBranches: 25,
        maxDevices: 25,
        issuedAt: new Date().toISOString(),
        perpetual: true,
      });
      await db.update(licenses).set({ status: 'transferred', updatedAt: new Date() }).where(eq(licenses.organizationId, orgId));
      const [license] = await db
        .insert(licenses)
        .values({
          organizationId: orgId,
          licenseKey: newKey,
          edition: 'multi_branch_pro',
          maxBranches: 25,
          maxDevices: 25,
          signedToken,
          status: 'active',
        })
        .returning();

      await db.insert(auditLogs).values({
        organizationId: orgId,
        actorUid: req.user!.uid,
        actorRole: req.authContext!.role,
        action: 'LICENSE_TRANSFERRED',
        entityType: 'license',
        entityId: license.id,
        metadata: { newKey },
      });
      res.json({ license });
    } catch (error) {
      console.error('License transfer failed:', error);
      res.status(500).json({ error: 'Failed to transfer license' });
    }
  });

  router.get('/organizations/:orgId/export', requireAuth, requireOrgPermission('reports:view'), async (req: AuthRequest, res) => {
    try {
      const orgId = req.authContext!.organizationId;
      const [orgOrders, orgExpenses, orgIngs] = await Promise.all([
        db.select().from(orders).where(eq(orders.organizationId, orgId)),
        db.select().from(expenses).where(eq(expenses.organizationId, orgId)),
        db.select().from(ingredients).where(eq(ingredients.organizationId, orgId)),
      ]);
      res.json({
        exportedAt: new Date().toISOString(),
        orders: orgOrders,
        expenses: orgExpenses,
        ingredients: orgIngs,
      });
    } catch (error) {
      console.error('Export failed:', error);
      res.status(500).json({ error: 'Failed to export organization data' });
    }
  });
}
