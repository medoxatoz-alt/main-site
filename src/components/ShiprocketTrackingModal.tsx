'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check, CheckCircle2, Clock, Copy, ExternalLink, MapPin, PackageCheck, RefreshCw, Truck, X,
} from 'lucide-react';
import api from '@/lib/api';
import { MEDOX_EASE } from '@/components/MotionPrimitives';
import { Skeleton } from '@/components/Skeleton';

interface TrackingActivity {
  date: string;
  status: string;
  activity: string;
  location: string;
}

interface TrackingData {
  orderId: string;
  status: string;
  awbCode: string;
  courierName: string;
  trackingLink: string;
  currentStatus: string;
  etd: string;
  origin: string;
  destination: string;
  activities: TrackingActivity[];
}

interface ShiprocketTrackingModalProps {
  orderDbId?: string;
  orderId: string;
  awbCode?: string;
  trackingId?: string;
  trackingLink?: string;
  courierName?: string;
  orderStatus?: string;
  onClose: () => void;
}

function resolveStage(currentStatus: string, orderStatus: string): number {
  const s = `${currentStatus} ${orderStatus}`.toLowerCase();
  if (s.includes('deliver') && !s.includes('out for') && !s.includes('undeliver')) return 3;
  if (s.includes('out for delivery')) return 2;
  if (
    s.includes('ship') ||
    s.includes('transit') ||
    s.includes('pickup') ||
    s.includes('picked') ||
    s.includes('dispatch') ||
    s.includes('hub') ||
    s.includes('manifest')
  ) {
    return 1;
  }
  return 0;
}

