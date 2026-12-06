'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ScanBarcode, Search, Copy, Pencil, Package, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { inr, productStock, LOW_STOCK, shortDate } from './adminUtils';

// The SKU sent to Shiprocket (and printed on its order details / labels) is
// the product's id -- see server utils/shiprocket.ts. So a SKU lookup is a
// product-id lookup, with name search as a fallback.

interface SkuSearchTabProps {
  products: any[];
  orders: any[];
  isFetching: boolean;
  /** Who listed a product (admin view). Omit for the seller dashboard. */
  sellerName?: (p: any) => string;
  onEdit?: (p: any) => void;
}

const firstImage = (p: any) =>
  (Array.isArray(p.images) && p.images[0]) ||
  (Array.isArray(p.variants) && p.variants.find((v: any) => v.images?.[0])?.images?.[0]) ||
  (Array.isArray(p.image) ? p.image[0] : typeof p.image === 'string' ? p.image.split(',')[0] : '') ||
  'https://via.placeholder.com/80';

const STATUS_STYLE: Record<string, string> = {
  Approved: 'bg-blue-50 text-blue-700 border-blue-200',
  Delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Cancelled: 'bg-gray-100 text-gray-500 border-gray-200',
};

function stockTone(n: number) {
  if (n <= 0) return 'text-red-700 bg-red-50 border-red-200';
  if (n <= LOW_STOCK) return 'text-amber-800 bg-amber-50 border-amber-200';
  return 'text-emerald-700 bg-emerald-50 border-emerald-200';
}

