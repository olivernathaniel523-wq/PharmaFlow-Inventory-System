import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  CreditCard,
  LayoutGrid,
  List,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  QrCode,
  Receipt,
  ScanBarcode,
  Search,
  ShieldCheck,
  ShoppingBasket,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { CATALOG_CATEGORIES } from '../data/pharmacyCatalog800';
import { SaltedPinHash } from '../lib/pinHash';
import { sendPasswordRecoveryEmail } from '../services/authService';
import { sellItem } from '../services/inventoryService';
import { InventoryItem, SaleRecord, UserProfile } from '../types/pharmacy';
import { BarcodeGraphic } from './BarcodeGraphic';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { ItemThumbnail } from './ItemThumbnail';
import { PosLockOverlay } from './PosLockOverlay';
import { SecurityAuditEntry, SellerSecurityView } from './SellerSecurityView';

interface SellerPanelProps {
  seller: UserProfile;
  allItems: InventoryItem[];
  sales: SaleRecord[];
  onSignOut: () => Promise<void>;
}

type SellerTab = 'pos' | 'alerts' | 'sales' | 'profile';
type DisplayMode = 'list' | 'boxes';
type StockFilter = 'in_stock' | 'low_stock' | 'out_of_stock';
type PaymentMethod = 'Cash' | 'Card' | 'Insurance';

interface BasketLine {
  itemId: string;
  quantity: number;
}

