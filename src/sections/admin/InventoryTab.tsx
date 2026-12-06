'use client';

import { useEffect, useMemo, useState } from 'react';
import { Search, Download, Boxes, Pencil, AlertTriangle, PackageX, CheckCircle2 } from 'lucide-react';
import PaginationBar from '@/components/PaginationBar';
import EmptyState from '@/components/EmptyState';
import ErrorState from '@/components/ErrorState';
import { usePagination } from '@/hooks/usePagination';
import { getCategoriesCached } from '@/lib/api';
import { inr, productStock, LOW_STOCK, downloadCsv } from './adminUtils';

interface InventoryTabProps {
  products: any[];
  vendors: any[];
  viewerUid: string;
  isFetching: boolean;
  fetchError: boolean;
  onEdit: (p: any) => void;
}

type Filter = 'all' | 'out' | 'low' | 'ok';
type SortKey = 'stock-asc' | 'stock-desc' | 'title' | 'price';

const firstImage = (p: any) =>
  (Array.isArray(p.images) && p.images[0]) ||
  (Array.isArray(p.variants) && p.variants.find((v: any) => v.images?.[0])?.images?.[0]) ||
  (Array.isArray(p.image) ? p.image[0] : typeof p.image === 'string' ? p.image.split(',')[0] : '') ||
  'https://via.placeholder.com/40';

function StockBadge({ n }: { n: number }) {
  if (n <= 0) return <span className="inline-flex items-center gap-1 text-[12px] font-medium text-red-700 bg-red-50 border border-red-200 rounded-full px-2 py-0.5"><PackageX className="w-3 h-3" />Out of stock</span>;
  if (n <= LOW_STOCK) return <span className="inline-flex items-center gap-1 text-[12px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5"><AlertTriangle className="w-3 h-3" />Low · {n}</span>;
  return <span className="inline-flex items-center gap-1 text-[12px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.5"><CheckCircle2 className="w-3 h-3" />{n} in stock</span>;
}

