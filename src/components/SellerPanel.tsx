import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  LogOut,
  Receipt,
  ScanBarcode,
  Search,
  ShoppingBag,
  Store,
  X,
} from 'lucide-react';
import { sellItem } from '../services/inventoryService';
import { InventoryItem, SaleRecord, UserProfile } from '../types/pharmacy';
import { BarcodeGraphic } from './BarcodeGraphic';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { ItemThumbnail } from './ItemThumbnail';

interface SellerPanelProps {
  seller: UserProfile;
  allItems: InventoryItem[];
  sales: SaleRecord[];
  onSignOut: () => Promise<void>;
}

export const SellerPanel: React.FC<SellerPanelProps> = ({
  seller,
  allItems,
  sales,
  onSignOut,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<string>('MED-0001');
  const [qtyInput, setQtyInput] = useState('1');
  const [customerRef, setCustomerRef] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const shelfItems = useMemo(
    () => allItems.filter((item) => item.shelfQty > 0),
    [allItems]
  );

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const source = q ? allItems : shelfItems;
    return source
      .filter((item) => {
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.genericName.toLowerCase().includes(q) ||
          item.barcode.toLowerCase().includes(q) ||
          item.itemId.toLowerCase().includes(q) ||
          item.shelfLocation.toLowerCase().includes(q)
        );
      })
      .slice(0, 40);
  }, [allItems, shelfItems, searchQuery]);

  const activeItem = useMemo(
    () =>
      allItems.find((i) => i.itemId === selectedItemId) ||
      shelfItems[0] ||
      allItems[0] ||
      null,
    [allItems, shelfItems, selectedItemId]
  );

  const mySales = useMemo(
    () => sales.filter((s) => s.cashierUid === seller.uid),
    [sales, seller.uid]
  );

  const myRevenue = useMemo(
    () => mySales.reduce((acc, s) => acc + (s.totalAmount || 0), 0),
    [mySales]
  );

  const totalShelfUnits = useMemo(
    () => shelfItems.reduce((acc, i) => acc + i.shelfQty, 0),
    [shelfItems]
  );

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItem) return;
    setErrorMsg(null);

    const qty = Number(qtyInput);
    if (!Number.isFinite(qty) || qty < 1) {
      setErrorMsg('Enter a valid quantity of at least 1.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await sellItem({
        item: activeItem,
        quantity: qty,
        customerRef,
        actor: seller,
      });
      showToast(
        `Sold ${Math.round(qty)} × ${activeItem.name} ($${(
          activeItem.unitPrice * Math.round(qty)
        ).toFixed(2)}). Shelf left: ${res.newShelfQty}.`
      );
      setQtyInput('1');
      setCustomerRef('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete sale.');
    } finally {
      setSubmitting(false);
    }
  };

  const parsedQty = Math.max(1, Math.round(Number(qtyInput) || 1));

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 sticky top-0 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Store className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold text-slate-900 truncate">
              MedShelf Rx · Seller POS
            </div>
            <div className="text-xs text-slate-500 truncate">
              {seller.displayName} {seller.licenseNumber ? `· ${seller.licenseNumber}` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <ScanBarcode className="w-4 h-4" />
            Scan Barcode
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      {toastMsg && (
        <div className="mx-4 sm:mx-6 lg:mx-8 mt-4 flex items-center justify-between gap-3 px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{toastMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            aria-label="Dismiss"
            className="text-emerald-700 hover:text-emerald-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto space-y-6">
        {/* Seller KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
            <div className="text-xs text-slate-500">Items Ready on Shelves</div>
            <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {shelfItems.length}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
            <div className="text-xs text-slate-500">Total Units Available</div>
            <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">
              {totalShelfUnits.toLocaleString()}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
            <div className="text-xs text-slate-500">Your Shift Receipts</div>
            <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {mySales.length}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
            <div className="text-xs text-slate-500">Your Shift Sales Total</div>
            <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
              ${myRevenue.toFixed(2)}
            </div>
          </div>
        </div>

        {/* Main POS Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Shelf Item Browser + Checkout */}
          <div className="lg:col-span-7 space-y-5">
            {/* Active Checkout Card */}
            {activeItem && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <ItemThumbnail
                      src={activeItem.imageUrl}
                      alt={activeItem.name}
                      size="lg"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="text-xs text-slate-500 font-mono">
                        {activeItem.itemId} · Shelf {activeItem.shelfLocation}
                      </div>
                      <h2 className="text-lg font-bold text-slate-900 truncate">
                        {activeItem.name}
                      </h2>
                      <p className="text-xs text-slate-600">
                        {activeItem.genericName} ·{' '}
                        <span className="font-semibold text-slate-900 tabular-nums">
                          ${activeItem.unitPrice.toFixed(2)}
                        </span>{' '}
                        · On Shelf:{' '}
                        <span
                          className={`font-semibold tabular-nums ${
                            activeItem.shelfQty === 0
                              ? 'text-red-700'
                              : activeItem.shelfQty <= activeItem.minThreshold
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {activeItem.shelfQty} units
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0">
                    <BarcodeGraphic code={activeItem.barcode} height={26} />
                  </div>
                </div>

                {activeItem.shelfQty === 0 ? (
                  <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                    <span>
                      Out of stock on shelf {activeItem.shelfLocation}. Ask an Admin to restock from warehouse.
                    </span>
                  </div>
                ) : (
                  <form onSubmit={handleCheckout} className="space-y-3 pt-2 border-t border-slate-200">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Quantity to Sell (Max {activeItem.shelfQty})
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={activeItem.shelfQty}
                          required
                          value={qtyInput}
                          onChange={(e) => setQtyInput(e.target.value)}
                          className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Rx / Customer Reference (Optional)
                        </label>
                        <input
                          type="text"
                          value={customerRef}
                          onChange={(e) => setCustomerRef(e.target.value)}
                          placeholder="RX-2026-102 or Walk-in"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                        />
                      </div>
                    </div>

                    {errorMsg && (
                      <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                        {errorMsg}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      {submitting
                        ? 'Completing Sale...'
                        : `Complete Sale · $${(activeItem.unitPrice * parsedQty).toFixed(2)}`}
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Quick Shelf Catalog Search */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="p-4 border-b border-slate-200">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search stocked items by name, generic, barcode (8901...), or shelf bin..."
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              <div className="divide-y divide-slate-200 max-h-[380px] overflow-y-auto">
                {filteredCatalog.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    No matching items found.
                  </div>
                ) : (
                  filteredCatalog.map((item) => {
                    const isSelected = activeItem?.itemId === item.itemId;
                    return (
                      <button
                        key={item.itemId}
                        type="button"
                        onClick={() => {
                          setSelectedItemId(item.itemId);
                          setErrorMsg(null);
                        }}
                        className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                          isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <ItemThumbnail src={item.imageUrl} alt={item.name} size="sm" />
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 truncate">
                              {item.name}
                            </div>
                            <div className="text-xs text-slate-500 font-mono truncate">
                              {item.barcode} · Bin {item.shelfLocation}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono font-semibold text-slate-900 tabular-nums">
                            ${item.unitPrice.toFixed(2)}
                          </div>
                          <div
                            className={`text-[11px] tabular-nums ${
                              item.shelfQty === 0
                                ? 'text-red-600'
                                : item.shelfQty <= item.minThreshold
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            {item.shelfQty} left
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right: Seller Receipts Feed */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden h-fit">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-teal-700" />
                <h3 className="text-sm font-semibold text-slate-900">Recent Counter Sales</h3>
              </div>
              <span className="text-xs text-slate-500 tabular-nums">{mySales.length} yours</span>
            </div>

            {sales.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Completed sales will appear here in real time.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 max-h-[560px] overflow-y-auto">
                {sales.slice(0, 25).map((sale) => (
                  <div
                    key={sale.saleId}
                    className="flex items-center justify-between gap-3 px-5 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{sale.itemName}</div>
                      <div className="text-slate-500 truncate">
                        {sale.customerRef || 'Walk-in'} · {sale.cashierName}
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <div className="font-semibold text-slate-900">
                        ${sale.totalAmount.toFixed(2)}
                      </div>
                      <div className="text-slate-500">Qty {sale.quantity}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>

      <BarcodeScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        items={allItems}
        onItemMatched={(matched) => {
          setScannerOpen(false);
          setSelectedItemId(matched.itemId);
          setErrorMsg(null);
        }}
      />
    </div>
  );
};
