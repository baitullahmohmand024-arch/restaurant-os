import crypto from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  branches,
  businessSettings,
  cashSessions,
  cashTransactions,
  ingredients,
  kitchenTicketItems,
  kitchenTickets,
  modifiers,
  notificationJobs,
  orderItemModifiers,
  orderItems,
  orders,
  orderStatusHistory,
  payments,
  products,
  productVariants,
  recipeItems,
  recipes,
  stockMovements,
  tables,
} from '../db/schema.ts';
import { convertUnitQuantity, roundMoney } from '../shared/business-rules.ts';
import type { z } from 'zod';
import type { createOrderSchema } from '../shared/validation.ts';

export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export async function createOrReplayOrder(params: {
  organizationId: string;
  actorUid: string;
  actorRole: string;
  input: CreateOrderInput;
}) {
  const { organizationId, actorUid, actorRole, input } = params;

  return db.transaction(async (tx) => {
    // 1. Idempotency check (never create duplicate orders or double-deduct stock)
    const [existingOrder] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.organizationId, organizationId), eq(orders.idempotencyKey, input.idempotencyKey)))
      .limit(1);

    if (existingOrder) {
      return { order: existingOrder, deduplicated: true };
    }

    // 2. Verify branch belongs to organization
    const [branch] = await tx
      .select()
      .from(branches)
      .where(and(eq(branches.id, input.branchId), eq(branches.organizationId, organizationId)))
      .limit(1);

    if (!branch) {
      throw new Error('BRANCH_NOT_FOUND');
    }

    const [settings] = await tx
      .select()
      .from(businessSettings)
      .where(eq(businessSettings.organizationId, organizationId))
      .limit(1);

    // 3. Load products, variants, modifiers, and active recipes for cost locking & deduction
    const productIds = Array.from(new Set(input.items.map((i) => i.productId)));
    const prodRows = await tx
      .select()
      .from(products)
      .where(and(eq(products.organizationId, organizationId), inArray(products.id, productIds)));

    const prodMap = new Map(prodRows.map((p) => [p.id, p]));
    if (prodRows.length !== productIds.length) {
      throw new Error('PRODUCT_NOT_FOUND');
    }

    const variantIds = input.items.map((i) => i.variantId).filter((v): v is string => Boolean(v));
    const variantMap = new Map<string, (typeof productVariants)['$inferSelect']>();
    if (variantIds.length > 0) {
      const vRows = await tx
        .select()
        .from(productVariants)
        .where(and(eq(productVariants.organizationId, organizationId), inArray(productVariants.id, variantIds)));
      for (const v of vRows) variantMap.set(v.id, v);
    }

    const allModifierIds = Array.from(new Set(input.items.flatMap((i) => i.modifierIds)));
    const modMap = new Map<string, (typeof modifiers)['$inferSelect']>();
    if (allModifierIds.length > 0) {
      const mRows = await tx
        .select()
        .from(modifiers)
        .where(and(eq(modifiers.organizationId, organizationId), inArray(modifiers.id, allModifierIds)));
      for (const m of mRows) modMap.set(m.id, m);
    }

    const recipeRows = await tx
      .select()
      .from(recipes)
      .where(and(eq(recipes.organizationId, organizationId), eq(recipes.isActive, true), inArray(recipes.productId, productIds)));

    const recipeByProduct = new Map<string, (typeof recipes)['$inferSelect']>();
    for (const r of recipeRows) {
      if (r.productId) recipeByProduct.set(r.productId, r);
    }

    const recipeIds = recipeRows.map((r) => r.id);
    const rItemRows =
      recipeIds.length > 0
        ? await tx.select().from(recipeItems).where(inArray(recipeItems.recipeId, recipeIds))
        : [];

    const branchIngredients = await tx
      .select()
      .from(ingredients)
      .where(and(eq(ingredients.organizationId, organizationId), eq(ingredients.branchId, branch.id)));
    const ingById = new Map(branchIngredients.map((i) => [i.id, i]));
    const ingByName = new Map(branchIngredients.map((i) => [i.name.toLowerCase(), i]));

    // 4. Compute line items & monetary totals safely
    let subtotal = 0;
    const preparedItems: Array<{
      productId: string;
      variantId: string | null;
      productName: string;
      variantName: string | null;
      station: string;
      quantity: number;
      unitPrice: number;
      unitRecipeCost: number;
      unitPackagingCost: number;
      lineTotal: number;
      notes: string | null;
      modifiers: Array<{ id: string; name: string; price: number }>;
      recipeConsumptions: Array<{ ingredientId: string; qtyPerUnit: number; unitCost: number }>;
    }> = [];

    for (const item of input.items) {
      const prod = prodMap.get(item.productId)!;
      const variant = item.variantId ? variantMap.get(item.variantId) : undefined;
      const basePrice = Number(prod.promotionalPrice ?? prod.price) + (variant ? Number(variant.priceDelta) : 0);

      const itemMods: Array<{ id: string; name: string; price: number }> = [];
      let modSum = 0;
      for (const mid of item.modifierIds) {
        const mod = modMap.get(mid);
        if (mod) {
          const mp = Number(mod.price);
          modSum += mp;
          itemMods.push({ id: mod.id, name: mod.name, price: mp });
        }
      }

      const unitPrice = roundMoney(Math.max(0, basePrice + modSum));
      const lineTotal = roundMoney(unitPrice * item.quantity);
      subtotal += lineTotal;

      // Calculate recipe cost & ingredient deduction quantities
      let unitRecipeCost = 0;
      const recipeConsumptions: Array<{ ingredientId: string; qtyPerUnit: number; unitCost: number }> = [];
      const recipe = recipeByProduct.get(prod.id);
      if (recipe) {
        const yieldQty = Math.max(0.001, Number(recipe.yieldQuantity));
        const rItems = rItemRows.filter((ri) => ri.recipeId === recipe.id);
        for (const ri of rItems) {
          const ing = ingById.get(ri.ingredientId) ?? ingByName.get(ri.ingredientId.toLowerCase());
          if (ing) {
            const convertedPerBatch = convertUnitQuantity(Number(ri.quantity), ri.unit, ing.unit);
            const qtyPerPortion = convertedPerBatch / yieldQty;
            const cost = Number(ing.unitCost);
            unitRecipeCost += qtyPerPortion * cost;
            recipeConsumptions.push({
              ingredientId: ing.id,
              qtyPerUnit: qtyPerPortion,
              unitCost: cost,
            });
          }
        }
      }

      const unitPackagingCost =
        input.channel === 'delivery' || input.channel === 'takeaway' || input.channel === 'qr_ordering'
          ? Number(prod.packagingCost || settings?.packagingDefaultCost || 0)
          : 0;

      preparedItems.push({
        productId: prod.id,
        variantId: variant?.id ?? null,
        productName: prod.name,
        variantName: variant?.name ?? null,
        station: prod.station,
        quantity: item.quantity,
        unitPrice,
        unitRecipeCost: roundMoney(unitRecipeCost),
        unitPackagingCost: roundMoney(unitPackagingCost),
        lineTotal,
        notes: item.notes ?? null,
        modifiers: itemMods,
        recipeConsumptions,
      });
    }

    subtotal = roundMoney(subtotal);
    const discountAmount = roundMoney(Math.min(subtotal, input.discountAmount));
    const taxableBase = Math.max(0, subtotal - discountAmount);
    const taxRate = Number(branch.taxRatePercent ?? 16);
    const taxAmount = roundMoney((taxableBase * taxRate) / 100);
    const serviceChargeRate = input.channel === 'dine_in' ? Number(settings?.serviceChargePercent ?? 0) : 0;
    const serviceCharge = roundMoney((taxableBase * serviceChargeRate) / 100);
    const totalAmount = roundMoney(taxableBase + taxAmount + serviceCharge);

    const paidAmount = roundMoney(input.payments.reduce((acc, p) => acc + p.amount, 0));
    const initialStatus = input.channel === 'qr_ordering' ? 'new' : 'accepted';

    const orderId = input.id ?? crypto.randomUUID();
    const orderNumber = `ORD-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
    const autoDeduct = settings?.autoDeductInventory ?? true;

    const [createdOrder] = await tx
      .insert(orders)
      .values({
        id: orderId,
        organizationId,
        branchId: branch.id,
        orderNumber,
        channel: input.channel,
        status: initialStatus,
        tableId: input.tableId ?? null,
        customerId: input.customerId ?? null,
        customerName: input.customerName ?? null,
        customerPhone: input.customerPhone ?? null,
        subtotal: subtotal.toFixed(2),
        discountAmount: discountAmount.toFixed(2),
        taxAmount: taxAmount.toFixed(2),
        serviceCharge: serviceCharge.toFixed(2),
        totalAmount: totalAmount.toFixed(2),
        paidAmount: paidAmount.toFixed(2),
        currency: branch.currency,
        idempotencyKey: input.idempotencyKey,
        deviceId: input.deviceId ?? null,
        inventoryDeducted: autoDeduct,
        createdOffline: input.createdOffline,
        notes: input.notes ?? null,
        createdByUid: actorUid,
      })
      .returning();

    // 5. Insert order items, modifiers, and group into KDS station tickets
    const stationItemsMap = new Map<string, string[]>();
    const totalDeductions = new Map<string, { qty: number; unitCost: number }>();

    for (const pi of preparedItems) {
      const [insertedItem] = await tx
        .insert(orderItems)
        .values({
          orderId: createdOrder.id,
          productId: pi.productId,
          variantId: pi.variantId,
          productName: pi.productName,
          variantName: pi.variantName,
          station: pi.station,
          quantity: pi.quantity,
          unitPrice: pi.unitPrice.toFixed(2),
          unitRecipeCost: pi.unitRecipeCost.toFixed(2),
          unitPackagingCost: pi.unitPackagingCost.toFixed(2),
          lineTotal: pi.lineTotal.toFixed(2),
          prepStatus: 'queued',
          notes: pi.notes,
        })
        .returning();

      if (pi.modifiers.length > 0) {
        await tx.insert(orderItemModifiers).values(
          pi.modifiers.map((m) => ({
            orderItemId: insertedItem.id,
            modifierId: m.id,
            name: m.name,
            price: m.price.toFixed(2),
          })),
        );
      }

      const arr = stationItemsMap.get(pi.station) ?? [];
      arr.push(insertedItem.id);
      stationItemsMap.set(pi.station, arr);

      for (const rc of pi.recipeConsumptions) {
        const cur = totalDeductions.get(rc.ingredientId) ?? { qty: 0, unitCost: rc.unitCost };
        cur.qty += rc.qtyPerUnit * pi.quantity;
        totalDeductions.set(rc.ingredientId, cur);
      }
    }

    // Create KDS tickets per station
    for (const [stationCode, itemIds] of stationItemsMap.entries()) {
      const [ticket] = await tx
        .insert(kitchenTickets)
        .values({
          organizationId,
          branchId: branch.id,
          orderId: createdOrder.id,
          stationCode,
          status: 'queued',
        })
        .returning();

      await tx.insert(kitchenTicketItems).values(
        itemIds.map((orderItemId) => ({
          kitchenTicketId: ticket.id,
          orderItemId,
          status: 'queued',
        })),
      );
    }

    // 6. Auto-deduct inventory atomically with idempotency key per ingredient
    if (autoDeduct && totalDeductions.size > 0) {
      const lowOrOutIngredients: string[] = [];

      for (const [ingId, d] of totalDeductions.entries()) {
        const movIdemKey = `order:${createdOrder.id}:ing:${ingId}`;
        const insertedMov = await tx
          .insert(stockMovements)
          .values({
            organizationId,
            branchId: branch.id,
            ingredientId: ingId,
            movementType: 'order_deduction',
            quantityDelta: (-d.qty).toFixed(3),
            unitCost: d.unitCost.toFixed(2),
            referenceType: 'order',
            referenceId: createdOrder.id,
            idempotencyKey: movIdemKey,
            notes: `Auto deduction for ${createdOrder.orderNumber}`,
            createdByUid: actorUid,
          })
          .onConflictDoNothing()
          .returning();

        if (insertedMov.length > 0) {
          const [updatedIng] = await tx
            .update(ingredients)
            .set({
              currentStock: sql`GREATEST(0, ${ingredients.currentStock} - ${d.qty.toFixed(3)}::numeric)`,
              updatedAt: new Date(),
            })
            .where(eq(ingredients.id, ingId))
            .returning();

          if (updatedIng && Number(updatedIng.currentStock) <= 0) {
            lowOrOutIngredients.push(updatedIng.id);
          }
        }
      }

      // Live Menu Guardian check when any ingredient hits zero
      if (lowOrOutIngredients.length > 0 && (settings?.liveMenuGuardianEnabled ?? true)) {
        const affectedRecipeItems = await tx
          .select()
          .from(recipeItems)
          .where(inArray(recipeItems.ingredientId, lowOrOutIngredients));
        const affectedRecipeIds = Array.from(new Set(affectedRecipeItems.map((ri) => ri.recipeId)));
        if (affectedRecipeIds.length > 0) {
          const affectedRecipes = await tx
            .select()
            .from(recipes)
            .where(inArray(recipes.id, affectedRecipeIds));
          const affectedProdIds = affectedRecipes
            .map((r) => r.productId)
            .filter((p): p is string => Boolean(p));
          if (affectedProdIds.length > 0) {
            await tx
              .update(products)
              .set({ guardianStatus: 'suspended_pending_approval', updatedAt: new Date() })
              .where(inArray(products.id, affectedProdIds));

            await tx.insert(notificationJobs).values({
              organizationId,
              channel: 'in_app',
              title: 'Live Menu Guardian Alert',
              body: `${affectedProdIds.length} menu item(s) impacted by depleted ingredients. Review and approve temporary pause.`,
            });
          }
        }
      }
    }

    // 7. Record append-only payments & cash session ledger
    if (input.payments.length > 0) {
      const [openCash] = await tx
        .select()
        .from(cashSessions)
        .where(
          and(
            eq(cashSessions.organizationId, organizationId),
            eq(cashSessions.branchId, branch.id),
            eq(cashSessions.status, 'open'),
          ),
        )
        .limit(1);

      for (let idx = 0; idx < input.payments.length; idx++) {
        const p = input.payments[idx]!;
        const pIdem = p.idempotencyKey ?? `${input.idempotencyKey}:pay:${idx}`;
        await tx
          .insert(payments)
          .values({
            organizationId,
            branchId: branch.id,
            orderId: createdOrder.id,
            method: p.method,
            amount: p.amount.toFixed(2),
            currency: branch.currency,
            reference: p.reference ?? null,
            idempotencyKey: pIdem,
            createdByUid: actorUid,
          })
          .onConflictDoNothing();

        if (p.method === 'cash' && openCash) {
          await tx.insert(cashTransactions).values({
            organizationId,
            cashSessionId: openCash.id,
            transactionType: 'sale_in',
            amount: p.amount.toFixed(2),
            notes: `Cash sale for ${createdOrder.orderNumber}`,
            createdByUid: actorUid,
          });
        }
      }
    }

    // 8. Occupy table if dine-in
    if (input.tableId) {
      await tx
        .update(tables)
        .set({ status: 'occupied', activeOrderId: createdOrder.id })
        .where(and(eq(tables.id, input.tableId), eq(tables.organizationId, organizationId)));
    }

    // 9. Order status history & audit log
    await tx.insert(orderStatusHistory).values({
      orderId: createdOrder.id,
      previousStatus: null,
      newStatus: initialStatus,
      changedByUid: actorUid,
      reason: input.createdOffline ? 'Synced from offline terminal' : 'Order created',
    });

    await tx.insert(auditLogs).values({
      organizationId,
      branchId: branch.id,
      actorUid,
      actorRole,
      action: 'ORDER_CREATED',
      entityType: 'order',
      entityId: createdOrder.id,
      metadata: {
        orderNumber: createdOrder.orderNumber,
        channel: createdOrder.channel,
        totalAmount: createdOrder.totalAmount,
        createdOffline: input.createdOffline,
      },
    });

    return { order: createdOrder, deduplicated: false };
  });
}
