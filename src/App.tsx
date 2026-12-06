import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Boxes,
  CheckCircle2,
  History,
  LayoutDashboard,
  LogOut,
  Maximize2,
  Minimize2,
  PackageCheck,
  PackagePlus,
  Plus,
  ScanBarcode,
  ShoppingBag,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { AddCustomItemModal } from './components/AddCustomItemModal';
import { AdminInventoryPanel, getDaysUntilExpiry } from './components/AdminInventoryPanel';
import { AuthScreen } from './components/AuthScreen';
import { BarcodeGraphic } from './components/BarcodeGraphic';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { ItemActionModal, ItemActionTab } from './components/ItemActionModal';
import { ItemThumbnail } from './components/ItemThumbnail';
import { SellerManagementPanel } from './components/SellerManagementPanel';
import { SellerPanel } from './components/SellerPanel';
import { PRE_REGISTERED_800_CATALOG } from './data/pharmacyCatalog800';
import { auth } from './lib/firebase';
import {
  ensureUserProfile,
  fetchUserProfile,
  isDesignatedSellerEmail,
  logoutAccount,
} from './services/authService';
import {
  resetAllInventoryAndSales,
  sellItem,
  subscribeToLiveInventory,
  subscribeToSales,
  subscribeToStockMovements,
} from './services/inventoryService';
import {
  InventoryItem,
  SaleRecord,
  StockMovement,
  UserProfile,
} from './types/pharmacy';

