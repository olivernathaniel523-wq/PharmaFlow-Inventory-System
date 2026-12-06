import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  ChevronLeft,
  ChevronRight,
  PackagePlus,
  Pencil,
  Plus,
  QrCode,
  RotateCcw,
  ScanBarcode,
  Search,
  ShoppingBag,
  Warehouse,
} from 'lucide-react';
import { CATALOG_CATEGORIES } from '../data/pharmacyCatalog800';
import { InventoryItem, InventoryStage } from '../types/pharmacy';
import { BarcodeGraphic } from './BarcodeGraphic';
import { ItemActionTab } from './ItemActionModal';
import { ItemThumbnail } from './ItemThumbnail';

export type QuickExpiryFilter =
  | 'all'
  | 'expired'
  | 'expiring_30d'
  | 'expiring_12m'
  | 'low_stock'
  | 'healthy';

interface AdminInventoryPanelProps {
  allItems: InventoryItem[];
  inventoryCostValue: number;
  expiredCount: number;
  expiring30Count: number;
  expiring12mCount: number;
  lowStockCount: number;
  totalShelfUnits: number;
  resettingInventory: boolean;
  onResetInventory: () => Promise<void>;
  onOpenScanner: () => void;
  onOpenAddCustom: () => void;
  onOpenActionModal: (item: InventoryItem, tab: ItemActionTab) => void;
}

const PAGE_SIZE = 25;

export function getDaysUntilExpiry(expiryDate: string): number | null {
  const trimmed = (expiryDate || '').trim();
  if (!trimmed) return null;
  let parsed: Date;
  if (/^\d{4}-\d{2}$/.test(trimmed)) {
    const [y, m] = trimmed.split('-').map(Number);
    parsed = new Date(y, m, 0); // last day of that month
  } else {
    parsed = new Date(trimmed);
  }
  if (Number.isNaN(parsed.getTime())) return null;
  const now = new Date();
  const msPerDay = 1000 * 60 * 60 * 24;
  return Math.ceil((parsed.getTime() - now.getTime()) / msPerDay);
}

function stageLabel(stage: InventoryStage): { text: string; className: string } {
  switch (stage) {
    case 'on_shelf':
      return { text: 'In Stock', className: 'text-emerald-700' };
    case 'imported':
      return { text: 'In Receiving', className: 'text-sky-700' };
    case 'low_stock':
      return { text: 'Low Stock', className: 'text-amber-700 font-semibold' };
    case 'out_of_stock':
      return { text: 'Out of Stock', className: 'text-red-700 font-semibold' };
    default:
      return { text: 'Registered', className: 'text-slate-500' };
  }
}

