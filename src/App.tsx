import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Archive,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Edit3,
  Eye,
  FileInput,
  FileOutput,
  FilePlus2,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {ArsiparisRetentionView} from './components/ArsiparisRetentionView';
import {BuatSuratView} from './components/BuatSuratView';
import {ConfirmDeleteModal} from './components/ConfirmDeleteModal';
import {DispositionModal} from './components/DispositionModal';
import {FilePreviewModal} from './components/FilePreviewModal';
import {LetterFormModal} from './components/LetterFormModal';
import {LoginScreen} from './components/LoginScreen';
import {PasswordManagerModal} from './components/PasswordManagerModal';
import {SheetsTopBar} from './components/SheetsTopBar';
import {
  auth,
  onAuthStateChanged,
} from './firebase';
import {
  deleteLetterFromFirestore,
  seedCloudIfEmpty,
  seedStandaloneCloudIfEmpty,
  subscribeLettersFromFirestore,
} from './services/firestoreSync';
import {
  buildStandaloneSeedLetters,
  generatePdfBufferForLetter,
} from './services/localPdf';
import {
  clearVerifiedRoleSession,
  deleteSessionAttachment,
  fetchApiJsonSafe,
  getVerifiedRoleSession,
  hasLocal250DatasetFlag,
  isStandaloneToken,
  loadLocalFallbackLetters,
  markLocal250DatasetFlag,
  saveLocalFallbackLetters,
  setSessionAttachment,
} from './services/standaloneAuth';
import type {
  AuthUser,
  LetterKind,
  LetterRecord,
  ProcessStatus,
} from './types';

type NavView =
  | 'buat'
  | 'masuk'
  | 'keluar'
  | 'disposisi'
  | 'arsiparis'
  | 'ringkasan';

const VIEW_LABELS: Record<NavView, string> = {
  buat: 'Buat Surat',
  masuk: 'Surat Masuk',
  keluar: 'Surat Keluar',
  disposisi: 'Disposisi & Tindak Lanjut',
  arsiparis: 'Retensi & Penyusutan Arsip',
  ringkasan: 'Ringkasan Operasional',
};

const PROCESS_STATUS_STYLE: Record<ProcessStatus, string> = {
  'Menunggu Disposisi': 'text-amber-700 font-semibold',
  'Sedang Diproses': 'text-blue-700 font-semibold',
  Selesai: 'text-emerald-700 font-semibold',
  Diarsipkan: 'text-slate-600 font-medium',
};

const KLASIFIKASI_FILTER_OPTIONS = [
  {value: 'Semua', label: 'Semua Klasifikasi'},
  {value: 'UM.01', label: 'UM.01 — Tata Usaha & Umum'},
  {value: 'HM.01', label: 'HM.01 — Kehumasan'},
  {value: 'KU.02', label: 'KU.02 — Keuangan'},
  {value: 'KP.03', label: 'KP.03 — Kepegawaian'},
  {value: 'OT.01', label: 'OT.01 — Kearsipan'},
  {value: 'HK.01', label: 'HK.01 — Hukum & Peraturan'},
] as const;

type SortMode = 'terbaru' | 'tanggal_desc' | 'tanggal_asc' | 'nomor';

