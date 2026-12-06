import React, { useState } from 'react';
import { AlertCircle, Plus, X } from 'lucide-react';
import { CATALOG_CATEGORIES, PHARMA_IMAGE_PRESETS } from '../data/pharmacyCatalog800';
import { addCustomInventoryItem, ImportDestination } from '../services/inventoryService';
import { InventoryItem, UserProfile } from '../types/pharmacy';

interface AddCustomItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  actor: UserProfile;
  onCreated: (item: InventoryItem) => void;
}

export const AddCustomItemModal: React.FC<AddCustomItemModalProps> = ({
  isOpen,
  onClose,
  actor,
  onCreated,
}) => {
  const [barcode, setBarcode] = useState(`8901${String(Date.now()).slice(-8)}`);
  const [name, setName] = useState('');
  const [genericName, setGenericName] = useState('');
  const [category, setCategory] = useState(CATALOG_CATEGORIES[1] || 'Antibiotics');
  const [dosageForm, setDosageForm] = useState('Tablets');
  const [strength, setStrength] = useState('500mg');
  const [manufacturer, setManufacturer] = useState('Novartis Pharma');
  const [shelfLocation, setShelfLocation] = useState('A-01');
  const [warehouseQty, setWarehouseQty] = useState('30');
  const [destination, setDestination] = useState<ImportDestination>('seller_shelf');
  const [minThreshold, setMinThreshold] = useState('12');
  const [unitCost, setUnitCost] = useState('6.50');
  const [unitPrice, setUnitPrice] = useState('9.95');
  const [batchNumber, setBatchNumber] = useState('LOT-2601');
  const [expiryDate, setExpiryDate] = useState('2028-10');
  const [imageUrl, setImageUrl] = useState(PHARMA_IMAGE_PRESETS[1].url);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (name.trim().length < 2 || genericName.trim().length < 2) {
      setErrorMsg('Please enter both product name and generic name.');
      return;
    }
    if (barcode.trim().length < 4) {
      setErrorMsg('Barcode must be at least 4 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await addCustomInventoryItem({
        barcode,
        name,
        genericName,
        category,
        dosageForm,
        strength,
        manufacturer,
        imageUrl,
        shelfLocation,
        warehouseQty: Number(warehouseQty) || 0,
        destination,
        minThreshold: Number(minThreshold) || 10,
        unitCost: Number(unitCost) || 0,
        unitPrice: Number(unitPrice) || 0,
        batchNumber,
        expiryDate,
        actor,
      });
      onCreated(created);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to register new item.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Register New Pharmacy Item
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Product Brand / Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Augmentin 875mg Tablets"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Generic Name
              </label>
              <input
                type="text"
                required
                value={genericName}
                onChange={(e) => setGenericName(e.target.value)}
                placeholder="Amoxicillin / Clavulanate"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Barcode (EAN/UPC)
              </label>
              <input
                type="text"
                required
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                {CATALOG_CATEGORIES.slice(1).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Shelf Bin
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

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Initial Import Qty
              </label>
              <input
                type="number"
                min={0}
                value={warehouseQty}
                onChange={(e) => setWarehouseQty(e.target.value)}
                className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Low-Stock Min
              </label>
              <input
                type="number"
                min={1}
                value={minThreshold}
                onChange={(e) => setMinThreshold(e.target.value)}
                className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Unit Cost (₱)
              </label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Retail Price (₱)
              </label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Form</label>
              <input
                type="text"
                value={dosageForm}
                onChange={(e) => setDosageForm(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Strength</label>
              <input
                type="text"
                value={strength}
                onChange={(e) => setStrength(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Batch</label>
              <input
                type="text"
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Expiry</label>
              <input
                type="text"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Manufacturer
              </label>
              <input
                type="text"
                value={manufacturer}
                onChange={(e) => setManufacturer(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Initial Stock Destination
              </label>
              <select
                value={destination}
                onChange={(e) => setDestination(e.target.value as ImportDestination)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="seller_shelf">Seller POS Shelf (Ready to Sell)</option>
                <option value="warehouse">Warehouse Receiving</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              Product Packaging Photo
            </label>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {PHARMA_IMAGE_PRESETS.map((preset) => {
                const active = imageUrl === preset.url;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setImageUrl(preset.url)}
                    className={`p-1 rounded-lg border text-left transition-colors ${
                      active
                        ? 'border-teal-700 bg-teal-50 ring-1 ring-teal-700'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <img
                      src={preset.url}
                      alt={preset.label}
                      referrerPolicy="no-referrer"
                      className="w-full h-10 object-cover rounded"
                    />
                    <div className="text-[10px] text-slate-700 truncate mt-1">
                      {preset.label}
                    </div>
                  </button>
                );
              })}
            </div>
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
              <Plus className="w-3.5 h-3.5" />
              {submitting ? 'Registering...' : 'Register Item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
