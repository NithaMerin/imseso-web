"use client";
import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '@/lib/supabase';
import {
  DEFAULT_BANNERS_DATA,
  AVAILABLE_DEFAULT_BANNER_IMAGES
} from '@/lib/defaultBannersData';
import {
  HiOutlinePhotograph,
  HiOutlinePlus,
  HiOutlinePencil,
  HiOutlineTrash,
  HiOutlineSave,
  HiOutlineX,
  HiOutlineUpload,
  HiOutlineEye,
  HiOutlineEyeOff,
  HiOutlineSearch,
  HiOutlineCheck,
  HiOutlineExclamation,
  HiOutlineRefresh,
  HiOutlineSparkles,
  HiOutlineKey,
  HiOutlineClipboardCopy,
  HiOutlineLockClosed,
  HiOutlineLockOpen,
  HiOutlineSelector,
  HiOutlineArrowUp,
  HiOutlineArrowDown,
  HiOutlineLink,
  HiOutlineExternalLink,
  HiOutlineViewGrid,
  HiOutlineViewList,
  HiOutlineChevronLeft,
  HiOutlineChevronRight
} from 'react-icons/hi';

const SQL_BANNERS_SETUP = `-- Run this in your Supabase Dashboard -> SQL Editor:
-- 1. Create the banners table for Homepage Hero Slider
CREATE TABLE IF NOT EXISTS public.banners (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at timestamptz DEFAULT now(),
  title text NOT NULL,
  subtitle text,
  badge_text text,
  image_url text NOT NULL,
  button_text text DEFAULT 'Read More',
  button_link text DEFAULT '/donate',
  display_order integer DEFAULT 0,
  is_active boolean DEFAULT true
);

-- 2. Enable Row Level Security with clean CRUD policies
ALTER TABLE public.banners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow select for everyone" ON public.banners;
DROP POLICY IF EXISTS "Allow insert for everyone" ON public.banners;
DROP POLICY IF EXISTS "Allow update for everyone" ON public.banners;
DROP POLICY IF EXISTS "Allow delete for everyone" ON public.banners;

CREATE POLICY "Allow select for everyone" ON public.banners FOR SELECT USING (true);
CREATE POLICY "Allow insert for everyone" ON public.banners FOR INSERT WITH CHECK (true);
CREATE POLICY "Allow update for everyone" ON public.banners FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "Allow delete for everyone" ON public.banners FOR DELETE USING (true);

-- 3. Ensure website-assets storage bucket exists & allow banner uploads/deletes
INSERT INTO storage.buckets (id, name, public)
VALUES ('website-assets', 'website-assets', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Allow public uploads to website-assets" ON storage.objects;
DROP POLICY IF EXISTS "Allow public select from website-assets" ON storage.objects;
DROP POLICY IF EXISTS "Allow public update in website-assets" ON storage.objects;
DROP POLICY IF EXISTS "Allow public delete from website-assets" ON storage.objects;

CREATE POLICY "Allow public uploads to website-assets" ON storage.objects FOR INSERT WITH CHECK (bucket_id = 'website-assets');
CREATE POLICY "Allow public select from website-assets" ON storage.objects FOR SELECT USING (bucket_id = 'website-assets');
CREATE POLICY "Allow public update in website-assets" ON storage.objects FOR UPDATE USING (bucket_id = 'website-assets') WITH CHECK (bucket_id = 'website-assets');
CREATE POLICY "Allow public delete from website-assets" ON storage.objects FOR DELETE USING (bucket_id = 'website-assets');`;

const STORAGE_BUCKET = 'website-assets';

// Extract file path inside Supabase Storage bucket from public or signed URL
const extractStoragePath = (url, bucket = STORAGE_BUCKET) => {
  if (!url || typeof url !== 'string') return null;
  const publicMarker = `/storage/v1/object/public/${bucket}/`;
  const pIdx = url.indexOf(publicMarker);
  if (pIdx !== -1) {
    return decodeURIComponent(url.substring(pIdx + publicMarker.length).split('?')[0]);
  }
  const signMarker = `/storage/v1/object/sign/${bucket}/`;
  const sIdx = url.indexOf(signMarker);
  if (sIdx !== -1) {
    return decodeURIComponent(url.substring(sIdx + signMarker.length).split('?')[0]);
  }
  return null;
};

// Safely remove an uploaded banner image from Supabase Storage (never deletes local /public files)
const deleteStorageImage = async (imageUrl) => {
  try {
    const path = extractStoragePath(imageUrl, STORAGE_BUCKET);
    if (!path) return false;
    const { error } = await supabase.storage.from(STORAGE_BUCKET).remove([path]);
    if (error) {
      console.warn('Storage removal warning:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Storage delete error:', err);
    return false;
  }
};

const isTableMissingError = (err) => {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === 'PGRST205' ||
    err.code === '42P01' ||
    msg.includes('could not find the table') ||
    msg.includes('relation "public.banners" does not exist') ||
    msg.includes('relation "banners" does not exist')
  );
};

const isExternalUrl = (url) => /^https?:\/\//i.test(url || '');