export default function ShiprocketTrackingModal({
  orderDbId,
  orderId,
  awbCode,
  trackingId,
  trackingLink,
  courierName,
  orderStatus = '',
  onClose,
}: ShiprocketTrackingModalProps) {
  const [loading, setLoading] = useState(Boolean(orderDbId));
  const [data, setData] = useState<TrackingData | null>(null);
  const [copied, setCopied] = useState(false);

  const fetchLive = async () => {
    if (!orderDbId) return;
    setLoading(true);
    try {
      const res = await api.get(`/orders/${orderDbId}/tracking`);
      setData(res.data);
    } catch {
      // Fallback to props passed from order
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderDbId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const code = (data?.awbCode || awbCode || trackingId || '').trim();
  const courier = (data?.courierName || courierName || '').trim();
  const externalUrl =
    (data?.trackingLink && /^https?:\/\//i.test(data.trackingLink) && data.trackingLink) ||
    (trackingLink && /^https?:\/\//i.test(trackingLink) && trackingLink) ||
    (code ? `https://shiprocket.co/tracking/${encodeURIComponent(code)}` : '');
  const currentStatus = data?.currentStatus || orderStatus || 'Order Confirmed';
  const stage = useMemo(() => resolveStage(currentStatus, data?.status || orderStatus), [currentStatus, data?.status, orderStatus]);
  const activities = data?.activities || [];

  const handleCopy = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const steps = [
    { label: 'Confirmed', icon: PackageCheck },
    { label: 'In Transit', icon: Truck },
    { label: 'Out for Delivery', icon: MapPin },
    { label: 'Delivered', icon: CheckCircle2 },
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="fixed inset-0 z-[3200] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
    >
      <motion.div
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.98 }}
        transition={{ duration: 0.22, ease: MEDOX_EASE }}
        className="bg-white rounded-t-[1.75rem] sm:rounded-2xl border border-line shadow-2xl w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden"
        aria-label={`Live tracking for order ${orderId}`}
      >
        {/* MedoxAtoZ Branded Header */}
        <div className="bg-nav-bg text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gold-primary/15 border border-gold-primary/30 grid place-items-center shrink-0">
              <Truck className="w-5 h-5 text-gold-primary" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-bold text-white truncate">Order #{orderId}</h2>
                {courier && (
                  <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-gold-primary/15 text-gold-primary border border-gold-primary/25">
                    {courier}
                  </span>
                )}
              </div>
              {code && (
                <div className="flex items-center gap-2 text-[11.5px] text-white/65 mt-0.5">
                  <span>AWB: <span className="font-mono text-white/95">{code}</span></span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1 text-gold-primary hover:underline cursor-pointer"
                    aria-label="Copy tracking number"
                  >
                    {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {orderDbId && (
              <button
                type="button"
                onClick={fetchLive}
                disabled={loading}
                aria-label="Refresh tracking"
                className="w-8 h-8 rounded-lg grid place-items-center text-white/70 hover:text-white hover:bg-white/10 cursor-pointer disabled:opacity-40"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close tracking modal"
              className="w-8 h-8 rounded-lg grid place-items-center text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 bg-page/60">
          {loading ? (
            <div className="space-y-4">
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-16 w-full rounded-2xl" />
              <Skeleton className="h-44 w-full rounded-2xl" />
            </div>
          ) : (
            <>
              {/* Current Status + Stepper */}
              <div className="bg-white rounded-2xl border border-line p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Live Status</div>
                    <div className="text-base font-bold text-ink mt-0.5">{currentStatus}</div>
                  </div>
                  {data?.etd && (
                    <div className="text-right">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Estimated Delivery</div>
                      <div className="text-xs font-bold text-emerald-700 mt-0.5">
                        {new Date(data.etd).toString() !== 'Invalid Date'
                          ? new Date(data.etd).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
                          : data.etd}
                      </div>
                    </div>
                  )}
                </div>

                {/* 4-Step Progress Bar */}
                <div className="relative flex items-center justify-between pt-1">
                  <div className="absolute left-4 right-4 top-4 h-0.5 bg-gray-200" />
                  <div
                    className="absolute left-4 top-4 h-0.5 bg-gold-primary transition-all duration-500"
                    style={{ width: `calc(${(stage / 3) * 100}% - ${stage === 3 ? '32px' : '16px'})` }}
                  />
                  {steps.map((step, idx) => {
                    const Icon = step.icon;
                    const done = idx <= stage;
                    const active = idx === stage;
                    return (
                      <div key={step.label} className="relative z-10 flex flex-col items-center gap-1.5">
                        <div
                          className={`w-8 h-8 rounded-full grid place-items-center border-2 transition-colors ${
                            done
                              ? active
                                ? 'bg-gold-primary border-gold-primary text-ink shadow-sm'
                                : 'bg-ink border-ink text-gold-primary'
                              : 'bg-white border-gray-200 text-gray-400'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </div>
                        <span className={`text-[10.5px] font-semibold text-center ${done ? 'text-ink' : 'text-text-muted'}`}>
                          {step.label}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {(data?.origin || data?.destination) && (
                  <div className="pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-text-muted">
                    <span>From: <strong className="text-ink">{data.origin || 'Origin'}</strong></span>
                    <span>To: <strong className="text-ink">{data.destination || 'Destination'}</strong></span>
                  </div>
                )}
              </div>

              {/* Activity Timeline */}
              <div className="bg-white rounded-2xl border border-line p-5">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-gold-ink" /> Shipment Timeline
                  </h3>
                  <span className="text-[11px] text-text-muted">{activities.length} updates</span>
                </div>

                {activities.length === 0 ? (
                  <div className="py-6 text-center space-y-2">
                    <p className="text-xs font-semibold text-ink">Awaiting courier scan updates</p>
                    <p className="text-[11.5px] text-text-muted max-w-xs mx-auto">
                      Your AWB has been generated. Detailed scan milestones will appear here as the courier moves your package.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {activities.map((act, idx) => (
                      <div key={idx} className="relative pl-6 pb-1">
                        {idx < activities.length - 1 && (
                          <div className="absolute left-[7px] top-4 bottom-[-14px] w-px bg-gray-200" />
                        )}
                        <div
                          className={`absolute left-0 top-1.5 w-3.5 h-3.5 rounded-full border-2 ${
                            idx === 0
                              ? 'bg-gold-primary border-gold-light ring-4 ring-gold-light'
                              : 'bg-white border-gray-300'
                          }`}
                        />
                        <div className="text-xs font-semibold text-ink leading-snug">{act.activity || act.status}</div>
                        <div className="text-[11px] text-text-muted mt-0.5 flex flex-wrap items-center gap-x-2">
                          {act.location && <span>{act.location}</span>}
                          {act.date && <span>· {act.date}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-white border-t border-line flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11.5px] text-text-muted">Live tracking via Shiprocket</span>
          {externalUrl && (
            <a
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-8 px-3.5 rounded-lg bg-ink hover:bg-nav-bg text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              Open in Shiprocket <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
