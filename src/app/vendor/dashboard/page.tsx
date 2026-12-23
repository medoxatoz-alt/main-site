'use client';

import { useCallback, useEffect, useState } from 'react';
import { displayContact } from '@/lib/format';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import toast from 'react-hot-toast';
import {
  Package, ShoppingBag, ScanBarcode, Wallet, ExternalLink, Store, Clock, Lock, CheckCircle2,
} from 'lucide-react';
import AddProductModal from '@/components/AddProductModal';
import EditProductModal from '@/components/EditProductModal';
import ProductsTab from '@/sections/admin/ProductsTab';
import OrdersTab from '@/sections/admin/OrdersTab';
import CommissionsTab from '@/sections/admin/CommissionsTab';
import SkuSearchTab from '@/sections/admin/SkuSearchTab';
import { DashboardShellSkeleton, StatGridSkeleton } from '@/components/Skeleton';
import { MotionTabPanel } from '@/components/MotionPrimitives';

type Tab = 'products' | 'orders' | 'sku-search' | 'commissions';

const TAB_LABELS: Record<Tab, { title: string; sub: string }> = {
  products: { title: 'My Products', sub: 'Manage your catalog listings, variants, and stock' },
  orders: { title: 'My Orders', sub: 'Track, confirm, and ship customer orders' },
  'sku-search': { title: 'SKU Lookup', sub: 'Quickly find products and pending orders by SKU' },
  commissions: { title: 'Earnings & Payouts', sub: 'Balances, commission rates, ledger, and settlement statements' },
};

const inr = (n: number | null | undefined) =>
  n == null
    ? '₹0.00'
    : new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(n);