const BannersPage = () => {
  const [banners, setBanners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);

  // Filters & view mode
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'inactive'
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'list'

  // Live preview slider state
  const [previewIndex, setPreviewIndex] = useState(0);
  const [showLivePreview, setShowLivePreview] = useState(true);

  // Drag & drop reorder state
  const [isReorderLocked, setIsReorderLocked] = useState(true);
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);

  // Modals
  const [editingBanner, setEditingBanner] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [seedConfirm, setSeedConfirm] = useState(false);
  const [showSqlModal, setShowSqlModal] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  // Image upload state inside modal
  const [imageTab, setImageTab] = useState('upload'); // 'upload' | 'preset' | 'url'
  const [isUploading, setIsUploading] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const pendingUploadsRef = useRef([]);

  // Toast notifications
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  useEffect(() => {
    fetchBanners();
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const activeBanners = banners.filter((b) => b.is_active);

  // Keep previewIndex in bounds whenever active banners change
  useEffect(() => {
    if (activeBanners.length === 0) {
      setPreviewIndex(0);
    } else if (previewIndex >= activeBanners.length) {
      setPreviewIndex(0);
    }
  }, [activeBanners.length, previewIndex]);

  const showToast = (message, type = 'success') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 5000);
  };

  const copySqlToClipboard = () => {
    navigator.clipboard.writeText(SQL_BANNERS_SETUP);
    setCopiedSql(true);
    showToast('SQL setup script copied! Paste it in Supabase SQL Editor and click Run.');
    setTimeout(() => setCopiedSql(false), 3000);
  };

  const fetchBanners = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('banners')
        .select('*')
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: true });

      if (error) {
        if (isTableMissingError(error)) {
          setTableMissing(true);
          setBanners([]);
          return;
        }
        throw error;
      }

      setTableMissing(false);
      setBanners(data || []);
    } catch (err) {
      console.error('Fetch banners error:', err);
      showToast('Error loading banners: ' + (err.message || 'Check database connection'), 'error');
    } finally {
      setLoading(false);
    }
  };

  // ==================== REORDER (DRAG & DROP + ARROWS) ====================
  const handleDragStart = (index, e) => {
    if (isReorderLocked) return;
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (index, e) => {
    if (isReorderLocked) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIndex !== index) setDragOverIndex(index);
  };

  const handleDragLeave = () => {
    setDragOverIndex(null);
  };

  const handleDrop = async (targetIndex, e) => {
    e.preventDefault();
    setDragOverIndex(null);
    if (isReorderLocked || draggedIndex === null || draggedIndex === targetIndex) {
      setDraggedIndex(null);
      return;
    }

    const updated = [...banners];
    const [moved] = updated.splice(draggedIndex, 1);
    updated.splice(targetIndex, 0, moved);
    const withOrder = updated.map((b, idx) => ({ ...b, display_order: idx }));

    setDraggedIndex(null);
    setBanners(withOrder);
    await persistBannerOrder(withOrder, moved.title, targetIndex + 1);
  };

  const moveBannerByStep = async (bannerId, direction) => {
    const index = banners.findIndex((b) => b.id === bannerId);
    const targetIndex = index + direction;
    if (index === -1 || targetIndex < 0 || targetIndex >= banners.length) return;

    const updated = [...banners];
    const [moved] = updated.splice(index, 1);
    updated.splice(targetIndex, 0, moved);
    const withOrder = updated.map((b, idx) => ({ ...b, display_order: idx }));

    setBanners(withOrder);
    await persistBannerOrder(withOrder, moved.title, targetIndex + 1);
  };

  const persistBannerOrder = async (reordered, bannerTitle, newPos) => {
    showToast(`Moving "${bannerTitle}" to slide #${newPos}...`, 'info');
    try {
      for (let i = 0; i < reordered.length; i++) {
        const res = await supabase
          .from('banners')
          .update({ display_order: i })
          .eq('id', reordered[i].id)
          .select();

        if (res.error) throw res.error;
        if (!res.data || res.data.length === 0) {
          throw new Error('Database blocked reorder due to Row Level Security (RLS).');
        }
      }
      showToast(`"${bannerTitle}" moved to slide #${newPos}! Homepage updated.`);
    } catch (err) {
      console.error('Persist order error:', err);
      showToast('Error saving slide order: ' + err.message, 'error');
      await fetchBanners();
      if (err.message?.includes('RLS')) setShowSqlModal(true);
    }
  };

  // ==================== MODAL OPEN / CLOSE ====================
  const openAddBanner = () => {
    pendingUploadsRef.current = [];
    setEditingBanner({
      title: '',
      subtitle: '',
      badge_text: '',
      image_url: '',
      button_text: 'Donate Now',
      button_link: '/donate',
      is_active: true
    });
    setImageTab('upload');
  };

  const openEditBanner = (banner) => {
    pendingUploadsRef.current = [];
    setEditingBanner({
      ...banner,
      subtitle: banner.subtitle || '',
      badge_text: banner.badge_text || '',
      button_text: banner.button_text ?? '',
      button_link: banner.button_link ?? ''
    });
    setImageTab(isExternalUrl(banner.image_url) && !extractStoragePath(banner.image_url) ? 'url' : 'upload');
  };

  const closeBannerModal = async () => {
    // Clean up any images uploaded in this modal session that were never saved
    const unsaved = [...pendingUploadsRef.current];
    pendingUploadsRef.current = [];
    setEditingBanner(null);
    setIsDragActive(false);
    for (const url of unsaved) {
      await deleteStorageImage(url);
    }
  };

  // ==================== IMAGE UPLOAD ====================
  const uploadImageFile = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file (JPG, PNG, WebP, etc.)', 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      showToast('Banner image must be under 8MB for fast homepage loading', 'error');
      return;
    }

    setIsUploading(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const fileName = `banner_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
      const filePath = `banners/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(filePath, file, { cacheControl: '3600', upsert: false });

      if (uploadError) {
        if (uploadError.message?.toLowerCase().includes('row-level security')) {
          setShowSqlModal(true);
          throw new Error('Storage upload blocked by RLS policy. Run the SQL Setup script to enable banner uploads.');
        }
        throw uploadError;
      }

      const { data } = supabase.storage.from(STORAGE_BUCKET).getPublicUrl(filePath);
      pendingUploadsRef.current.push(data.publicUrl);
      setEditingBanner((prev) => (prev ? { ...prev, image_url: data.publicUrl } : prev));
      showToast('Banner image uploaded! Click Save Banner to publish.');
    } catch (err) {
      console.error('Upload banner image error:', err);
      showToast('Upload failed: ' + err.message, 'error');
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileInput = (e) => {
    const file = e.target.files?.[0];
    if (file) uploadImageFile(file);
    e.target.value = '';
  };

  const handleDropFile = (e) => {
    e.preventDefault();
    setIsDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) uploadImageFile(file);
  };

  // ==================== CRUD OPERATIONS ====================
  const saveBanner = async () => {
    if (!editingBanner.title || !editingBanner.title.trim()) {
      showToast('Banner headline / title is required', 'error');
      return;
    }
    if (!editingBanner.image_url || !editingBanner.image_url.trim()) {
      showToast('Please upload a banner image, choose a preset, or paste an image URL', 'error');
      return;
    }

    setActionLoading(true);
    try {
      const payload = {
        title: editingBanner.title.trim(),
        subtitle: editingBanner.subtitle?.trim() || null,
        badge_text: editingBanner.badge_text?.trim() || null,
        image_url: editingBanner.image_url.trim(),
        button_text: editingBanner.button_text?.trim() || null,
        button_link: editingBanner.button_link?.trim() || null,
        is_active: editingBanner.is_active ?? true
      };

      if (editingBanner.id) {
        const original = banners.find((b) => b.id === editingBanner.id);
        const oldImageUrl = original?.image_url;

        const { data, error } = await supabase
          .from('banners')
          .update(payload)
          .eq('id', editingBanner.id)
          .select();

        if (error) throw error;
        if (!data || data.length === 0) {
          throw new Error('Database blocked UPDATE due to Row Level Security (RLS). Please apply the SQL setup script.');
        }

        // Remove replaced previous image from storage
        if (oldImageUrl && oldImageUrl !== payload.image_url) {
          await deleteStorageImage(oldImageUrl);
        }

        showToast('Banner updated successfully!');
      } else {
        const nextOrder =
          banners.length > 0
            ? Math.max(...banners.map((b) => (typeof b.display_order === 'number' ? b.display_order : 0))) + 1
            : 0;

        const { data, error } = await supabase
          .from('banners')
          .insert([{ ...payload, display_order: nextOrder }])
          .select();

        if (error) {
          if (isTableMissingError(error)) {
            setTableMissing(true);
            setShowSqlModal(true);
          }
          throw error;
        }
        if (!data || data.length === 0) {
          throw new Error('Database blocked INSERT due to Row Level Security (RLS).');
        }

        showToast('New banner created and saved!');
      }

      // Clean up any intermediate uploaded files from this session that were replaced before clicking Save
      const unusedUploads = pendingUploadsRef.current.filter((url) => url !== payload.image_url);
      pendingUploadsRef.current = [];
      for (const url of unusedUploads) {
        await deleteStorageImage(url);
      }

      setEditingBanner(null);
      await fetchBanners();
    } catch (err) {
      console.error('Save banner error:', err);
      showToast(err.message, 'error');
      if (err.message?.includes('RLS') || isTableMissingError(err)) {
        setShowSqlModal(true);
      }
    } finally {
      setActionLoading(false);
    }
  };

  const toggleBannerStatus = async (banner) => {
    const nextStatus = !banner.is_active;
    try {
      const { data, error } = await supabase
        .from('banners')
        .update({ is_active: nextStatus })
        .eq('id', banner.id)
        .select();

      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error('Database blocked UPDATE due to Row Level Security (RLS).');
      }

      setBanners((prev) =>
        prev.map((b) => (b.id === banner.id ? { ...b, is_active: nextStatus } : b))
      );
      showToast(
        nextStatus
          ? `"${banner.title}" is now ACTIVE on the homepage!`
          : `"${banner.title}" is now INACTIVE (hidden from homepage).`
      );
    } catch (err) {
      console.error('Toggle banner status error:', err);
      showToast(err.message, 'error');
      if (err.message?.includes('RLS')) setShowSqlModal(true);
    }
  };

  const executeDeleteBanner = async (banner) => {
    setActionLoading(true);
    try {
      const imageToDelete = banner.image_url;

      const { data, error } = await supabase
        .from('banners')
        .delete()
        .eq('id', banner.id)
        .select();

      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error('Database blocked DELETE due to Row Level Security (RLS).');
      }

      // Safely remove uploaded file from Supabase Storage
      if (imageToDelete) {
        await deleteStorageImage(imageToDelete);
      }

      showToast(`Banner "${banner.title}" permanently deleted.`);
      setDeleteConfirm(null);
      await fetchBanners();
    } catch (err) {
      console.error('Delete banner error:', err);
      showToast('Delete error: ' + err.message, 'error');
      if (err.message?.includes('RLS')) setShowSqlModal(true);
    } finally {
      setActionLoading(false);
    }
  };

  const handleSeedDefaults = async () => {
    setActionLoading(true);
    try {
      showToast('Importing default homepage banners...', 'info');
      const rows = DEFAULT_BANNERS_DATA.map((b, idx) => ({
        ...b,
        display_order: idx
      }));

      const { error } = await supabase.from('banners').insert(rows).select();
      if (error) throw error;

      setSeedConfirm(false);
      showToast(`Imported ${rows.length} starter banners successfully!`);
      await fetchBanners();
    } catch (err) {
      console.error('Seed banners error:', err);
      showToast('Import failed: ' + err.message, 'error');
      if (isTableMissingError(err) || err.message?.includes('RLS')) {
        setShowSqlModal(true);
      }
    } finally {
      setActionLoading(false);
    }
  };

  // ==================== FILTERING & STATS ====================
  const isFiltered = Boolean(searchTerm.trim() || statusFilter !== 'all');
  const filteredBanners = banners.filter((banner) => {
    if (statusFilter === 'active' && !banner.is_active) return false;
    if (statusFilter === 'inactive' && banner.is_active) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      return (
        banner.title?.toLowerCase().includes(q) ||
        banner.subtitle?.toLowerCase().includes(q) ||
        banner.badge_text?.toLowerCase().includes(q) ||
        banner.button_text?.toLowerCase().includes(q) ||
        banner.button_link?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const totalCount = banners.length;
  const activeCount = activeBanners.length;
  const inactiveCount = totalCount - activeCount;
  const previewSlide = activeBanners[previewIndex];

  return (
    <div className="space-y-8 pb-24 max-w-7xl mx-auto">
      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className={`fixed top-6 right-6 z-[200] px-5 py-3 rounded-2xl shadow-2xl flex items-center space-x-3 border backdrop-blur-md max-w-md ${
              toast.type === 'error'
                ? 'bg-red-950/95 border-red-500/50 text-red-200'
                : toast.type === 'info'
                ? 'bg-sky-950/95 border-sky-500/50 text-sky-200'
                : 'bg-emerald-950/95 border-emerald-500/50 text-emerald-200'
            }`}
          >
            {toast.type === 'error' && <HiOutlineExclamation className="w-5 h-5 text-red-400 flex-shrink-0" />}
            {toast.type === 'info' && <HiOutlineRefresh className="w-5 h-5 text-sky-400 animate-spin flex-shrink-0" />}
            {toast.type === 'success' && <HiOutlineCheck className="w-5 h-5 text-emerald-400 flex-shrink-0" />}
            <span className="text-xs sm:text-sm font-medium leading-snug">{toast.message}</span>
            <button onClick={() => setToast(null)} className="ml-2 hover:opacity-75 flex-shrink-0">
              <HiOutlineX className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header Section */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-slate-800 p-6 lg:p-8 rounded-3xl border border-slate-800 shadow-2xl flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div>
          <div className="flex items-center space-x-3 mb-1">
            <span className="p-2 bg-sky-500/10 text-sky-400 rounded-xl">
              <HiOutlinePhotograph className="w-6 h-6" />
            </span>
            <h1 className="text-2xl lg:text-3xl font-bold text-white head-oswald tracking-wide">
              Banner Management
            </h1>
          </div>
          <p className="text-slate-400 text-sm max-w-xl">
            Manage homepage hero banners and featured campaigns. Upload slides, toggle Active/Inactive status, reorder slides, and preview how they appear on the live homepage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {/* Reorder Lock / Unlock */}
          <button
            onClick={() => {
              const next = !isReorderLocked;
              setIsReorderLocked(next);
              showToast(
                next
                  ? 'Slide reordering is LOCKED to prevent accidental drags.'
                  : 'Slide reordering is UNLOCKED! Drag banners or use ↑ / ↓ arrows.',
                next ? 'info' : 'success'
              );
            }}
            disabled={banners.length < 2}
            className={`px-4 py-2.5 rounded-xl font-bold transition flex items-center space-x-2 text-xs border shadow-sm disabled:opacity-40 disabled:cursor-not-allowed ${
              isReorderLocked
                ? 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                : 'bg-amber-500/20 text-amber-300 border-amber-500/50 shadow-amber-500/10'
            }`}
          >
            {isReorderLocked ? (
              <HiOutlineLockClosed className="w-4 h-4" />
            ) : (
              <HiOutlineLockOpen className="w-4 h-4" />
            )}
            <span>{isReorderLocked ? 'Reorder Locked' : 'Done Reordering'}</span>
          </button>

          {/* SQL Setup / Permissions Button */}
          <button
            onClick={() => setShowSqlModal(true)}
            className={`px-4 py-2.5 rounded-xl font-bold transition flex items-center space-x-2 text-xs border ${
              tableMissing
                ? 'bg-purple-500/20 text-purple-200 border-purple-400/60 animate-pulse'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
            }`}
          >
            <HiOutlineKey className="w-4 h-4 text-purple-400" />
            <span>Database Setup (SQL)</span>
          </button>

          {/* Refresh */}
          <button
            onClick={fetchBanners}
            title="Refresh from Supabase"
            className="p-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl border border-slate-700 transition"
          >
            <HiOutlineRefresh className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {/* Primary Add Button */}
          <button
            onClick={openAddBanner}
            className="bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white px-5 py-2.5 rounded-xl font-bold text-sm transition shadow-lg shadow-sky-500/25 flex items-center space-x-2"
          >
            <HiOutlinePlus className="w-5 h-5" />
            <span>Add New Banner</span>
          </button>
        </div>
      </div>

      {/* Missing Table Setup Alert */}
      {tableMissing && (
        <div className="bg-purple-500/10 border border-purple-500/40 rounded-3xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start space-x-3.5">
            <div className="p-2.5 bg-purple-500/20 rounded-xl text-purple-300 flex-shrink-0 mt-0.5">
              <HiOutlineExclamation className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">One-Time Database Setup Required</h3>
              <p className="text-xs sm:text-sm text-purple-200/80 mt-1 max-w-2xl">
                The <code className="font-mono bg-purple-950/60 px-1.5 py-0.5 rounded text-purple-200">banners</code> table hasn&apos;t been created in your Supabase project yet. Your homepage is safely showing default banners until you run the setup script.
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowSqlModal(true)}
            className="px-5 py-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl font-bold text-xs shadow-lg shadow-purple-500/20 flex items-center space-x-2 whitespace-nowrap flex-shrink-0"
          >
            <HiOutlineKey className="w-4 h-4" />
            <span>Open SQL Setup</span>
          </button>
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900/60 border border-slate-800 p-5 rounded-2xl">
          <p className="text-xs uppercase tracking-wider text-slate-500 font-bold">Total Banners</p>
          <p className="text-2xl font-bold text-white mt-1 head-oswald">{totalCount}</p>
        </div>
        <div className="bg-slate-900/60 border border-slate-800 p-5 rounded-2xl">
          <p className="text-xs uppercase tracking-wider text-slate-500 font-bold">Active (Live)</p>
          <div className="flex items-center space-x-2 mt-1">
            <p className="text-2xl font-bold text-emerald-400 head-oswald">{activeCount}</p>
            {activeCount > 0 && (
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            )}
          </div>
        </div>
        <div className="bg-slate-900/60 border border-slate-800 p-5 rounded-2xl">
          <p className="text-xs uppercase tracking-wider text-slate-500 font-bold">Inactive (Hidden)</p>
          <p className="text-2xl font-bold text-slate-400 mt-1 head-oswald">{inactiveCount}</p>
        </div>
        <div className="bg-slate-900/60 border border-slate-800 p-5 rounded-2xl">
          <p className="text-xs uppercase tracking-wider text-slate-500 font-bold">Storage Folder</p>
          <p className="text-sm font-mono font-bold text-sky-400 mt-2 truncate">
            {STORAGE_BUCKET}/banners
          </p>
        </div>
      </div>

      {/* Live Homepage Preview Strip */}
      {!loading && activeBanners.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-xl">
          <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
            <div className="flex items-center space-x-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
              <h2 className="text-sm sm:text-base font-bold text-white tracking-wide">
                Live Homepage Preview
              </h2>
              <span className="text-[11px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full font-semibold">
                {activeCount} Active {activeCount === 1 ? 'Slide' : 'Slides'}
              </span>
            </div>
            <button
              onClick={() => setShowLivePreview((prev) => !prev)}
              className="text-xs text-slate-400 hover:text-white font-semibold flex items-center space-x-1"
            >
              {showLivePreview ? (
                <>
                  <HiOutlineEyeOff className="w-4 h-4" />
                  <span>Hide Preview</span>
                </>
              ) : (
                <>
                  <HiOutlineEye className="w-4 h-4" />
                  <span>Show Preview</span>
                </>
              )}
            </button>
          </div>

          <AnimatePresence>
            {showLivePreview && previewSlide && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden"
              >
                <div className="relative w-full h-56 sm:h-72 bg-slate-950 overflow-hidden group">
                  <img
                    src={previewSlide.image_url}
                    alt={previewSlide.title}
                    className="w-full h-full object-cover transition-all duration-700"
                    onError={(e) => {
                      e.currentTarget.src = '/Home1.jpeg';
                    }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-l from-slate-950/85 via-slate-950/45 to-slate-950/20"></div>

                  {/* Slide Counter Pill */}
                  <div className="absolute top-4 left-4 bg-black/60 backdrop-blur-sm border border-white/15 px-3 py-1 rounded-full text-[11px] text-white font-semibold">
                    Slide {previewIndex + 1} of {activeBanners.length}
                  </div>

                  {/* Right-aligned Text Overlay (matches homepage) */}
                  <div className="absolute inset-0 flex flex-col justify-center items-end text-right px-6 sm:px-14 z-10">
                    {previewSlide.badge_text && (
                      <span className="inline-block bg-sky-500/20 backdrop-blur-md border border-sky-400/40 text-sky-200 text-[10px] sm:text-xs font-bold uppercase tracking-widest px-3 py-1 rounded-full mb-2">
                        {previewSlide.badge_text}
                      </span>
                    )}
                    <h3 className="text-xl sm:text-3xl font-black text-white head-oswald drop-shadow-lg max-w-lg">
                      {previewSlide.title}
                    </h3>
                    {previewSlide.subtitle && (
                      <p className="text-xs sm:text-base text-sky-300 font-semibold max-w-md mt-1 drop-shadow">
                        {previewSlide.subtitle}
                      </p>
                    )}
                    {previewSlide.button_text && (
                      <span className="mt-3 sm:mt-4 inline-flex items-center space-x-1.5 bg-sky-500 text-white px-4 py-1.5 sm:px-5 sm:py-2 rounded-full text-xs font-bold shadow-lg shadow-sky-500/30">
                        <span>{previewSlide.button_text}</span>
                      </span>
                    )}
                  </div>

                  {/* Carousel Controls */}
                  {activeBanners.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewIndex((prev) => (prev - 1 + activeBanners.length) % activeBanners.length)
                        }
                        className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/50 hover:bg-black/80 text-white flex items-center justify-center border border-white/15 transition z-20"
                        aria-label="Previous preview slide"
                      >
                        <HiOutlineChevronLeft className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewIndex((prev) => (prev + 1) % activeBanners.length)
                        }
                        className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/50 hover:bg-black/80 text-white flex items-center justify-center border border-white/15 transition z-20"
                        aria-label="Next preview slide"
                      >
                        <HiOutlineChevronRight className="w-5 h-5" />
                      </button>

                      {/* Dots */}
                      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-20">
                        {activeBanners.map((b, idx) => (
                          <button
                            key={b.id || idx}
                            type="button"
                            onClick={() => setPreviewIndex(idx)}
                            className={`h-1.5 rounded-full transition-all ${
                              idx === previewIndex ? 'w-6 bg-sky-400' : 'w-2 bg-white/40 hover:bg-white/70'
                            }`}
                            aria-label={`Preview slide ${idx + 1}`}
                          />
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Search, Filter & View Controls */}
      <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-80">
          <HiOutlineSearch className="w-5 h-5 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search title, subtitle, badge, or link..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-800/80 border border-slate-700/80 rounded-xl pl-10 pr-9 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
            >
              <HiOutlineX className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-between md:justify-end">
          {/* Status filter pills */}
          <div className="flex items-center bg-slate-800/80 p-1 rounded-xl border border-slate-700/70">
            {[
              { id: 'all', label: `All (${totalCount})` },
              { id: 'active', label: `Active (${activeCount})` },
              { id: 'inactive', label: `Inactive (${inactiveCount})` }
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                  statusFilter === tab.id
                    ? 'bg-sky-500 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Grid / List switcher */}
          <div className="flex items-center bg-slate-800/80 p-1 rounded-xl border border-slate-700/70">
            <button
              onClick={() => setViewMode('grid')}
              title="Grid View"
              className={`p-1.5 rounded-lg transition ${
                viewMode === 'grid' ? 'bg-slate-700 text-sky-400' : 'text-slate-400 hover:text-white'
              }`}
            >
              <HiOutlineViewGrid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              title="List View"
              className={`p-1.5 rounded-lg transition ${
                viewMode === 'list' ? 'bg-slate-700 text-sky-400' : 'text-slate-400 hover:text-white'
              }`}
            >
              <HiOutlineViewList className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Reorder Instruction Bar */}
      {!isReorderLocked && (
        <div className="bg-amber-500/10 border border-amber-500/30 px-4 py-3 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-300">
          <span className="flex items-center space-x-2">
            <HiOutlineSelector className="w-4 h-4 text-amber-400 flex-shrink-0" />
            <span>
              {isFiltered
                ? 'Clear search & filters to drag-reorder banners cleanly across all positions.'
                : 'Drag any banner card or use the ↑ and ↓ buttons to set the exact homepage slide sequence.'}
            </span>
          </span>
          <button
            onClick={() => setIsReorderLocked(true)}
            className="text-amber-400 hover:underline font-bold self-start sm:self-auto"
          >
            Lock Order
          </button>
        </div>
      )}

      {/* Main Content */}
      {loading ? (
        <div className="flex flex-col items-center justify-center min-h-[320px] space-y-4">
          <div className="w-12 h-12 border-4 border-sky-500/30 border-t-sky-500 rounded-full animate-spin"></div>
          <p className="text-slate-400 text-sm">Loading homepage banners from Supabase...</p>
        </div>
      ) : banners.length === 0 ? (
        /* Empty State */
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-10 sm:p-14 text-center max-w-2xl mx-auto shadow-2xl">
          <div className="w-20 h-20 bg-sky-500/10 text-sky-400 rounded-3xl flex items-center justify-center mx-auto mb-6 border border-sky-500/20">
            <HiOutlinePhotograph className="w-10 h-10" />
          </div>
          <h2 className="text-2xl font-bold text-white head-oswald mb-3">
            {tableMissing ? 'Set Up Your Banners Table' : 'No Banners Created Yet'}
          </h2>
          <p className="text-slate-400 text-sm leading-relaxed mb-8">
            {tableMissing
              ? 'Run the 1-step SQL script inside Supabase SQL Editor to create the banners table and enable image uploads. Then come right back and refresh!'
              : 'Upload your first promotional or campaign banner for the homepage hero slider, or import the 4 starter banners already bundled with the website.'}
          </p>
          <div className="flex flex-col sm:flex-row justify-center items-center gap-4">
            {tableMissing ? (
              <>
                <button
                  onClick={() => setShowSqlModal(true)}
                  className="w-full sm:w-auto bg-gradient-to-r from-purple-600 to-sky-600 hover:from-purple-500 hover:to-sky-500 text-white px-7 py-3 rounded-xl font-bold shadow-xl flex items-center justify-center space-x-2"
                >
                  <HiOutlineKey className="w-5 h-5" />
                  <span>Copy SQL Setup Script</span>
                </button>
                <button
                  onClick={fetchBanners}
                  className="w-full sm:w-auto bg-slate-800 hover:bg-slate-700 text-slate-200 px-6 py-3 rounded-xl font-bold border border-slate-700 flex items-center justify-center space-x-2"
                >
                  <HiOutlineRefresh className="w-5 h-5" />
                  <span>I&apos;ve Run It — Check Again</span>
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => setSeedConfirm(true)}
                  className="w-full sm:w-auto bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white px-7 py-3 rounded-xl font-bold shadow-xl shadow-sky-500/25 flex items-center justify-center space-x-2"
                >
                  <HiOutlineSparkles className="w-5 h-5" />
                  <span>Import Default Banners</span>
                </button>
                <button
                  onClick={openAddBanner}
                  className="w-full sm:w-auto bg-slate-800 hover:bg-slate-700 text-slate-200 px-6 py-3 rounded-xl font-bold border border-slate-700 flex items-center justify-center space-x-2"
                >
                  <HiOutlinePlus className="w-5 h-5" />
                  <span>Add Custom Banner</span>
                </button>
              </>
            )}
          </div>
        </div>
      ) : filteredBanners.length === 0 ? (
        <div className="bg-slate-900/60 border border-slate-800 rounded-3xl p-12 text-center">
          <p className="text-slate-400 text-sm">No banners match your search or status filter.</p>
          <button
            onClick={() => {
              setSearchTerm('');
              setStatusFilter('all');
            }}
            className="mt-3 text-sky-400 hover:text-sky-300 text-xs font-bold"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        /* BANNERS GRID / LIST */
        <div
          className={
            viewMode === 'grid'
              ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6'
              : 'space-y-4'
          }
        >
          {filteredBanners.map((banner) => {
            const actualIndex = banners.findIndex((b) => b.id === banner.id);
            const canDrag = !isReorderLocked && !isFiltered;
            const isBeingDragged = draggedIndex === actualIndex;
            const isDragTarget = dragOverIndex === actualIndex && draggedIndex !== actualIndex;

            return viewMode === 'grid' ? (
              /* GRID CARD */
              <div
                key={banner.id}
                draggable={canDrag}
                onDragStart={(e) => handleDragStart(actualIndex, e)}
                onDragOver={(e) => handleDragOver(actualIndex, e)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(actualIndex, e)}
                className={`bg-slate-900 border rounded-3xl overflow-hidden shadow-xl flex flex-col transition-all duration-200 group ${
                  isBeingDragged
                    ? 'opacity-40 scale-95'
                    : isDragTarget
                    ? 'border-sky-400 ring-2 ring-sky-400/30'
                    : !isReorderLocked
                    ? 'border-amber-500/40 cursor-grab active:cursor-grabbing'
                    : banner.is_active
                    ? 'border-slate-800 hover:border-sky-500/40'
                    : 'border-slate-800/70 opacity-75 hover:opacity-100'
                }`}
              >
                {/* Thumbnail Preview */}
                <div className="relative aspect-[16/9] bg-slate-950 overflow-hidden">
                  <img
                    src={banner.image_url || '/Home1.jpeg'}
                    alt={banner.title}
                    className={`w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 ${
                      !banner.is_active ? 'grayscale opacity-60' : ''
                    }`}
                    onError={(e) => {
                      e.currentTarget.src = '/Home1.jpeg';
                    }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-black/30"></div>

                  {/* Top Left: Position & Drag */}
                  <div className="absolute top-3 left-3 flex items-center space-x-1.5">
                    <span className="bg-black/70 backdrop-blur-md text-white text-xs font-mono font-bold px-2.5 py-1 rounded-lg border border-white/15">
                      #{actualIndex + 1}
                    </span>
                    {canDrag && (
                      <span className="bg-amber-500/90 text-slate-950 p-1 rounded-lg" title="Drag to reorder">
                        <HiOutlineSelector className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>

                  {/* Top Right: Active / Inactive Status Pill */}
                  <div className="absolute top-3 right-3">
                    <span
                      className={`inline-flex items-center space-x-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full backdrop-blur-md border ${
                        banner.is_active
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                          : 'bg-slate-900/85 border-slate-600/80 text-slate-300'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          banner.is_active ? 'bg-emerald-400 animate-pulse' : 'bg-slate-400'
                        }`}
                      ></span>
                      <span>{banner.is_active ? 'Active' : 'Inactive'}</span>
                    </span>
                  </div>

                  {/* Bottom Left: Promo Badge if set */}
                  {banner.badge_text && (
                    <div className="absolute bottom-3 left-3">
                      <span className="text-[10px] font-bold uppercase tracking-wider bg-sky-500/25 border border-sky-400/40 text-sky-200 px-2.5 py-0.5 rounded-full backdrop-blur-sm">
                        {banner.badge_text}
                      </span>
                    </div>
                  )}
                </div>

                {/* Card Details */}
                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <h3 className="text-lg font-bold text-white head-oswald tracking-wide line-clamp-1">
                      {banner.title}
                    </h3>
                    <p className="text-xs text-slate-400 line-clamp-2 min-h-[32px] leading-relaxed">
                      {banner.subtitle || 'No subtitle set for this banner.'}
                    </p>
                    {banner.button_text && (
                      <div className="pt-1.5 flex items-center space-x-1.5 text-[11px] text-sky-400 font-medium">
                        <HiOutlineLink className="w-3.5 h-3.5 flex-shrink-0" />
                        <span className="truncate">
                          <span className="font-bold">{banner.button_text}</span>
                          {banner.button_link ? ` → ${banner.button_link}` : ''}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Actions Footer */}
                  <div className="pt-4 border-t border-slate-800/80 flex items-center justify-between gap-2">
                    {/* Active / Inactive Switch */}
                    <button
                      type="button"
                      onClick={() => toggleBannerStatus(banner)}
                      className="flex items-center space-x-2.5 group/toggle"
                      title={banner.is_active ? 'Click to deactivate (hide from homepage)' : 'Click to activate (show on homepage)'}
                    >
                      <div
                        className={`w-11 h-6 rounded-full relative transition-colors ${
                          banner.is_active ? 'bg-emerald-500' : 'bg-slate-700'
                        }`}
                      >
                        <div
                          className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-all ${
                            banner.is_active ? 'left-6' : 'left-1'
                          }`}
                        ></div>
                      </div>
                      <span
                        className={`text-xs font-bold ${
                          banner.is_active ? 'text-emerald-400' : 'text-slate-400'
                        }`}
                      >
                        {banner.is_active ? 'Live' : 'Hidden'}
                      </span>
                    </button>

                    {/* Right Buttons */}
                    <div className="flex items-center space-x-1">
                      {!isReorderLocked && !isFiltered && (
                        <>
                          <button
                            type="button"
                            disabled={actualIndex === 0}
                            onClick={() => moveBannerByStep(banner.id, -1)}
                            title="Move earlier"
                            className="p-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 rounded-xl disabled:opacity-30 disabled:cursor-not-allowed transition"
                          >
                            <HiOutlineArrowUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={actualIndex === banners.length - 1}
                            onClick={() => moveBannerByStep(banner.id, 1)}
                            title="Move later"
                            className="p-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 rounded-xl disabled:opacity-30 disabled:cursor-not-allowed transition"
                          >
                            <HiOutlineArrowDown className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditBanner(banner)}
                        title="Edit Banner"
                        className="p-2 bg-slate-800 hover:bg-sky-500/20 text-slate-300 hover:text-sky-400 rounded-xl transition"
                      >
                        <HiOutlinePencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteConfirm(banner)}
                        title="Delete Banner"
                        className="p-2 bg-slate-800 hover:bg-red-500/20 text-slate-300 hover:text-red-400 rounded-xl transition"
                      >
                        <HiOutlineTrash className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* LIST ROW */
              <div
                key={banner.id}
                draggable={canDrag}
                onDragStart={(e) => handleDragStart(actualIndex, e)}
                onDragOver={(e) => handleDragOver(actualIndex, e)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(actualIndex, e)}
                className={`bg-slate-900 border rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4 transition-all ${
                  isBeingDragged
                    ? 'opacity-40'
                    : isDragTarget
                    ? 'border-sky-400 ring-2 ring-sky-400/30'
                    : !isReorderLocked
                    ? 'border-amber-500/40 cursor-grab active:cursor-grabbing'
                    : banner.is_active
                    ? 'border-slate-800 hover:border-sky-500/30'
                    : 'border-slate-800/70 opacity-75 hover:opacity-100'
                }`}
              >
                {/* Position & Preview Thumbnail */}
                <div className="flex items-center space-x-3 w-full sm:w-auto flex-shrink-0">
                  <span className="text-xs font-mono font-bold text-sky-400 bg-sky-500/10 border border-sky-500/20 px-2.5 py-1 rounded-lg">
                    #{actualIndex + 1}
                  </span>
                  <div className="w-36 h-20 rounded-xl overflow-hidden bg-slate-950 border border-slate-800 flex-shrink-0">
                    <img
                      src={banner.image_url || '/Home1.jpeg'}
                      alt={banner.title}
                      className={`w-full h-full object-cover ${!banner.is_active ? 'grayscale opacity-60' : ''}`}
                      onError={(e) => {
                        e.currentTarget.src = '/Home1.jpeg';
                      }}
                    />
                  </div>
                </div>

                {/* Details */}
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-white head-oswald truncate">
                      {banner.title}
                    </h3>
                    {banner.badge_text && (
                      <span className="text-[10px] font-bold uppercase bg-sky-500/15 text-sky-300 border border-sky-500/30 px-2 py-0.5 rounded-full">
                        {banner.badge_text}
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center space-x-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        banner.is_active
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          banner.is_active ? 'bg-emerald-400' : 'bg-slate-500'
                        }`}
                      ></span>
                      <span>{banner.is_active ? 'Active' : 'Inactive'}</span>
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 line-clamp-1">
                    {banner.subtitle || 'No subtitle set'}
                  </p>
                  {banner.button_text && (
                    <p className="text-[11px] text-sky-400 truncate">
                      CTA: {banner.button_text} {banner.button_link ? `→ ${banner.button_link}` : ''}
                    </p>
                  )}
                </div>

                {/* Controls */}
                <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-800">
                  <button
                    type="button"
                    onClick={() => toggleBannerStatus(banner)}
                    className={`w-11 h-6 rounded-full relative transition-colors flex-shrink-0 ${
                      banner.is_active ? 'bg-emerald-500' : 'bg-slate-700'
                    }`}
                    title={banner.is_active ? 'Set Inactive' : 'Set Active'}
                  >
                    <div
                      className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-all ${
                        banner.is_active ? 'left-6' : 'left-1'
                      }`}
                    ></div>
                  </button>

                  <div className="flex items-center space-x-1">
                    {!isReorderLocked && !isFiltered && (
                      <>
                        <button
                          type="button"
                          disabled={actualIndex === 0}
                          onClick={() => moveBannerByStep(banner.id, -1)}
                          className="p-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 rounded-xl disabled:opacity-30"
                        >
                          <HiOutlineArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={actualIndex === banners.length - 1}
                          onClick={() => moveBannerByStep(banner.id, 1)}
                          className="p-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 rounded-xl disabled:opacity-30"
                        >
                          <HiOutlineArrowDown className="w-4 h-4" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditBanner(banner)}
                      className="p-2 bg-slate-800 hover:bg-sky-500/20 text-slate-300 hover:text-sky-400 rounded-xl transition"
                    >
                      <HiOutlinePencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirm(banner)}
                      className="p-2 bg-slate-800 hover:bg-red-500/20 text-slate-300 hover:text-red-400 rounded-xl transition"
                    >
                      <HiOutlineTrash className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== ADD / EDIT BANNER MODAL ==================== */}
      <AnimatePresence>
        {editingBanner && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-slate-900 border border-slate-800 w-full max-w-2xl rounded-3xl overflow-hidden shadow-2xl my-6"
            >
              {/* Modal Header */}
              <div className="p-6 border-b border-slate-800 flex justify-between items-center bg-slate-800/50">
                <div className="flex items-center space-x-2.5">
                  <span className="p-2 bg-sky-500/10 text-sky-400 rounded-xl">
                    <HiOutlinePhotograph className="w-5 h-5" />
                  </span>
                  <div>
                    <h3 className="text-xl font-bold text-white head-oswald">
                      {editingBanner.id ? 'Edit Banner Slide' : 'Add New Homepage Banner'}
                    </h3>
                    <p className="text-xs text-slate-400">
                      Recommended landscape image ratio: 16:9 (e.g. 1920×1080 or 1600×700)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeBannerModal}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
                >
                  <HiOutlineX className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto custom-scrollbar">
                {/* Live Hero Preview inside Modal */}
                <div className="relative w-full h-44 sm:h-52 rounded-2xl overflow-hidden border border-slate-700 bg-slate-950 shadow-inner">
                  {editingBanner.image_url ? (
                    <img
                      src={editingBanner.image_url}
                      alt="Banner Preview"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        e.currentTarget.src = '/Home1.jpeg';
                      }}
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-slate-500 space-y-2">
                      <HiOutlinePhotograph className="w-10 h-10 opacity-40" />
                      <span className="text-xs">Upload or pick an image to see live preview</span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-l from-slate-950/85 via-slate-950/45 to-transparent"></div>

                  {/* Status chip in preview */}
                  <span
                    className={`absolute top-3 left-3 text-[10px] font-bold px-2.5 py-0.5 rounded-full border backdrop-blur-md ${
                      editingBanner.is_active
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                        : 'bg-slate-900/85 border-slate-600 text-slate-300'
                    }`}
                  >
                    {editingBanner.is_active ? '● Active Preview' : '○ Inactive (Hidden)'}
                  </span>

                  {/* Live Overlay Text */}
                  <div className="absolute inset-0 flex flex-col justify-center items-end text-right px-5 sm:px-8">
                    {editingBanner.badge_text && (
                      <span className="text-[10px] font-bold uppercase tracking-widest bg-sky-500/25 border border-sky-400/40 text-sky-200 px-2.5 py-0.5 rounded-full mb-1.5">
                        {editingBanner.badge_text}
                      </span>
                    )}
                    <h4 className="text-lg sm:text-2xl font-black text-white head-oswald drop-shadow">
                      {editingBanner.title || 'Banner Headline'}
                    </h4>
                    <p className="text-xs sm:text-sm text-sky-300 font-semibold max-w-sm mt-0.5 line-clamp-2 drop-shadow">
                      {editingBanner.subtitle || 'Short supporting message shown over your banner image.'}
                    </p>
                    {editingBanner.button_text && (
                      <span className="mt-2.5 inline-block bg-sky-500 text-white px-4 py-1 rounded-full text-[11px] font-bold shadow">
                        {editingBanner.button_text}
                      </span>
                    )}
                  </div>

                  {isUploading && (
                    <div className="absolute inset-0 bg-black/70 backdrop-blur-sm flex flex-col items-center justify-center space-y-2 z-20">
                      <div className="w-8 h-8 border-3 border-sky-400/30 border-t-sky-400 rounded-full animate-spin"></div>
                      <span className="text-xs font-semibold text-sky-300">Uploading to Supabase Storage...</span>
                    </div>
                  )}
                </div>

                {/* Image Source Selector */}
                <div className="bg-slate-950/70 border border-slate-800 p-4 rounded-2xl space-y-3">
                  <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-2.5">
                    {[
                      { id: 'upload', label: 'Upload Image' },
                      { id: 'preset', label: 'Built-in Presets' },
                      { id: 'url', label: 'Direct URL' }
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setImageTab(tab.id)}
                        className={`text-xs font-bold px-3.5 py-1.5 rounded-lg transition-colors ${
                          imageTab === tab.id
                            ? 'bg-sky-500 text-white'
                            : 'text-slate-400 hover:text-white bg-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {imageTab === 'upload' && (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragActive(true);
                      }}
                      onDragLeave={() => setIsDragActive(false)}
                      onDrop={handleDropFile}
                    >
                      <label
                        className={`flex flex-col items-center justify-center w-full py-6 px-4 border-2 border-dashed rounded-xl cursor-pointer transition ${
                          isDragActive
                            ? 'border-sky-400 bg-sky-500/10 text-sky-300'
                            : 'border-slate-700 bg-slate-900/60 hover:bg-slate-800/80 text-sky-400'
                        }`}
                      >
                        <HiOutlineUpload className="w-6 h-6 mb-1.5" />
                        <span className="text-xs font-bold">
                          {isUploading
                            ? 'Uploading banner image...'
                            : 'Click to upload or drag & drop image here'}
                        </span>
                        <span className="text-[11px] text-slate-500 mt-1">
                          JPG, PNG, WebP • Max 8MB • Saved to {STORAGE_BUCKET}/banners
                        </span>
                        <input
                          type="file"
                          onChange={handleFileInput}
                          className="hidden"
                          accept="image/*"
                          disabled={isUploading}
                        />
                      </label>
                    </div>
                  )}

                  {imageTab === 'preset' && (
                    <div className="space-y-2.5">
                      <select
                        value={editingBanner.image_url || ''}
                        onChange={(e) =>
                          setEditingBanner({ ...editingBanner, image_url: e.target.value })
                        }
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
                      >
                        <option value="">Choose a built-in website banner...</option>
                        {AVAILABLE_DEFAULT_BANNER_IMAGES.map((img) => (
                          <option key={img.path} value={img.path}>
                            {img.label} ({img.path})
                          </option>
                        ))}
                      </select>
                      <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-28 overflow-y-auto custom-scrollbar pr-1">
                        {AVAILABLE_DEFAULT_BANNER_IMAGES.map((img) => (
                          <button
                            key={img.path}
                            type="button"
                            onClick={() =>
                              setEditingBanner({ ...editingBanner, image_url: img.path })
                            }
                            title={img.label}
                            className={`aspect-video rounded-lg overflow-hidden border-2 transition ${
                              editingBanner.image_url === img.path
                                ? 'border-sky-400 scale-95'
                                : 'border-transparent hover:border-slate-500'
                            }`}
                          >
                            <img src={img.path} alt={img.label} className="w-full h-full object-cover" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {imageTab === 'url' && (
                    <div className="space-y-1">
                      <input
                        type="text"
                        value={editingBanner.image_url || ''}
                        onChange={(e) =>
                          setEditingBanner({ ...editingBanner, image_url: e.target.value })
                        }
                        placeholder="https://example.com/banner.jpg or /Home1.jpeg"
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2 text-xs text-white focus:outline-none focus:border-sky-500"
                      />
                    </div>
                  )}
                </div>

                {/* Text Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-xs font-bold text-slate-400 uppercase ml-1">
                      Banner Headline / Title <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={editingBanner.title}
                      onChange={(e) =>
                        setEditingBanner({ ...editingBanner, title: e.target.value })
                      }
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-sky-500 text-sm"
                      placeholder="e.g. Empowering Communities Across Sri Lanka"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-xs font-bold text-slate-400 uppercase ml-1">
                      Subtitle / Short Message (Optional)
                    </label>
                    <textarea
                      rows={2}
                      value={editingBanner.subtitle || ''}
                      onChange={(e) =>
                        setEditingBanner({ ...editingBanner, subtitle: e.target.value })
                      }
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-sky-500 text-sm resize-none"
                      placeholder="e.g. Building a future where every child and youth voice is heard."
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-xs font-bold text-slate-400 uppercase ml-1 flex items-center justify-between">
                      <span>Badge / Tag Label (Optional)</span>
                      <span className="text-[10px] text-sky-400 font-normal">Small pill above headline</span>
                    </label>
                    <input
                      type="text"
                      value={editingBanner.badge_text || ''}
                      onChange={(e) =>
                        setEditingBanner({ ...editingBanner, badge_text: e.target.value })
                      }
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-sky-500 text-sm"
                      placeholder="e.g. Urgent Appeal, Featured Campaign, 2026 Event"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-400 uppercase ml-1">
                      Button Text (Optional)
                    </label>
                    <input
                      type="text"
                      value={editingBanner.button_text || ''}
                      onChange={(e) =>
                        setEditingBanner({ ...editingBanner, button_text: e.target.value })
                      }
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-sky-500 text-sm"
                      placeholder="e.g. Donate Now (leave blank to hide)"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-400 uppercase ml-1">
                      Button Link (Optional)
                    </label>
                    <input
                      type="text"
                      value={editingBanner.button_link || ''}
                      onChange={(e) =>
                        setEditingBanner({ ...editingBanner, button_link: e.target.value })
                      }
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-sky-500 text-sm"
                      placeholder="e.g. /donate, /program, https://..."
                    />
                  </div>
                </div>

                {/* Status Switch */}
                <div className="flex items-center justify-between bg-slate-950/60 border border-slate-800 px-4 py-3 rounded-2xl">
                  <div>
                    <p className="text-sm font-bold text-white">Banner Status</p>
                    <p className="text-xs text-slate-400">
                      {editingBanner.is_active
                        ? 'Active — this banner will appear on the public homepage slider.'
                        : 'Inactive — saved safely as a draft, hidden from visitors.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingBanner({ ...editingBanner, is_active: !editingBanner.is_active })
                    }
                    className={`w-14 h-7 rounded-full relative transition-colors flex-shrink-0 ${
                      editingBanner.is_active ? 'bg-emerald-500' : 'bg-slate-700'
                    }`}
                  >
                    <div
                      className={`absolute top-1 w-5 h-5 bg-white rounded-full shadow transition-all ${
                        editingBanner.is_active ? 'left-8' : 'left-1'
                      }`}
                    ></div>
                  </button>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="p-5 bg-slate-800/50 border-t border-slate-800 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={closeBannerModal}
                  className="px-5 py-2.5 text-slate-400 hover:text-white font-bold text-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={actionLoading || isUploading}
                  onClick={saveBanner}
                  className="px-6 py-2.5 bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white rounded-xl font-bold text-sm shadow-lg shadow-sky-500/25 disabled:opacity-50 flex items-center space-x-2"
                >
                  {actionLoading ? (
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                  ) : (
                    <HiOutlineSave className="w-4 h-4" />
                  )}
                  <span>{editingBanner.id ? 'Update Banner' : 'Publish Banner'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ==================== DELETE CONFIRMATION MODAL ==================== */}
      <AnimatePresence>
        {deleteConfirm && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-slate-900 border border-slate-800 w-full max-w-md rounded-3xl overflow-hidden shadow-2xl p-6 text-center"
            >
              <div className="w-full h-32 rounded-2xl overflow-hidden mb-4 border border-slate-800 bg-slate-950">
                <img
                  src={deleteConfirm.image_url || '/Home1.jpeg'}
                  alt={deleteConfirm.title}
                  className="w-full h-full object-cover opacity-80"
                  onError={(e) => {
                    e.currentTarget.src = '/Home1.jpeg';
                  }}
                />
              </div>
              <h3 className="text-xl font-bold text-white head-oswald mb-2">Delete Banner?</h3>
              <p className="text-slate-400 text-sm leading-relaxed mb-6">
                Are you sure you want to permanently delete{' '}
                <span className="text-white font-semibold">&quot;{deleteConfirm.title}&quot;</span>?
                <span className="block text-sky-400 text-xs mt-2">
                  Both the database record and any uploaded image file in Supabase storage will be removed.
                </span>
              </p>
              <div className="flex justify-center space-x-3">
                <button
                  type="button"
                  onClick={() => setDeleteConfirm(null)}
                  className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => executeDeleteBanner(deleteConfirm)}
                  className="px-6 py-2.5 bg-red-500 hover:bg-red-600 text-white rounded-xl font-bold text-sm shadow-lg shadow-red-500/25 flex items-center space-x-2"
                >
                  {actionLoading && (
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                  )}
                  <span>Yes, Delete</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ==================== SEED DEFAULTS MODAL ==================== */}
      <AnimatePresence>
        {seedConfirm && (
          <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-slate-900 border border-slate-800 w-full max-w-lg rounded-3xl overflow-hidden shadow-2xl p-6 text-center"
            >
              <div className="w-14 h-14 bg-sky-500/10 text-sky-400 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-sky-500/20">
                <HiOutlineSparkles className="w-7 h-7" />
              </div>
              <h3 className="text-xl font-bold text-white head-oswald mb-2">
                Import Default Homepage Banners
              </h3>
              <p className="text-slate-400 text-sm leading-relaxed mb-6">
                This will add <span className="text-white font-semibold">{DEFAULT_BANNERS_DATA.length} starter banners</span> using the existing images in your website (<code className="text-sky-300 font-mono text-xs">/Home1.jpeg</code>, <code className="text-sky-300 font-mono text-xs">/Home2.jpg</code>, etc.). You can edit, hide, reorder, or replace them anytime.
              </p>
              <div className="flex justify-center space-x-3">
                <button
                  type="button"
                  onClick={() => setSeedConfirm(false)}
                  className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={handleSeedDefaults}
                  className="px-6 py-2.5 bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white rounded-xl font-bold text-sm shadow-lg shadow-sky-500/25 flex items-center space-x-2"
                >
                  {actionLoading ? (
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                  ) : (
                    <HiOutlineSparkles className="w-4 h-4" />
                  )}
                  <span>Import Banners Now</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ==================== SQL SETUP MODAL ==================== */}
      <AnimatePresence>
        {showSqlModal && (
          <div className="fixed inset-0 z-[140] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-slate-900 border border-slate-800 w-full max-w-2xl rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]"
            >
              <div className="p-6 border-b border-slate-800 flex justify-between items-center bg-slate-800/50">
                <div className="flex items-center space-x-2.5">
                  <span className="p-2 bg-purple-500/10 text-purple-400 rounded-xl">
                    <HiOutlineKey className="w-5 h-5" />
                  </span>
                  <div>
                    <h3 className="text-xl font-bold text-white head-oswald">
                      Supabase Banners Table &amp; Storage Setup
                    </h3>
                    <p className="text-slate-400 text-xs">
                      Creates the banners table and enables upload/update/delete permissions
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowSqlModal(false)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
                >
                  <HiOutlineX className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1 text-sm text-slate-300">
                <ol className="list-decimal list-inside space-y-2 text-xs text-slate-300">
                  <li>
                    Open your{' '}
                    <a
                      href="https://supabase.com/dashboard"
                      target="_blank"
                      rel="noreferrer"
                      className="text-sky-400 underline font-semibold inline-flex items-center gap-0.5"
                    >
                      Supabase Dashboard <HiOutlineExternalLink className="w-3 h-3" />
                    </a>{' '}
                    &rarr; go to <strong>SQL Editor</strong>.
                  </li>
                  <li>
                    Click <strong>New Query</strong>, paste the SQL script below, and click <strong>Run</strong>.
                  </li>
                  <li>
                    Return here and click <strong>Verify &amp; Reload</strong>.
                  </li>
                </ol>

                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                      SQL Script
                    </span>
                    <button
                      type="button"
                      onClick={copySqlToClipboard}
                      className="px-3 py-1 bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border border-purple-500/30 rounded-lg text-xs font-bold flex items-center space-x-1 transition"
                    >
                      {copiedSql ? (
                        <>
                          <HiOutlineCheck className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400">Copied!</span>
                        </>
                      ) : (
                        <>
                          <HiOutlineClipboardCopy className="w-3.5 h-3.5" />
                          <span>Copy SQL</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="bg-slate-950 p-4 rounded-xl border border-slate-800 text-xs text-slate-300 font-mono overflow-x-auto max-h-60 custom-scrollbar">
                    {SQL_BANNERS_SETUP}
                  </pre>
                </div>
              </div>

              <div className="p-5 bg-slate-800/50 border-t border-slate-800 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setShowSqlModal(false)}
                  className="px-5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-xs"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setShowSqlModal(false);
                    await fetchBanners();
                  }}
                  className="px-5 py-2 bg-sky-500 hover:bg-sky-400 text-white rounded-xl font-bold text-xs flex items-center space-x-1.5"
                >
                  <HiOutlineRefresh className="w-4 h-4" />
                  <span>Verify &amp; Reload</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default BannersPage;
