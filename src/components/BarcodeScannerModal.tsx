import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { AlertCircle, Camera, CameraOff, ScanBarcode, Search, X } from 'lucide-react';
import { InventoryItem } from '../types/pharmacy';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: InventoryItem[];
  onItemMatched: (item: InventoryItem) => void;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  items,
  onItemMatched,
}) => {
  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const regionId = 'medshelf-barcode-reader';

  const stopCamera = async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        instance.clear();
      } catch {
        // Ignore cleanup failures when modal unmounts
      }
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!isOpen) {
      void stopCamera();
      setScanError(null);
      setCameraError(null);
      setManualCode('');
      return;
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 100);
    return () => {
      window.clearTimeout(timer);
      void stopCamera();
    };
  }, [isOpen]);

  const lookupAndSelect = (rawCode: string) => {
    const normalized = rawCode.trim().toUpperCase();
    if (!normalized) return;

    const matched = items.find(
      (it) =>
        it.barcode.toUpperCase() === normalized ||
        it.itemId.toUpperCase() === normalized
    );

    if (matched) {
      setScanError(null);
      void stopCamera();
      onItemMatched(matched);
    } else {
      setScanError(`No registered item found matching barcode or SKU "${rawCode.trim()}".`);
    }
  };

  const startCamera = async () => {
    setCameraError(null);
    setScanError(null);
    try {
      await stopCamera();
      const html5Qr = new Html5Qrcode(regionId);
      scannerRef.current = html5Qr;
      setCameraActive(true);

      await html5Qr.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 260, height: 140 },
        },
        (decodedText) => {
          lookupAndSelect(decodedText);
        },
        () => {
          // Ignore per-frame decode misses
        }
      );
    } catch (err) {
      setCameraActive(false);
      setCameraError(
        err instanceof Error
          ? `Camera unavailable (${err.message}). Use your USB scanner or enter a barcode below.`
          : 'Camera permission denied or unavailable. Use manual/USB barcode input below.'
      );
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    lookupAndSelect(manualCode);
  };

  if (!isOpen) return null;

  const quickBarcodes = [
    { label: 'Item #1 · Amoxil 500mg', code: '890100000001' },
    { label: 'Low Stock · Augmentin', code: '890100000002' },
    { label: 'In Receiving · Glucophage', code: '890100000019' },
    { label: 'Catalog #250 · Ventolin', code: '890100000250' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <ScanBarcode className="w-5 h-5 text-teal-700" />
            <h2 className="text-base font-semibold text-slate-900">
              Barcode &amp; SKU Scanner
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              void stopCamera();
              onClose();
            }}
            aria-label="Close scanner"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* USB / Keyboard Wedge + Manual Input */}
          <form onSubmit={handleManualSubmit} className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              Scan with USB Barcode Reader or Type Barcode / SKU
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={inputRef}
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="e.g. 890100000001 or MED-0001"
                  className="w-full pl-9 pr-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
              >
                Lookup
              </button>
            </div>
          </form>

          {scanError && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
              <span>{scanError}</span>
            </div>
          )}

          {/* Camera Live Scanner */}
          <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
            <div className="flex items-center justify-between px-3.5 py-2.5 bg-white border-b border-slate-200">
              <span className="text-xs font-medium text-slate-700">
                Webcam / Mobile Camera Barcode Feed
              </span>
              {!cameraActive ? (
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Start Camera
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void stopCamera()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  Stop Camera
                </button>
              )}
            </div>

            <div
              id={regionId}
              className={`w-full ${cameraActive ? 'min-h-[240px]' : 'h-24 flex items-center justify-center'}`}
            >
              {!cameraActive && (
                <p className="text-xs text-slate-500 px-4 text-center">
                  Click &ldquo;Start Camera&rdquo; to scan EAN-13, UPC, Code-128, or QR pharmacy labels.
                </p>
              )}
            </div>

            {cameraError && (
              <div className="p-3 bg-amber-50 border-t border-amber-200 text-xs text-amber-800">
                {cameraError}
              </div>
            )}
          </div>

          {/* Quick Sample Scan Shortcuts */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-600">
              Quick Test Barcodes (from 800-item registry)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {quickBarcodes.map((sample) => (
                <button
                  key={sample.code}
                  type="button"
                  onClick={() => lookupAndSelect(sample.code)}
                  className="flex items-center justify-between px-3 py-2 text-left text-xs bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors"
                >
                  <span className="font-medium text-slate-800 truncate">{sample.label}</span>
                  <span className="font-mono text-slate-500 ml-2 shrink-0 tabular-nums">
                    {sample.code.slice(-4)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