export default function SkuSearchTab({ products, orders, isFetching, sellerName, onEdit }: SkuSearchTabProps) {
  const [q, setQ] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const term = q.trim().toLowerCase();

  const matches = useMemo(() => {
    if (!term) return [];
    const exact = products.filter((p) => String(p.id).toLowerCase() === term);
    if (exact.length) return exact;
    return products
      .filter((p) =>
        String(p.id).toLowerCase().includes(term) ||
        String(p.title || '').toLowerCase().includes(term) ||
        String(p.brand || '').toLowerCase().includes(term) ||
        (Array.isArray(p.variants) && p.variants.some((v: any) => String(v.id || '').toLowerCase().includes(term))),
      )
      .slice(0, 30);
  }, [products, term]);

  // Auto-select when a scan/typed SKU resolves to exactly one product.
  useEffect(() => {
    setSelectedId(matches.length === 1 ? matches[0].id : null);
  }, [matches]);

  const selected = selectedId ? products.find((p) => p.id === selectedId) : null;

  const orderLines = useMemo(() => {
    if (!selected) return [];
    const lines: { order: any; item: any }[] = [];
    for (const o of orders) {
      for (const item of o.items || []) {
        if (item.productId === selected.id) lines.push({ order: o, item });
      }
    }
    return lines.sort((a, b) => new Date(b.order.createdAt || 0).getTime() - new Date(a.order.createdAt || 0).getTime());
  }, [orders, selected]);

  const toPick = orderLines.filter((l) => l.order.status === 'Approved');
  const unitsToPick = toPick.reduce((s, l) => s + (Number(l.item.qty) || 0), 0);

  const copy = (text: string) => {
    navigator.clipboard?.writeText(text).then(() => toast.success('SKU copied')).catch(() => {});
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && matches.length >= 1) setSelectedId(matches[0].id);
    if (e.key === 'Escape') { setQ(''); setSelectedId(null); }
  };

  return (
    <div className="space-y-5">
      {/* Search bar */}
      <div className="bg-white rounded-2xl border border-line p-5">
        <label htmlFor="sku-input" className="block text-[13px] font-medium text-ink mb-2">
          Scan or type a SKU
        </label>
        <div className="flex items-center h-12 rounded-xl border border-line px-3.5 focus-within:border-ink focus-within:ring-4 focus-within:ring-black/[0.04] transition">
          <ScanBarcode className="w-5 h-5 text-gray-400 shrink-0" />
          <input
            id="sku-input"
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="e.g. 8wuuUTNPMcPdcPAy5D1A — or a product name"
            autoComplete="off"
            spellCheck={false}
            className="flex-1 min-w-0 h-full bg-transparent border-none outline-none px-3 text-[15px] text-ink font-mono placeholder:font-sans placeholder:text-gray-400"
          />
          {q && (
            <button onClick={() => { setQ(''); setSelectedId(null); inputRef.current?.focus(); }} aria-label="Clear" className="w-8 h-8 grid place-items-center rounded-full text-gray-400 hover:text-ink hover:bg-gray-100">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <p className="mt-2 text-[12.5px] text-text-muted">
          The SKU is the code shown against each item on Shiprocket orders and labels. Barcode scanners work too — scan, and the product opens.
        </p>
      </div>

      {isFetching && products.length === 0 ? (
        <div className="h-40 rounded-2xl bg-white border border-line animate-pulse" />
      ) : !term ? (
        <div className="bg-white rounded-2xl border border-dashed border-gray-300 py-12 text-center">
          <Search className="w-7 h-7 text-gray-300 mx-auto mb-2" />
          <p className="text-[14px] text-ink font-medium">Look up any product by its SKU</p>
          <p className="text-[13px] text-text-muted mt-1">{products.length} products available to search</p>
        </div>
      ) : matches.length === 0 ? (
        <div className="bg-white rounded-2xl border border-line py-12 text-center">
          <Package className="w-7 h-7 text-gray-300 mx-auto mb-2" />
          <p className="text-[14px] text-ink font-medium">No product with SKU “{q.trim()}”</p>
          <p className="text-[13px] text-text-muted mt-1">Check the code and try again, or search by product name.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[360px_1fr] gap-5 items-start">
          {/* Results list */}
          {(matches.length > 1 || !selected) && (
            <div className="bg-white rounded-2xl border border-line overflow-hidden">
              <div className="px-4 py-3 border-b border-line text-[13px] text-text-muted">{matches.length} matches</div>
              <ul className="divide-y divide-line max-h-[560px] overflow-y-auto">
                {matches.map((p) => (
                  <li key={p.id}>
                    <button
                      onClick={() => setSelectedId(p.id)}
                      className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors ${selectedId === p.id ? 'bg-gray-100' : 'hover:bg-gray-50'}`}
                    >
                      <img src={firstImage(p)} alt="" className="w-10 h-10 rounded-lg object-contain bg-gray-50 border border-line p-0.5 shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13.5px] font-medium text-ink truncate">{p.title}</span>
                        <span className="block text-[11.5px] text-text-muted font-mono truncate">{p.id}</span>
                      </span>
                      <span className={`text-[11.5px] font-medium border rounded-full px-2 py-0.5 shrink-0 ${stockTone(productStock(p))}`}>{productStock(p)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Product detail */}
          {selected ? (
            <div className={`space-y-5 ${matches.length > 1 ? '' : 'xl:col-span-2'}`}>
              <div className="bg-white rounded-2xl border border-line p-5">
                <div className="flex items-start gap-5">
                  <img src={firstImage(selected)} alt="" className="w-28 h-28 rounded-xl object-contain bg-gray-50 border border-line p-1.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[19px] font-semibold text-ink leading-snug">{selected.title}</h2>
                    <div className="mt-1 text-[13px] text-text-muted">
                      {[selected.brand, sellerName?.(selected)].filter(Boolean).join(' · ') || '—'}
                    </div>
                    <div className="mt-3 flex items-center gap-2 flex-wrap">
                      <span className="text-[12px] text-text-muted">SKU</span>
                      <code className="text-[13px] font-mono bg-gray-100 rounded-md px-2 py-1 text-ink">{selected.id}</code>
                      <button onClick={() => copy(selected.id)} className="h-7 px-2 rounded-md border border-line text-[12px] text-gray-600 hover:bg-gray-50 inline-flex items-center gap-1">
                        <Copy className="w-3 h-3" /> Copy
                      </button>
                    </div>
                    <div className="mt-3 flex items-center gap-4 flex-wrap text-[13.5px]">
                      <span><span className="text-text-muted">Price </span><b className="font-semibold text-ink tabular-nums">{inr(Number(selected.price) || Number(selected.variants?.[0]?.price) || 0)}</b></span>
                      <span className={`font-medium border rounded-full px-2.5 py-0.5 ${stockTone(productStock(selected))}`}>
                        {productStock(selected) <= 0 ? 'Out of stock' : `${productStock(selected)} in stock`}
                      </span>
                      {selected.weight ? <span className="text-text-muted">{selected.weight} kg</span> : null}
                    </div>
                  </div>
                  {onEdit && (
                    <button onClick={() => onEdit(selected)} className="pressable shrink-0 h-9 px-3.5 rounded-lg border border-line bg-white text-[13px] font-medium hover:bg-gray-50 inline-flex items-center gap-1.5">
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>
                  )}
                </div>

                {Array.isArray(selected.variants) && selected.variants.length > 0 && (
                  <div className="mt-5 border-t border-line pt-4">
                    <h3 className="text-[13px] font-medium text-text-muted mb-2">Options</h3>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-[12px] text-text-muted">
                          <th className="py-1.5 font-medium">Option</th>
                          <th className="py-1.5 font-medium text-right">Price</th>
                          <th className="py-1.5 font-medium text-right">Stock</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selected.variants.map((v: any) => (
                          <tr key={v.id} className="border-t border-line">
                            <td className="py-2 text-ink">{v.label || 'Standard'}</td>
                            <td className="py-2 text-right tabular-nums">{inr(v.price)}</td>
                            <td className="py-2 text-right">
                              <span className={`text-[12px] font-medium border rounded-full px-2 py-0.5 ${stockTone(Number(v.stock) || 0)}`}>{Number(v.stock) || 0}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Orders containing this SKU */}
              <div className="bg-white rounded-2xl border border-line overflow-hidden">
                <div className="px-5 py-4 border-b border-line flex items-center gap-3 flex-wrap">
                  <h3 className="text-[15px] font-semibold text-ink">Orders with this SKU</h3>
                  <span className="text-[12.5px] text-text-muted">{orderLines.length} total</span>
                  {toPick.length > 0 && (
                    <span className="ml-auto text-[12.5px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-full px-2.5 py-0.5">
                      To pick: {unitsToPick} {unitsToPick === 1 ? 'unit' : 'units'} across {toPick.length} {toPick.length === 1 ? 'order' : 'orders'}
                    </span>
                  )}
                </div>
                {orderLines.length === 0 ? (
                  <p className="text-[13px] text-text-muted py-8 text-center">No orders for this product yet.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-[12px] text-text-muted border-b border-line bg-gray-50/60">
                        <th className="py-2.5 px-5 font-medium">Order</th>
                        <th className="py-2.5 px-5 font-medium">Date</th>
                        <th className="py-2.5 px-5 font-medium">Customer</th>
                        <th className="py-2.5 px-5 font-medium">Option</th>
                        <th className="py-2.5 px-5 font-medium text-right">Qty</th>
                        <th className="py-2.5 px-5 font-medium">Status</th>
                        <th className="py-2.5 px-5 font-medium">AWB</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orderLines.slice(0, 100).map(({ order, item }, i) => (
                        <tr key={order.id + i} className="border-b border-line last:border-0">
                          <td className="py-2.5 px-5 font-mono text-[12.5px] text-ink">{order.orderId}</td>
                          <td className="py-2.5 px-5 text-[13px] text-gray-600">{shortDate(order.createdAt)}</td>
                          <td className="py-2.5 px-5 text-[13px] text-gray-700 truncate max-w-[180px]">{order.shippingDetails?.fullName || order.customerEmail}</td>
                          <td className="py-2.5 px-5 text-[13px] text-gray-600">{item.variantLabel || '—'}</td>
                          <td className="py-2.5 px-5 text-right font-semibold tabular-nums">{item.qty}</td>
                          <td className="py-2.5 px-5">
                            <span className={`text-[12px] font-medium border rounded-full px-2 py-0.5 ${STATUS_STYLE[order.status] || 'bg-gray-50 text-gray-600 border-gray-200'}`}>
                              {order.status === 'Approved' ? 'To deliver' : order.status}
                            </span>
                          </td>
                          <td className="py-2.5 px-5 font-mono text-[12px] text-gray-600">{order.awbCode || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          ) : (
            <div className="hidden xl:flex bg-white rounded-2xl border border-dashed border-gray-300 items-center justify-center text-[13px] text-text-muted min-h-[200px]">
              Select a product to see its details
            </div>
          )}
        </div>
      )}
    </div>
  );
}