export default function App() {
  const [token, setToken] = useState<string>('');
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [activeView, setActiveView] = useState<NavView>('ringkasan');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [letters, setLetters] = useState<LetterRecord[]>([]);
  const [syncVersion, setSyncVersion] = useState<number>(0);
  const [loadingLetters, setLoadingLetters] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [processFilter, setProcessFilter] = useState<'Semua' | ProcessStatus>(
    'Semua',
  );
  const [klasifikasiFilter, setKlasifikasiFilter] = useState<string>('Semua');
  const [sortBy, setSortBy] = useState<SortMode>('terbaru');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const PAGE_SIZE = 15;

  // Modals
  const [previewLetter, setPreviewLetter] = useState<LetterRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formKind, setFormKind] = useState<LetterKind>('masuk');
  const [editingLetter, setEditingLetter] = useState<LetterRecord | null>(null);
  const [dispositionLetter, setDispositionLetter] =
    useState<LetterRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LetterRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  const [cloudReady, setCloudReady] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);

  const [toast, setToast] = useState<{type: 'ok' | 'err'; text: string} | null>(
    null,
  );

  const showToast = useCallback((text: string, type: 'ok' | 'err' = 'ok') => {
    setToast({type, text});
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  const loadStandaloneFallbackLetters = useCallback(() => {
    const existing = loadLocalFallbackLetters<LetterRecord>();
    const needs250Upgrade =
      !hasLocal250DatasetFlag() &&
      existing.length < 50 &&
      !existing.some((item) => item.id.startsWith('ltr-db-'));

    if (existing.length > 0 && !needs250Upgrade) {
      setLetters(existing);
      return existing;
    }

    const seeds = buildStandaloneSeedLetters();
    const existingIds = new Set(existing.map((item) => item.id));
    const merged = [
      ...existing,
      ...seeds.filter((item) => !existingIds.has(item.id)),
    ].sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );

    for (const s of seeds.slice(0, 8)) {
      setSessionAttachment(
        s.id,
        generatePdfBufferForLetter(s),
        'application/pdf',
      );
    }
    saveLocalFallbackLetters(merged);
    markLocal250DatasetFlag();
    setLetters(merged);
    return merged;
  }, []);

  const upsertLetterInState = useCallback((updated: LetterRecord) => {
    setLetters((prev) => {
      const exists = prev.some((item) => item.id === updated.id);
      const next = exists
        ? prev.map((item) => (item.id === updated.id ? updated : item))
        : [updated, ...prev];
      saveLocalFallbackLetters(next);
      return next;
    });
  }, []);

  const fetchLetters = useCallback(
    async (authToken: string, silent = false) => {
      if (isStandaloneToken(authToken)) {
        if (!cloudReady) {
          return loadStandaloneFallbackLetters();
        }
        return [];
      }
      if (!silent) setLoadingLetters(true);
      try {
        const apiRes = await fetchApiJsonSafe('/api/letters', {
          headers: {Authorization: `Bearer ${authToken}`},
        });
        if (!apiRes.available) {
          if (!cloudReady) {
            return loadStandaloneFallbackLetters();
          }
          return [];
        }
        if (apiRes.status === 401) {
          setToken('');
          setCurrentUser(null);
          return [];
        }
        if (Array.isArray(apiRes.data.letters)) {
          const serverList = apiRes.data.letters as LetterRecord[];
          if (!cloudReady) {
            setLetters(serverList);
          }
          if (typeof apiRes.data.version === 'number') {
            setSyncVersion(apiRes.data.version);
          }
          return serverList;
        }
      } catch {
        if (!silent && !cloudReady) {
          showToast('Gagal memuat daftar surat dari server.', 'err');
        }
      } finally {
        if (!silent) setLoadingLetters(false);
      }
      return [];
    },
    [showToast, cloudReady, loadStandaloneFallbackLetters],
  );

  const initCloudSync = useCallback(
    async (authToken: string) => {
      if (auth.currentUser) {
        if (isStandaloneToken(authToken)) {
          await seedStandaloneCloudIfEmpty(buildStandaloneSeedLetters());
        } else {
          const serverLetters = await fetchLetters(authToken, true);
          if (serverLetters.length > 0) {
            await seedCloudIfEmpty(serverLetters, authToken);
          }
        }
        setCloudReady(true);
      } else {
        setCloudReady(false);
        if (isStandaloneToken(authToken)) {
          loadStandaloneFallbackLetters();
        }
      }
    },
    [fetchLetters, loadStandaloneFallbackLetters],
  );

  const handleLoginSuccess = useCallback(
    (newToken: string, user: AuthUser) => {
      setToken(newToken);
      setCurrentUser(user);
      if (user.role === 'arsiparis') {
        setActiveView('arsiparis');
      } else if (user.role === 'pimpinan' || user.role === 'pengolah') {
        setActiveView('disposisi');
      } else {
        setActiveView('masuk');
      }
      fetchLetters(newToken);
      initCloudSync(newToken);
    },
    [fetchLetters, initCloudSync],
  );

  // Automatic session restoration when user is signed in with Google AND previously verified role password
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser && !fbUser.isAnonymous && fbUser.emailVerified) {
        const verifiedProfile = getVerifiedRoleSession(
          fbUser.displayName || fbUser.email || undefined,
        );
        if (verifiedProfile) {
          setToken((prev) => {
            if (prev) return prev;
            const nextToken = `google-${fbUser.uid}`;
            setCurrentUser(verifiedProfile);
            if (verifiedProfile.role === 'arsiparis') {
              setActiveView('arsiparis');
            } else if (
              verifiedProfile.role === 'pimpinan' ||
              verifiedProfile.role === 'pengolah'
            ) {
              setActiveView('disposisi');
            } else {
              setActiveView('masuk');
            }
            initCloudSync(nextToken);
            return nextToken;
          });
        }
      }
      setAuthChecking(false);
    });
    return () => unsubscribe();
  }, [initCloudSync]);

  // Real-time Firestore listener when cloudReady is true
  useEffect(() => {
    if (!token || !cloudReady) return;
    const unsubscribe = subscribeLettersFromFirestore(
      (cloudLetters) => {
        setLetters(cloudLetters);
        saveLocalFallbackLetters(cloudLetters);
        setLoadingLetters(false);
      },
      () => {
        // Keep local/server fallback active on listener error
      },
    );
    return () => unsubscribe();
  }, [token, cloudReady]);

  useEffect(() => {
    if (!token || cloudReady || isStandaloneToken(token)) return;
    const interval = window.setInterval(async () => {
      try {
        const apiRes = await fetchApiJsonSafe('/api/sync-version', {
          headers: {Authorization: `Bearer ${token}`},
        });
        if (!apiRes.available) return;
        if (apiRes.status === 401) {
          setToken('');
          setCurrentUser(null);
          return;
        }
        if (
          typeof apiRes.data.version === 'number' &&
          apiRes.data.version !== syncVersion
        ) {
          fetchLetters(token, true);
        }
      } catch {
        // Silent retry
      }
    }, 3000);

    return () => window.clearInterval(interval);
  }, [token, cloudReady, syncVersion, fetchLetters]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !token || !currentUser) return;
    setDeleting(true);
    try {
      if (!isStandaloneToken(token)) {
        const apiRes = await fetchApiJsonSafe(
          `/api/letters/${encodeURIComponent(deleteTarget.id)}`,
          {
            method: 'DELETE',
            headers: {Authorization: `Bearer ${token}`},
          },
        );
        if (apiRes.available && !apiRes.ok) {
          showToast(
            String(apiRes.data.error || 'Gagal menghapus surat.'),
            'err',
          );
          setDeleting(false);
          return;
        }
      } else {
        const allowed =
          currentUser.role === 'sekretaris' ||
          currentUser.role === 'arsiparis' ||
          deleteTarget.createdBy === currentUser.username;
        if (!allowed) {
          showToast(
            'Penghapusan permanen hanya dapat dilakukan oleh Sekretaris, Arsiparis, atau pengunggah surat.',
            'err',
          );
          setDeleting(false);
          return;
        }
      }

      if (cloudReady) {
        await deleteLetterFromFirestore(deleteTarget.id).catch(() => {});
      }
      deleteSessionAttachment(deleteTarget.id);
      setLetters((prev) => {
        const next = prev.filter((item) => item.id !== deleteTarget.id);
        saveLocalFallbackLetters(next);
        return next;
      });
      if (previewLetter?.id === deleteTarget.id) {
        setPreviewLetter(null);
      }
      showToast(`Surat ${deleteTarget.nomorSurat} berhasil dihapus permanen.`);
      setDeleteTarget(null);
      if (!isStandaloneToken(token)) {
        fetchLetters(token, true);
      }
    } catch {
      showToast('Terjadi kesalahan saat menghapus surat.', 'err');
    } finally {
      setDeleting(false);
    }
  };

  const handleLogout = () => {
    clearVerifiedRoleSession();
    setToken('');
    setCurrentUser(null);
    setLetters([]);
    setPreviewLetter(null);
    setCloudReady(false);
  };

  const filteredLetters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = letters.filter((item) => {
      if (activeView === 'masuk' && item.jenis !== 'masuk') return false;
      if (activeView === 'keluar' && item.jenis !== 'keluar') return false;
      if (
        processFilter !== 'Semua' &&
        (activeView === 'masuk' ||
          activeView === 'keluar' ||
          activeView === 'disposisi') &&
        item.statusProses !== processFilter
      ) {
        return false;
      }
      if (
        klasifikasiFilter !== 'Semua' &&
        !item.klasifikasi.startsWith(klasifikasiFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.nomorSurat.toLowerCase().includes(q) ||
        item.perihal.toLowerCase().includes(q) ||
        item.asalTujuan.toLowerCase().includes(q) ||
        item.klasifikasi.toLowerCase().includes(q) ||
        (item.tujuanDisposisi || '').toLowerCase().includes(q)
      );
    });

    if (sortBy === 'tanggal_desc') {
      return [...matched].sort((a, b) =>
        b.tanggalSurat.localeCompare(a.tanggalSurat),
      );
    }
    if (sortBy === 'tanggal_asc') {
      return [...matched].sort((a, b) =>
        a.tanggalSurat.localeCompare(b.tanggalSurat),
      );
    }
    if (sortBy === 'nomor') {
      return [...matched].sort((a, b) =>
        a.nomorSurat.localeCompare(b.nomorSurat),
      );
    }
    return matched;
  }, [
    letters,
    activeView,
    processFilter,
    klasifikasiFilter,
    sortBy,
    searchQuery,
  ]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeView, processFilter, klasifikasiFilter, sortBy, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredLetters.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedLetters = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredLetters.slice(start, start + PAGE_SIZE);
  }, [filteredLetters, safePage]);

  const metrics = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const totalMasuk = letters.filter((l) => l.jenis === 'masuk').length;
    const totalKeluar = letters.filter((l) => l.jenis === 'keluar').length;
    const menungguDisposisi = letters.filter(
      (l) => l.statusProses === 'Menunggu Disposisi',
    ).length;
    const siapDimusnahkan = letters.filter(
      (l) =>
        l.statusArsip === 'Siap Dimusnahkan' ||
        (l.statusArsip !== 'Dimusnahkan' &&
          l.nasibAkhir === 'Musnah' &&
          l.tahunMusnah <= currentYear),
    ).length;

    return {totalMasuk, totalKeluar, menungguDisposisi, siapDimusnahkan};
  }, [letters]);

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-sm font-medium text-slate-500">
          Menghubungkan ke workspace ArsipHub...
        </p>
      </div>
    );
  }

  if (!token || !currentUser) {
    return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
  }

  const navItems: Array<{
    id: NavView;
    label: string;
    icon: React.ReactNode;
    badgeCount?: number;
  }> = [
    {
      id: 'buat',
      label: 'Buat Surat',
      icon: <FilePlus2 className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'masuk',
      label: 'Surat Masuk',
      icon: <FileInput className="w-4 h-4 shrink-0" />,
      badgeCount: metrics.totalMasuk,
    },
    {
      id: 'keluar',
      label: 'Surat Keluar',
      icon: <FileOutput className="w-4 h-4 shrink-0" />,
      badgeCount: metrics.totalKeluar,
    },
    {
      id: 'disposisi',
      label: 'Disposisi & Proses',
      icon: <ClipboardCheck className="w-4 h-4 shrink-0" />,
      badgeCount: metrics.menungguDisposisi,
    },
    {
      id: 'arsiparis',
      label: 'Menu Arsiparis & Retensi',
      icon: <Archive className="w-4 h-4 shrink-0" />,
      badgeCount: metrics.siapDimusnahkan,
    },
    {
      id: 'ringkasan',
      label: 'Ringkasan Operasional',
      icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
    },
  ];

  const canDeleteRecord = (item: LetterRecord) =>
    currentUser.role === 'sekretaris' ||
    currentUser.role === 'arsiparis' ||
    item.createdBy === currentUser.username;

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    processFilter !== 'Semua' ||
    klasifikasiFilter !== 'Semua' ||
    sortBy !== 'terbaru';

  const resetTableFilters = () => {
    setSearchQuery('');
    setProcessFilter('Semua');
    setKlasifikasiFilter('Semua');
    setSortBy('terbaru');
  };

  const renderProcessBadge = (status: ProcessStatus) => {
    const icon =
      status === 'Menunggu Disposisi' ? (
        <Clock className="w-3.5 h-3.5 shrink-0" />
      ) : status === 'Sedang Diproses' ? (
        <Loader2 className="w-3.5 h-3.5 shrink-0" />
      ) : status === 'Selesai' ? (
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      ) : (
        <Archive className="w-3.5 h-3.5 shrink-0" />
      );
    return (
      <div className={`inline-flex items-center gap-1.5 ${PROCESS_STATUS_STYLE[status]}`}>
        {icon}
        <span>{status}</span>
      </div>
    );
  };

  const renderLetterTable = (rows: LetterRecord[], totalCount: number) => (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-slate-700 font-semibold">
          <span>{VIEW_LABELS[activeView]}</span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="font-mono tabular-nums font-normal text-slate-500">
            {totalCount} dokumen
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter kode klasifikasi"
            value={klasifikasiFilter}
            onChange={(e) => setKlasifikasiFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          >
            {KLASIFIKASI_FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Urutkan surat"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortMode)}
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          >
            <option value="terbaru">Urutan: Pembaruan Terbaru</option>
            <option value="tanggal_desc">Urutan: Tanggal Surat Terbaru</option>
            <option value="tanggal_asc">Urutan: Tanggal Surat Terlama</option>
            <option value="nomor">Urutan: Nomor Surat (A–Z)</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetTableFilters}
              className="px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:text-blue-900 underline whitespace-nowrap"
            >
              Reset Filter
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <th className="py-3 px-4 whitespace-nowrap">Nomor & Perihal</th>
              <th className="py-3 px-4 whitespace-nowrap">Asal / Tujuan & Klasifikasi</th>
              <th className="py-3 px-4 whitespace-nowrap">Tanggal</th>
              <th className="py-3 px-4 whitespace-nowrap">Unit & Status</th>
              <th className="py-3 px-4 whitespace-nowrap">Retensi</th>
              <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-xs">
            {loadingLetters ? (
              Array.from({length: 5}).map((_, i) => (
                <tr key={`skel-${i}`}>
                  <td colSpan={6} className="py-4 px-4">
                    <div className="h-4 bg-slate-100 rounded w-3/4 animate-pulse" />
                  </td>
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-14 px-5 text-center space-y-3">
                  <p className="text-sm font-medium text-slate-700">
                    Belum ada surat yang sesuai dengan filter atau pencarian.
                  </p>
                  <div className="flex items-center justify-center gap-2.5">
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={resetTableFilters}
                        className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                      >
                        Reset Filter
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingLetter(null);
                        setFormKind(activeView === 'keluar' ? 'keluar' : 'masuk');
                        setFormOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Unggah Surat Baru</span>
                    </button>
                  </div>
                </td>
              </tr>
            ) : (
              rows.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3.5 px-4 align-top max-w-sm space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-slate-500">
                      <span className="font-mono font-medium text-slate-800">
                        {item.nomorSurat}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.jenis === 'masuk' ? 'Masuk' : 'Keluar'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.sifat}</span>
                      {item.hasFile && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-blue-700 font-medium">PDF</span>
                        </>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2">
                      {item.perihal}
                    </p>
                    {item.disposisi && (
                      <p className="text-slate-500 leading-relaxed line-clamp-1">
                        Disposisi: {item.disposisi}
                      </p>
                    )}
                  </td>

                  <td className="py-3.5 px-4 align-top text-slate-700 max-w-[240px] space-y-1">
                    <p className="font-medium text-slate-800 leading-snug">
                      {item.asalTujuan}
                    </p>
                    <p className="text-slate-500 leading-snug">
                      {item.klasifikasi}
                    </p>
                  </td>

                  <td className="py-3.5 px-4 align-top whitespace-nowrap space-y-0.5">
                    <div className="font-mono tabular-nums text-slate-800 font-medium">
                      {item.tanggalSurat}
                    </div>
                    <div className="font-mono tabular-nums text-[11px] text-slate-500">
                      Simpan: {item.tanggalDiterima}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 align-top whitespace-nowrap space-y-1">
                    {renderProcessBadge(item.statusProses)}
                    <p className="text-slate-500">
                      Unit: {item.tujuanDisposisi || 'Sekretariat'}
                    </p>
                  </td>

                  <td className="py-3.5 px-4 align-top whitespace-nowrap font-mono tabular-nums text-slate-700 space-y-0.5">
                    <div>
                      {item.tahunMulai}–{item.tahunMusnah} ({item.masaRetensiTahun} thn)
                    </div>
                    <div className="text-[11px] font-sans text-slate-500">
                      {item.statusArsip} · {item.nasibAkhir}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 align-top whitespace-nowrap text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewLetter(item)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Lihat Surat</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDispositionLetter(item)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                      >
                        Disposisi
                      </button>

                      {(currentUser.role === 'sekretaris' ||
                        currentUser.role === 'arsiparis') && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingLetter(item);
                            setFormKind(item.jenis);
                            setFormOpen(true);
                          }}
                          className="p-1.5 text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                          aria-label={`Edit ${item.nomorSurat}`}
                          title="Edit / Ganti File"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {canDeleteRecord(item) && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          className="p-1.5 text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100"
                          aria-label={`Hapus ${item.nomorSurat}`}
                          title="Hapus Surat"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalCount > 0 && (
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/60 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <span className="font-mono tabular-nums">
            Menampilkan {(safePage - 1) * PAGE_SIZE + 1}–
            {Math.min(safePage * PAGE_SIZE, totalCount)} dari {totalCount} surat
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Sebelumnya</span>
            </button>
            <span className="font-mono tabular-nums px-2 text-slate-700">
              Hal {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() =>
                setCurrentPage((p) => Math.min(totalPages, p + 1))
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
            >
              <span>Berikutnya</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar (272px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-68 bg-slate-950 text-slate-100 flex flex-col justify-between border-r border-slate-800 transition-transform duration-200 lg:static lg:translate-x-0 shrink-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="flex items-center justify-between px-6 py-5 border-b border-slate-800">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shrink-0 shadow-sm">
                <Archive className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-base font-bold tracking-tight text-white block leading-none">
                  ArsipHub
                </span>
                <span className="text-[11px] text-slate-400 mt-1 block">
                  Persuratan & Arsip
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="p-1.5 text-slate-400 hover:text-white lg:hidden"
              aria-label="Tutup menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-4 space-y-5">
            <div className="space-y-1">
              <p className="px-3 text-[11px] font-medium text-slate-400 pb-1">
                Pengelolaan Surat
              </p>
              {navItems.slice(0, 5).map((nav) => {
                const active = activeView === nav.id;
                return (
                  <button
                    key={nav.id}
                    type="button"
                    onClick={() => {
                      setActiveView(nav.id);
                      setProcessFilter('Semua');
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                      active
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3 truncate">
                      {nav.icon}
                      <span className="truncate">{nav.label}</span>
                    </span>
                    {typeof nav.badgeCount === 'number' && (
                      <span
                        className={`font-mono tabular-nums text-xs shrink-0 ${
                          active ? 'text-blue-100' : 'text-slate-400'
                        }`}
                      >
                        {nav.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-800 space-y-1">
              <p className="px-3 text-[11px] font-medium text-slate-400 pb-1">
                Ikhtisar
              </p>
              {navItems.slice(5).map((nav) => {
                const active = activeView === nav.id;
                return (
                  <button
                    key={nav.id}
                    type="button"
                    onClick={() => {
                      setActiveView(nav.id);
                      setProcessFilter('Semua');
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                      active
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3 truncate">
                      {nav.icon}
                      <span className="truncate">{nav.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Account Footer */}
        <div className="p-5 border-t border-slate-800 space-y-4">
          <div className="text-xs space-y-1">
            <p className="font-semibold text-white truncate">
              {currentUser.displayName}
            </p>
            <p className="text-slate-400 truncate">
              <span className="font-mono text-slate-300">
                {currentUser.username}
              </span>{' '}
              · {currentUser.roleLabel}
            </p>
            <p className="text-[11px] text-slate-500 truncate">
              {currentUser.unit}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPasswordModalOpen(true)}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Ubah Sandi</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-red-900/70 rounded-lg transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-6 sm:px-10 py-4 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="p-2 -ml-2 text-slate-600 hover:text-slate-900 lg:hidden"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>ArsipHub</span>
                <span aria-hidden="true">/</span>
                <span className="truncate">{currentUser.roleLabel}</span>
              </div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 truncate">
                {VIEW_LABELS[activeView]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => fetchLetters(token)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              aria-label="Segarkan data lintas perangkat"
              title="Sinkronkan data terbaru"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Segarkan</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingLetter(null);
                setFormKind(activeView === 'keluar' ? 'keluar' : 'masuk');
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>
                {activeView === 'keluar'
                  ? 'Catat Surat Keluar'
                  : 'Unggah Surat Masuk'}
              </span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 px-6 py-6 sm:px-10 sm:py-7 max-w-[1440px] w-full mx-auto space-y-6">
          <SheetsTopBar
            letters={letters}
            onNotify={showToast}
          />

          {toast && (
            <div
              role="status"
              className={`px-5 py-3.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-4 ${
                toast.type === 'err'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-current opacity-70 hover:opacity-100"
                aria-label="Tutup notifikasi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Buat Surat View */}
          {activeView === 'buat' && (
            <BuatSuratView
              token={token}
              currentUser={currentUser}
              onCreated={(created, msg) => {
                upsertLetterInState(created);
                showToast(msg);
                fetchLetters(token, true);
                setActiveView(created.jenis === 'masuk' ? 'masuk' : 'keluar');
              }}
            />
          )}

          {/* Ringkasan Operasional View (KPI ditaruh bawah sendiri) */}
          {activeView === 'ringkasan' && (
            <div className="space-y-6">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <h2 className="text-base font-bold text-slate-900">
                      Pembaruan Surat & Arsip Terbaru
                    </h2>
                    <p className="text-xs text-slate-500">
                      Seluruh registrasi surat masuk, surat keluar, disposisi, dan retensi instansi.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-80">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari nomor surat, perihal, asal/tujuan, klasifikasi..."
                      className="w-full pl-10 pr-4 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>
                </div>

                {renderLetterTable(pagedLetters, filteredLetters.length)}
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  <div className="flex items-center justify-between text-slate-500">
                    <p className="text-xs font-medium">Total Surat Masuk</p>
                    <div className="w-7 h-7 rounded-md bg-slate-50 border border-slate-200 flex items-center justify-center">
                      <FileInput className="w-3.5 h-3.5 text-slate-600" />
                    </div>
                  </div>
                  <p className="text-3xl font-bold font-mono tabular-nums text-slate-900">
                    {metrics.totalMasuk}
                  </p>
                  <p className="text-[11px] text-slate-500">Diterima & teregistrasi</p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  <div className="flex items-center justify-between text-slate-500">
                    <p className="text-xs font-medium">Menunggu Disposisi</p>
                    <div className="w-7 h-7 rounded-md bg-amber-50 border border-amber-200 flex items-center justify-center">
                      <Clock className="w-3.5 h-3.5 text-amber-700" />
                    </div>
                  </div>
                  <p className="text-3xl font-bold font-mono tabular-nums text-amber-700">
                    {metrics.menungguDisposisi}
                  </p>
                  <p className="text-[11px] text-slate-500">Perlu arahan pimpinan</p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  <div className="flex items-center justify-between text-slate-500">
                    <p className="text-xs font-medium">Total Surat Keluar</p>
                    <div className="w-7 h-7 rounded-md bg-blue-50 border border-blue-200 flex items-center justify-center">
                      <FileOutput className="w-3.5 h-3.5 text-blue-700" />
                    </div>
                  </div>
                  <p className="text-3xl font-bold font-mono tabular-nums text-blue-700">
                    {metrics.totalKeluar}
                  </p>
                  <p className="text-[11px] text-slate-500">Diterbitkan & terkirim</p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  <div className="flex items-center justify-between text-slate-500">
                    <p className="text-xs font-medium">Arsip Siap Dimusnahkan</p>
                    <div className="w-7 h-7 rounded-md bg-red-50 border border-red-200 flex items-center justify-center">
                      <Archive className="w-3.5 h-3.5 text-red-700" />
                    </div>
                  </div>
                  <p className="text-3xl font-bold font-mono tabular-nums text-red-700">
                    {metrics.siapDimusnahkan}
                  </p>
                  <p className="text-[11px] text-slate-500">Melewati jadwal retensi</p>
                </div>
              </div>
            </div>
          )}

          {/* Surat Masuk / Surat Keluar / Disposisi Views */}
          {(activeView === 'masuk' ||
            activeView === 'keluar' ||
            activeView === 'disposisi') && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  {(
                    [
                      'Semua',
                      'Menunggu Disposisi',
                      'Sedang Diproses',
                      'Selesai',
                      'Diarsipkan',
                    ] as const
                  ).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setProcessFilter(st)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        processFilter === st
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-80">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nomor surat, perihal, asal/tujuan, klasifikasi..."
                    className="w-full pl-10 pr-4 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              </div>

              {renderLetterTable(pagedLetters, filteredLetters.length)}
            </div>
          )}

          {/* Menu Arsiparis & Retensi View */}
          {activeView === 'arsiparis' && (
            <ArsiparisRetentionView
              letters={letters}
              currentUser={currentUser}
              token={token}
              onPreview={(item) => setPreviewLetter(item)}
              onDeleteRequest={(item) => setDeleteTarget(item)}
              onUpdated={(updated, msg) => {
                upsertLetterInState(updated);
                showToast(msg);
                fetchLetters(token, true);
              }}
            />
          )}
        </main>
      </div>

      <FilePreviewModal
        letter={previewLetter}
        token={token}
        currentUser={currentUser}
        onClose={() => setPreviewLetter(null)}
        onRequestDisposition={(item) => {
          setDispositionLetter(item);
        }}
        onRequestDelete={(item) => {
          setDeleteTarget(item);
        }}
      />

      <LetterFormModal
        open={formOpen}
        initialKind={formKind}
        editingLetter={editingLetter}
        token={token}
        currentUser={currentUser}
        onClose={() => {
          setFormOpen(false);
          setEditingLetter(null);
        }}
        onSaved={(saved, msg) => {
          upsertLetterInState(saved);
          showToast(msg);
          fetchLetters(token, true);
        }}
      />

      <DispositionModal
        letter={dispositionLetter}
        currentUser={currentUser}
        token={token}
        onClose={() => setDispositionLetter(null)}
        onUpdated={(updated, msg) => {
          upsertLetterInState(updated);
          showToast(msg);
          if (previewLetter?.id === updated.id) {
            setPreviewLetter(updated);
          }
          fetchLetters(token, true);
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="Hapus Surat Permanen"
        description={
          deleteTarget
            ? `Surat nomor ${deleteTarget.nomorSurat} (${deleteTarget.perihal}) beserta berkas lampirannya akan dihapus permanen dari server dan tidak lagi muncul di perangkat mana pun.`
            : ''
        }
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />

      <PasswordManagerModal
        open={passwordModalOpen}
        currentUser={currentUser}
        token={token}
        onClose={() => setPasswordModalOpen(false)}
        onSuccess={(msg) => showToast(msg)}
      />
    </div>
  );
}