export default function InventoryTab({ products, vendors, viewerUid, isFetching, fetchError, onEdit }: InventoryTabProps) {
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<SortKey>('stock-asc');
  const [q, setQ] = useState('');
  const [catNames, setCatNames] = useState<Record<string, string>>({});

  useEffect(() => {
    getCategoriesCached()
      .then((c: any) => setCatNames(Object.fromEntries((c?.mainCategories || []).map((m: any) => [m.id, m.name]))))
      .catch(() => {});
  }, []);

  const vendorName = useMemo(() => {
    const m: Record<string, string> = {};
    for (const v of vendors) if (v.uid) m[v.uid] = v.storeName || 'Seller';
    return (id: string, sellerIsAdmin?: boolean) =>
      sellerIsAdmin || !id || id === 'admin' || id === viewerUid ? 'MedoxAtoZ' : m[id] || 'Seller';
  }, [vendors, viewerUid]);

  const rows = useMemo(
    () => products.map((p) => ({ ...p, _stock: productStock(p), _price: Number(p.price) || Number(p.variants?.[0]?.price) || 0 })),
    [products],
  );

  const counts = useMemo(() => ({
    all: rows.length,
    out: rows.filter((r) => r._stock <= 0).length,
    low: rows.filter((r) => r._stock > 0 && r._stock <= LOW_STOCK).length,
    ok: rows.filter((r) => r._stock > LOW_STOCK).length,
  }), [rows]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    let list = rows.filter((r) =>
      filter === 'all' ? true : filter === 'out' ? r._stock <= 0 : filter === 'low' ? r._stock > 0 && r._stock <= LOW_STOCK : r._stock > LOW_STOCK,
    );
    if (term) list = list.filter((r) => [r.title, r.brand, r.id].some((v) => String(v || '').toLowerCase().includes(term)));
    const by: Record<SortKey, (a: any, b: any) => number> = {
      'stock-asc': (a, b) => a._stock - b._stock,
      'stock-desc': (a, b) => b._stock - a._stock,
      title: (a, b) => String(a.title).localeCompare(String(b.title)),
      price: (a, b) => b._price - a._price,
    };
    return [...list].sort(by[sort]);
  }, [rows, filter, q, sort]);

  const { page, setPage, totalPages, slice, total } = usePagination(filtered, 15);
  const stockValue = rows.reduce((s, r) => s + r._stock * r._price, 0);

  const exportCsv = () =>
    downloadCsv(
      `medoxatoz-inventory-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Product', 'Brand', 'Category', 'Seller', 'Variant', 'Price (INR)', 'Stock', 'Product ID'],
      filtered.flatMap((r) =>
        Array.isArray(r.variants) && r.variants.length > 1
          ? r.variants.map((v: any) => [r.title, r.brand || '', catNames[r.mainCategoryId] || '', vendorName(r.vendorId, r.sellerIsAdmin), v.label || '', v.price, v.stock, r.id])
          : [[r.title, r.brand || '', catNames[r.mainCategoryId] || '', vendorName(r.vendorId, r.sellerIsAdmin), '', r._price, r._stock, r.id]],
      ),
    );

  const chip = (key: Filter, label: string) => (
    <button
      key={key}
      onClick={() => setFilter(key)}
      className={`h-8 px-3 rounded-full text-[13px] font-medium border transition-colors ${filter === key ? 'bg-ink text-white border-ink' : 'bg-white text-ink border-line hover:border-gray-300'}`}
    >
      {label} <span className={filter === key ? 'text-white/60' : 'text-text-muted'}>{counts[key]}</span>
    </button>
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { l: 'Products', v: counts.all.toLocaleString('en-IN') },
          { l: 'Out of stock', v: counts.out.toLocaleString('en-IN'), tone: counts.out ? 'text-red-600' : '' },
          { l: `Low stock (≤${LOW_STOCK})`, v: counts.low.toLocaleString('en-IN'), tone: counts.low ? 'text-amber-700' : '' },
          { l: 'Stock value (at price)', v: inr(stockValue) },
        ].map((k) => (
          <div key={k.l} className="bg-white rounded-2xl border border-line p-4">
            <div className="text-[12.5px] text-text-muted">{k.l}</div>
            <div className={`text-[20px] font-semibold tabular-nums mt-1 ${k.tone || 'text-ink'}`}>{isFetching ? '…' : k.v}</div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-line overflow-hidden">
        <div className="px-5 py-4 border-b border-line flex items-center gap-3 flex-wrap">
          <Boxes className="w-4 h-4 text-gray-500" />
          <h3 className="text-[15px] font-semibold text-ink">Inventory</h3>
          <div className="flex gap-2 flex-wrap">
            {chip('all', 'All')}
            {chip('out', 'Out of stock')}
            {chip('low', 'Low stock')}
            {chip('ok', 'In stock')}
          </div>
          <div className="ml-auto flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search product, brand, ID"
                className="h-9 w-56 pl-8 pr-3 rounded-lg border border-line text-[13px] outline-none focus:border-ink" />
            </div>
            <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="h-9 px-3 rounded-lg border border-line text-[13px] bg-white outline-none focus:border-ink">
              <option value="stock-asc">Sort: Lowest stock</option>
              <option value="stock-desc">Sort: Highest stock</option>
              <option value="title">Sort: Name</option>
              <option value="price">Sort: Price</option>
            </select>
            <button onClick={exportCsv} disabled={filtered.length === 0} className="pressable h-9 px-3 rounded-lg border border-line bg-white text-[13px] font-medium hover:bg-gray-50 disabled:opacity-50 inline-flex items-center gap-1.5">
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>
        </div>

        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[12px] text-text-muted border-b border-line bg-gray-50/60">
              <th className="py-2.5 px-5 font-medium">Product</th>
              <th className="py-2.5 px-5 font-medium">Category</th>
              <th className="py-2.5 px-5 font-medium">Seller</th>
              <th className="py-2.5 px-5 font-medium text-right">Price</th>
              <th className="py-2.5 px-5 font-medium">Stock</th>
              <th className="py-2.5 px-5 font-medium text-right">Edit</th>
            </tr>
          </thead>
          <tbody>
            {isFetching ? (
              Array.from({ length: 6 }).map((_, i) => (
                <tr key={i} className="border-b border-line"><td colSpan={6} className="py-4 px-5"><div className="h-4 bg-gray-100 rounded animate-pulse w-2/3" /></td></tr>
              ))
            ) : fetchError ? (
              <tr><td colSpan={6}><ErrorState message="Failed to load inventory." /></td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={6}><EmptyState message="No products match this filter." /></td></tr>
            ) : (
              slice.map((r) => (
                <tr key={r.id} className="border-b border-line last:border-0 hover:bg-gray-50/70 align-top">
                  <td className="py-3 px-5">
                    <div className="flex items-center gap-3 min-w-0">
                      <img src={firstImage(r)} alt="" className="w-10 h-10 rounded-lg object-contain bg-gray-50 border border-line p-0.5 shrink-0" />
                      <span className="min-w-0">
                        <span className="block text-[13.5px] font-medium text-ink truncate max-w-[280px]">{r.title}</span>
                        <span className="block text-[12px] text-text-muted truncate">{r.brand || '—'}</span>
                        {Array.isArray(r.variants) && r.variants.length > 1 && (
                          <span className="flex flex-wrap gap-1 mt-1">
                            {r.variants.map((v: any) => (
                              <span key={v.id} className={`text-[11px] rounded px-1.5 py-0.5 border ${Number(v.stock) <= 0 ? 'text-red-700 border-red-200 bg-red-50' : Number(v.stock) <= LOW_STOCK ? 'text-amber-800 border-amber-200 bg-amber-50' : 'text-gray-600 border-line bg-gray-50'}`}>
                                {v.label}: {Number(v.stock) || 0}
                              </span>
                            ))}
                          </span>
                        )}
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-5 text-[13px] text-gray-600">{catNames[r.mainCategoryId] || '—'}</td>
                  <td className="py-3 px-5 text-[13px] text-gray-600">{vendorName(r.vendorId, r.sellerIsAdmin)}</td>
                  <td className="py-3 px-5 text-right tabular-nums text-ink">{inr(r._price)}</td>
                  <td className="py-3 px-5"><StockBadge n={r._stock} /></td>
                  <td className="py-3 px-5 text-right">
                    <button onClick={() => onEdit(r)} className="pressable h-8 px-3 rounded-lg border border-line bg-white text-[12.5px] font-medium hover:bg-gray-50 inline-flex items-center gap-1.5">
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <PaginationBar page={page} totalPages={totalPages} total={total} pageSize={15} setPage={setPage} />
      </div>
    </div>
  );
}