function isExpiringSoon(expiryDate: string): boolean {
  const match = /^(\d{4})-(\d{2})/.exec((expiryDate || '').trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const now = new Date();
  const monthsAhead = (year - now.getFullYear()) * 12 + (month - (now.getMonth() + 1));
  return monthsAhead <= 6;
}

export const SellerPanel: React.FC<SellerPanelProps> = ({
  seller,
  allItems,
  sales,
  onSignOut,
}) => {
  const [activeTab, setActiveTab] = useState<SellerTab>('pos');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [widenCatalog, setWidenCatalog] = useState(false);

  // Catalog search & filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All Categories');
  const [stockFilter, setStockFilter] = useState<StockFilter>('in_stock');
  const [displayMode, setDisplayMode] = useState<DisplayMode>('boxes');
  const [barcodePreviewId, setBarcodePreviewId] = useState<string | null>(null);

  // Counter Basket state
  const [basket, setBasket] = useState<BasketLine[]>([]);
  const [customerRef, setCustomerRef] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [amountReceived, setAmountReceived] = useState('');

  // Feedback & Modals
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [resetSending, setResetSending] = useState(false);

  // Counter Security State
  const [isScreenLocked, setIsScreenLocked] = useState(false);
  const [autoLockMinutes, setAutoLockMinutes] = useState<0 | 2 | 5 | 10>(5);
  const [shiftPinRecord, setShiftPinRecord] = useState<SaltedPinHash | null>(null);
  const [maskShiftRevenue, setMaskShiftRevenue] = useState(false);
  const [securityEvents, setSecurityEvents] = useState<SecurityAuditEntry[]>(() => [
    {
      id: `sec-${Date.now()}`,
      label: 'Shift Session Authenticated',
      detail: `Verified Seller access for ${seller.email}`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const recordSecurityEvent = useCallback((label: string, detail: string) => {
    const entry: SecurityAuditEntry = {
      id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      detail,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setSecurityEvents((prev) => [entry, ...prev].slice(0, 15));
  }, []);

  useEffect(() => {
    if (autoLockMinutes === 0 || isScreenLocked) return;

    let timerId = window.setTimeout(() => {
      setIsScreenLocked(true);
      recordSecurityEvent(
        'Counter Auto-Locked',
        `Locked automatically after ${autoLockMinutes} min of inactivity.`
      );
    }, autoLockMinutes * 60 * 1000);

    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        setIsScreenLocked(true);
        recordSecurityEvent(
          'Counter Auto-Locked',
          `Locked automatically after ${autoLockMinutes} min of inactivity.`
        );
      }, autoLockMinutes * 60 * 1000);
    };

    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));

    return () => {
      window.clearTimeout(timerId);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [autoLockMinutes, isScreenLocked, recordSecurityEvent]);

  const itemsById = useMemo(() => {
    const map: Record<string, InventoryItem> = {};
    for (const item of allItems) {
      map[item.itemId] = item;
    }
    return map;
  }, [allItems]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of allItems) {
      if (stockFilter === 'in_stock' && item.shelfQty <= 0) continue;
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, [allItems, stockFilter]);

  const alertItems = useMemo(
    () =>
      allItems.filter(
        (item) =>
          item.stage === 'low_stock' ||
          (item.shelfQty > 0 && item.shelfQty <= item.minThreshold) ||
          (item.shelfQty === 0 && (item.isSyncedToCloud || item.soldQty > 0 || item.warehouseQty > 0)) ||
          (item.shelfQty > 0 && isExpiringSoon(item.expiryDate))
      ),
    [allItems]
  );

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allItems
      .filter((item) => {
        if (categoryFilter !== 'All Categories' && item.category !== categoryFilter) {
          return false;
        }
        if (stockFilter === 'in_stock' && item.shelfQty <= 0) return false;
        if (
          stockFilter === 'low_stock' &&
          !(item.shelfQty > 0 && item.shelfQty <= item.minThreshold)
        ) {
          return false;
        }
        if (
          stockFilter === 'out_of_stock' &&
          !(item.shelfQty === 0 && (item.isSyncedToCloud || item.soldQty > 0 || item.warehouseQty > 0))
        ) {
          return false;
        }
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.genericName.toLowerCase().includes(q) ||
          item.barcode.toLowerCase().includes(q) ||
          item.itemId.toLowerCase().includes(q) ||
          item.shelfLocation.toLowerCase().includes(q) ||
          item.batchNumber.toLowerCase().includes(q)
        );
      })
      .slice(0, 200);
  }, [allItems, categoryFilter, searchQuery, stockFilter]);

  const mySales = useMemo(
    () => sales.filter((s) => s.cashierUid === seller.uid),
    [sales, seller.uid]
  );

  const shiftStats = useMemo(() => {
    let units = 0;
    let revenue = 0;
    for (const s of mySales) {
      units += s.quantity || 0;
      revenue += s.totalAmount || 0;
    }
    return {
      receipts: mySales.length,
      units,
      revenue,
      avgTicket: mySales.length > 0 ? revenue / mySales.length : 0,
    };
  }, [mySales]);

  const resolvedBasket = useMemo(() => {
    return basket
      .map((line) => {
        const item = itemsById[line.itemId];
        if (!item) return null;
        const safeQty = Math.min(Math.max(1, line.quantity), Math.max(0, item.shelfQty));
        return {
          item,
          quantity: safeQty,
          lineTotal: Number((item.unitPrice * safeQty).toFixed(2)),
        };
      })
      .filter((x): x is { item: InventoryItem; quantity: number; lineTotal: number } => Boolean(x && x.quantity > 0));
  }, [basket, itemsById]);

  const totalBasketUnits = useMemo(
    () => resolvedBasket.reduce((acc, line) => acc + line.quantity, 0),
    [resolvedBasket]
  );

  const basketTotal = useMemo(
    () => Number(resolvedBasket.reduce((acc, line) => acc + line.lineTotal, 0).toFixed(2)),
    [resolvedBasket]
  );

  const parsedReceived = Number(amountReceived);
  const hasEnteredCash = amountReceived.trim().length > 0 && Number.isFinite(parsedReceived);
  const changeAmount =
    paymentMethod === 'Cash' && hasEnteredCash
      ? Math.max(0, Number((parsedReceived - basketTotal).toFixed(2)))
      : 0;

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 5000);
  };

  const addToBasket = (item: InventoryItem, delta: number) => {
    setErrorMsg(null);
    if (item.shelfQty <= 0) {
      setErrorMsg(`${item.name} is out of stock on shelf ${item.shelfLocation}. Ask an Admin to restock.`);
      return;
    }

    setBasket((prev) => {
      const existing = prev.find((l) => l.itemId === item.itemId);
      if (existing) {
        const nextQty = Math.min(item.shelfQty, existing.quantity + delta);
        return prev.map((l) =>
          l.itemId === item.itemId ? { ...l, quantity: nextQty } : l
        );
      }
      const initialQty = Math.min(item.shelfQty, Math.max(1, delta));
      return [...prev, { itemId: item.itemId, quantity: initialQty }];
    });
  };

  const updateBasketQty = (itemId: string, nextQty: number) => {
    const item = itemsById[itemId];
    if (!item) return;
    if (nextQty <= 0) {
      setBasket((prev) => prev.filter((l) => l.itemId !== itemId));
      return;
    }
    const clamped = Math.min(item.shelfQty, Math.round(nextQty));
    setBasket((prev) =>
      prev.map((l) => (l.itemId === itemId ? { ...l, quantity: clamped } : l))
    );
  };

  const removeFromBasket = (itemId: string) => {
    setBasket((prev) => prev.filter((l) => l.itemId !== itemId));
  };

  const clearBasket = () => {
    setBasket([]);
    setAmountReceived('');
    setErrorMsg(null);
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (resolvedBasket.length === 0) {
      setErrorMsg('Add at least one stocked item to the Counter Basket first.');
      return;
    }

    if (paymentMethod === 'Cash' && hasEnteredCash && parsedReceived < basketTotal) {
      setErrorMsg(
        `Amount received (₱${parsedReceived.toFixed(2)}) is less than total due (₱${basketTotal.toFixed(2)}).`
      );
      return;
    }

    const baseRef = customerRef.trim() || 'Walk-in Customer';
    const formattedRef = `${baseRef} · ${paymentMethod}`.slice(0, 80);

    setSubmitting(true);
    let completedCount = 0;
    let totalUnitsDispensed = 0;
    const totalCharged = basketTotal;

    try {
      for (const line of resolvedBasket) {
        await sellItem({
          item: line.item,
          quantity: line.quantity,
          customerRef: formattedRef,
          actor: seller,
        });
        completedCount += 1;
        totalUnitsDispensed += line.quantity;
      }

      clearBasket();
      setCustomerRef('');
      showToast(
        `Dispensed ${totalUnitsDispensed} unit(s) across ${completedCount} item(s) · Total ₱${totalCharged.toFixed(2)} (${paymentMethod}).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete checkout.';
      if (completedCount > 0) {
        setBasket((prev) => prev.slice(completedCount));
        setErrorMsg(`Processed ${completedCount} item(s), stopped on remaining: ${msg}`);
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendResetEmail = async () => {
    setResetSending(true);
    try {
      await sendPasswordRecoveryEmail(seller.email);
      recordSecurityEvent('Password Reset Email Sent', `Dispatched recovery link to ${seller.email}.`);
      showToast(`Password reset link sent to ${seller.email}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send password reset email.');
    } finally {
      setResetSending(false);
    }
  };

  const navItems: { id: SellerTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'pos', label: 'POS Checkout', icon: <ShoppingBasket className="w-4 h-4" /> },
    {
      id: 'alerts',
      label: 'Stock & Expiry',
      icon: <AlertTriangle className="w-4 h-4" />,
      count: alertItems.length,
    },
    {
      id: 'sales',
      label: 'My Shift Sales',
      icon: <Receipt className="w-4 h-4" />,
      count: mySales.length,
    },
    { id: 'profile', label: 'Profile & Security', icon: <ShieldCheck className="w-4 h-4" /> },
  ];

  const tabBreadcrumbs: Record<SellerTab, string> = {
    pos: 'POS Checkout',
    alerts: 'Stock & Expiry Alerts',
    sales: 'My Shift Sales',
    profile: 'Profile & Security',
  };

  return (
    <div className="h-dvh overflow-hidden bg-slate-50 text-slate-900 flex">
      {/* Tablet & Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 xl:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Dark Navy Seller Sidebar (slide-over drawer on iPad Air 2 / <1280px, dockable on desktop) */}
      {(!maximized || sidebarOpen) && (
        <aside
          className={`fixed inset-y-0 left-0 z-40 w-[236px] bg-[#0b1629] text-slate-100 flex flex-col justify-between border-r border-slate-800/80 transition-transform duration-200 shrink-0 ${
            !maximized ? 'xl:static xl:translate-x-0' : ''
          } ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          <div className="p-4 space-y-6">
            {/* Brand Header */}
            <div className="flex items-center justify-between px-2 pt-1">
              <div className="min-w-0">
                <div className="text-base font-bold tracking-tight text-white truncate">
                  MedShelf Rx
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  Seller POS Counter
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="xl:hidden p-1.5 text-slate-400 hover:text-white rounded-md"
                aria-label="Close menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Navigation */}
            <div className="space-y-2">
              <div className="px-2.5 text-[11px] font-medium text-slate-400">
                Seller Panel
              </div>
              <nav className="space-y-1">
                {navItems.map((nav) => {
                  const isActive = activeTab === nav.id;
                  return (
                    <button
                      key={nav.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(nav.id);
                        setSidebarOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-white/12 text-white'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        {nav.icon}
                        <span>{nav.label}</span>
                      </span>
                      {typeof nav.count === 'number' && nav.count > 0 && (
                        <span className="font-mono text-[11px] tabular-nums text-slate-300">
                          {nav.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
          </div>

          {/* Bottom Seller Account & Sign Out */}
          <div className="p-4 border-t border-slate-800/90 space-y-3">
            <div className="px-1 space-y-0.5">
              <div className="text-xs font-semibold text-white truncate">
                {seller.displayName}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {seller.email}
                {seller.licenseNumber ? ` · ${seller.licenseNumber}` : ' · Seller'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-white/5 hover:bg-white/10 border border-slate-700/80 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </aside>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Top Bar (permanently pinned flex child so scrolled content never clips underneath) */}
        <header className="bg-white border-b border-slate-200 px-3.5 sm:px-5 lg:px-6 h-12 flex items-center justify-between gap-2.5 shrink-0 z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen((prev) => !prev)}
              className="xl:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {sidebarOpen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Hide Sidebar</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Show Sidebar</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMaximized((prev) => !prev)}
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {maximized ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  Show Sidebar
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  Maximize
                </>
              )}
            </button>

            <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-500 min-w-0">
              <span className="whitespace-nowrap">Seller Panel</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {tabBreadcrumbs[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setIsScreenLocked(true);
                recordSecurityEvent('Counter Manually Locked', 'Locked terminal from top header bar.');
              }}
              title="Lock POS counter"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Lock</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('alerts')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Expiry &amp; Stock Alerts</span>
              <span className="font-mono tabular-nums">({alertItems.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('pos')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBasket className="w-3.5 h-3.5" />
              <span>Basket</span>
              <span className="px-1.5 py-0.5 text-[11px] font-mono font-semibold tabular-nums bg-emerald-700 text-white rounded">
                {totalBasketUnits}
              </span>
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <div className="flex-1 overflow-y-auto">
          {/* Live Toast Banner */}
          {toastMsg && (
            <div className="mx-3 sm:mx-4 lg:mx-5 mt-3 flex items-center justify-between gap-3 px-4 py-2 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{toastMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setToastMsg(null)}
                aria-label="Dismiss message"
                className="text-emerald-700 hover:text-emerald-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Viewport Body */}
          <main className="p-3 sm:p-4 lg:px-5 lg:py-3 max-w-[1440px] w-full mx-auto space-y-2.5">
          {/* POS CHECKOUT VIEW */}
          {activeTab === 'pos' && (
            <>
              {/* Alert Notice Bar */}
              {alertItems.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2 bg-rose-50/90 border border-rose-200 rounded-xl text-xs text-rose-800">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    <span className="truncate">
                      <span className="font-semibold tabular-nums">{alertItems.length}</span>{' '}
                      inventory alert(s): {alertItems[0].name} ({alertItems[0].itemId}) is at{' '}
                      <span className="font-semibold tabular-nums">{alertItems[0].shelfQty}</span>{' '}
                      on shelf {alertItems[0].shelfLocation}
                      {alertItems.length > 1
                        ? ` and ${alertItems.length - 1} more stock/expiry warnings.`
                        : '.'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('alerts')}
                    className="font-semibold text-rose-800 hover:text-rose-950 underline whitespace-nowrap shrink-0 self-end sm:self-auto"
                  >
                    Review Alerts
                  </button>
                </div>
              )}

              {/* Page Title & Mode Switch */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h1 className="text-base lg:text-lg font-bold text-slate-900 leading-tight">
                    Dispense &amp; POS Checkout
                  </h1>
                  <p className="text-[11px] lg:text-xs text-slate-600">
                    Verify batch expiration, scan item barcodes, build multi-item baskets, and issue shift receipts.
                  </p>
                </div>

                <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 border border-slate-200 rounded-lg self-start sm:self-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('pos')}
                    className="px-2.5 py-1 text-xs font-medium rounded-md bg-white text-slate-900 shadow-sm whitespace-nowrap"
                  >
                    Dispense &amp; Checkout
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('sales')}
                    className="px-2.5 py-1 text-xs font-medium rounded-md text-slate-600 hover:text-slate-900 whitespace-nowrap"
                  >
                    My Sales History ({mySales.length})
                  </button>
                </div>
              </div>

              {/* Main 2-Column POS Split (Side-by-side starting at md: 768px for iPad Air 2 portrait & landscape) */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 lg:gap-4 items-start">
                {/* Left: Searchable Medication Catalog */}
                <div
                  className={`${
                    widenCatalog ? 'md:col-span-8' : 'md:col-span-7'
                  } bg-white border border-slate-200 rounded-2xl overflow-hidden min-w-0`}
                >
                  {/* Search & Filter Toolbar */}
                  <div className="p-3 border-b border-slate-200 space-y-2">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1 min-w-0">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search product, medicine, generic, SKU, or barcode..."
                          className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setScannerOpen(true)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 lg:px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <ScanBarcode className="w-4 h-4" />
                        Scan Medicine Barcode
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={categoryFilter}
                          onChange={(e) => setCategoryFilter(e.target.value)}
                          className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        >
                          <option value="All Categories">
                            All Categories ({Object.values(categoryCounts).reduce((a, b) => a + b, 0)})
                          </option>
                          {CATALOG_CATEGORIES.filter((c) => c !== 'All Categories').map((cat) => (
                            <option key={cat} value={cat}>
                              {cat} ({categoryCounts[cat] || 0})
                            </option>
                          ))}
                        </select>

                        <select
                          value={stockFilter}
                          onChange={(e) => setStockFilter(e.target.value as StockFilter)}
                          className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        >
                          <option value="in_stock">On Shelf (Ready to Sell)</option>
                          <option value="low_stock">Low Shelf Stock</option>
                          <option value="out_of_stock">Out of Stock (Restock Needed)</option>
                        </select>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg">
                          <button
                            type="button"
                            onClick={() => setDisplayMode('list')}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                              displayMode === 'list'
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <List className="w-3.5 h-3.5" />
                            List
                          </button>
                          <button
                            type="button"
                            onClick={() => setDisplayMode('boxes')}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                              displayMode === 'boxes'
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <LayoutGrid className="w-3.5 h-3.5" />
                            Boxes
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => setWidenCatalog((prev) => !prev)}
                          className="hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                        >
                          {widenCatalog ? (
                            <>
                              <Minimize2 className="w-3.5 h-3.5" />
                              Default
                            </>
                          ) : (
                            <>
                              <Maximize2 className="w-3.5 h-3.5" />
                              Widen
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Catalog Body */}
                  {filteredCatalog.length === 0 ? (
                    <div className="p-10 text-center space-y-2 h-[calc(100dvh-290px)] min-h-[280px] flex flex-col items-center justify-center">
                      <div className="text-sm font-medium text-slate-900">
                        {searchQuery.trim()
                          ? 'No matching items on Seller POS'
                          : 'No items on Seller POS yet'}
                      </div>
                      <p className="text-xs text-slate-500 max-w-sm">
                        {searchQuery.trim()
                          ? 'Try clearing your search query or switching the stock filter.'
                          : 'The Seller counter is currently reset. Imported medications from the Admin Panel will appear here automatically.'}
                      </p>
                    </div>
                  ) : displayMode === 'list' ? (
                    <div className="divide-y divide-slate-200 h-[calc(100dvh-290px)] min-h-[280px] max-h-[600px] overflow-y-auto">
                      {filteredCatalog.map((item) => {
                        const isLow = item.shelfQty > 0 && item.shelfQty <= item.minThreshold;
                        const isOut = item.shelfQty === 0;
                        const isBarcodeShown = barcodePreviewId === item.itemId;
                        const inBasketQty =
                          basket.find((b) => b.itemId === item.itemId)?.quantity || 0;
                        const remainingCanAdd = Math.max(0, item.shelfQty - inBasketQty);

                        return (
                          <div
                            key={item.itemId}
                            className="px-4 py-3 hover:bg-slate-50/80 transition-colors space-y-2"
                          >
                            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 lg:gap-3">
                              {/* Item Identity */}
                              <div className="flex items-start gap-3 min-w-0 flex-1">
                                <ItemThumbnail src={item.imageUrl} alt={item.name} size="sm" />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-sm font-semibold text-slate-900 truncate">
                                      {item.name}
                                    </span>
                                    <span className="text-[11px] font-mono text-slate-500">
                                      {item.itemId}
                                    </span>
                                    {isLow && (
                                      <span className="text-[11px] font-medium text-amber-700">
                                        · Low Stock
                                      </span>
                                    )}
                                    {isOut && (
                                      <span className="text-[11px] font-medium text-red-700">
                                        · Out of Stock
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-slate-500 truncate">
                                    {item.genericName} · Bin {item.shelfLocation} · Exp{' '}
                                    <span className="font-mono">{item.expiryDate}</span>
                                  </div>
                                </div>
                              </div>

                              {/* Price, Stock & Quick-Add Buttons */}
                              <div className="flex items-center justify-between lg:justify-end gap-2.5 lg:gap-3 shrink-0">
                                <div className="text-right">
                                  <div className="text-xs font-bold text-slate-900 tabular-nums">
                                    ₱{item.unitPrice.toFixed(2)}
                                    <span className="font-normal text-slate-500">/unit</span>
                                  </div>
                                  <div
                                    className={`text-[11px] tabular-nums ${
                                      isOut
                                        ? 'text-red-600 font-semibold'
                                        : isLow
                                        ? 'text-amber-700 font-semibold'
                                        : 'text-slate-500'
                                    }`}
                                  >
                                    {item.shelfQty} left
                                    {inBasketQty > 0 ? ` (${inBasketQty} in basket)` : ''}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    setBarcodePreviewId((prev) =>
                                      prev === item.itemId ? null : item.itemId
                                    )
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

                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={remainingCanAdd < 1}
                                    onClick={() => addToBasket(item, 1)}
                                    className="px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
                                  >
                                    +1 Unit
                                  </button>
                                  <button
                                    type="button"
                                    disabled={remainingCanAdd < 1}
                                    onClick={() => addToBasket(item, 5)}
                                    className="px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
                                  >
                                    +5
                                  </button>
                                  <button
                                    type="button"
                                    disabled={remainingCanAdd < 1}
                                    onClick={() => addToBasket(item, 10)}
                                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap"
                                  >
                                    +10
                                  </button>
                                </div>
                              </div>
                            </div>

                            {isBarcodeShown && (
                              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs text-slate-600">
                                <BarcodeGraphic code={item.barcode} height={26} />
                                <div className="font-mono">
                                  Lot {item.batchNumber} · Barcode {item.barcode}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    /* Boxes Grid View */
                    <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 h-[calc(100dvh-290px)] min-h-[280px] max-h-[600px] overflow-y-auto">
                      {filteredCatalog.map((item) => {
                        const isLow = item.shelfQty > 0 && item.shelfQty <= item.minThreshold;
                        const isOut = item.shelfQty === 0;
                        const inBasketQty =
                          basket.find((b) => b.itemId === item.itemId)?.quantity || 0;
                        const remainingCanAdd = Math.max(0, item.shelfQty - inBasketQty);

                        return (
                          <div
                            key={item.itemId}
                            className="border border-slate-200 rounded-xl p-2.5 lg:p-3 flex flex-col justify-between gap-2 hover:border-slate-300 transition-colors min-w-0"
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <ItemThumbnail src={item.imageUrl} alt={item.name} size="sm" className="lg:w-10 lg:h-10" />
                              <div className="min-w-0 flex-1">
                                <div className="text-[11px] font-mono text-slate-500 truncate">
                                  {item.itemId} · Bin {item.shelfLocation}
                                </div>
                                <div className="text-xs lg:text-sm font-semibold text-slate-900 truncate">
                                  {item.name}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {item.genericName}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                              <div className="min-w-0">
                                <div className="text-xs lg:text-sm font-bold text-slate-900 tabular-nums">
                                  ₱{item.unitPrice.toFixed(2)}
                                </div>
                                <div
                                  className={`text-[11px] tabular-nums ${
                                    isOut
                                      ? 'text-red-600 font-semibold'
                                      : isLow
                                      ? 'text-amber-700 font-semibold'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  {item.shelfQty} left
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={remainingCanAdd < 1}
                                  onClick={() => addToBasket(item, 1)}
                                  className="px-2 lg:px-2.5 py-1 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-40 rounded-lg"
                                >
                                  +1
                                </button>
                                <button
                                  type="button"
                                  disabled={remainingCanAdd < 1}
                                  onClick={() => addToBasket(item, 5)}
                                  className="px-2 lg:px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-40 rounded-lg"
                                >
                                  +5
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Right: Redesigned Counter Basket & Peso Checkout Card */}
                <div
                  className={`${
                    widenCatalog ? 'md:col-span-4' : 'md:col-span-5'
                  } bg-white border border-slate-200 rounded-2xl overflow-hidden md:sticky md:top-3 min-w-0`}
                >
                  {/* Basket Header */}
                  <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                        <ShoppingBasket className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-sm font-bold text-slate-900 leading-tight">Counter Basket</h2>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {resolvedBasket.length} item(s) · {totalBasketUnits} unit(s)
                        </div>
                      </div>
                    </div>

                    {resolvedBasket.length > 0 && (
                      <button
                        type="button"
                        onClick={clearBasket}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <X className="w-3.5 h-3.5" />
                        Clear
                      </button>
                    )}
                  </div>

                  {/* Basket Items or Empty State */}
                  {resolvedBasket.length === 0 ? (
                    <div className="mx-3.5 lg:mx-4 mt-3 p-3.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 text-center space-y-2">
                      <div className="w-8 h-8 rounded-full bg-white border border-slate-200 flex items-center justify-center mx-auto text-slate-400">
                        <ShoppingBasket className="w-4 h-4" />
                      </div>
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-slate-800">
                          Basket is ready for dispensing
                        </div>
                        <p className="text-[11px] text-slate-500 leading-snug">
                          Tap <span className="font-semibold text-slate-700">+1</span> on any item or scan a barcode.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setScannerOpen(true)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors"
                      >
                        <ScanBarcode className="w-3.5 h-3.5" />
                        Scan Item Barcode
                      </button>
                    </div>
                  ) : (
                    <div className="px-4 pt-2 divide-y divide-slate-200 max-h-[155px] overflow-y-auto">
                      {resolvedBasket.map(({ item, quantity, lineTotal }) => (
                        <div
                          key={item.itemId}
                          className="py-2.5 flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <ItemThumbnail src={item.imageUrl} alt={item.name} size="sm" />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 truncate">
                                {item.name}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                                ₱{item.unitPrice.toFixed(2)} · Bin {item.shelfLocation}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => updateBasketQty(item.itemId, quantity - 1)}
                              aria-label="Decrease quantity"
                              className="w-6 h-6 inline-flex items-center justify-center border border-slate-300 rounded-md text-slate-700 hover:bg-slate-100"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-6 text-center text-xs font-mono font-semibold tabular-nums">
                              {quantity}
                            </span>
                            <button
                              type="button"
                              disabled={quantity >= item.shelfQty}
                              onClick={() => updateBasketQty(item.itemId, quantity + 1)}
                              aria-label="Increase quantity"
                              className="w-6 h-6 inline-flex items-center justify-center border border-slate-300 rounded-md text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <span className="w-20 text-right text-xs font-mono font-semibold text-slate-900 tabular-nums">
                              ₱{lineTotal.toFixed(2)}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeFromBasket(item.itemId)}
                              aria-label={`Remove ${item.name}`}
                              className="p-1 text-slate-400 hover:text-red-700 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Checkout Form */}
                  <form onSubmit={handleCheckout} className="p-3.5 lg:p-4 space-y-2.5 lg:space-y-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <label className="block text-xs font-semibold text-slate-800">
                          Customer / Rx Reference
                        </label>
                        <div className="flex items-center gap-2 text-[11px]">
                          {['Walk-in', 'Senior / PWD', 'Rx Patient'].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setCustomerRef(preset)}
                              className="text-emerald-700 hover:text-emerald-900 hover:underline whitespace-nowrap"
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={customerRef}
                          onChange={(e) => setCustomerRef(e.target.value)}
                          placeholder="Walk-in Customer or RX-2026-102"
                          className="w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-600"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-slate-800">
                        Payment Method
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 lg:gap-2">
                        {(
                          [
                            { id: 'Cash', icon: <Banknote className="w-3.5 h-3.5 shrink-0" /> },
                            { id: 'Card', icon: <CreditCard className="w-3.5 h-3.5 shrink-0" /> },
                            { id: 'Insurance', icon: <ShieldCheck className="w-3.5 h-3.5 shrink-0" /> },
                          ] as { id: PaymentMethod; icon: React.ReactNode }[]
                        ).map((method) => {
                          const isSelected = paymentMethod === method.id;
                          return (
                            <button
                              key={method.id}
                              type="button"
                              onClick={() => setPaymentMethod(method.id)}
                              className={`inline-flex items-center justify-center gap-1 lg:gap-1.5 py-1.5 px-1.5 lg:px-2 text-[11px] lg:text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
                                isSelected
                                  ? 'bg-emerald-50 border-emerald-600 text-emerald-800'
                                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {method.icon}
                              {method.id}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Structured Peso Receipt Summary */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-600">
                          Total Amount Due
                        </span>
                        <span className="text-lg font-bold text-slate-900 font-mono tabular-nums">
                          ₱{basketTotal.toFixed(2)}
                        </span>
                      </div>

                      {paymentMethod === 'Cash' && (
                        <>
                          <div className="pt-2 border-t border-slate-200 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <label
                                htmlFor="cash-received"
                                className="text-xs font-medium text-slate-600 whitespace-nowrap"
                              >
                                Amount Received
                              </label>
                              <div className="relative w-28 lg:w-32">
                                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">
                                  ₱
                                </span>
                                <input
                                  id="cash-received"
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={amountReceived}
                                  onChange={(e) => setAmountReceived(e.target.value)}
                                  placeholder="0.00"
                                  className="w-full pl-6 pr-2.5 py-1 text-right text-xs font-mono font-semibold tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                                />
                              </div>
                            </div>

                            {basketTotal > 0 && (
                              <div className="flex flex-wrap items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setAmountReceived(basketTotal.toFixed(2))}
                                  className="px-2 py-0.5 text-[11px] font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md whitespace-nowrap"
                                >
                                  Exact
                                </button>
                                {[100, 500, 1000].map((bill) => (
                                  <button
                                    key={bill}
                                    type="button"
                                    onClick={() => setAmountReceived(String(bill))}
                                    className="px-2 py-0.5 text-[11px] font-mono font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-md whitespace-nowrap"
                                  >
                                    ₱{bill.toLocaleString()}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                            <span className="text-xs font-medium text-slate-600">Change</span>
                            <span className="text-sm lg:text-base font-bold text-emerald-700 font-mono tabular-nums">
                              ₱{changeAmount.toFixed(2)}
                            </span>
                          </div>
                        </>
                      )}
                    </div>

                    {errorMsg && (
                      <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                        {errorMsg}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={submitting || resolvedBasket.length === 0}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs lg:text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed rounded-xl transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      {submitting
                        ? 'Completing Checkout...'
                        : resolvedBasket.length > 0
                        ? `Complete Checkout · ₱${basketTotal.toFixed(2)}`
                        : 'Complete Checkout & Dispense'}
                    </button>
                  </form>
                </div>
              </div>
            </>
          )}

          {/* STOCK & EXPIRY ALERTS VIEW */}
          {activeTab === 'alerts' && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Shelf Stock &amp; Expiry Alerts
                  </h2>
                  <p className="text-xs text-slate-600">
                    Notify an Admin when shelf units need replenishment from the warehouse or batch rotation.
                  </p>
                </div>
                <span className="text-xs font-mono font-semibold text-rose-700 tabular-nums">
                  {alertItems.length} active alert(s)
                </span>
              </div>

              {alertItems.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  All stocked counter shelves are healthy with no immediate expiry warnings.
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {alertItems.map((item) => {
                    const expiring = isExpiringSoon(item.expiryDate);
                    return (
                      <div
                        key={item.itemId}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <ItemThumbnail src={item.imageUrl} alt={item.name} size="sm" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-slate-900">
                                {item.name}
                              </span>
                              <span className="text-xs font-mono text-slate-500">
                                {item.itemId}
                              </span>
                            </div>
                            <div className="text-xs text-slate-600 tabular-nums">
                              Shelf {item.shelfLocation}:{' '}
                              <span
                                className={
                                  item.shelfQty === 0
                                    ? 'text-red-700 font-semibold'
                                    : 'text-amber-700 font-semibold'
                                }
                              >
                                {item.shelfQty} units left
                              </span>{' '}
                              (min {item.minThreshold}) · Batch {item.batchNumber} · Exp{' '}
                              <span className={expiring ? 'text-rose-700 font-semibold' : ''}>
                                {item.expiryDate}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="text-xs font-medium text-slate-600 whitespace-nowrap">
                          {item.shelfQty === 0
                            ? 'Out of stock — request Admin restock'
                            : expiring
                            ? 'Expiring soon'
                            : 'Below shelf minimum'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* MY SHIFT SALES VIEW */}
          {activeTab === 'sales' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">My Shift Sales</h2>
                  <p className="text-xs text-slate-600">
                    Real-time dispensing receipts attributed to {seller.displayName}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('pos')}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg whitespace-nowrap"
                >
                  Back to Checkout
                </button>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 lg:gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Shift Receipts</div>
                  <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {shiftStats.receipts}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Units Dispensed</div>
                  <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {shiftStats.units.toLocaleString()}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Shift Sales Total</div>
                  <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">
                    {maskShiftRevenue ? '₱••••••' : `₱${shiftStats.revenue.toFixed(2)}`}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Average Line Total</div>
                  <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {maskShiftRevenue ? '₱••••' : `₱${shiftStats.avgTicket.toFixed(2)}`}
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Recent Shift &amp; Counter Receipts
                  </h3>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {sales.length} total receipts
                  </span>
                </div>

                {sales.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    Completed POS sales will appear here in real time.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                          <th className="py-2.5 px-4">Item</th>
                          <th className="py-2.5 px-4">Reference &amp; Payment</th>
                          <th className="py-2.5 px-4">Cashier</th>
                          <th className="py-2.5 px-4 text-right">Qty</th>
                          <th className="py-2.5 px-4 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-xs">
                        {sales.map((sale) => (
                          <tr key={sale.saleId} className="hover:bg-slate-50">
                            <td className="py-2.5 px-4">
                              <div className="font-medium text-slate-900">{sale.itemName}</div>
                              <div className="font-mono text-slate-500">{sale.barcode}</div>
                            </td>
                            <td className="py-2.5 px-4 text-slate-600">
                              {sale.customerRef || 'Walk-in Customer'}
                            </td>
                            <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                              {sale.cashierName}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                              {sale.quantity}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                              {maskShiftRevenue ? '₱••••' : `₱${sale.totalAmount.toFixed(2)}`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PROFILE & SECURITY VIEW */}
          {activeTab === 'profile' && (
            <SellerSecurityView
              seller={seller}
              autoLockMinutes={autoLockMinutes}
              onChangeAutoLockMinutes={setAutoLockMinutes}
              shiftPinRecord={shiftPinRecord}
              onUpdateShiftPin={setShiftPinRecord}
              maskShiftRevenue={maskShiftRevenue}
              onToggleMaskShiftRevenue={setMaskShiftRevenue}
              securityEvents={securityEvents}
              onRecordSecurityEvent={recordSecurityEvent}
              onLockScreenNow={() => {
                setIsScreenLocked(true);
                recordSecurityEvent('Counter Manually Locked', 'Locked from Profile & Security.');
              }}
              onSendResetEmail={handleSendResetEmail}
              resetSending={resetSending}
              onSignOut={onSignOut}
              onToast={showToast}
            />
          )}
          </main>
        </div>
      </div>

      <BarcodeScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        items={allItems}
        onItemMatched={(matched) => {
          setScannerOpen(false);
          setActiveTab('pos');
          addToBasket(matched, 1);
          if (matched.shelfQty > 0) {
            showToast(`Added 1 × ${matched.name} (${matched.barcode}) to Counter Basket.`);
          }
        }}
      />

      {isScreenLocked && (
        <PosLockOverlay
          seller={seller}
          shiftPinRecord={shiftPinRecord}
          onPinExhausted={() => {
            setShiftPinRecord(null);
            recordSecurityEvent(
              'Quick-Lock PIN Reset',
              'Cleared shift PIN after 5 failed attempts; switched to password unlock.'
            );
          }}
          onUnlocked={(method) => {
            setIsScreenLocked(false);
            recordSecurityEvent('Counter Unlocked', `Resumed POS shift via ${method}.`);
          }}
          onSignOut={onSignOut}
        />
      )}
    </div>
  );
};
