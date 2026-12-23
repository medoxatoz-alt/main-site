'use client';

import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Archive, CheckCircle, Eye, PackageCheck, RotateCcw, Search, X, XCircle } from 'lucide-react';
import PaginationBar from '@/components/PaginationBar';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';
import ConfirmActionModal from '@/components/ConfirmActionModal';
import { Skeleton } from '@/components/Skeleton';
import { MEDOX_EASE } from '@/components/MotionPrimitives';
import { usePagination } from '@/hooks/usePagination';

interface ApproveProductsTabProps {
  products: any[];
  isFetching: boolean;
  fetchError: boolean;
  onToggleApproval: (id: string, approved: boolean) => Promise<void> | void;
  onDelete: (id: string) => void;
  onRestore?: (id: string) => void;
}

function SkeletonRow() {
  return (
    <tr className="border-b border-gray-50">
      <td className="py-3.5 px-5">
        <div className="flex items-center gap-3">
          <Skeleton className="w-11 h-11 rounded-xl shrink-0" />
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-44 rounded" />
            <Skeleton className="h-3 w-24 rounded" />
          </div>
        </div>
      </td>
      <td className="py-3.5 px-5"><Skeleton className="h-4 w-32 rounded" /></td>
      <td className="py-3.5 px-5"><Skeleton className="h-4 w-20 rounded" /></td>
      <td className="py-3.5 px-5"><Skeleton className="h-6 w-24 rounded-full" /></td>
      <td className="py-3.5 px-5"><Skeleton className="h-8 w-28 ml-auto rounded-lg" /></td>
    </tr>
  );
}