export const AdminInventoryPanel: React.FC<AdminInventoryPanelProps> = ({
  allItems,
  inventoryCostValue,
  expiredCount,
  expiring30Count,
  expiring12mCount,
  lowStockCount,
  totalShelfUnits,
  resettingInventory,
  onResetInventory,
  onOpenScanner,
  onOpenAddCustom,
  onOpenActionModal,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All Categories');
  const [stageFilter, setStageFilter] = useState<'all' | InventoryStage>('all');
  const [manufacturerFilter, setManufacturerFilter] = useState('All Manufacturers');
  const [quickFilter, setQuickFilter] = useState<QuickExpiryFilter>('all');
  const [viewMode, setViewMode] = useState<'batches' | 'manufacturer'>('batches');
  const [currentPage, setCurrentPage] = useState(1);
  const [barcodePreviewId, setBarcodePreviewId] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const manufacturers = useMemo(() => {
    const set = new Set<string>();
    for (const item of allItems) {
      if (item.manufacturer) set.add(item.manufacturer);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allItems.filter((item) => {
      if (categoryFilter !== 'All Categories' && item.category !== categoryFilter) {
        return false;
      }
      if (stageFilter !== 'all' && item.stage !== stageFilter) {
        return false;
      }
      if (
        manufacturerFilter !== 'All Manufacturers' &&
        item.manufacturer !== manufacturerFilter
      ) {
        return false;
      }

      if (quickFilter !== 'all') {
        const days = getDaysUntilExpiry(item.expiryDate);
        if (quickFilter === 'expired' && !(days !== null && days <= 0)) return false;
        if (quickFilter === 'expiring_30d' && !(days !== null && days > 0 && days <= 30)) {
          return false;
        }
        if (quickFilter === 'expiring_12m' && !(days !== null && days > 0 && days <= 365)) {
          return false;
        }
        if (
          quickFilter === 'low_stock' &&
          !(
            item.stage === 'low_stock' ||
            item.stage === 'out_of_stock' ||
            (item.shelfQty > 0 && item.shelfQty <= item.minThreshold)
          )
        ) {
          return false;
        }
        if (
          quickFilter === 'healthy' &&
          !(item.shelfQty > item.minThreshold && (days === null || days > 90))
        ) {
          return false;
        }
      }

      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.genericName.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q) ||
        item.itemId.toLowerCase().includes(q) ||
        item.batchNumber.toLowerCase().includes(q) ||
        item.shelfLocation.toLowerCase().includes(q) ||
        item.manufacturer.toLowerCase().includes(q)
      );
    });
  }, [allItems, categoryFilter, manufacturerFilter, quickFilter, searchQuery, stageFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredItems.slice(start, start + PAGE_SIZE);
  }, [filteredItems, safePage]);

  const groupedByManufacturer = useMemo(() => {
    const groups: Record<string, InventoryItem[]> = {};
    for (const item of paginatedItems) {
      const mfr = item.manufacturer || 'Unspecified Manufacturer';
      if (!groups[mfr]) groups[mfr] = [];
      groups[mfr].push(item);
    }
    return Object.entries(groups).sort((a, b) => a[0].localeCompare(b[0]));
  }, [paginatedItems]);

  const resetPageAndSet = <T,>(setter: React.Dispatch<React.SetStateAction<T>>, value: T) => {
    setter(value);
    setCurrentPage(1);
  };

  const renderItemRows = (items: InventoryItem[]) =>
    items.map((item) => {
      const st = stageLabel(item.stage);
      const days = getDaysUntilExpiry(item.expiryDate);
      const marginPct =
        item.unitPrice > 0
          ? Math.max(0, Math.round(((item.unitPrice - item.unitCost) / item.unitPrice) * 100))
          : 0;
      const isBarcodeShown = barcodePreviewId === item.itemId;

      return (
        <React.Fragment key={item.itemId}>
          <tr className="hover:bg-slate-50/80 transition-colors">
            {/* Medication & Classification */}
            <td className="py-3 px-4 min-w-[260px]">
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => onOpenActionModal(item, 'settings')}
                  title="Inspect or update product photo"
                  className="shrink-0 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <ItemThumbnail src={item.imageUrl} alt={item.name} size="sm" />
                </button>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 leading-snug">
                    {item.name}
                  </div>
                  <div className="text-xs text-slate-500 truncate max-w-[280px]">
                    {item.genericName} · {item.strength} · {item.dosageForm}
                  </div>
                  <div className="text-xs font-medium text-teal-700 mt-0.5">
                    {item.category}
                  </div>
                </div>
              </div>
            </td>

            {/* Manufacturer / Batch / Shelf */}
            <td className="py-3 px-4 min-w-[170px]">
              <div className="text-xs font-semibold text-slate-800 truncate max-w-[190px]">
                {item.manufacturer}
              </div>
              <div className="text-[11px] font-mono text-slate-500 mt-0.5 whitespace-nowrap">
                {item.itemId} · {item.batchNumber}
              </div>
              <div className="text-[11px] font-mono text-slate-500 whitespace-nowrap">
                Shelf {item.shelfLocation}
              </div>
            </td>

            {/* Stock / Min */}
            <td className="py-3 px-4 text-right whitespace-nowrap">
              <div className="text-xs font-mono font-semibold text-slate-900 tabular-nums">
                {item.shelfQty} / {item.minThreshold} units
              </div>
              <div className="text-[11px] text-slate-500 tabular-nums">
                Whse: {item.warehouseQty} · <span className={st.className}>{st.text}</span>
              </div>
            </td>

            {/* Cost / Retail */}
            <td className="py-3 px-4 text-right whitespace-nowrap">
              <div className="text-xs font-mono tabular-nums">
                <span className="text-slate-700 font-medium">₱{item.unitCost.toFixed(2)}</span>
                <span className="text-slate-400"> / </span>
                <span className="text-emerald-700 font-bold">₱{item.unitPrice.toFixed(2)}</span>
              </div>
              <div className="text-[11px] font-medium text-emerald-700 tabular-nums mt-0.5">
                {marginPct}% margin
              </div>
            </td>

            {/* Expiration */}
            <td className="py-3 px-4 whitespace-nowrap">
              <div className="text-xs font-mono font-medium text-slate-900 tabular-nums">
                {item.expiryDate}
              </div>
              {days !== null && (
                <div
                  className={`text-[11px] font-medium tabular-nums ${
                    days <= 0
                      ? 'text-rose-700'
                      : days <= 90
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {days <= 0 ? 'Expired' : `${days}d remaining`}
                </div>
              )}
            </td>

            {/* Admin Actions */}
            <td className="py-3 px-4 text-right whitespace-nowrap">
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenActionModal(item, 'import')}
                  title="Indicate warehouse import"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors"
                >
                  <PackagePlus className="w-3 h-3" />
                  Import
                </button>
                <button
                  type="button"
                  onClick={() => onOpenActionModal(item, 'shelve')}
                  title="Move stock onto shelf"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors"
                >
                  <Warehouse className="w-3 h-3" />
                  Shelve
                </button>
                <button
                  type="button"
                  onClick={() => onOpenActionModal(item, 'sell')}
                  title="Dispense / sell unit"
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  <ShoppingBag className="w-3 h-3" />
                  Sell
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setBarcodePreviewId((prev) => (prev === item.itemId ? null : item.itemId))
                  }
                  title="Inspect barcode"
                  aria-label={`Inspect barcode for ${item.name}`}
                  className={`p-1.5 rounded-lg border transition-colors ${
                    isBarcodeShown
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                      : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenActionModal(item, 'settings')}
                  title="Edit threshold, bin & photo"
                  aria-label={`Edit settings for ${item.name}`}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-800 hover:bg-slate-50 transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>
            </td>
          </tr>
          {isBarcodeShown && (
            <tr className="bg-slate-50/70">
              <td colSpan={6} className="px-4 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                  <BarcodeGraphic code={item.barcode} height={26} />
                  <div className="font-mono">
                    SKU {item.itemId} · Barcode {item.barcode} · Batch {item.batchNumber}
                  </div>
                </div>
              </td>
            </tr>
          )}
        </React.Fragment>
      );
    });

  return (
    <div className="space-y-4">
      {/* Page Title & Top Action Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">
            Inventory &amp; Batch Expiration Control
          </h1>
          <p className="text-xs text-slate-600">
            Add products, monitor live stock deductions from Seller POS, and manage expiring batches.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={resettingInventory}
            onClick={() => setConfirmResetOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {resettingInventory ? 'Resetting...' : 'Reset Stock & Seller'}
          </button>

          <button
            type="button"
            onClick={onOpenScanner}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
          >
            <ScanBarcode className="w-3.5 h-3.5" />
            Scan Medicine QR
          </button>

          <button
            type="button"
            onClick={onOpenAddCustom}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Medicine
          </button>
        </div>
      </div>

      {/* Inline Confirmation Dialog for Resetting Seller & Live Stock */}
      {confirmResetOpen && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-rose-950">
                Reset all warehouse stock, Seller POS shelves, sales receipts, and movement logs?
              </div>
              <p className="text-rose-800 mt-0.5">
                All items will return to 0 stock and the Seller POS will be completely empty until you import stock again.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            <button
              type="button"
              disabled={resettingInventory}
              onClick={() => setConfirmResetOpen(false)}
              className="px-3 py-1.5 font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={resettingInventory}
              onClick={async () => {
                await onResetInventory();
                setConfirmResetOpen(false);
              }}
              className="px-3.5 py-1.5 font-semibold text-white bg-rose-700 hover:bg-rose-800 disabled:opacity-60 rounded-lg"
            >
              {resettingInventory ? 'Resetting...' : 'Confirm Full Reset'}
            </button>
          </div>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Catalog SKUs</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {allItems.length}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {totalShelfUnits.toLocaleString()} total units on shelf
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Inventory Cost Value</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            ₱{inventoryCostValue.toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </div>
          <div className="text-xs text-slate-500 mt-1">Live stock valuation at cost</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Expiry Alerts (≤30d)</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {expiring30Count}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {expiredCount} expired · {expiring12mCount} expiring ≤12m
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Low / Out of Stock</div>
          <div
            className={`text-2xl font-bold tabular-nums mt-1 ${
              lowStockCount > 0 ? 'text-amber-600' : 'text-emerald-700'
            }`}
          >
            {lowStockCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">Batches at or below min threshold</div>
        </div>
      </div>

      {/* Unified Filter Toolbar & High-Density Inventory Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {/* Filter Toolbar */}
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-xl">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => resetPageAndSet(setSearchQuery, e.target.value)}
                placeholder="Search medicine, generic, SKU, batch, barcode..."
                className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-lg self-start md:self-auto shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('batches')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'batches'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Batches
              </button>
              <button
                type="button"
                onClick={() => setViewMode('manufacturer')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'manufacturer'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                By Manufacturer ({manufacturers.length})
              </button>
            </div>
          </div>

          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={categoryFilter}
                onChange={(e) => resetPageAndSet(setCategoryFilter, e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {CATALOG_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                value={stageFilter}
                onChange={(e) =>
                  resetPageAndSet(setStageFilter, e.target.value as 'all' | InventoryStage)
                }
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                <option value="all">All Stock Stages</option>
                <option value="on_shelf">On Shelf</option>
                <option value="imported">In Receiving</option>
                <option value="low_stock">Low Stock</option>
                <option value="out_of_stock">Out of Stock</option>
                <option value="catalog">Registered Catalog</option>
              </select>

              <select
                value={manufacturerFilter}
                onChange={(e) => resetPageAndSet(setManufacturerFilter, e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                <option value="All Manufacturers">
                  All Drug Manufacturers ({manufacturers.length})
                </option>
                {manufacturers.map((mfr) => (
                  <option key={mfr} value={mfr}>
                    {mfr}
                  </option>
                ))}
              </select>
            </div>

            {/* Segmented Quick Expiry / Health Filters */}
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg self-start xl:self-auto">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'expired', label: 'Expired' },
                  { id: 'expiring_30d', label: 'Expiring ≤30d' },
                  { id: 'expiring_12m', label: 'Expiring ≤12M' },
                  { id: 'low_stock', label: 'Low Stock' },
                  { id: 'healthy', label: 'Healthy' },
                ] as { id: QuickExpiryFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => resetPageAndSet(setQuickFilter, tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    quickFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* High-Density Batch Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-4">Medication &amp; Classification</th>
                <th className="py-2.5 px-4">Manufacturer / Batch / Shelf</th>
                <th className="py-2.5 px-4 text-right">Stock / Min</th>
                <th className="py-2.5 px-4 text-right">Cost / Retail</th>
                <th className="py-2.5 px-4">Expiration</th>
                <th className="py-2.5 px-4 text-right">Admin Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-xs text-slate-500">
                    No medications match your current filters. Try clearing your search or filter selections.
                  </td>
                </tr>
              ) : viewMode === 'manufacturer' ? (
                groupedByManufacturer.map(([mfr, items]) => (
                  <React.Fragment key={mfr}>
                    <tr className="bg-slate-100/80 border-y border-slate-200">
                      <td colSpan={6} className="py-2 px-4 text-xs font-semibold text-slate-800">
                        {mfr}{' '}
                        <span className="font-normal text-slate-500 tabular-nums">
                          · {items.length} SKU(s) on this page
                        </span>
                      </td>
                    </tr>
                    {renderItemRows(items)}
                  </React.Fragment>
                ))
              ) : (
                renderItemRows(paginatedItems)
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 bg-slate-50 text-xs text-slate-600">
          <div className="tabular-nums">
            Page {safePage} of {totalPages} ({filteredItems.length} of {allItems.length} items)
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage(1)}
              className="px-2.5 py-1.5 bg-white border border-slate-300 rounded disabled:opacity-40 hover:bg-slate-100"
            >
              First
            </button>
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-300 rounded disabled:opacity-40 hover:bg-slate-100"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-300 rounded disabled:opacity-40 hover:bg-slate-100"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage(totalPages)}
              className="px-2.5 py-1.5 bg-white border border-slate-300 rounded disabled:opacity-40 hover:bg-slate-100"
            >
              Last
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
