import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  computeInventoryStage,
  PRE_REGISTERED_800_CATALOG,
  resolveDefaultProductImage,
} from '../data/pharmacyCatalog800';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { InventoryItem, SaleRecord, StockMovement, UserProfile } from '../types/pharmacy';

const WORKSPACE_ID = 'main-pharmacy';

function sanitizeId(raw: string, maxLen = 64): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, maxLen);
  return cleaned || `ID-${Date.now()}`;
}

function sanitizeImageUrl(url?: string, dosageForm = '', category = ''): string {
  const candidate = (url || '').trim();
  if (
    candidate.length > 0 &&
    candidate.length <= 300 &&
    (candidate.startsWith('/src/assets/images/') ||
      candidate.startsWith('https://') ||
      candidate.startsWith('http://'))
  ) {
    return candidate;
  }
  return resolveDefaultProductImage(dosageForm, category);
}

function buildMovementId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`.slice(0, 128);
}

function toSafeMillis(ts: unknown): number {
  if (typeof ts === 'number') return ts;
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export function subscribeToLiveInventory(
  onData: (itemsMap: Record<string, InventoryItem>) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'inventory_items';
  const q = query(
    collection(db, path),
    where('workspaceId', '==', WORKSPACE_ID),
    limit(1000)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const map: Record<string, InventoryItem> = {};
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as InventoryItem;
        map[data.itemId] = { ...data, isSyncedToCloud: true };
      });
      onData(map);
    },
    (error) => {
      if (onError && error instanceof Error) {
        onError(error);
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToStockMovements(
  onData: (movements: StockMovement[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'stock_movements';
  const q = query(
    collection(db, path),
    where('workspaceId', '==', WORKSPACE_ID),
    limit(200)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: StockMovement[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as StockMovement;
        list.push({ ...data, createdAtMs: toSafeMillis(data.createdAt) });
      });
      list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onData(list);
    },
    (error) => {
      if (onError && error instanceof Error) {
        onError(error);
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToSales(
  onData: (sales: SaleRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'sales';
  const q = query(
    collection(db, path),
    where('workspaceId', '==', WORKSPACE_ID),
    limit(200)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: SaleRecord[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as SaleRecord;
        list.push({ ...data, createdAtMs: toSafeMillis(data.createdAt) });
      });
      list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onData(list);
    },
    (error) => {
      if (onError && error instanceof Error) {
        onError(error);
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export type ImportDestination = 'seller_shelf' | 'warehouse';

export async function indicateImport(params: {
  item: InventoryItem;
  quantity: number;
  batchNumber: string;
  expiryDate: string;
  destination?: ImportDestination;
  notes?: string;
  actor: UserProfile;
}): Promise<void> {
  const qty = Math.max(1, Math.round(params.quantity));
  const destination: ImportDestination = params.destination || 'seller_shelf';
  const itemId = sanitizeId(params.item.itemId);
  const itemRef = doc(db, 'inventory_items', itemId);
  const movementId = buildMovementId('IMP');
  const movementRef = doc(db, 'stock_movements', movementId);

  const batchNumber = (params.batchNumber || params.item.batchNumber).trim().slice(0, 40) || 'LOT-2601';
  const expiryDate = (params.expiryDate || params.item.expiryDate).trim().slice(0, 24) || '2028-12';
  const defaultNote =
    destination === 'seller_shelf'
      ? `Imported directly to Seller POS (Shelf ${params.item.shelfLocation})`
      : 'Supplier shipment received in Warehouse';
  const notes = (params.notes?.trim() || defaultNote).slice(0, 240);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(itemRef);
      const current = snap.exists() ? (snap.data() as InventoryItem) : params.item;

      const nextWarehouseQty =
        destination === 'warehouse' ? current.warehouseQty + qty : current.warehouseQty;
      const nextShelfQty =
        destination === 'seller_shelf' ? current.shelfQty + qty : current.shelfQty;
      const nextStage = computeInventoryStage(
        nextWarehouseQty,
        nextShelfQty,
        current.minThreshold,
        true
      );

      if (snap.exists()) {
        tx.update(itemRef, {
          warehouseQty: nextWarehouseQty,
          shelfQty: nextShelfQty,
          batchNumber,
          expiryDate,
          stage: nextStage,
          updatedByUid: params.actor.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(itemRef, {
          itemId,
          barcode: sanitizeId(current.barcode, 32),
          name: current.name.slice(0, 140),
          genericName: current.genericName.slice(0, 140),
          category: current.category.slice(0, 80),
          dosageForm: current.dosageForm.slice(0, 60),
          strength: current.strength.slice(0, 60),
          manufacturer: current.manufacturer.slice(0, 100),
          imageUrl: sanitizeImageUrl(current.imageUrl, current.dosageForm, current.category),
          shelfLocation: current.shelfLocation.slice(0, 40),
          warehouseQty: nextWarehouseQty,
          shelfQty: nextShelfQty,
          soldQty: current.soldQty,
          minThreshold: current.minThreshold,
          unitCost: current.unitCost,
          unitPrice: current.unitPrice,
          batchNumber,
          expiryDate,
          stage: nextStage,
          workspaceId: WORKSPACE_ID,
          updatedByUid: params.actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(movementRef, {
        movementId,
        itemId,
        barcode: sanitizeId(current.barcode, 32),
        itemName: current.name.slice(0, 140),
        action: 'import',
        quantity: qty,
        shelfLocation: current.shelfLocation.slice(0, 40),
        batchNumber,
        notes,
        performedByUid: params.actor.uid,
        performedByName: params.actor.displayName.slice(0, 100),
        workspaceId: WORKSPACE_ID,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `inventory_items/${itemId}`);
  }
}

export async function putOnShelf(params: {
  item: InventoryItem;
  quantity: number;
  shelfLocation: string;
  notes?: string;
  actor: UserProfile;
}): Promise<void> {
  const qty = Math.max(1, Math.round(params.quantity));
  const itemId = sanitizeId(params.item.itemId);
  const itemRef = doc(db, 'inventory_items', itemId);
  const movementId = buildMovementId('SHF');
  const movementRef = doc(db, 'stock_movements', movementId);

  const shelfLocation = (params.shelfLocation || params.item.shelfLocation).trim().slice(0, 40) || 'A-01';
  const notes = (params.notes || `Placed onto shelf ${shelfLocation}`).trim().slice(0, 240);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(itemRef);
      const current = snap.exists() ? (snap.data() as InventoryItem) : params.item;

      if (qty > current.warehouseQty) {
        throw new Error(
          `Only ${current.warehouseQty} units are in receiving/warehouse. Indicate an import first.`
        );
      }

      const nextWarehouseQty = current.warehouseQty - qty;
      const nextShelfQty = current.shelfQty + qty;
      const nextStage = computeInventoryStage(
        nextWarehouseQty,
        nextShelfQty,
        current.minThreshold,
        true
      );

      if (snap.exists()) {
        tx.update(itemRef, {
          warehouseQty: nextWarehouseQty,
          shelfQty: nextShelfQty,
          shelfLocation,
          stage: nextStage,
          updatedByUid: params.actor.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(itemRef, {
          itemId,
          barcode: sanitizeId(current.barcode, 32),
          name: current.name.slice(0, 140),
          genericName: current.genericName.slice(0, 140),
          category: current.category.slice(0, 80),
          dosageForm: current.dosageForm.slice(0, 60),
          strength: current.strength.slice(0, 60),
          manufacturer: current.manufacturer.slice(0, 100),
          imageUrl: sanitizeImageUrl(current.imageUrl, current.dosageForm, current.category),
          shelfLocation,
          warehouseQty: nextWarehouseQty,
          shelfQty: nextShelfQty,
          soldQty: current.soldQty,
          minThreshold: current.minThreshold,
          unitCost: current.unitCost,
          unitPrice: current.unitPrice,
          batchNumber: current.batchNumber.slice(0, 40),
          expiryDate: current.expiryDate.slice(0, 24),
          stage: nextStage,
          workspaceId: WORKSPACE_ID,
          updatedByUid: params.actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(movementRef, {
        movementId,
        itemId,
        barcode: sanitizeId(current.barcode, 32),
        itemName: current.name.slice(0, 140),
        action: 'shelve',
        quantity: qty,
        shelfLocation,
        batchNumber: current.batchNumber.slice(0, 40),
        notes,
        performedByUid: params.actor.uid,
        performedByName: params.actor.displayName.slice(0, 100),
        workspaceId: WORKSPACE_ID,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('receiving/warehouse')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `inventory_items/${itemId}`);
  }
}

export async function sellItem(params: {
  item: InventoryItem;
  quantity: number;
  customerRef?: string;
  actor: UserProfile;
}): Promise<{ newShelfQty: number; isLowStock: boolean }> {
  const qty = Math.max(1, Math.round(params.quantity));
  const itemId = sanitizeId(params.item.itemId);
  const itemRef = doc(db, 'inventory_items', itemId);
  const movementId = buildMovementId('SAL');
  const movementRef = doc(db, 'stock_movements', movementId);
  const saleId = buildMovementId('RCP');
  const saleRef = doc(db, 'sales', saleId);

  const customerRef = params.customerRef?.trim().slice(0, 80);

  try {
    let result = { newShelfQty: 0, isLowStock: false };

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(itemRef);
      const current = snap.exists() ? (snap.data() as InventoryItem) : params.item;

      if (qty > current.shelfQty) {
        throw new Error(
          `Only ${current.shelfQty} units are on shelf ${current.shelfLocation}. Move stock from warehouse or import first.`
        );
      }

      const nextShelfQty = current.shelfQty - qty;
      const nextSoldQty = current.soldQty + qty;
      const nextStage = computeInventoryStage(
        current.warehouseQty,
        nextShelfQty,
        current.minThreshold,
        true
      );
      const totalAmount = Number((current.unitPrice * qty).toFixed(2));

      result = {
        newShelfQty: nextShelfQty,
        isLowStock: nextShelfQty <= current.minThreshold,
      };

      if (snap.exists()) {
        tx.update(itemRef, {
          shelfQty: nextShelfQty,
          soldQty: nextSoldQty,
          stage: nextStage,
          updatedByUid: params.actor.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(itemRef, {
          itemId,
          barcode: sanitizeId(current.barcode, 32),
          name: current.name.slice(0, 140),
          genericName: current.genericName.slice(0, 140),
          category: current.category.slice(0, 80),
          dosageForm: current.dosageForm.slice(0, 60),
          strength: current.strength.slice(0, 60),
          manufacturer: current.manufacturer.slice(0, 100),
          imageUrl: sanitizeImageUrl(current.imageUrl, current.dosageForm, current.category),
          shelfLocation: current.shelfLocation.slice(0, 40),
          warehouseQty: current.warehouseQty,
          shelfQty: nextShelfQty,
          soldQty: nextSoldQty,
          minThreshold: current.minThreshold,
          unitCost: current.unitCost,
          unitPrice: current.unitPrice,
          batchNumber: current.batchNumber.slice(0, 40),
          expiryDate: current.expiryDate.slice(0, 24),
          stage: nextStage,
          workspaceId: WORKSPACE_ID,
          updatedByUid: params.actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      tx.set(movementRef, {
        movementId,
        itemId,
        barcode: sanitizeId(current.barcode, 32),
        itemName: current.name.slice(0, 140),
        action: 'sell',
        quantity: qty,
        shelfLocation: current.shelfLocation.slice(0, 40),
        batchNumber: current.batchNumber.slice(0, 40),
        notes: customerRef ? `Dispensed · Ref: ${customerRef}`.slice(0, 240) : 'Point-of-sale dispensed',
        performedByUid: params.actor.uid,
        performedByName: params.actor.displayName.slice(0, 100),
        workspaceId: WORKSPACE_ID,
        createdAt: serverTimestamp(),
      });

      const salePayload: Record<string, unknown> = {
        saleId,
        itemId,
        barcode: sanitizeId(current.barcode, 32),
        itemName: current.name.slice(0, 140),
        quantity: qty,
        unitPrice: current.unitPrice,
        totalAmount,
        cashierUid: params.actor.uid,
        cashierName: params.actor.displayName.slice(0, 100),
        workspaceId: WORKSPACE_ID,
        createdAt: serverTimestamp(),
      };
      if (customerRef) {
        salePayload.customerRef = customerRef;
      }

      tx.set(saleRef, salePayload);
    });

    return result;
  } catch (error) {
    if (error instanceof Error && error.message.includes('on shelf')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `inventory_items/${itemId}`);
  }
}

export async function addCustomInventoryItem(params: {
  barcode: string;
  name: string;
  genericName: string;
  category: string;
  dosageForm: string;
  strength: string;
  manufacturer: string;
  imageUrl?: string;
  shelfLocation: string;
  warehouseQty: number;
  destination?: ImportDestination;
  minThreshold: number;
  unitCost: number;
  unitPrice: number;
  batchNumber: string;
  expiryDate: string;
  actor: UserProfile;
}): Promise<InventoryItem> {
  const itemId = sanitizeId(`CUSTOM-${Date.now().toString(36).toUpperCase()}`);
  const barcode = sanitizeId(params.barcode, 32);
  const initialQty = Math.max(0, Math.round(params.warehouseQty));
  const destination: ImportDestination = params.destination || 'seller_shelf';
  const warehouseQty = destination === 'warehouse' ? initialQty : 0;
  const shelfQty = destination === 'seller_shelf' ? initialQty : 0;
  const minThreshold = Math.max(1, Math.round(params.minThreshold));
  const stage = computeInventoryStage(warehouseQty, shelfQty, minThreshold, initialQty > 0);

  const itemRef = doc(db, 'inventory_items', itemId);
  const movementId = buildMovementId('REG');
  const movementRef = doc(db, 'stock_movements', movementId);

  const itemData: InventoryItem = {
    itemId,
    barcode,
    name: params.name.trim().slice(0, 140),
    genericName: params.genericName.trim().slice(0, 140),
    category: params.category.trim().slice(0, 80),
    dosageForm: params.dosageForm.trim().slice(0, 60),
    strength: params.strength.trim().slice(0, 60),
    manufacturer: params.manufacturer.trim().slice(0, 100),
    imageUrl: sanitizeImageUrl(params.imageUrl, params.dosageForm, params.category),
    shelfLocation: params.shelfLocation.trim().slice(0, 40) || 'A-01',
    warehouseQty,
    shelfQty,
    soldQty: 0,
    minThreshold,
    unitCost: Math.max(0, Number(params.unitCost.toFixed(2))),
    unitPrice: Math.max(0, Number(params.unitPrice.toFixed(2))),
    batchNumber: params.batchNumber.trim().slice(0, 40) || 'LOT-NEW',
    expiryDate: params.expiryDate.trim().slice(0, 24) || '2028-12',
    stage,
    workspaceId: WORKSPACE_ID,
    updatedByUid: params.actor.uid,
  };

  try {
    const batch = writeBatch(db);
    batch.set(itemRef, {
      ...itemData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (initialQty > 0) {
      batch.set(movementRef, {
        movementId,
        itemId,
        barcode,
        itemName: itemData.name,
        action: 'import',
        quantity: initialQty,
        shelfLocation: itemData.shelfLocation,
        batchNumber: itemData.batchNumber,
        notes:
          destination === 'seller_shelf'
            ? 'Initial registration imported directly to Seller POS shelf'
            : 'Initial registration & warehouse receipt',
        performedByUid: params.actor.uid,
        performedByName: params.actor.displayName.slice(0, 100),
        workspaceId: WORKSPACE_ID,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return { ...itemData, isSyncedToCloud: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `inventory_items/${itemId}`);
  }
}

export async function updateThresholdAndShelf(params: {
  item: InventoryItem;
  minThreshold: number;
  shelfLocation: string;
  imageUrl?: string;
  actor: UserProfile;
}): Promise<void> {
  const itemId = sanitizeId(params.item.itemId);
  const itemRef = doc(db, 'inventory_items', itemId);
  const minThreshold = Math.max(1, Math.round(params.minThreshold));
  const shelfLocation = params.shelfLocation.trim().slice(0, 40) || params.item.shelfLocation;
  const imageUrl = sanitizeImageUrl(
    params.imageUrl ?? params.item.imageUrl,
    params.item.dosageForm,
    params.item.category
  );

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(itemRef);
      const current = snap.exists() ? (snap.data() as InventoryItem) : params.item;
      const nextStage = computeInventoryStage(
        current.warehouseQty,
        current.shelfQty,
        minThreshold,
        current.warehouseQty > 0 || current.shelfQty > 0 || current.soldQty > 0
      );

      if (snap.exists()) {
        tx.update(itemRef, {
          minThreshold,
          shelfLocation,
          imageUrl,
          stage: nextStage,
          updatedByUid: params.actor.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(itemRef, {
          itemId,
          barcode: sanitizeId(current.barcode, 32),
          name: current.name.slice(0, 140),
          genericName: current.genericName.slice(0, 140),
          category: current.category.slice(0, 80),
          dosageForm: current.dosageForm.slice(0, 60),
          strength: current.strength.slice(0, 60),
          manufacturer: current.manufacturer.slice(0, 100),
          imageUrl,
          shelfLocation,
          warehouseQty: current.warehouseQty,
          shelfQty: current.shelfQty,
          soldQty: current.soldQty,
          minThreshold,
          unitCost: current.unitCost,
          unitPrice: current.unitPrice,
          batchNumber: current.batchNumber.slice(0, 40),
          expiryDate: current.expiryDate.slice(0, 24),
          stage: nextStage,
          workspaceId: WORKSPACE_ID,
          updatedByUid: params.actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `inventory_items/${itemId}`);
  }
}

export async function syncStarterBatchToCloud(actor: UserProfile): Promise<void> {
  // Explicit user action: syncs 8 representative items (with reset 0 stock)
  const sampleItems = PRE_REGISTERED_800_CATALOG.slice(0, 8);
  try {
    const batch = writeBatch(db);
    for (const item of sampleItems) {
      const itemRef = doc(db, 'inventory_items', item.itemId);
      batch.set(
        itemRef,
        {
          itemId: item.itemId,
          barcode: item.barcode,
          name: item.name,
          genericName: item.genericName,
          category: item.category,
          dosageForm: item.dosageForm,
          strength: item.strength,
          manufacturer: item.manufacturer,
          imageUrl: sanitizeImageUrl(item.imageUrl, item.dosageForm, item.category),
          shelfLocation: item.shelfLocation,
          warehouseQty: item.warehouseQty,
          shelfQty: item.shelfQty,
          soldQty: item.soldQty,
          minThreshold: item.minThreshold,
          unitCost: item.unitCost,
          unitPrice: item.unitPrice,
          batchNumber: item.batchNumber,
          expiryDate: item.expiryDate,
          stage: item.stage,
          workspaceId: WORKSPACE_ID,
          updatedByUid: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'inventory_items');
  }
}

export async function resetAllInventoryAndSales(actor: UserProfile): Promise<{
  clearedItems: number;
  clearedSales: number;
  clearedMovements: number;
}> {
  try {
    const itemsSnap = await getDocs(
      query(collection(db, 'inventory_items'), where('workspaceId', '==', WORKSPACE_ID))
    );
    const salesSnap = await getDocs(
      query(collection(db, 'sales'), where('workspaceId', '==', WORKSPACE_ID))
    );
    const movementsSnap = await getDocs(
      query(collection(db, 'stock_movements'), where('workspaceId', '==', WORKSPACE_ID))
    );

    const isAdminActor = actor.role === 'admin';
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    itemsSnap.forEach((docSnap) => {
      if (isAdminActor) {
        ops.push((b) => b.delete(docSnap.ref));
      } else {
        ops.push((b) =>
          b.update(docSnap.ref, {
            warehouseQty: 0,
            shelfQty: 0,
            soldQty: 0,
            stage: 'catalog',
            updatedByUid: actor.uid,
            updatedAt: serverTimestamp(),
          })
        );
      }
    });

    if (isAdminActor) {
      salesSnap.forEach((docSnap) => {
        ops.push((b) => b.delete(docSnap.ref));
      });
      movementsSnap.forEach((docSnap) => {
        ops.push((b) => b.delete(docSnap.ref));
      });
    }

    const CHUNK_SIZE = 400;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = ops.slice(i, i + CHUNK_SIZE);
      for (const applyOp of chunk) {
        applyOp(batch);
      }
      await batch.commit();
    }

    return {
      clearedItems: itemsSnap.size,
      clearedSales: isAdminActor ? salesSnap.size : 0,
      clearedMovements: isAdminActor ? movementsSnap.size : 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'inventory_items');
  }
}
