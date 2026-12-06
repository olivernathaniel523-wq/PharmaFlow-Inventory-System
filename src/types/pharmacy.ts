export type InventoryStage =
  | 'catalog'
  | 'imported'
  | 'on_shelf'
  | 'low_stock'
  | 'out_of_stock';

export type MovementAction = 'import' | 'shelve' | 'sell' | 'adjust';

export type UserRole = 'admin' | 'pharmacist' | 'seller';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status?: 'active' | 'disabled';
  registeredByUid?: string;
  licenseNumber?: string;
  workspaceId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InventoryItem {
  itemId: string;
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
  shelfQty: number;
  soldQty: number;
  minThreshold: number;
  unitCost: number;
  unitPrice: number;
  batchNumber: string;
  expiryDate: string;
  stage: InventoryStage;
  workspaceId: string;
  updatedByUid: string;
  isSyncedToCloud?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StockMovement {
  movementId: string;
  itemId: string;
  barcode: string;
  itemName: string;
  action: MovementAction;
  quantity: number;
  shelfLocation?: string;
  batchNumber?: string;
  notes?: string;
  performedByUid: string;
  performedByName: string;
  workspaceId: string;
  createdAt?: unknown;
  createdAtMs?: number;
}

export interface SaleRecord {
  saleId: string;
  itemId: string;
  barcode: string;
  itemName: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  customerRef?: string;
  cashierUid: string;
  cashierName: string;
  workspaceId: string;
  createdAt?: unknown;
  createdAtMs?: number;
}
