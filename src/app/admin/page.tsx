'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { displayContact } from '@/lib/format';
import { useAuth } from '@/context/AuthContext';
import { useRouter, useSearchParams } from 'next/navigation';
import api, { invalidateProductsCache } from '@/lib/api';
import toast from 'react-hot-toast';
import {
  Loader2, LayoutDashboard, Users, Package, PackageCheck, ShoppingBag, BarChart3, XCircle, CreditCard, Store,
  ArrowLeft, FolderTree, HelpCircle, Image as ImageIcon, Tag, Home, Boxes, UserRound, ExternalLink, ScanBarcode,
} from 'lucide-react';
import AddProductModal from '@/components/AddProductModal';
import VendorsTab from '@/sections/admin/VendorsTab';
import ProductsTab from '@/sections/admin/ProductsTab';
import ApproveProductsTab from '@/sections/admin/ApproveProductsTab';
import OrdersTab from '@/sections/admin/OrdersTab';
import AnalyticsTab from '@/sections/admin/AnalyticsTab';
import EditProductModal from '@/components/EditProductModal';
import SubcategoriesTab from '@/sections/admin/SubcategoriesTab';
import FaqsTab from '@/sections/admin/FaqsTab';
import BannersTab from '@/sections/admin/BannersTab';
import CouponsTab from '@/sections/admin/CouponsTab';
import OverviewTab from '@/sections/admin/OverviewTab';
import CustomersTab from '@/sections/admin/CustomersTab';
import InventoryTab from '@/sections/admin/InventoryTab';
import SkuSearchTab from '@/sections/admin/SkuSearchTab';
import { productStock, LOW_STOCK } from '@/sections/admin/adminUtils';
import { DashboardShellSkeleton } from '@/components/Skeleton';
import { MotionTabPanel } from '@/components/MotionPrimitives';

type Tab =
  | 'overview' | 'analytics'
  | 'all-orders' | 'orders' | 'cancelled-orders'
  | 'products' | 'approve-products' | 'vendor-products' | 'inventory' | 'sku-search' | 'subcategories'
  | 'customers' | 'vendors'
  | 'coupons' | 'faqs' | 'banners';

interface NavItem { id: Tab; label: string; icon: React.ElementType; badge?: 'vendors' | 'stock' | 'payments' | 'pendingProducts' }

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  { title: 'Dashboard', items: [
    { id: 'overview', label: 'Overview', icon: Home, badge: 'payments' },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  ] },
  { title: 'Sales', items: [
    { id: 'all-orders', label: 'All orders', icon: LayoutDashboard },
    { id: 'orders', label: 'My store orders', icon: ShoppingBag },
    { id: 'cancelled-orders', label: 'Cancelled & refunds', icon: XCircle },
  ] },
  { title: 'Catalog', items: [
    { id: 'products', label: 'My products', icon: Package },
    { id: 'approve-products', label: 'Approve products', icon: PackageCheck, badge: 'pendingProducts' },
    { id: 'inventory', label: 'Inventory', icon: Boxes, badge: 'stock' },
    { id: 'sku-search', label: 'SKU lookup', icon: ScanBarcode },
    { id: 'subcategories', label: 'Categories', icon: FolderTree },
  ] },
  { title: 'People', items: [
    { id: 'customers', label: 'Customers', icon: UserRound },
    { id: 'vendors', label: 'Sellers', icon: Users, badge: 'vendors' },
  ] },
  { title: 'Marketing & support', items: [
    { id: 'coupons', label: 'Coupons & offers', icon: Tag },
    { id: 'faqs', label: 'Help & FAQs', icon: HelpCircle },
    { id: 'banners', label: 'Banners', icon: ImageIcon },
  ] },
];

const TAB_TITLES: Partial<Record<Tab, { title: string; sub: string }>> = {
  overview: { title: 'Overview', sub: 'How the store is doing and what needs your attention' },
  analytics: { title: 'Analytics', sub: 'Revenue and order breakdowns' },
  'all-orders': { title: 'All orders', sub: 'Every order across MedoxAtoZ and sellers' },
  orders: { title: 'My store orders', sub: 'Orders for products MedoxAtoZ sells directly' },
  'cancelled-orders': { title: 'Cancelled & refunds', sub: 'Cancelled orders and their refund status' },
  products: { title: 'My products', sub: 'Products MedoxAtoZ sells directly' },
  'approve-products': { title: 'Approve products', sub: 'Review and approve seller-submitted products before they go live' },
  inventory: { title: 'Inventory', sub: 'Stock levels across the whole catalog' },
  'sku-search': { title: 'SKU lookup', sub: 'Scan or type a SKU to find the product and the orders that need it' },
  subcategories: { title: 'Categories', sub: 'Manage sub-categories' },
  customers: { title: 'Customers', sub: 'Everyone who has signed up, with their order history' },
  vendors: { title: 'Sellers', sub: 'Approve and manage marketplace sellers' },
  coupons: { title: 'Coupons & offers', sub: 'Discount codes and promotions' },
  faqs: { title: 'Help & FAQs', sub: 'Answers shown in the Help & guides sheet' },
  banners: { title: 'Homepage Banners', sub: 'Manage the promotional image carousel on the homepage' },
};

