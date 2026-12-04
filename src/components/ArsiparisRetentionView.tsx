import React, {useEffect, useMemo, useState} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  FileWarning,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {auth} from '../firebase';
import {updateLetterRetentionOrRepairInFirestore} from '../services/firestoreSync';
import {
  fetchApiJsonSafe,
  isStandaloneToken,
  setSessionAttachment,
} from '../services/standaloneAuth';
import type {
  ArchiveStatus,
  AuthUser,
  FinalDisposition,
  LetterRecord,
} from '../types';

interface ArsiparisRetentionViewProps {
  letters: LetterRecord[];
  currentUser: AuthUser;
  token: string;
  onPreview: (letter: LetterRecord) => void;
  onDeleteRequest: (letter: LetterRecord) => void;
  onUpdated: (letter: LetterRecord, message: string) => void;
}

const ARCHIVE_STATUS_STYLES: Record<ArchiveStatus, string> = {
  Aktif: 'text-emerald-700 font-semibold',
  Inaktif: 'text-slate-700 font-medium',
  'Siap Dimusnahkan': 'text-amber-700 font-semibold',
  Diperbaiki: 'text-blue-700 font-semibold',
  Dimusnahkan: 'text-red-700 font-semibold',
};

export const ArsiparisRetentionView: React.FC<ArsiparisRetentionViewProps> = ({
  letters,
  currentUser,
  token,
  onPreview,
  onDeleteRequest,
  onUpdated,
}) => {
  const [statusFilter, setStatusFilter] = useState<'Semua' | ArchiveStatus>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 15;
  const [editingItem, setEditingItem] = useState<LetterRecord | null>(null);

  const [tahunMulai, setTahunMulai] = useState<number>(2026);
  const [tahunMusnah, setTahunMusnah] = useState<number>(2031);
  const [nasibAkhir, setNasibAkhir] = useState<FinalDisposition>('Musnah');
  const [statusArsip, setStatusArsip] = useState<ArchiveStatus>('Aktif');
  const [nomorSurat, setNomorSurat] = useState('');
  const [perihal, setPerihal] = useState('');
  const [asalTujuan, setAsalTujuan] = useState('');
  const [catatanArsiparis, setCatatanArsiparis] = useState('');
  const [replacementFile, setReplacementFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const currentYear = new Date().getFullYear();

  const stats = useMemo(() => {
    const total = letters.length;
    const siapMusnah = letters.filter(
      (l) =>
        l.statusArsip === 'Siap Dimusnahkan' ||
        (l.statusArsip !== 'Dimusnahkan' &&
          l.nasibAkhir === 'Musnah' &&
          l.tahunMusnah <= currentYear),
    ).length;
    const diperbaiki = letters.filter((l) => l.statusArsip === 'Diperbaiki').length;
    const dimusnahkan = letters.filter((l) => l.statusArsip === 'Dimusnahkan').length;
    const aktifInaktif = letters.filter(
      (l) => l.statusArsip === 'Aktif' || l.statusArsip === 'Inaktif',
    ).length;

    return {total, aktifInaktif, siapMusnah, diperbaiki, dimusnahkan};
  }, [letters, currentYear]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return letters.filter((l) => {
      if (statusFilter !== 'Semua' && l.statusArsip !== statusFilter) return false;
      if (!q) return true;
      return (
        l.nomorSurat.toLowerCase().includes(q) ||
        l.perihal.toLowerCase().includes(q) ||
        l.asalTujuan.toLowerCase().includes(q) ||
        l.klasifikasi.toLowerCase().includes(q)
      );
    });
  }, [letters, statusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paged = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, safePage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, searchQuery]);

  const openRetentionEditor = (item: LetterRecord) => {
    setEditingItem(item);
    setTahunMulai(item.tahunMulai);
    setTahunMusnah(item.tahunMusnah);
    setNasibAkhir(item.nasibAkhir);
    setStatusArsip(item.statusArsip);
    setNomorSurat(item.nomorSurat);
    setPerihal(item.perihal);
    setAsalTujuan(item.asalTujuan);
    setCatatanArsiparis(item.catatanArsiparis || '');
    setReplacementFile(null);
    setFormError('');
  };

  const handleSaveRetention = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setSaving(true);
    setFormError('');

    try {
      let updatedLetter: LetterRecord | null = null;
      const fileBuf = replacementFile
        ? await replacementFile.arrayBuffer()
        : null;

      if (!isStandaloneToken(token)) {
        const formData = new FormData();
        formData.append('tahunMulai', String(tahunMulai));
        formData.append('tahunMusnah', String(tahunMusnah));
        formData.append(
          'masaRetensiTahun',
          String(Math.max(0, tahunMusnah - tahunMulai)),
        );
        formData.append('nasibAkhir', nasibAkhir);
        formData.append('statusArsip', statusArsip);
        formData.append('nomorSurat', nomorSurat);
        formData.append('perihal', perihal);
        formData.append('asalTujuan', asalTujuan);
        formData.append('catatanArsiparis', catatanArsiparis);
        if (replacementFile) {
          formData.append('file', replacementFile);
        }

        const apiRes = await fetchApiJsonSafe(
          `/api/letters/${encodeURIComponent(editingItem.id)}`,
          {
            method: 'PATCH',
            headers: {Authorization: `Bearer ${token}`},
            body: formData,
          },
        );
        if (apiRes.available) {
          if (!apiRes.ok) {
            setFormError(
              String(apiRes.data.error || 'Gagal memperbarui jadwal retensi.'),
            );
            setSaving(false);
            return;
          }
          updatedLetter = apiRes.data.letter as LetterRecord;
        }
      }

      if (!updatedLetter) {
        updatedLetter = {
          ...editingItem,
          tahunMulai,
          tahunMusnah,
          masaRetensiTahun: Math.max(0, tahunMusnah - tahunMulai),
          nasibAkhir,
          statusArsip,
          nomorSurat: nomorSurat.trim(),
          perihal: perihal.trim(),
          asalTujuan: asalTujuan.trim(),
          catatanArsiparis: catatanArsiparis.trim(),
          fileName: replacementFile
            ? replacementFile.name
            : editingItem.fileName,
          mimeType: replacementFile
            ? replacementFile.type || 'application/octet-stream'
            : editingItem.mimeType,
          fileSize: fileBuf ? fileBuf.byteLength : editingItem.fileSize,
          hasFile: Boolean(replacementFile || editingItem.hasFile),
          updatedBy: currentUser.username,
          updatedAt: new Date().toISOString(),
        };
      }

      if (fileBuf) {
        setSessionAttachment(
          updatedLetter.id,
          fileBuf,
          updatedLetter.mimeType || 'application/octet-stream',
        );
      }

      if (auth.currentUser) {
        await updateLetterRetentionOrRepairInFirestore(
          updatedLetter,
          fileBuf,
        ).catch(() => {});
      }

      onUpdated(
        updatedLetter,
        `Jadwal retensi & status arsip (${updatedLetter.tahunMulai}–${updatedLetter.tahunMusnah}) diperbarui.`,
      );
      setEditingItem(null);
    } catch {
      setFormError('Gagal menyimpan pengaturan retensi arsip.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickMarkDestroyed = async (item: LetterRecord) => {
    try {
      const note =
        item.catatanArsiparis ||
        `Dimusnahkan oleh ${currentUser.username} pada tahun ${currentYear} sesuai jadwal retensi (${item.tahunMulai}–${item.tahunMusnah}).`;
      let updatedLetter: LetterRecord | null = null;

      if (!isStandaloneToken(token)) {
        const formData = new FormData();
        formData.append('statusArsip', 'Dimusnahkan');
        formData.append('statusProses', 'Diarsipkan');
        formData.append('catatanArsiparis', note);

        const apiRes = await fetchApiJsonSafe(
          `/api/letters/${encodeURIComponent(item.id)}`,
          {
            method: 'PATCH',
            headers: {Authorization: `Bearer ${token}`},
            body: formData,
          },
        );
        if (apiRes.available && apiRes.ok) {
          updatedLetter = apiRes.data.letter as LetterRecord;
        }
      }

      if (!updatedLetter) {
        updatedLetter = {
          ...item,
          statusArsip: 'Dimusnahkan',
          statusProses: 'Diarsipkan',
          catatanArsiparis: note,
          updatedBy: currentUser.username,
          updatedAt: new Date().toISOString(),
        };
      }

      if (auth.currentUser) {
        await updateLetterRetentionOrRepairInFirestore(updatedLetter).catch(
          () => {},
        );
      }
      onUpdated(
        updatedLetter,
        `Arsip ${item.nomorSurat} ditandai Dimusnahkan.`,
      );
    } catch {
      // Next sync updates automatically
    }
  };

  const isArsiparisOrSekretaris =
    currentUser.role === 'arsiparis' || currentUser.role === 'sekretaris';

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Total Arsip Tercatat</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {stats.total}
          </p>
          <p className="text-[11px] text-slate-400">Seluruh surat tersimpan</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Aktif & Inaktif</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
            {stats.aktifInaktif}
          </p>
          <p className="text-[11px] text-slate-400">Dalam masa simpan</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Siap Dimusnahkan</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-700">
            {stats.siapMusnah}
          </p>
          <p className="text-[11px] text-slate-400">Jatuh tempo retensi</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <p className="text-xs font-medium text-slate-500">Dalam Perbaikan</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-blue-700">
            {stats.diperbaiki}
          </p>
          <p className="text-[11px] text-slate-400">Restorasi & alih media</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-slate-500">Telah Dimusnahkan</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-red-700">
            {stats.dimusnahkan}
          </p>
          <p className="text-[11px] text-slate-400">Sesuai berita acara</p>
        </div>
      </div>

      {/* Filter Bar + Table Section */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                'Semua',
                'Aktif',
                'Inaktif',
                'Siap Dimusnahkan',
                'Diperbaiki',
                'Dimusnahkan',
              ] as const
            ).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === tab
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari arsip, nomor, klasifikasi..."
              className="w-full pl-9 pr-3.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
        </div>

        {/* Retention Table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-slate-700">
              Daftar Retensi & Penyusutan Arsip{' '}
              <span className="font-mono tabular-nums font-normal text-slate-500">
                ({filtered.length} arsip)
              </span>
            </span>
            <span className="text-slate-500">
              Tahun berjalan:{' '}
              <span className="font-mono tabular-nums font-semibold text-slate-800">
                {currentYear}
              </span>
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Nomor & Perihal Surat</th>
                  <th className="py-3 px-4 whitespace-nowrap">Rentang Retensi</th>
                  <th className="py-3 px-4 whitespace-nowrap">Nasib Akhir</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status Arsip</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Aksi Arsiparis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {paged.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-14 px-5 text-center text-slate-500">
                      Tidak ada arsip yang sesuai dengan filter atau pencarian.
                    </td>
                  </tr>
                ) : (
                  paged.map((item) => {
                    const dueForDestruction =
                      item.statusArsip !== 'Dimusnahkan' &&
                      item.nasibAkhir === 'Musnah' &&
                      item.tahunMusnah <= currentYear;

                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="py-3.5 px-4 align-top max-w-md space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-slate-500">
                            <span className="font-mono font-medium text-slate-800">
                              {item.nomorSurat}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {item.jenis === 'masuk' ? 'Surat Masuk' : 'Surat Keluar'}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-slate-900 leading-snug">
                            {item.perihal}
                          </p>
                          <p className="text-slate-500 leading-relaxed">
                            {item.asalTujuan}
                            {item.catatanArsiparis
                              ? ` · ${item.catatanArsiparis}`
                              : ''}
                          </p>
                        </td>

                        <td className="py-3.5 px-4 align-top whitespace-nowrap space-y-0.5">
                          <div className="font-mono tabular-nums text-sm font-semibold text-slate-900">
                            {item.tahunMulai} → {item.tahunMusnah}
                          </div>
                          <div className="text-slate-500 font-mono tabular-nums">
                            {item.masaRetensiTahun} tahun simpan
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-top whitespace-nowrap text-slate-700 font-medium">
                          {item.nasibAkhir}
                        </td>

                        <td className="py-3.5 px-4 align-top whitespace-nowrap space-y-1">
                          <div className={ARCHIVE_STATUS_STYLES[item.statusArsip]}>
                            {item.statusArsip}
                          </div>
                          {dueForDestruction &&
                            item.statusArsip !== 'Siap Dimusnahkan' && (
                              <div className="flex items-center gap-1.5 text-[11px] text-amber-700">
                                <FileWarning className="w-3.5 h-3.5 shrink-0" />
                                <span>Jatuh tempo pemusnahan</span>
                              </div>
                            )}
                        </td>

                        <td className="py-3.5 px-4 align-top whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onPreview(item)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Lihat</span>
                            </button>

                            {isArsiparisOrSekretaris && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openRetentionEditor(item)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap"
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5" />
                                  <span>Edit Tahun / Perbaiki</span>
                                </button>

                                {item.statusArsip !== 'Dimusnahkan' && (
                                  <button
                                    type="button"
                                    onClick={() => handleQuickMarkDestroyed(item)}
                                    className="px-3 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 whitespace-nowrap"
                                  >
                                    Musnahkan
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => onDeleteRequest(item)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 whitespace-nowrap"
                                  aria-label={`Hapus ${item.nomorSurat}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Hapus</span>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {filtered.length > 0 && (
            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/60 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <span className="font-mono tabular-nums">
                Menampilkan {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filtered.length)} dari{' '}
                {filtered.length} arsip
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
      </div>

      {/* Modal Edit Retensi, Perbaikan & Penyusutan */}
      {editingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl max-h-[92vh] bg-white border border-slate-200 rounded-xl shadow-xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-5 border-b border-slate-200">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900">
                  Kelola Retensi, Perbaikan & Penyusutan Arsip
                </h3>
                <p className="text-xs font-mono text-slate-500">
                  {editingItem.nomorSurat}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveRetention}
              className="flex-1 overflow-y-auto p-6 sm:p-7 space-y-5"
            >
              <div className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-lg space-y-4">
                <p className="text-xs font-semibold text-slate-800">
                  Pengaturan Tahun Retensi (Dari Tahun ke Tahun Pemusnahan)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs text-slate-600">
                      Tahun Awal Arsip
                    </label>
                    <input
                      type="number"
                      min={1970}
                      max={2150}
                      value={tahunMulai}
                      onChange={(e) =>
                        setTahunMulai(Number(e.target.value) || currentYear)
                      }
                      className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs text-slate-600">
                      Tahun Dimusnahkan
                    </label>
                    <input
                      type="number"
                      min={1970}
                      max={2200}
                      value={tahunMusnah}
                      onChange={(e) =>
                        setTahunMusnah(Number(e.target.value) || currentYear + 1)
                      }
                      className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs text-slate-600">
                      Total Masa Simpan
                    </label>
                    <div className="px-3.5 py-2 text-sm font-mono tabular-nums bg-slate-100 border border-slate-200 rounded-lg text-slate-700">
                      {Math.max(0, tahunMusnah - tahunMulai)} Tahun
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Status Arsip / Tindakan
                  </label>
                  <select
                    value={statusArsip}
                    onChange={(e) =>
                      setStatusArsip(e.target.value as ArchiveStatus)
                    }
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Inaktif">Inaktif</option>
                    <option value="Siap Dimusnahkan">Siap Dimusnahkan</option>
                    <option value="Diperbaiki">Diperbaiki (Restorasi / Revisi)</option>
                    <option value="Dimusnahkan">Dimusnahkan</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Nasib Akhir
                  </label>
                  <select
                    value={nasibAkhir}
                    onChange={(e) =>
                      setNasibAkhir(e.target.value as FinalDisposition)
                    }
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="Musnah">Musnah</option>
                    <option value="Permanen">Permanen</option>
                    <option value="Dinilai Kembali">Dinilai Kembali</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Perbaiki Nomor Surat
                  </label>
                  <input
                    type="text"
                    required
                    value={nomorSurat}
                    onChange={(e) => setNomorSurat(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Perbaiki Instansi Asal / Tujuan
                  </label>
                  <input
                    type="text"
                    required
                    value={asalTujuan}
                    onChange={(e) => setAsalTujuan(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Perbaiki Perihal Surat
                </label>
                <input
                  type="text"
                  required
                  value={perihal}
                  onChange={(e) => setPerihal(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Catatan Arsiparis (Restorasi / Berita Acara Pemusnahan)
                </label>
                <textarea
                  rows={2}
                  value={catatanArsiparis}
                  onChange={(e) => setCatatanArsiparis(e.target.value)}
                  placeholder="Catat hasil perbaikan dokumen atau alasan pemusnahan..."
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg leading-relaxed"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Ganti / Perbaiki Berkas Lampiran (Opsional)
                </label>
                <label className="flex items-center justify-between gap-4 p-4 border border-dashed border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer">
                  <div className="flex items-center gap-3 min-w-0">
                    <Upload className="w-4 h-4 text-blue-600 shrink-0" />
                    <span className="text-xs text-slate-700 truncate">
                      {replacementFile
                        ? replacementFile.name
                        : editingItem.fileName
                          ? `Berkas saat ini: ${editingItem.fileName}`
                          : 'Pilih file PDF atau gambar baru'}
                    </span>
                  </div>
                  <span className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-white border border-slate-300 rounded-md shrink-0">
                    Unggah Ulang
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.doc,.docx"
                    onChange={(e) =>
                      setReplacementFile(e.target.files?.[0] || null)
                    }
                    className="sr-only"
                  />
                </label>
              </div>

              {formError && (
                <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {formError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    const target = editingItem;
                    setEditingItem(null);
                    onDeleteRequest(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Permanen</span>
                </button>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditingItem(null)}
                    disabled={saving}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg"
                  >
                    {saving ? 'Menyimpan...' : 'Simpan Pengaturan Arsip'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
