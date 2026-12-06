import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  PackagePlus,
  Settings2,
  ShoppingBag,
  Warehouse,
  X,
} from 'lucide-react';
import {
  PHARMA_IMAGE_PRESETS,
  resolveDefaultProductImage,
} from '../data/pharmacyCatalog800';
import {
  ImportDestination,
  indicateImport,
  putOnShelf,
  sellItem,
  updateThresholdAndShelf,
} from '../services/inventoryService';
import { InventoryItem, UserProfile } from '../types/pharmacy';
import { BarcodeGraphic } from './BarcodeGraphic';
import { ItemThumbnail } from './ItemThumbnail';

export type ItemActionTab = 'import' | 'shelve' | 'sell' | 'settings';

interface ItemActionModalProps {
  item: InventoryItem | null;
  initialTab?: ItemActionTab;
  actor: UserProfile;
  onClose: () => void;
  onCompleted: (message: string) => void;
}

export const ItemActionModal: React.FC<ItemActionModalProps> = ({
  item,
  initialTab = 'import',
  actor,
  onClose,
  onCompleted,
}) => {
  const [tab, setTab] = useState<ItemActionTab>(initialTab);
  const [importQty, setImportQty] = useState('50');
  const [importDestination, setImportDestination] = useState<ImportDestination>('seller_shelf');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [importNotes, setImportNotes] = useState('');

  const [shelveQty, setShelveQty] = useState('20');
  const [shelfLocation, setShelfLocation] = useState('');
  const [shelveNotes, setShelveNotes] = useState('');

  const [sellQty, setSellQty] = useState('1');
  const [customerRef, setCustomerRef] = useState('');

  const [minThreshold, setMinThreshold] = useState('12');
  const [imageUrl, setImageUrl] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setErrorMsg(null);

    if (initialTab) {
      setTab(initialTab);
    } else if (item.shelfQty > 0) {
      setTab('sell');
    } else if (item.warehouseQty > 0) {
      setTab('shelve');
    } else {
      setTab('import');
    }

    setBatchNumber(item.batchNumber);
    setExpiryDate(item.expiryDate);
    setShelfLocation(item.shelfLocation);
    setMinThreshold(String(item.minThreshold));
    setImageUrl(item.imageUrl || resolveDefaultProductImage(item.dosageForm, item.category));
    setShelveQty(String(Math.min(20, Math.max(1, item.warehouseQty))));
    setSellQty('1');
    setImportQty('50');
    setImportDestination('seller_shelf');
    setImportNotes('');
    setShelveNotes('');
    setCustomerRef('');
  }, [item, initialTab]);

  if (!item) return null;

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const qty = Number(importQty);
    if (!Number.isFinite(qty) || qty < 1) {
      setErrorMsg('Enter an import quantity of at least 1 unit.');
      return;
    }

    setSubmitting(true);
    try {
      await indicateImport({
        item,
        quantity: qty,
        batchNumber,
        expiryDate,
        destination: importDestination,
        notes: importNotes,
        actor,
      });
      onCompleted(
        importDestination === 'seller_shelf'
          ? `Imported ${Math.round(qty)} units of ${item.name} directly onto Seller POS (Shelf ${item.shelfLocation}).`
          : `Imported ${Math.round(qty)} units of ${item.name} into warehouse receiving.`
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to record import.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleShelveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const qty = Number(shelveQty);
    if (!Number.isFinite(qty) || qty < 1) {
      setErrorMsg('Enter at least 1 unit to place onto the shelf.');
      return;
    }
    if (qty > item.warehouseQty) {
      setErrorMsg(
        `Only ${item.warehouseQty} units available in warehouse receiving. Indicate an import first.`
      );
      return;
    }

    setSubmitting(true);
    try {
      await putOnShelf({
        item,
        quantity: qty,
        shelfLocation,
        notes: shelveNotes,
        actor,
      });
      onCompleted(
        `Moved ${Math.round(qty)} units of ${item.name} onto Shelf ${shelfLocation || item.shelfLocation}.`
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to put stock on shelf.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSellSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const qty = Number(sellQty);
    if (!Number.isFinite(qty) || qty < 1) {
      setErrorMsg('Enter at least 1 unit to dispense/sell.');
      return;
    }
    if (qty > item.shelfQty) {
      setErrorMsg(
        `Only ${item.shelfQty} units are currently on shelf ${item.shelfLocation}. Move stock from warehouse first.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await sellItem({
        item,
        quantity: qty,
        customerRef,
        actor,
      });
      const alertSuffix = res.isLowStock
        ? ` Alert: shelf stock is now ${res.newShelfQty} (below threshold ${item.minThreshold}).`
        : '';
      onCompleted(
        `Sold ${Math.round(qty)} × ${item.name} (₱${(item.unitPrice * Math.round(qty)).toFixed(2)}).${alertSuffix}`
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to complete sale.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSettingsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const threshold = Number(minThreshold);
    if (!Number.isFinite(threshold) || threshold < 1) {
      setErrorMsg('Minimum stock threshold must be at least 1.');
      return;
    }

    setSubmitting(true);
    try {
      await updateThresholdAndShelf({
        item,
        minThreshold: threshold,
        shelfLocation,
        imageUrl,
        actor,
      });
      onCompleted(`Updated threshold (${Math.round(threshold)}), shelf bin (${shelfLocation}), and product image.`);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update settings.');
    } finally {
      setSubmitting(false);
    }
  };

  const parsedSellQty = Math.max(0, Math.round(Number(sellQty) || 0));
  const postSaleShelfQty = item.shelfQty - parsedSellQty;
  const willTriggerLowStock = parsedSellQty > 0 && postSaleShelfQty >= 0 && postSaleShelfQty <= item.minThreshold;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div className="flex items-start gap-3.5 min-w-0">
            <ItemThumbnail src={imageUrl || item.imageUrl} alt={item.name} size="lg" />
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="font-mono font-medium text-slate-700">{item.itemId}</span>
                <span aria-hidden="true">·</span>
                <span>{item.category}</span>
                <span aria-hidden="true">·</span>
                <span>{item.manufacturer}</span>
              </div>
              <h2 className="text-lg font-bold text-slate-900 truncate">{item.name}</h2>
              <p className="text-xs text-slate-600">
                Generic: {item.genericName} · Retail ₱{item.unitPrice.toFixed(2)} · Cost ₱{item.unitCost.toFixed(2)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:block">
              <BarcodeGraphic code={item.barcode} height={26} />
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live 3-Stage Stock Pipeline Strip */}
        <div className="grid grid-cols-3 divide-x divide-slate-200 bg-slate-50 border-b border-slate-200">
          <div className="px-4 py-3">
            <div className="text-xs text-slate-500 flex items-center gap-1.5">
              <span>1. Warehouse (Imported)</span>
            </div>
            <div className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
              {item.warehouseQty}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-xs text-slate-500 flex items-center justify-between">
              <span>2. On Shelf ({item.shelfLocation})</span>
              {item.shelfQty <= item.minThreshold && (
                <span className="text-[11px] font-medium text-amber-700">
                  Min {item.minThreshold}
                </span>
              )}
            </div>
            <div
              className={`text-xl font-semibold tabular-nums mt-0.5 ${
                item.shelfQty === 0
                  ? 'text-red-600'
                  : item.shelfQty <= item.minThreshold
                  ? 'text-amber-600'
                  : 'text-emerald-700'
              }`}
            >
              {item.shelfQty}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-xs text-slate-500">3. Sold / Dispensed</div>
            <div className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5">
              {item.soldQty}
            </div>
          </div>
        </div>

        {/* Action Selector Tabs */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setTab('import');
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'import' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PackagePlus className="w-3.5 h-3.5" />
              Indicate Import
            </button>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setTab('shelve');
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'shelve' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Warehouse className="w-3.5 h-3.5" />
              Put on Shelves
            </button>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setTab('sell');
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'sell' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Sell Item
            </button>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setTab('settings');
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'settings' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              Bin &amp; Photo
            </button>
          </div>
        </div>

        {/* Form Body */}
        <div className="p-6 space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {tab === 'import' && (
            <form onSubmit={handleImportSubmit} className="space-y-4">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  Import Destination
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setImportDestination('seller_shelf')}
                    className={`p-2.5 rounded-lg border text-left transition-colors ${
                      importDestination === 'seller_shelf'
                        ? 'bg-emerald-50 border-emerald-600 text-emerald-950'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-semibold">Put Directly on Seller POS</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Adds straight to Shelf {item.shelfLocation} for immediate selling
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportDestination('warehouse')}
                    className={`p-2.5 rounded-lg border text-left transition-colors ${
                      importDestination === 'warehouse'
                        ? 'bg-emerald-50 border-emerald-600 text-emerald-950'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-semibold">Hold in Warehouse Receiving</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Store in backroom until shelved later
                    </div>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Import Quantity
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    required
                    value={importQty}
                    onChange={(e) => setImportQty(e.target.value)}
                    className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Batch / Lot Number
                  </label>
                  <input
                    type="text"
                    required
                    value={batchNumber}
                    onChange={(e) => setBatchNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Expiry (YYYY-MM)
                  </label>
                  <input
                    type="text"
                    required
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    placeholder="2028-09"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Supplier Invoice / Receiving Note (Optional)
                </label>
                <input
                  type="text"
                  value={importNotes}
                  onChange={(e) => setImportNotes(e.target.value)}
                  placeholder="PO-8841 · Cold chain verified"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {submitting
                    ? 'Recording Import...'
                    : importDestination === 'seller_shelf'
                    ? 'Import to Seller POS'
                    : 'Import to Warehouse'}
                </button>
              </div>
            </form>
          )}

          {tab === 'shelve' && (
            <form onSubmit={handleShelveSubmit} className="space-y-4">
              {item.warehouseQty === 0 ? (
                <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
                  <p className="text-xs font-medium text-amber-900">
                    No units are currently waiting in Warehouse Receiving.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('import')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 underline"
                  >
                    Go to Indicate Import first <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <>
                  <p className="text-xs text-slate-600">
                    Transfer units from Warehouse Receiving ({item.warehouseQty} available) onto dispensary shelves for patient sale.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-medium text-slate-700">
                          Quantity to Put on Shelf
                        </label>
                        <button
                          type="button"
                          onClick={() => setShelveQty(String(item.warehouseQty))}
                          className="text-[11px] font-medium text-teal-700 hover:underline"
                        >
                          Max ({item.warehouseQty})
                        </button>
                      </div>
                      <input
                        type="number"
                        min={1}
                        max={item.warehouseQty}
                        required
                        value={shelveQty}
                        onChange={(e) => setShelveQty(e.target.value)}
                        className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Target Shelf / Bin Location
                      </label>
                      <input
                        type="text"
                        required
                        value={shelfLocation}
                        onChange={(e) => setShelfLocation(e.target.value)}
                        placeholder="A-04"
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Placement Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={shelveNotes}
                      onChange={(e) => setShelveNotes(e.target.value)}
                      placeholder="Front-facing eye level bin"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {submitting ? 'Moving to Shelf...' : 'Confirm Put on Shelf'}
                    </button>
                  </div>
                </>
              )}
            </form>
          )}

          {tab === 'sell' && (
            <form onSubmit={handleSellSubmit} className="space-y-4">
              {item.shelfQty === 0 ? (
                <div className="p-4 rounded-lg bg-red-50 border border-red-200 space-y-2">
                  <p className="text-xs font-medium text-red-900">
                    Out of stock on shelf {item.shelfLocation}.
                  </p>
                  <div className="flex gap-3">
                    {item.warehouseQty > 0 ? (
                      <button
                        type="button"
                        onClick={() => setTab('shelve')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 underline"
                      >
                        Put {item.warehouseQty} warehouse units on shelf <ArrowRight className="w-3 h-3" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setTab('import')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 underline"
                      >
                        Indicate Import first <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Quantity to Sell (Shelf: {item.shelfQty})
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={item.shelfQty}
                        required
                        value={sellQty}
                        onChange={(e) => setSellQty(e.target.value)}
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
                        placeholder="RX-2026-441 or Walk-in"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between px-4 py-3 bg-slate-50 border border-slate-200 rounded-lg text-sm">
                    <span className="text-slate-600">Sale Total ({parsedSellQty} × ₱{item.unitPrice.toFixed(2)})</span>
                    <span className="text-lg font-bold text-slate-900 tabular-nums">
                      ₱{(parsedSellQty * item.unitPrice).toFixed(2)}
                    </span>
                  </div>

                  {willTriggerLowStock && (
                    <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                      <span>
                        After this sale, shelf stock will be {postSaleShelfQty} units (at or below low-stock threshold of {item.minThreshold}). A low-stock alert will trigger automatically.
                      </span>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      {submitting ? 'Completing Sale...' : 'Complete Sale'}
                    </button>
                  </div>
                </>
              )}
            </form>
          )}

          {tab === 'settings' && (
            <form onSubmit={handleSettingsSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Low-Stock Alert Threshold
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    required
                    value={minThreshold}
                    onChange={(e) => setMinThreshold(e.target.value)}
                    className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Assigned Shelf Location
                  </label>
                  <input
                    type="text"
                    required
                    value={shelfLocation}
                    onChange={(e) => setShelfLocation(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">
                  Packaging Photo Preset (Select for this item)
                </label>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {PHARMA_IMAGE_PRESETS.map((preset) => {
                    const active = imageUrl === preset.url;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setImageUrl(preset.url)}
                        className={`p-1.5 rounded-lg border text-left transition-colors ${
                          active
                            ? 'border-teal-700 bg-teal-50 ring-1 ring-teal-700'
                            : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                      >
                        <img
                          src={preset.url}
                          alt={preset.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-12 object-cover rounded"
                        />
                        <div className="text-[10px] font-medium text-slate-700 truncate mt-1">
                          {preset.label}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Or Custom Product Image URL (https://...)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://example.com/product-photo.jpg"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg"
                >
                  {submitting ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