export default function VendorDashboard() {
  const { user, loading } = useAuth();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<Tab>('products');
  const [products, setProducts] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [balances, setBalances] = useState<{
    pending: number;
    available: number;
    reserved: number;
    settled: number;
  } | null>(null);
  const [balancesLoading, setBalancesLoading] = useState(true);
  const [setupStatus, setSetupStatus] = useState<{
    commissionConfigured: boolean;
    pickupConfigured: boolean;
    canAddProducts: boolean;
    commissionBps: number | null;
    shiprocketPickupLocation: string;
  } | null>(null);
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [productToEdit, setProductToEdit] = useState<any | null>(null);

  // Guard
  useEffect(() => {
    if (!loading) {
      if (!user) {
        router.replace('/signin');
        return;
      }
      if (user.role !== 'vendor') {
        router.replace('/');
        toast.error('Access denied. Vendors only.');
        return;
      }
      if (user.status !== 'approved') {
        router.replace('/vendor/not-approved');
        return;
      }
    }
  }, [user, loading, router]);

  const fetchBalances = useCallback(async () => {
    if (!user || user.role !== 'vendor' || user.status !== 'approved') return;
    setBalancesLoading(true);
    try {
      const [balRes, setupRes] = await Promise.all([
        api.get('/commissions/me/balances'),
        api.get('/commissions/me/setup').catch(() => ({ data: null })),
      ]);
      setBalances(balRes.data);
      if (setupRes.data) setSetupStatus(setupRes.data);
    } catch {
      // Non-blocking: balances card degrades gracefully
    } finally {
      setBalancesLoading(false);
    }
  }, [user]);

  const fetchData = useCallback(async () => {
    if (!user) return;
    setIsFetching(true);
    setFetchError(false);
    try {
      if (activeTab === 'products') {
        const res = await api.get(`/products/vendor/${user.uid}`);
        setProducts(res.data);
      } else if (activeTab === 'orders') {
        const res = await api.get('/orders/vendor');
        setOrders(res.data);
      } else if (activeTab === 'sku-search') {
        const [prod, ord] = await Promise.all([
          api.get(`/products/vendor/${user.uid}`),
          api.get('/orders/vendor'),
        ]);
        setProducts(prod.data);
        setOrders(ord.data);
      }
    } catch {
      toast.error('Failed to fetch data');
      setFetchError(true);
    } finally {
      setIsFetching(false);
    }
  }, [activeTab, user]);

  useEffect(() => {
    if (user?.role === 'vendor' && user?.status === 'approved') {
      fetchBalances();
      if (activeTab !== 'commissions') fetchData();
    }
  }, [activeTab, user, fetchData, fetchBalances]);

  const handleDeleteProduct = async (id: string) => {
    try {
      await api.post(`/products/${id}/archive`);
      toast.success('Product archived.');
      fetchData();
    } catch {
      toast.error('Failed to archive product.');
    }
  };

  const handleRestoreProduct = async (id: string) => {
    try {
      await api.post(`/products/${id}/restore`);
      toast.success('Product restored.');
      fetchData();
    } catch {
      toast.error('Failed to restore product.');
    }
  };

  if (loading) {
    return <DashboardShellSkeleton />;
  }
  if (!user || user.role !== 'vendor' || user.status !== 'approved') return null;

  const sidebarLinks: { id: Tab; label: string; icon: React.ElementType }[] = [
    { id: 'products', label: 'My Products', icon: Package },
    { id: 'orders', label: 'My Orders', icon: ShoppingBag },
    { id: 'sku-search', label: 'SKU Lookup', icon: ScanBarcode },
    { id: 'commissions', label: 'Earnings & Payouts', icon: Wallet },
  ];

  const meta = TAB_LABELS[activeTab];

  return (
    <div className="min-h-screen flex bg-page">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-nav-bg flex-col sticky top-0 h-screen">
        <div className="px-5 h-16 flex items-center gap-2.5 border-b border-white/[0.06]">
          <div className="w-8 h-8 rounded-lg bg-gold-primary grid place-items-center">
            <Store className="w-4 h-4 text-ink" />
          </div>
          <div>
            <div className="text-white font-semibold text-sm leading-tight">MedoxAtoZ</div>
            <div className="text-white/40 text-[11px]">Seller portal</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto overscroll-contain scrollbar-dark py-4">
          <div className="px-5 pb-2 text-[11px] font-medium text-white/35">Storefront</div>
          {sidebarLinks.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => {
                  setActiveTab(id);
                  setIsFetching(id !== 'commissions');
                }}
                className={`mx-2 w-[calc(100%-16px)] flex items-center gap-3 px-3 h-9 rounded-lg text-[13.5px] transition-colors mb-0.5 ${
                  active ? 'bg-white/[0.09] text-white font-medium' : 'text-white/60 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-gold-primary' : ''}`} />
                <span className="flex-1 text-left">{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="px-4 py-4 border-t border-white/[0.06] flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-gold-primary/15 border border-gold-primary/25 grid place-items-center text-gold-primary text-xs font-semibold shrink-0">
            {(user.name || user.email || 'S').charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="text-white text-xs font-medium truncate">{user.name || displayContact(user.email)}</div>
            <div className="text-white/40 text-[11px] truncate">{displayContact(user.email)}</div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0">
        <header className="bg-white/90 backdrop-blur border-b border-line px-4 lg:px-8 h-16 flex items-center gap-3 sticky top-0 z-10">
          <div className="min-w-0">
            <h1 className="text-[17px] font-semibold text-ink leading-tight truncate">{meta.title}</h1>
            <p className="text-[12.5px] text-text-muted truncate hidden sm:block">{meta.sub}</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => router.push('/')}
              className="h-9 px-3.5 text-[13px] font-medium text-ink border border-line bg-white hover:bg-gray-50 rounded-lg inline-flex items-center gap-1.5 pressable"
            >
              <ExternalLink className="w-3.5 h-3.5" /> <span className="hidden sm:inline">View store</span>
            </button>
          </div>
        </header>

        {/* Mobile Tab Strip */}
        <div className="lg:hidden bg-white border-b border-line px-4 py-2 flex gap-1.5 overflow-x-auto no-scrollbar">
          {sidebarLinks.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => {
                  setActiveTab(id);
                  setIsFetching(id !== 'commissions');
                }}
                className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                  active ? 'bg-ink text-white' : 'bg-gray-100 text-gray-600'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-gold-primary' : ''}`} />
                {label}
              </button>
            );
          })}
        </div>

        <div className="p-4 lg:p-8 max-w-[1600px] space-y-6">
          {/* Quick Earnings Summary */}
          {balancesLoading ? (
            <StatGridSkeleton count={4} />
          ) : balances ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bg-white rounded-2xl border border-line p-4">
                <div className="flex items-center justify-between text-xs text-text-muted">
                  <span>Pending Escrow</span>
                  <Clock className="w-4 h-4 text-amber-500" />
                </div>
                <div className="mt-1.5 text-xl font-bold text-ink tabular-nums">{inr(balances.pending)}</div>
                <p className="text-[11px] text-text-muted mt-0.5">Awaiting delivery &amp; hold</p>
              </div>
              <div className="bg-white rounded-2xl border border-line p-4">
                <div className="flex items-center justify-between text-xs text-text-muted">
                  <span>Available for Payout</span>
                  <Wallet className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="mt-1.5 text-xl font-bold text-emerald-700 tabular-nums">{inr(balances.available)}</div>
                <p className="text-[11px] text-text-muted mt-0.5">Eligible for settlement</p>
              </div>
              <div className="bg-white rounded-2xl border border-line p-4">
                <div className="flex items-center justify-between text-xs text-text-muted">
                  <span>In Settlement</span>
                  <Lock className="w-4 h-4 text-blue-500" />
                </div>
                <div className="mt-1.5 text-xl font-bold text-ink tabular-nums">{inr(balances.reserved)}</div>
                <p className="text-[11px] text-text-muted mt-0.5">Scheduled payout batch</p>
              </div>
              <div className="bg-white rounded-2xl border border-line p-4">
                <div className="flex items-center justify-between text-xs text-text-muted">
                  <span>Total Settled</span>
                  <CheckCircle2 className="w-4 h-4 text-gray-500" />
                </div>
                <div className="mt-1.5 text-xl font-bold text-ink tabular-nums">{inr(balances.settled)}</div>
                <p className="text-[11px] text-text-muted mt-0.5">Paid to your bank</p>
              </div>
            </div>
          ) : null}

          {setupStatus && !setupStatus.canAddProducts && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-2">
              <div className="text-sm font-bold text-amber-950">
                Seller onboarding incomplete — admin must finish setup before you can add products
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Account Approved
                </span>
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold ${
                  setupStatus.commissionConfigured ? 'bg-emerald-100 text-emerald-800' : 'bg-white border border-amber-300 text-amber-900'
                }`}>
                  {setupStatus.commissionConfigured ? `Commission Set (${(setupStatus.commissionBps ?? 0) / 100}%)` : 'Commission Rate Pending'}
                </span>
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold ${
                  setupStatus.pickupConfigured ? 'bg-emerald-100 text-emerald-800' : 'bg-white border border-amber-300 text-amber-900'
                }`}>
                  {setupStatus.pickupConfigured ? 'Full Pickup Location Set' : 'Full Pickup Location Pending'}
                </span>
              </div>
              <p className="text-xs text-amber-800">
                Note: Once enabled, every product you submit will also require admin approval before going live on the store.
              </p>
            </div>
          )}

          <MotionTabPanel tabKey={activeTab}>
            {activeTab === 'products' && (
              <>
                <ProductsTab
                  products={products}
                  isFetching={isFetching}
                  fetchError={fetchError}
                  onDelete={handleDeleteProduct}
                  onRestore={handleRestoreProduct}
                  onAdd={() => setIsAddModalOpen(true)}
                  onEdit={(p) => setProductToEdit(p)}
                  canAdd={setupStatus ? setupStatus.canAddProducts : false}
                  addBlockedReason={
                    setupStatus && !setupStatus.canAddProducts
                      ? 'Admin must configure commission & full pickup location first'
                      : undefined
                  }
                />
                <AddProductModal isOpen={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} onSuccess={fetchData} />
                <EditProductModal
                  isOpen={!!productToEdit}
                  product={productToEdit}
                  onClose={() => setProductToEdit(null)}
                  onSuccess={fetchData}
                />
              </>
            )}
            {activeTab === 'sku-search' && (
              <>
                <SkuSearchTab products={products} orders={orders} isFetching={isFetching} onEdit={(p) => setProductToEdit(p)} />
                <EditProductModal
                  isOpen={!!productToEdit}
                  product={productToEdit}
                  onClose={() => setProductToEdit(null)}
                  onSuccess={fetchData}
                />
              </>
            )}
            {activeTab === 'commissions' && <CommissionsTab vendor />}
            {activeTab === 'orders' && (
              <OrdersTab
                orders={orders}
                isFetching={isFetching}
                fetchError={fetchError}
                viewerUid={user.uid}
                viewerRole="vendor"
                onRefresh={() => {
                  fetchData();
                  fetchBalances();
                }}
                emptyMessage="No orders yet."
              />
            )}
          </MotionTabPanel>
        </div>
      </main>
    </div>
  );
}