export default function ApproveProductsTab({
  products,
  isFetching,
  fetchError,
  onToggleApproval,
  onDelete,
  onRestore,
}: ApproveProductsTabProps) {
  const [filter, setFilter] = useState<'pending' | 'approved' | 'archived' | 'all'>('pending');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewProduct, setPreviewProduct] = useState<any | null>(null);
  const [productToDelete, setProductToDelete] = useState<any | null>(null);

  const pendingCount = useMemo(
    () => products.filter((p) => !p.archivedAt && p.isActive === false).length,
    [products]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      const archived = Boolean(p.archivedAt);
      const approved = !archived && p.isActive !== false;
      if (filter === 'pending' && (archived || approved)) return false;
      if (filter === 'approved' && !approved) return false;
      if (filter === 'archived' && !archived) return false;
      if (!q) return true;
      const hay = `${p.title || ''} ${p.brand || ''} ${p.vendorName || ''} ${p.vendorEmail || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [products, filter, query]);

  const { page, setPage, totalPages, slice } = usePagination(filtered, 10);

  const handleApproval = async (id: string, approved: boolean) => {
    setBusyId(id);
    try {
      await onToggleApproval(id, approved);
      if (previewProduct?.id === id) {
        setPreviewProduct((prev: any) => (prev ? { ...prev, isActive: approved } : null));
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm">
      <div className="px-5 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-gray-50 to-white">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-amber-500/10 flex items-center justify-center">
            <PackageCheck className="w-4 h-4 text-amber-600" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-gray-800">Approve Seller Products</h3>
            <p className="text-xs text-gray-400">
              {pendingCount} pending approval · {products.length} total seller products (read-only review)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-0.5 rounded-lg bg-gray-100 text-xs font-medium">
            {([
              { id: 'pending', label: `Pending (${pendingCount})` },
              { id: 'approved', label: 'Approved' },
              { id: 'archived', label: 'Archived' },
              { id: 'all', label: 'All' },
            ] as const).map((item) => (
              <button
                key={item.id}
                onClick={() => { setFilter(item.id); setPage(1); }}
                className={`px-2.5 h-7 rounded-md transition-colors ${
                  filter === item.id ? 'bg-white text-ink shadow-sm font-semibold' : 'text-gray-600 hover:text-ink'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => { setQuery(e.target.value); setPage(1); }}
              placeholder="Search product or seller..."
              className="h-8 pl-8 pr-3 text-xs border border-line rounded-lg bg-white w-52 focus:border-gold-primary"
            />
          </div>
        </div>
      </div>

      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-gray-100 bg-gray-50/60">
            <th className="py-3 px-5 font-semibold text-gray-500 text-xs uppercase tracking-wider">Product</th>
            <th className="py-3 px-5 font-semibold text-gray-500 text-xs uppercase tracking-wider">Seller</th>
            <th className="py-3 px-5 font-semibold text-gray-500 text-xs uppercase tracking-wider">Price / Stock</th>
            <th className="py-3 px-5 font-semibold text-gray-500 text-xs uppercase tracking-wider">Status</th>
            <th className="py-3 px-5 font-semibold text-gray-500 text-xs uppercase tracking-wider text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {isFetching ? (
            Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)
          ) : fetchError ? (
            <tr><td colSpan={5}><ErrorState message="Failed to load seller products." /></td></tr>
          ) : filtered.length === 0 ? (
            <tr>
              <td colSpan={5}>
                <EmptyState
                  message={
                    filter === 'pending'
                      ? 'No products waiting for approval.'
                      : 'No matching seller products.'
                  }
                />
              </td>
            </tr>
          ) : (
            slice.map((p) => {
              const imgSrc = Array.isArray(p.images) ? p.images[0] : (p.thumbnail || p.image || '');
              const price = typeof p.price === 'string' ? parseFloat(p.price.replace(/,/g, '')) : Number(p.price || 0);
              const isArchived = Boolean(p.archivedAt);
              const isApproved = !isArchived && p.isActive !== false;
              const isBusy = busyId === p.id;
              return (
                <tr
                  key={p.id}
                  onClick={() => setPreviewProduct(p)}
                  className="border-b border-gray-50 hover:bg-amber-50/20 transition-colors group cursor-pointer"
                >
                  <td className="py-3.5 px-5">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl border border-gray-100 bg-gray-50 overflow-hidden flex items-center justify-center shrink-0">
                        <img src={imgSrc || 'https://via.placeholder.com/44'} alt={p.title} className="w-full h-full object-contain p-1" />
                      </div>
                      <div className="min-w-0">
                        <span className="font-semibold text-gray-800 line-clamp-1 max-w-[240px] block">{p.title}</span>
                        <span className="text-[11px] text-gray-400">{p.brand || 'No brand'}</span>
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-5">
                    <div className="text-xs font-semibold text-gray-800">{p.vendorName || 'Seller'}</div>
                    {p.vendorEmail && <div className="text-[11px] text-gray-400">{p.vendorEmail}</div>}
                  </td>
                  <td className="py-3.5 px-5 tabular-nums">
                    <div className="font-bold text-gray-900">₹{price.toLocaleString('en-IN')}</div>
                    <div className="text-[11px] text-gray-400">Stock: {Number(p.stock) || 0}</div>
                  </td>
                  <td className="py-3.5 px-5">
                    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      isArchived
                        ? 'bg-gray-100 text-gray-700 border-gray-300'
                        : isApproved
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}>
                      {isArchived ? 'Archived' : isApproved ? 'Approved' : 'Pending Approval'}
                    </span>
                  </td>
                  <td className="py-3.5 px-5" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => setPreviewProduct(p)}
                        className="p-2 text-gray-500 hover:text-ink hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                        title="View product details"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {!isArchived && (!isApproved ? (
                        <button
                          disabled={isBusy}
                          onClick={() => handleApproval(p.id, true)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle className="w-3.5 h-3.5" /> Approve
                        </button>
                      ) : (
                        <button
                          disabled={isBusy}
                          onClick={() => handleApproval(p.id, false)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 bg-red-50 hover:bg-red-100 text-red-700 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </button>
                      ))}
                      {isArchived ? (
                        onRestore && (
                          <button
                            onClick={() => onRestore(p.id)}
                            className="px-2.5 py-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                            title="Restore archived product"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Restore
                          </button>
                        )
                      ) : (
                        <button
                          onClick={() => setProductToDelete(p)}
                          className="p-2 text-gray-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors cursor-pointer"
                          title="Archive product"
                        >
                          <Archive className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>

      <PaginationBar page={page} totalPages={totalPages} total={filtered.length} pageSize={10} setPage={setPage} />

      <AnimatePresence>
        {previewProduct && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => { if (e.target === e.currentTarget) setPreviewProduct(null); }}
            className="fixed inset-0 z-[3100] bg-black/55 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.2, ease: MEDOX_EASE }}
              className="bg-white rounded-2xl border border-line shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-line flex items-center justify-between bg-gray-50/70">
                <div>
                  <h3 className="text-base font-bold text-ink">{previewProduct.title}</h3>
                  <p className="text-xs text-text-muted">
                    Seller: {previewProduct.vendorName || 'Seller'} · {previewProduct.brand || 'No brand'}
                  </p>
                </div>
                <button
                  onClick={() => setPreviewProduct(null)}
                  className="w-8 h-8 rounded-lg grid place-items-center text-gray-400 hover:text-ink hover:bg-gray-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-5 flex-1">
                {Array.isArray(previewProduct.images) && previewProduct.images.length > 0 && (
                  <div className="flex gap-3 overflow-x-auto pb-1">
                    {previewProduct.images.map((src: string, idx: number) => (
                      <div key={idx} className="w-24 h-24 rounded-xl border border-line bg-gray-50 shrink-0 overflow-hidden flex items-center justify-center">
                        <img src={src} alt={`${previewProduct.title} ${idx + 1}`} className="w-full h-full object-contain p-1.5" />
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                    <div className="text-[10px] font-bold text-gray-400 uppercase">Price</div>
                    <div className="text-sm font-bold text-ink mt-0.5">₹{Number(previewProduct.price || 0).toLocaleString('en-IN')}</div>
                  </div>
                  <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                    <div className="text-[10px] font-bold text-gray-400 uppercase">Stock</div>
                    <div className="text-sm font-bold text-ink mt-0.5">{Number(previewProduct.stock) || 0} units</div>
                  </div>
                  <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                    <div className="text-[10px] font-bold text-gray-400 uppercase">Status</div>
                    <div className="text-sm font-bold text-ink mt-0.5">
                      {previewProduct.isActive !== false ? 'Approved' : 'Pending Approval'}
                    </div>
                  </div>
                </div>

                {previewProduct.description && (
                  <div>
                    <div className="text-xs font-bold text-ink uppercase tracking-wider mb-1.5">Description</div>
                    <p className="text-xs text-gray-600 leading-relaxed whitespace-pre-wrap bg-gray-50 p-3.5 rounded-xl border border-gray-100">
                      {previewProduct.description}
                    </p>
                  </div>
                )}

                {Array.isArray(previewProduct.variants) && previewProduct.variants.length > 0 && (
                  <div>
                    <div className="text-xs font-bold text-ink uppercase tracking-wider mb-2">Variants</div>
                    <div className="border border-line rounded-xl divide-y divide-gray-100 text-xs">
                      {previewProduct.variants.map((v: any, idx: number) => (
                        <div key={v.id || idx} className="px-3.5 py-2.5 flex items-center justify-between">
                          <span className="font-semibold text-ink">{v.label || 'Default'}</span>
                          <span className="text-gray-600 tabular-nums">
                            ₹{Number(v.price || 0).toLocaleString('en-IN')} · Stock: {Number(v.stock) || 0}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="px-6 py-4 border-t border-line bg-gray-50 flex items-center justify-end gap-2">
                <button
                  onClick={() => setPreviewProduct(null)}
                  className="h-9 px-4 rounded-lg border border-line bg-white text-xs font-semibold text-ink hover:bg-gray-50"
                >
                  Close
                </button>
                {previewProduct.isActive === false ? (
                  <button
                    disabled={busyId === previewProduct.id}
                    onClick={() => handleApproval(previewProduct.id, true)}
                    className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <CheckCircle className="w-3.5 h-3.5" /> Approve Product
                  </button>
                ) : (
                  <button
                    disabled={busyId === previewProduct.id}
                    onClick={() => handleApproval(previewProduct.id, false)}
                    className="h-9 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Reject / Unpublish
                  </button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {productToDelete && (
        <ConfirmActionModal
          title="Archive Product?"
          description={`Product: ${productToDelete.title}`}
          warningText="Archiving removes this product from the storefront while preserving all historical data."
          warningPoints={[
            'Historical orders, invoices, returns, and financial records remain intact.',
            'Customers will no longer see or purchase this product in new checkouts.',
            'You can restore this product later (preserving its admin approval status).',
          ]}
          confirmWord="ARCHIVE"
          actionButtonLabel="Archive Product"
          actionButtonLabelAnyway="Archive Anyway"
          onConfirm={() => {
            onDelete(productToDelete.id);
            setProductToDelete(null);
          }}
          onCancel={() => setProductToDelete(null)}
          variant="warning"
        />
      )}
    </div>
  );
}