type NavTab = 'catalog' | 'overview' | 'alerts' | 'pos' | 'movements' | 'sellers';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authPortalError, setAuthPortalError] = useState<string | null>(null);

  const [liveItemsMap, setLiveItemsMap] = useState<Record<string, InventoryItem>>({});
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<NavTab>('catalog');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [maximized, setMaximized] = useState(false);

  // Modals & notifications
  const [scannerOpen, setScannerOpen] = useState(false);
  const [addCustomOpen, setAddCustomOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [selectedActionTab, setSelectedActionTab] = useState<ItemActionTab>('import');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [resettingInventory, setResettingInventory] = useState(false);

  // POS Quick Checkout state
  const [posSearch, setPosSearch] = useState('');
  const [posQty, setPosQty] = useState('1');
  const [posCustomerRef, setPosCustomerRef] = useState('');
  const [posSubmitting, setPosSubmitting] = useState(false);
  const [posError, setPosError] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const syncVerifiedUserProfile = async (user: User) => {
    const existing = await fetchUserProfile(user.uid);
    if (existing) {
      if (existing.status === 'disabled') {
        await logoutAccount();
        setUserProfile(null);
        setAuthPortalError(
          'This account is currently disabled. Contact your Admin to restore access.'
        );
        return;
      }
      setAuthPortalError(null);
      setUserProfile(existing);
      return;
    }

    const isGoogleAccount = user.providerData.some((p) => p.providerId === 'google.com');
    const isDesignatedSeller = isDesignatedSellerEmail(user.email);
    if (!isGoogleAccount && !isDesignatedSeller) {
      await logoutAccount();
      setUserProfile(null);
      setAuthPortalError(
        'No active staff profile found for this email. Ask an Admin to register or restore your account.'
      );
      return;
    }

    const profile = await ensureUserProfile(user);
    setAuthPortalError(null);
    setUserProfile(profile);
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user && user.emailVerified) {
        try {
          await syncVerifiedUserProfile(user);
        } catch (err) {
          console.error('Failed to sync profile:', err);
        }
      } else {
        setUserProfile(null);
        setLiveItemsMap({});
        setMovements([]);
        setSales([]);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser || !firebaseUser.emailVerified || !userProfile) {
      return;
    }

    setDataLoading(true);
    const unsubItems = subscribeToLiveInventory((map) => {
      setLiveItemsMap(map);
      setDataLoading(false);
    });
    const unsubSales = subscribeToSales((list) => {
      setSales(list);
    });
    const isSellerSession =
      userProfile.role === 'seller' || isDesignatedSellerEmail(userProfile.email);
    const unsubMovements = isSellerSession
      ? () => {}
      : subscribeToStockMovements((list) => {
          setMovements(list);
        });

    return () => {
      unsubItems();
      unsubMovements();
      unsubSales();
    };
  }, [authReady, firebaseUser, userProfile]);

  // Merge 800 pre-registered items with live Firestore items + any custom items
  const allItems = useMemo(() => {
    const baseIds = new Set<string>();
    const merged: InventoryItem[] = PRE_REGISTERED_800_CATALOG.map((baseItem) => {
      baseIds.add(baseItem.itemId);
      const live = liveItemsMap[baseItem.itemId];
      if (!live) return baseItem;
      return {
        ...live,
        imageUrl: live.imageUrl || baseItem.imageUrl,
      };
    });

    Object.values(liveItemsMap).forEach((cloudItem) => {
      if (!baseIds.has(cloudItem.itemId)) {
        merged.unshift(cloudItem);
      }
    });

    return merged;
  }, [liveItemsMap]);

  const lowStockAlerts = useMemo(
    () =>
      allItems.filter(
        (item) =>
          (item.stage === 'low_stock' ||
            (item.shelfQty > 0 && item.shelfQty <= item.minThreshold) ||
            (item.stage === 'out_of_stock' && (item.soldQty > 0 || item.warehouseQty > 0 || item.isSyncedToCloud)))
      ),
    [allItems]
  );

  const metrics = useMemo(() => {
    let totalShelfUnits = 0;
    let totalWarehouseUnits = 0;
    let totalSoldUnits = 0;
    let stockedSkuCount = 0;
    let syncedCloudCount = 0;
    let inventoryCostValue = 0;
    let expiredCount = 0;
    let expiring30Count = 0;
    let expiring12mCount = 0;

    for (const item of allItems) {
      totalShelfUnits += item.shelfQty;
      totalWarehouseUnits += item.warehouseQty;
      totalSoldUnits += item.soldQty;
      inventoryCostValue += (item.unitCost || 0) * (item.shelfQty + item.warehouseQty);
      if (item.shelfQty > 0 || item.warehouseQty > 0) {
        stockedSkuCount++;
        const days = getDaysUntilExpiry(item.expiryDate);
        if (days !== null) {
          if (days <= 0) {
            expiredCount++;
          } else {
            if (days <= 30) expiring30Count++;
            if (days <= 365) expiring12mCount++;
          }
        }
      }
      if (item.isSyncedToCloud) syncedCloudCount++;
    }

    const totalRevenue = sales.reduce((sum, s) => sum + (s.totalAmount || 0), 0);

    return {
      totalSkus: allItems.length,
      stockedSkuCount,
      totalShelfUnits,
      totalWarehouseUnits,
      totalSoldUnits,
      alertCount: lowStockAlerts.length,
      syncedCloudCount,
      totalRevenue,
      inventoryCostValue,
      expiredCount,
      expiring30Count,
      expiring12mCount,
    };
  }, [allItems, lowStockAlerts.length, sales]);

  const spotlightItem = useMemo(
    () => allItems.find((i) => i.itemId === 'MED-0001') || allItems[0],
    [allItems]
  );

  const posMatchedItem = useMemo(() => {
    const q = posSearch.trim().toLowerCase();
    if (!q) return null;
    return (
      allItems.find(
        (i) => i.barcode.toLowerCase() === q || i.itemId.toLowerCase() === q
      ) ||
      allItems.find(
        (i) =>
          i.name.toLowerCase().includes(q) || i.genericName.toLowerCase().includes(q)
      ) ||
      null
    );
  }, [allItems, posSearch]);

  const openActionModal = (item: InventoryItem, tab: ItemActionTab) => {
    setSelectedItem(item);
    setSelectedActionTab(tab);
  };

  const handlePosQuickSell = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || !posMatchedItem) return;
    setPosError(null);
    const qty = Number(posQty);
    if (!Number.isFinite(qty) || qty < 1) {
      setPosError('Enter a valid quantity of at least 1.');
      return;
    }

    setPosSubmitting(true);
    try {
      const res = await sellItem({
        item: posMatchedItem,
        quantity: qty,
        customerRef: posCustomerRef,
        actor: userProfile,
      });
      showToast(
        `Dispensed ${Math.round(qty)} × ${posMatchedItem.name}. Remaining shelf stock: ${res.newShelfQty}.`
      );
      setPosSearch('');
      setPosQty('1');
      setPosCustomerRef('');
    } catch (err) {
      setPosError(err instanceof Error ? err.message : 'Unable to complete sale.');
    } finally {
      setPosSubmitting(false);
    }
  };

  const handleResetAllInventory = async () => {
    if (!userProfile) return;
    setResettingInventory(true);
    try {
      const res = await resetAllInventoryAndSales(userProfile);
      showToast(
        `Reset complete: cleared ${res.clearedItems} live item(s), ${res.clearedSales} sale(s), and ${res.clearedMovements} movement log(s). Seller POS is now empty.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not reset inventory and seller stock.');
    } finally {
      setResettingInventory(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-600">Loading pharmacy workspace...</div>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <AuthScreen
        pendingVerificationUser={null}
        externalError={authPortalError}
        onVerificationConfirmed={async () => {}}
      />
    );
  }

  if (!firebaseUser.emailVerified) {
    return (
      <AuthScreen
        pendingVerificationUser={firebaseUser}
        externalError={authPortalError}
        onVerificationConfirmed={async () => {
          const current = auth.currentUser;
          if (current && current.emailVerified) {
            setFirebaseUser(current);
            await syncVerifiedUserProfile(current);
          }
        }}
      />
    );
  }

  if (!userProfile) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-600">Preparing portal session...</div>
      </div>
    );
  }

  if (userProfile.role === 'seller' || isDesignatedSellerEmail(userProfile.email)) {
    return (
      <SellerPanel
        seller={{ ...userProfile, role: 'seller' }}
        allItems={allItems}
        sales={sales}
        onSignOut={logoutAccount}
      />
    );
  }

  const navItems: { id: NavTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'catalog', label: 'Inventory & Stock', icon: <Boxes className="w-4 h-4" /> },
    { id: 'overview', label: 'Dispensary Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    {
      id: 'alerts',
      label: 'Expiry & Stock Alerts',
      icon: <Bell className="w-4 h-4" />,
      count: metrics.alertCount,
    },
    { id: 'pos', label: 'POS Stock', icon: <ShoppingBag className="w-4 h-4" /> },
    { id: 'movements', label: 'Movement Log', icon: <History className="w-4 h-4" /> },
    { id: 'sellers', label: 'Sellers & Access', icon: <Users className="w-4 h-4" /> },
  ];

  const pageTitleMap: Record<NavTab, string> = {
    catalog: 'Inventory & Batches',
    overview: 'Dispensary Overview',
    alerts: 'Expiry & Low-Stock Alerts',
    pos: 'POS Stock & Dispensing',
    movements: 'Real-Time Stock Movement Log',
    sellers: 'Sellers & Counter Access',
  };

  return (
    <div className="h-dvh overflow-hidden bg-slate-50 text-slate-900 flex">
      {/* Tablet & Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 xl:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Dark Navy Admin Sidebar */}
      {(!maximized || mobileMenuOpen) && (
        <aside
          className={`fixed inset-y-0 left-0 z-40 w-[236px] bg-[#0b1629] text-slate-100 flex flex-col justify-between border-r border-slate-800/80 transition-transform duration-200 shrink-0 ${
            !maximized ? 'xl:static xl:translate-x-0' : ''
          } ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}
        >
          <div className="p-4 space-y-6">
            {/* Brand Header */}
            <div className="flex items-center justify-between px-2 pt-1">
              <div className="min-w-0">
                <div className="text-base font-bold tracking-tight text-white truncate">
                  MedShelf Rx
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  Admin &amp; Counter Access
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="xl:hidden p-1.5 text-slate-400 hover:text-white rounded-md"
                aria-label="Close navigation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Sectioned Navigation */}
            <div className="space-y-2">
              <div className="px-2.5 text-[11px] font-medium text-slate-400">
                Admin Console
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
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-emerald-700 text-white shadow-sm'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        {nav.icon}
                        <span>{nav.label}</span>
                      </span>
                      {typeof nav.count === 'number' && nav.count > 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[11px] font-mono tabular-nums ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-800 text-slate-200'
                          }`}
                        >
                          {nav.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
          </div>

          {/* Bottom Admin Profile & Sign Out */}
          <div className="p-4 border-t border-slate-800/90 space-y-3">
            <div className="flex items-center gap-2.5 px-1">
              <img
                src="/src/assets/images/avatar_lead_pharmacist_1796551726553.jpg"
                alt={userProfile.displayName}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover border border-slate-700 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white truncate">
                  {userProfile.displayName}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {userProfile.email} · {userProfile.role === 'admin' ? 'Admin' : 'Pharmacist'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void logoutAccount()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-white/5 hover:bg-white/10 border border-slate-700/80 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </aside>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Non-Overlapping Top Header Bar */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-5 lg:px-6 h-13 flex items-center justify-between gap-3 shrink-0 z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="xl:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {mobileMenuOpen ? (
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
              <span className="hidden sm:inline whitespace-nowrap">Admin Panel</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {pageTitleMap[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('alerts')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Expiry &amp; Stock Alerts</span>
              <span className="font-mono tabular-nums">({lowStockAlerts.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <ScanBarcode className="w-3.5 h-3.5" />
              Scan Barcode
            </button>

            <button
              type="button"
              onClick={() => setAddCustomOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Product
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <div className="flex-1 overflow-y-auto">
          {/* Live Action Toast */}
          {toastMsg && (
            <div className="mx-4 sm:mx-6 mt-4 flex items-center justify-between gap-3 px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{toastMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setToastMsg(null)}
                className="text-emerald-700 hover:text-emerald-900"
                aria-label="Dismiss message"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Main Viewport */}
          <main className="p-4 sm:p-5 lg:p-6 max-w-[1440px] w-full mx-auto space-y-5">
            {/* Unacknowledged Alert Notice Banner */}
            {lowStockAlerts.length > 0 && activeTab !== 'alerts' && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 bg-rose-50/90 border border-rose-200 rounded-xl text-xs text-rose-800">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span className="truncate">
                    <span className="font-semibold tabular-nums">{lowStockAlerts.length}</span>{' '}
                    inventory alert(s): {lowStockAlerts[0].name} ({lowStockAlerts[0].itemId}) is at{' '}
                    <span className="font-semibold tabular-nums">{lowStockAlerts[0].shelfQty}</span>{' '}
                    on shelf {lowStockAlerts[0].shelfLocation}
                    {lowStockAlerts.length > 1
                      ? ` and ${lowStockAlerts.length - 1} more stock warnings.`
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

          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <>
              {/* 4-Column KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs text-slate-500">Pre-Registered Formulary</div>
                  <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {metrics.totalSkus}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums">
                    {metrics.stockedSkuCount} active · {metrics.syncedCloudCount} cloud-synced
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs text-slate-500">Units on Shelves</div>
                  <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {metrics.totalShelfUnits.toLocaleString()}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums">
                    {metrics.totalWarehouseUnits.toLocaleString()} waiting in warehouse
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs text-slate-500">Low-Stock Alerts</div>
                  <div
                    className={`text-2xl font-bold tabular-nums mt-1 ${
                      metrics.alertCount > 0 ? 'text-amber-600' : 'text-emerald-700'
                    }`}
                  >
                    {metrics.alertCount}
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('alerts')}
                    className="text-xs font-medium text-teal-700 hover:underline mt-1"
                  >
                    Review reorder queue
                  </button>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="text-xs text-slate-500">Recorded POS Revenue</div>
                  <div className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    ₱{metrics.totalRevenue.toFixed(2)}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums">
                    {sales.length} live receipts · {metrics.totalSoldUnits.toLocaleString()} sold
                  </div>
                </div>
              </div>

              {/* Featured Item #1 Pipeline Spotlight */}
              {spotlightItem && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                    <div className="flex items-start gap-4">
                      <ItemThumbnail
                        src={spotlightItem.imageUrl}
                        alt={spotlightItem.name}
                        size="lg"
                      />
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-medium text-teal-700">Primary Item Workflow</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{spotlightItem.itemId}</span>
                          <span aria-hidden="true">·</span>
                          <span>Shelf {spotlightItem.shelfLocation}</span>
                        </div>
                        <h2 className="text-lg font-bold text-slate-900">{spotlightItem.name}</h2>
                        <p className="text-xs text-slate-600">
                          {spotlightItem.genericName} · {spotlightItem.manufacturer} · Batch{' '}
                          <span className="font-mono">{spotlightItem.batchNumber}</span> · Exp{' '}
                          <span className="font-mono">{spotlightItem.expiryDate}</span>
                        </p>
                        <div className="flex flex-wrap items-center gap-6 pt-1 text-xs">
                          <div>
                            <span className="text-slate-500">1. Imported (Warehouse): </span>
                            <span className="font-semibold text-slate-900 tabular-nums">
                              {spotlightItem.warehouseQty}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">2. On Shelves: </span>
                            <span className="font-semibold text-emerald-700 tabular-nums">
                              {spotlightItem.shelfQty}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">3. Sold: </span>
                            <span className="font-semibold text-slate-900 tabular-nums">
                              {spotlightItem.soldQty}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <BarcodeGraphic code={spotlightItem.barcode} height={30} />
                      <button
                        type="button"
                        onClick={() => openActionModal(spotlightItem, 'import')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                      >
                        <PackagePlus className="w-3.5 h-3.5" />
                        1. Indicate Import
                      </button>
                      <button
                        type="button"
                        onClick={() => openActionModal(spotlightItem, 'shelve')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg whitespace-nowrap"
                      >
                        <Warehouse className="w-3.5 h-3.5" />
                        2. Put on Shelves
                      </button>
                      <button
                        type="button"
                        onClick={() => openActionModal(spotlightItem, 'sell')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        3. Sell Item
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Split Panels: Urgent Alerts & Live Movements */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Urgent Low-Stock Alerts */}
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      <h3 className="text-sm font-semibold text-slate-900">
                        Priority Low-Stock Alerts
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('alerts')}
                      className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                    >
                      View all ({lowStockAlerts.length})
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>

                  {lowStockAlerts.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      All active shelf items are above their minimum thresholds.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200">
                      {lowStockAlerts.slice(0, 6).map((item) => (
                        <div
                          key={item.itemId}
                          className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <ItemThumbnail
                              src={item.imageUrl}
                              alt={item.name}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-slate-900 truncate">
                                {item.name}
                              </div>
                              <div className="text-xs text-slate-500 tabular-nums">
                                Shelf {item.shelfLocation}:{' '}
                                <span
                                  className={
                                    item.shelfQty === 0
                                      ? 'text-red-700 font-semibold'
                                      : 'text-amber-700 font-semibold'
                                  }
                                >
                                  {item.shelfQty} left
                                </span>{' '}
                                (min {item.minThreshold}) · Warehouse: {item.warehouseQty}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              openActionModal(item, item.warehouseQty > 0 ? 'shelve' : 'import')
                            }
                            className="px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md whitespace-nowrap shrink-0"
                          >
                            {item.warehouseQty > 0 ? 'Put on Shelf' : 'Import'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Real-Time Movement Feed */}
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
                    <div className="flex items-center gap-2">
                      <History className="w-4 h-4 text-teal-700" />
                      <h3 className="text-sm font-semibold text-slate-900">
                        Live Stock Movements
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('movements')}
                      className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                    >
                      Full log
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>

                  {dataLoading ? (
                    <div className="p-6 text-xs text-slate-500">Syncing live database feed...</div>
                  ) : movements.length === 0 ? (
                    <div className="p-6 text-center space-y-3">
                      <p className="text-xs text-slate-600">
                        No live transactions recorded yet. Open Inventory &amp; Stock to import items directly onto the Seller POS shelf.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('catalog')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg"
                      >
                        <PackagePlus className="w-3.5 h-3.5" />
                        Go to Inventory &amp; Stock
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200">
                      {movements.slice(0, 6).map((mov) => (
                        <div
                          key={mov.movementId}
                          className="flex items-center justify-between gap-3 px-5 py-3"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 truncate">
                              {mov.itemName}
                            </div>
                            <div className="text-xs text-slate-500 truncate">
                              <span className="capitalize font-medium text-slate-700">
                                {mov.action === 'shelve' ? 'Put on shelf' : mov.action}
                              </span>{' '}
                              · {mov.performedByName}
                              {mov.shelfLocation ? ` · Bin ${mov.shelfLocation}` : ''}
                            </div>
                          </div>
                          <span className="text-xs font-mono font-semibold tabular-nums text-slate-900 shrink-0">
                            {mov.action === 'sell' ? `-${mov.quantity}` : `+${mov.quantity}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* INVENTORY & BATCHES TAB */}
          {activeTab === 'catalog' && (
            <AdminInventoryPanel
              allItems={allItems}
              inventoryCostValue={metrics.inventoryCostValue}
              expiredCount={metrics.expiredCount}
              expiring30Count={metrics.expiring30Count}
              expiring12mCount={metrics.expiring12mCount}
              lowStockCount={metrics.alertCount}
              totalShelfUnits={metrics.totalShelfUnits}
              resettingInventory={resettingInventory}
              onResetInventory={handleResetAllInventory}
              onOpenScanner={() => setScannerOpen(true)}
              onOpenAddCustom={() => setAddCustomOpen(true)}
              onOpenActionModal={openActionModal}
            />
          )}

          {/* LOW-STOCK ALERTS TAB */}
          {activeTab === 'alerts' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Active Low-Stock &amp; Replenishment Queue
                  </h2>
                  <p className="text-xs text-slate-600">
                    Items below their configured shelf minimum threshold appear here automatically in real time.
                  </p>
                </div>
                <span className="text-xs font-mono font-semibold text-amber-700 tabular-nums">
                  {lowStockAlerts.length} items needing attention
                </span>
              </div>

              {lowStockAlerts.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <PackageCheck className="w-8 h-8 text-emerald-600 mx-auto" />
                  <div className="text-sm font-medium text-slate-900">All shelves healthy</div>
                  <p className="text-xs text-slate-500">
                    No stocked medications are currently below their reorder threshold.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {lowStockAlerts.map((item) => (
                    <div
                      key={item.itemId}
                      className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50"
                    >
                      <div className="flex items-start gap-3.5">
                        <ItemThumbnail src={item.imageUrl} alt={item.name} size="md" />
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono text-slate-700">{item.itemId}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{item.barcode}</span>
                            <span aria-hidden="true">·</span>
                            <span>Shelf {item.shelfLocation}</span>
                          </div>
                          <div className="text-sm font-semibold text-slate-900">{item.name}</div>
                          <div className="text-xs text-slate-600 tabular-nums">
                            On Shelf:{' '}
                            <span
                              className={
                                item.shelfQty === 0
                                  ? 'text-red-700 font-semibold'
                                  : 'text-amber-700 font-semibold'
                              }
                            >
                              {item.shelfQty} units
                            </span>{' '}
                            (Alert threshold: {item.minThreshold}) · Warehouse Backup:{' '}
                            <span className="font-medium text-slate-900">{item.warehouseQty}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openActionModal(item, 'import')}
                          className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                        >
                          Indicate Import
                        </button>
                        {item.warehouseQty > 0 && (
                          <button
                            type="button"
                            onClick={() => openActionModal(item, 'shelve')}
                            className="px-3 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
                          >
                            Put on Shelves
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* POS & DISPENSING TAB */}
          {activeTab === 'pos' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Quick Counter Checkout */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5 h-fit">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-900">Counter POS Checkout</h2>
                  <button
                    type="button"
                    onClick={() => setScannerOpen(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-800"
                  >
                    <ScanBarcode className="w-4 h-4" />
                    Use Camera
                  </button>
                </div>

                <form onSubmit={handlePosQuickSell} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Scan Barcode or Search Medication
                    </label>
                    <input
                      type="text"
                      value={posSearch}
                      onChange={(e) => {
                        setPosSearch(e.target.value);
                        setPosError(null);
                      }}
                      placeholder="Scan 890100000001 or type Amoxil..."
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>

                  {posMatchedItem ? (
                    <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <ItemThumbnail
                            src={posMatchedItem.imageUrl}
                            alt={posMatchedItem.name}
                            size="md"
                          />
                          <div>
                            <div className="text-sm font-semibold text-slate-900">
                              {posMatchedItem.name}
                            </div>
                            <div className="text-xs text-slate-500">
                              Shelf {posMatchedItem.shelfLocation} · Available:{' '}
                              <span className="font-semibold text-slate-900 tabular-nums">
                                {posMatchedItem.shelfQty}
                              </span>
                            </div>
                          </div>
                        </div>
                        <span className="text-sm font-bold text-slate-900 tabular-nums">
                          ₱{posMatchedItem.unitPrice.toFixed(2)}
                        </span>
                      </div>

                      {posMatchedItem.shelfQty === 0 && (
                        <div className="text-xs text-red-700 flex items-center justify-between pt-1">
                          <span>Out of stock on shelf.</span>
                          <button
                            type="button"
                            onClick={() =>
                              openActionModal(
                                posMatchedItem,
                                posMatchedItem.warehouseQty > 0 ? 'shelve' : 'import'
                              )
                            }
                            className="underline font-medium text-teal-700"
                          >
                            {posMatchedItem.warehouseQty > 0 ? 'Put on Shelf' : 'Import Stock'}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : posSearch.trim().length > 0 ? (
                    <div className="text-xs text-slate-500">No matching item found.</div>
                  ) : null}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Quantity
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={posMatchedItem ? Math.max(1, posMatchedItem.shelfQty) : 999}
                        value={posQty}
                        onChange={(e) => setPosQty(e.target.value)}
                        className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Rx / Customer Ref
                      </label>
                      <input
                        type="text"
                        value={posCustomerRef}
                        onChange={(e) => setPosCustomerRef(e.target.value)}
                        placeholder="Optional"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  {posError && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                      {posError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={posSubmitting || !posMatchedItem || posMatchedItem.shelfQty === 0}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    {posSubmitting
                      ? 'Recording Sale...'
                      : posMatchedItem
                      ? `Dispense & Charge ₱${(
                          posMatchedItem.unitPrice * Math.max(1, Number(posQty) || 1)
                        ).toFixed(2)}`
                      : 'Select Item to Dispense'}
                  </button>
                </form>
              </div>

              {/* Recent Sales Receipts */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Recent Dispensing Receipts
                  </h3>
                  <span className="text-xs text-slate-500 tabular-nums">{sales.length} records</span>
                </div>

                {sales.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    Completed sales from the counter POS or item drawer will appear here in real time.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                          <th className="py-2.5 px-4">Item</th>
                          <th className="py-2.5 px-4">Ref / Staff</th>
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
                              <div>{sale.customerRef || 'Walk-in'}</div>
                              <div className="text-slate-400">{sale.cashierName}</div>
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                              {sale.quantity}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                              ₱{sale.totalAmount.toFixed(2)}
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

          {/* MOVEMENT AUDIT LOG TAB */}
          {activeTab === 'movements' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Stock Movement Audit Trail
                  </h2>
                  <p className="text-xs text-slate-600">
                    Every supplier import, shelf placement, and point-of-sale dispense is logged with staff attribution.
                  </p>
                </div>
                <span className="text-xs text-slate-500 tabular-nums">{movements.length} events</span>
              </div>

              {movements.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  No stock movement events logged yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                        <th className="py-3 px-4">Action</th>
                        <th className="py-3 px-4">Medication</th>
                        <th className="py-3 px-4">Bin / Batch</th>
                        <th className="py-3 px-4">Staff</th>
                        <th className="py-3 px-4">Notes</th>
                        <th className="py-3 px-4 text-right">Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 text-xs">
                      {movements.map((mov) => (
                        <tr key={mov.movementId} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 font-medium capitalize text-slate-900 whitespace-nowrap">
                            {mov.action === 'shelve' ? 'Put on Shelf' : mov.action}
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-medium text-slate-900">{mov.itemName}</div>
                            <div className="font-mono text-slate-500">{mov.barcode}</div>
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                            {mov.shelfLocation || '—'} · {mov.batchNumber || '—'}
                          </td>
                          <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                            {mov.performedByName}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600 max-w-xs truncate">
                            {mov.notes || '—'}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {mov.action === 'sell' ? `-${mov.quantity}` : `+${mov.quantity}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SELLER ACCOUNTS REGISTRATION TAB */}
          {activeTab === 'sellers' && (
            <SellerManagementPanel
              adminProfile={userProfile}
              onNotify={(msg) => showToast(msg)}
            />
          )}
          </main>
        </div>
      </div>

      {/* Modals */}
      <BarcodeScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        items={allItems}
        onItemMatched={(matched) => {
          setScannerOpen(false);
          const tab: ItemActionTab =
            matched.shelfQty > 0 ? 'sell' : matched.warehouseQty > 0 ? 'shelve' : 'import';
          openActionModal(matched, tab);
        }}
      />

      <ItemActionModal
        item={selectedItem}
        initialTab={selectedActionTab}
        actor={userProfile}
        onClose={() => setSelectedItem(null)}
        onCompleted={(message) => showToast(message)}
      />

      <AddCustomItemModal
        isOpen={addCustomOpen}
        onClose={() => setAddCustomOpen(false)}
        actor={userProfile}
        onCreated={(created) => {
          showToast(`Registered ${created.name} (${created.barcode}) into inventory.`);
        }}
      />
    </div>
  );
}
