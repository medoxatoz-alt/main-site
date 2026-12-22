'use client';

import { useState, useEffect } from 'react';
import ConfirmActionModal from '@/components/ConfirmActionModal';
import { Plus, Trash2, Edit2, Eye, EyeOff, Upload, ExternalLink, Image as ImageIcon } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '@/lib/api';
import { invalidateBannersCache } from '@/components/HeroCarousel';

interface Banner {
  id: string;
  imageUrl: string;
  title: string;
  linkUrl: string;
  active: boolean;
  order: number;
}

export default function BannersTab() {
  const [banners, setBanners] = useState<Banner[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [title, setTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [order, setOrder] = useState<number>(0);
  const [active, setActive] = useState(true);

  const loadBanners = async () => {
    try {
      setLoading(true);
      const res = await api.get('/banners/all');
      setBanners(res.data?.banners || []);
    } catch {
      toast.error('Failed to load banners');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBanners();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setImageUrl('');
    setTitle('');
    setLinkUrl('');
    setOrder(banners.length);
    setActive(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('image', file);
    try {
      setUploading(true);
      const res = await api.post('/upload/image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data?.url) {
        setImageUrl(res.data.url);
        toast.success('Banner image uploaded');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Image upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageUrl.trim()) {
      toast.error('Please upload or paste a banner image URL');
      return;
    }
    try {
      setSaving(true);
      const payload = {
        imageUrl: imageUrl.trim(),
        title: title.trim(),
        linkUrl: linkUrl.trim(),
        order: Number(order) || 0,
        active,
      };
      if (editingId) {
        await api.put(`/banners/${editingId}`, payload);
        toast.success('Banner updated');
      } else {
        await api.post('/banners', payload);
        toast.success('Banner added');
      }
      resetForm();
      invalidateBannersCache();
      await loadBanners();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to save banner');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (b: Banner) => {
    setEditingId(b.id);
    setImageUrl(b.imageUrl);
    setTitle(b.title || '');
    setLinkUrl(b.linkUrl || '');
    setOrder(b.order ?? 0);
    setActive(b.active !== false);
  };

  const handleToggleActive = async (b: Banner) => {
    try {
      await api.put(`/banners/${b.id}`, { active: !b.active });
      toast.success(b.active ? 'Banner hidden' : 'Banner activated');
      invalidateBannersCache();
      await loadBanners();
    } catch {
      toast.error('Failed to update banner');
    }
  };

  const [bannerToDelete, setBannerToDelete] = useState<Banner | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = (banner: Banner) => {
    setBannerToDelete(banner);
  };

  const confirmDeleteBanner = async () => {
    if (!bannerToDelete || deleting) return;
    try {
      setDeleting(true);
      await api.delete(`/banners/${bannerToDelete.id}`);
      toast.success('Banner deleted');
      if (editingId === bannerToDelete.id) resetForm();
      setBannerToDelete(null);
      invalidateBannersCache();
      await loadBanners();
    } catch {
      toast.error('Failed to delete banner');
    } finally {
      setDeleting(false);
    }
  };

  const atLimit = !editingId && banners.length >= 10;

  return (
    <div className="space-y-6">
      {/* Add / Edit Form */}
      <form onSubmit={handleSubmit} className="bg-white border border-line rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">
              {editingId ? 'Edit Banner' : 'Add Homepage Banner'}
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Recommended size: <span className="font-medium text-ink">1440 × 400 px</span> (widescreen ~3.6:1, JPG/PNG/WebP, max 5 MB) · {banners.length}/10 used
            </p>
          </div>
          {editingId && (
            <button type="button" onClick={resetForm} className="text-xs text-gray-500 hover:text-ink underline">
              Cancel edit
            </button>
          )}
        </div>

        {atLimit && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-800">
            Maximum of 10 banners reached. Delete an existing banner below to add a new one.
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-gray-600 mb-1.5">Banner Image *</label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://... or upload an image"
                className="flex-1 h-10 px-3 rounded-lg border border-line text-sm focus:outline-none focus:border-ink"
              />
              <label className="h-10 px-4 rounded-lg border border-line bg-gray-50 hover:bg-gray-100 text-xs font-medium text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                {uploading ? 'Uploading...' : 'Upload Image'}
                <input type="file" accept="image/*" onChange={handleImageUpload} disabled={uploading} className="hidden" />
              </label>
            </div>
            {imageUrl && (
              <div className="mt-2.5 rounded-xl overflow-hidden border border-line bg-gray-50 max-h-40">
                <img src={imageUrl} alt="Preview" className="w-full h-36 object-cover" />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">Title / Alt Text (optional)</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Save 30% on medicines"
              className="w-full h-10 px-3 rounded-lg border border-line text-sm focus:outline-none focus:border-ink"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">Click Link URL (optional)</label>
            <input
              type="text"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="e.g. /categories/medical-products or #deals"
              className="w-full h-10 px-3 rounded-lg border border-line text-sm focus:outline-none focus:border-ink"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">Display Order</label>
            <input
              type="number"
              value={order}
              onChange={(e) => setOrder(Number(e.target.value))}
              className="w-full h-10 px-3 rounded-lg border border-line text-sm focus:outline-none focus:border-ink"
            />
          </div>

          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-ink">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="w-4 h-4 rounded border-gray-300"
              />
              Active (visible on homepage)
            </label>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || uploading || atLimit}
            className="h-10 px-5 rounded-lg bg-ink text-white text-sm font-medium hover:bg-ink/90 disabled:opacity-50 inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Saving...' : editingId ? 'Update Banner' : 'Add Banner'}
          </button>
        </div>
      </form>

      {/* Banners List */}
      <div className="bg-white border border-line rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink">Configured Banners ({banners.length}/10)</h3>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-gray-500">Loading banners...</div>
        ) : banners.length === 0 ? (
          <div className="p-10 text-center text-sm text-gray-500 flex flex-col items-center gap-2">
            <ImageIcon className="w-8 h-8 text-gray-300" />
            No banners yet. Add your first homepage carousel banner above.
          </div>
        ) : (
          <div className="divide-y divide-line">
            {banners.map((b) => (
              <div key={b.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                <img
                  src={b.imageUrl}
                  alt={b.title || 'Banner'}
                  className="w-full sm:w-44 h-20 object-cover rounded-lg border border-line bg-gray-100 shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-ink truncate">{b.title || 'Untitled Banner'}</span>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                        b.active ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-500'
                      }`}
                    >
                      {b.active ? 'Active' : 'Hidden'}
                    </span>
                    <span className="text-[11px] text-gray-400">Order: {b.order ?? 0}</span>
                  </div>
                  {b.linkUrl && (
                    <div className="text-xs text-gray-500 mt-1 flex items-center gap-1 truncate">
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{b.linkUrl}</span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(b)}
                    title={b.active ? 'Hide banner' : 'Show banner'}
                    className="w-8 h-8 rounded-lg border border-line grid place-items-center text-gray-600 hover:bg-gray-50"
                  >
                    {b.active ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleEdit(b)}
                    title="Edit banner"
                    className="w-8 h-8 rounded-lg border border-line grid place-items-center text-gray-600 hover:bg-gray-50"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(b)}
                    title="Delete banner"
                    className="w-8 h-8 rounded-lg border border-line grid place-items-center text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {bannerToDelete && (
        <ConfirmActionModal
          title="Delete Banner?"
          description={bannerToDelete.title || 'Untitled Banner'}
          warningText="This banner will be permanently removed from the homepage carousel."
          confirmWord="CONFIRM"
          actionButtonLabel="Delete Banner"
          onConfirm={confirmDeleteBanner}
          onCancel={() => !deleting && setBannerToDelete(null)}
          isLoading={deleting}
          variant="danger"
        />
      )}
    </div>
  );
}