// Tabs that work on a phone; the rest are wide data tables.
const MOBILE_TABS: Tab[] = ['overview', 'analytics'];

function AdminDashboardContent() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const focusOrderId = searchParams.get('orderId') || undefined;

  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [vendors, setVendors] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [catalog, setCatalog] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [attention, setAttention] = useState<any[]>([]);
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);
  const [selectedVendorName, setSelectedVendorName] = useState<string | null>(null);
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [productToEdit, setProductToEdit] = useState<any | null>(null);

  useEffect(() => {
    if (!loading && (!user || user.role !== 'admin')) router.replace('/signin');
  }, [user, loading, router]);

  // Deep links: ?orderId=… opens that order; ?tab=… opens a tab.
  useEffect(() => {
    if (focusOrderId) setActiveTab('all-orders');
    else {
      const tabParam = searchParams.get('tab') as Tab | null;
      if (tabParam) setActiveTab(tabParam);
    }
  }, [focusOrderId, searchParams]);

  // Whole catalog = public listing + the admin's own products (incl. unpublished).
  const loadCatalog = useCallback(async () => {
    if (!user) return [];
    const [pub, own] = await Promise.all([
      api.get('/products').then((r) => r.data || []).catch(() => []),
      api.get(`/products/vendor/${user.uid}`).then((r) => r.data || []).catch(() => []),
    ]);
    const map = new Map<string, any>();
    for (const p of [...pub, ...own]) map.set(p.id, p);
    return [...map.values()];
  }, [user]);

  const fetchData = useCallback(async () => {
    if (!user) return;
    setIsFetching(true);
    setFetchError(false);
    try {
      switch (activeTab) {
        case 'overview': {
          const [o, v, c, a] = await Promise.all([
            api.get('/orders').then((r) => r.data),
            api.get('/vendors').then((r) => r.data).catch(() => []),
            loadCatalog(),
            api.get('/payments/intents/attention').then((r) => r.data).catch(() => []),
          ]);
          setOrders(o); setVendors(v); setCatalog(c); setAttention(a);
          break;
        }
        case 'customers': {
          const [u, o] = await Promise.all([api.get('/admin/users').then((r) => r.data), api.get('/orders').then((r) => r.data)]);
          setUsers(u); setOrders(o);
          break;
        }
        case 'inventory': {
          const [c, v] = await Promise.all([loadCatalog(), api.get('/vendors').then((r) => r.data).catch(() => [])]);
          setCatalog(c); setVendors(v);
          break;
        }
        case 'sku-search': {
          const [c, o, v] = await Promise.all([
            loadCatalog(),
            api.get('/orders').then((r) => r.data),
            api.get('/vendors').then((r) => r.data).catch(() => []),
          ]);
          setCatalog(c); setOrders(o); setVendors(v);
          break;
        }
        case 'vendors': {
          const [vList, cList] = await Promise.all([
            api.get('/vendors').then((r) => r.data),
            api.get('/commissions/vendors').then((r) => r.data).catch(() => []),
          ]);
          const byUid = new Map((Array.isArray(cList) ? cList : []).map((c: any) => [c.uid, c]));
          setVendors(
            (Array.isArray(vList) ? vList : []).map((v: any) => {
              const fin = byUid.get(v.uid);
              return fin ? { ...v, ...fin } : v;
            })
          );
          break;
        }
        case 'products':
          setProducts((await api.get(`/products/vendor/${user.uid}`)).data);
          break;
        case 'approve-products':
          setProducts((await api.get('/products/admin/moderation')).data);
          break;
        case 'vendor-products':
          if (selectedVendorId) setProducts((await api.get(`/products/vendor/${selectedVendorId}`)).data);
          break;
        case 'orders':
          setOrders((await api.get('/orders/vendor')).data);
          break;
        case 'all-orders':
        case 'cancelled-orders':
        case 'analytics':
          setOrders((await api.get('/orders')).data);
          break;
      }
    } catch {
      toast.error('Failed to fetch data');
      setFetchError(true);
    } finally {
      setIsFetching(false);
    }
  }, [user, activeTab, selectedVendorId, loadCatalog]);

  useEffect(() => { if (user?.role === 'admin') fetchData(); }, [fetchData, user]);

  // Sidebar badges (pending sellers, pending products, stock alerts, payment issues) — light, once.
  const [badges, setBadges] = useState({ vendors: 0, stock: 0, payments: 0, pendingProducts: 0 });
  const [badgeTick, setBadgeTick] = useState(0);
  useEffect(() => {
    if (user?.role !== 'admin') return;
    Promise.all([
      api.get('/vendors').then((r) => r.data).catch(() => []),
      loadCatalog(),
      api.get('/payments/intents/attention').then((r) => r.data).catch(() => []),
      api.get('/products/admin/moderation').then((r) => r.data).catch(() => []),
    ]).then(([v, c, a, m]) => setBadges({
      vendors: v.filter((x: any) => (x.status || 'pending') === 'pending').length,
      stock: c.filter((p: any) => productStock(p) <= LOW_STOCK).length,
      payments: a.length,
      pendingProducts: (Array.isArray(m) ? m : []).filter((p: any) => !p.archivedAt && p.isActive === false).length,
    }));
  }, [user, loadCatalog, badgeTick]);

  const handleApproveVendor = async (uid: string) => {
    try { await api.patch(`/vendors/${uid}/approve`); toast.success('Seller approved'); setBadgeTick(t => t + 1); fetchData(); }
    catch { toast.error('Failed to approve seller'); }
  };
  const handleRejectVendor = async (uid: string) => {
    try { await api.patch(`/vendors/${uid}/reject`); toast.success('Seller rejected'); setBadgeTick(t => t + 1); fetchData(); }
    catch { toast.error('Failed to reject seller'); }
  };
  const handleDeleteProduct = async (id: string) => {
    try { await api.post(`/products/${id}/archive`); invalidateProductsCache(); toast.success('Product archived'); setBadgeTick(t => t + 1); fetchData(); }
    catch { toast.error('Failed to archive product'); }
  };
  const handleRestoreProduct = async (id: string) => {
    try { await api.post(`/products/${id}/restore`); invalidateProductsCache(); toast.success('Product restored'); setBadgeTick(t => t + 1); fetchData(); }
    catch { toast.error('Failed to restore product'); }
  };
  const handleToggleProductApproval = async (id: string, approved: boolean) => {
    try {
      await api.patch(`/products/${id}/approval`, { approved });
      invalidateProductsCache();
      toast.success(approved ? 'Product approved and published' : 'Product unpublished');
      setBadgeTick(t => t + 1);
      fetchData();
    } catch {
      toast.error('Failed to update product approval');
    }
  };

  const go = (tab: Tab) => {
    setActiveTab(tab);
    if (searchParams.get('tab') || searchParams.get('orderId')) router.replace('/admin');
  };

  if (loading) {
    return <DashboardShellSkeleton />;
  }
  if (!user || user.role !== 'admin') return null;

  const meta = activeTab === 'vendor-products'
    ? { title: `${selectedVendorName}'s products`, sub: 'Products listed by this seller' }
    : TAB_TITLES[activeTab] || { title: '', sub: '' };
  const mobileOk = MOBILE_TABS.includes(activeTab);

  return (
    <>
      {/* Phones: data-table tabs need a wider screen */}
      {!mobileOk && (
        <div className="lg:hidden fixed inset-0 z-[5000] bg-nav-bg flex flex-col items-center justify-center p-6 text-center text-white">
          <div className="w-14 h-14 rounded-2xl bg-white/[0.06] border border-white/10 grid place-items-center mb-5">
            <Store className="w-7 h-7 text-gold-primary" />
          </div>
          <h1 className="text-lg font-semibold mb-2">Open this on a computer</h1>
          <p className="text-sm text-white/60 max-w-sm leading-relaxed mb-6">
            {meta.title} uses wide tables. On your phone you can use the Overview and Analytics.
          </p>
          <div className="flex gap-2">
            <button onClick={() => go('overview')} className="h-10 px-5 bg-gold-primary text-ink font-semibold rounded-full text-sm">Go to Overview</button>
            <button onClick={() => router.push('/')} className="h-10 px-5 bg-white/[0.08] border border-white/10 text-white font-medium rounded-full text-sm">Store</button>
          </div>
        </div>
      )}

      <div className="min-h-screen flex bg-page">
        {/* ── Sidebar ── */}
        <aside className="hidden lg:flex w-64 shrink-0 bg-nav-bg flex-col sticky top-0 h-screen">
          <div className="px-5 h-16 flex items-center gap-2.5 border-b border-white/[0.06]">
            <div className="w-8 h-8 rounded-lg bg-gold-primary grid place-items-center">
              <Store className="w-4 h-4 text-ink" />
            </div>
            <div>
              <div className="text-white font-semibold text-sm leading-tight">MedoxAtoZ</div>
              <div className="text-white/40 text-[11px]">Admin console</div>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto overscroll-contain scrollbar-dark py-3">
            {NAV_GROUPS.map((g) => (
              <div key={g.title} className="mb-3">
                <div className="px-5 pb-1.5 text-[11px] font-medium text-white/35">{g.title}</div>
                {g.items.map(({ id, label, icon: Icon, badge }) => {
                  const active = activeTab === id || (id === 'vendors' && activeTab === 'vendor-products');
                  const n = badge ? badges[badge] : 0;
                  return (
                    <button
                      key={id}
                      onClick={() => go(id)}
                      className={`mx-2 w-[calc(100%-16px)] flex items-center gap-3 px-3 h-9 rounded-lg text-[13.5px] transition-colors ${
                        active ? 'bg-white/[0.09] text-white font-medium' : 'text-white/60 hover:text-white hover:bg-white/[0.04]'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${active ? 'text-gold-primary' : ''}`} />
                      <span className="flex-1 text-left">{label}</span>
                      {n > 0 && (
                        <span className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold grid place-items-center tabular-nums ${badge === 'payments' ? 'bg-red-500 text-white' : 'bg-gold-primary text-ink'}`}>
                          {n}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="px-4 py-4 border-t border-white/[0.06] flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-gold-primary/15 border border-gold-primary/25 grid place-items-center text-gold-primary text-xs font-semibold shrink-0">
              {(user.name || user.email || 'A').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-white text-xs font-medium truncate">{user.name || displayContact(user.email)}</div>
              <div className="text-white/40 text-[11px] truncate">{displayContact(user.email)}</div>
            </div>
          </div>
        </aside>

        {/* ── Main ── */}
        <main className="flex-1 min-w-0">
          <header className="bg-white/90 backdrop-blur border-b border-line px-4 lg:px-8 h-16 flex items-center gap-3 sticky top-0 z-10">
            {activeTab === 'vendor-products' && (
              <button
                onClick={() => { go('vendors'); setSelectedVendorId(null); setSelectedVendorName(null); }}
                className="w-8 h-8 grid place-items-center rounded-lg text-gray-500 hover:text-ink hover:bg-gray-100"
                aria-label="Back to sellers"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="text-[17px] font-semibold text-ink leading-tight truncate">{meta.title}</h1>
              <p className="text-[12.5px] text-text-muted truncate hidden sm:block">{meta.sub}</p>
            </div>
            <div className="ml-auto flex items-center gap-2">
              {/* Phone: switch between the two mobile tabs */}
              <div className="lg:hidden inline-flex p-0.5 rounded-lg bg-gray-100">
                {MOBILE_TABS.map((t) => (
                  <button key={t} onClick={() => go(t)} className={`h-8 px-3 rounded-md text-[12.5px] font-medium ${activeTab === t ? 'bg-white text-ink shadow-sm' : 'text-gray-600'}`}>
                    {TAB_TITLES[t]!.title}
                  </button>
                ))}
              </div>
              <button
                onClick={() => router.push('/')}
                className="h-9 px-3.5 text-[13px] font-medium text-ink border border-line bg-white hover:bg-gray-50 rounded-lg inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" /> <span className="hidden sm:inline">View store</span>
              </button>
            </div>
          </header>

          <div className="p-4 lg:p-8 max-w-[1600px]">
            <MotionTabPanel tabKey={activeTab}>
            {activeTab === 'overview' && (
              <OverviewTab
                orders={orders} vendors={vendors} products={catalog} attention={attention}
                isFetching={isFetching} onRefresh={() => { fetchData(); setBadgeTick((n) => n + 1); }}
                onNavigate={(t) => go(t)}
              />
            )}
            {activeTab === 'analytics' && <AnalyticsTab orders={orders} isFetching={isFetching} />}
            {activeTab === 'customers' && (
              <CustomersTab users={users} orders={orders} isFetching={isFetching} fetchError={fetchError} />
            )}
            {activeTab === 'inventory' && (
              <>
                <InventoryTab
                  products={catalog} vendors={vendors} viewerUid={user.uid}
                  isFetching={isFetching} fetchError={fetchError}
                  onEdit={(p) => setProductToEdit(p)}
                />
                <EditProductModal isOpen={!!productToEdit} product={productToEdit} onClose={() => setProductToEdit(null)} onSuccess={fetchData} />
              </>
            )}
            {activeTab === 'sku-search' && (
              <>
                <SkuSearchTab
                  products={catalog} orders={orders} isFetching={isFetching}
                  sellerName={(p) => {
                    if (!p.is_sold_by_vendor || p.vendorId === user.uid || p.vendorId === 'admin') return 'Sold by MedoxAtoZ';
                    const v = vendors.find((x) => x.uid === p.vendorId);
                    return `Seller: ${v?.storeName || 'Marketplace seller'}`;
                  }}
                  onEdit={(p) => setProductToEdit(p)}
                />
                <EditProductModal isOpen={!!productToEdit} product={productToEdit} onClose={() => setProductToEdit(null)} onSuccess={fetchData} />
              </>
            )}
            {activeTab === 'vendors' && (
              <VendorsTab
                vendors={vendors} isFetching={isFetching} fetchError={fetchError}
                onApprove={handleApproveVendor} onReject={handleRejectVendor}
                onViewProducts={(uid, name) => { setSelectedVendorId(uid); setSelectedVendorName(name); setActiveTab('vendor-products'); }}
              />
            )}
            {activeTab === 'subcategories' && <SubcategoriesTab isFetching={isFetching} fetchError={fetchError} />}
            {(activeTab === 'products' || activeTab === 'vendor-products') && (
              <>
                <ProductsTab
                  products={products} isFetching={isFetching} fetchError={fetchError}
                  onDelete={handleDeleteProduct} onRestore={handleRestoreProduct} onAdd={() => setIsAddModalOpen(true)}
                  onEdit={activeTab === 'products' ? (p) => setProductToEdit(p) : undefined}
                  onToggleApproval={handleToggleProductApproval}
                  showAddButton={activeTab === 'products'}
                />
                <AddProductModal isOpen={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} onSuccess={() => { setBadgeTick(t => t + 1); fetchData(); }} />
                <EditProductModal isOpen={!!productToEdit} product={productToEdit} onClose={() => setProductToEdit(null)} onSuccess={() => { setBadgeTick(t => t + 1); fetchData(); }} />
              </>
            )}
            {activeTab === 'approve-products' && (
              <ApproveProductsTab
                products={products}
                isFetching={isFetching}
                fetchError={fetchError}
                onToggleApproval={handleToggleProductApproval}
                onDelete={handleDeleteProduct}
                onRestore={handleRestoreProduct}
              />
            )}
            {activeTab === 'orders' && (
              <OrdersTab
                orders={orders} isFetching={isFetching} fetchError={fetchError}
                viewerUid={user.uid} viewerRole="admin" onRefresh={fetchData}
                title="My store orders" icon={<ShoppingBag className="w-4 h-4 text-amber-600" />}
                emptyMessage="No orders yet."
              />
            )}
            {activeTab === 'all-orders' && (
              <OrdersTab
                orders={orders} isFetching={isFetching} fetchError={fetchError}
                viewerUid={user.uid} viewerRole="admin" showVendorCol onRefresh={fetchData}
                title="All orders" icon={<LayoutDashboard className="w-4 h-4 text-blue-600" />}
                focusOrderId={focusOrderId}
              />
            )}
            {activeTab === 'cancelled-orders' && (
              <OrdersTab
                orders={orders} isFetching={isFetching} fetchError={fetchError}
                viewerUid={user.uid} viewerRole="admin"
                filter={(o) => o.status === 'Cancelled'} showVendorCol onRefresh={fetchData}
                title="Cancelled orders" icon={<XCircle className="w-4 h-4 text-gray-500" />}
                emptyMessage="No cancelled orders."
              />
            )}
            {activeTab === 'coupons' && <CouponsTab />}
            {activeTab === 'faqs' && <FaqsTab />}
            {activeTab === 'banners' && <BannersTab />}
            </MotionTabPanel>
          </div>
        </main>
      </div>
    </>
  );
}

export default function AdminDashboard() {
  return (
    <Suspense fallback={<DashboardShellSkeleton />}>
      <AdminDashboardContent />
    </Suspense>
  );
}
