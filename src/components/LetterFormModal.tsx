import React, {useEffect, useState} from 'react';
import {Upload, X} from 'lucide-react';
import {auth} from '../firebase';
import {
  saveNewLetterToFirestore,
  updateLetterRetentionOrRepairInFirestore,
} from '../services/firestoreSync';
import {
  fetchApiJsonSafe,
  isStandaloneToken,
  setSessionAttachment,
} from '../services/standaloneAuth';
import type {
  AuthUser,
  FinalDisposition,
  LetterKind,
  LetterRecord,
  LetterSensitivity,
} from '../types';

interface LetterFormModalProps {
  open: boolean;
  initialKind: LetterKind;
  editingLetter?: LetterRecord | null;
  token: string;
  currentUser: AuthUser;
  onClose: () => void;
  onSaved: (letter: LetterRecord, message: string) => void;
}

const KLASIFIKASI_OPTIONS = [
  'UM.01 - Tata Usaha & Umum',
  'HM.01 - Kehumasan & Koordinasi',
  'KU.02 - Pengelolaan Keuangan',
  'KP.03 - Administrasi Kepegawaian',
  'OT.01 - Kearsipan & Penyusutan',
  'HK.01 - Produk Hukum & Peraturan',
];

export const LetterFormModal: React.FC<LetterFormModalProps> = ({
  open,
  initialKind,
  editingLetter,
  token,
  currentUser,
  onClose,
  onSaved,
}) => {
  const currentYear = new Date().getFullYear();
  const today = new Date().toISOString().slice(0, 10);

  const [jenis, setJenis] = useState<LetterKind>(initialKind);
  const [nomorSurat, setNomorSurat] = useState('');
  const [tanggalSurat, setTanggalSurat] = useState(today);
  const [tanggalDiterima, setTanggalDiterima] = useState(today);
  const [asalTujuan, setAsalTujuan] = useState('');
  const [perihal, setPerihal] = useState('');
  const [klasifikasi, setKlasifikasi] = useState(KLASIFIKASI_OPTIONS[0]);
  const [sifat, setSifat] = useState<LetterSensitivity>('Biasa');
  const [tahunMulai, setTahunMulai] = useState<number>(currentYear);
  const [tahunMusnah, setTahunMusnah] = useState<number>(currentYear + 5);
  const [nasibAkhir, setNasibAkhir] = useState<FinalDisposition>('Musnah');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setSelectedFile(null);

    if (editingLetter) {
      setJenis(editingLetter.jenis);
      setNomorSurat(editingLetter.nomorSurat);
      setTanggalSurat(editingLetter.tanggalSurat);
      setTanggalDiterima(editingLetter.tanggalDiterima);
      setAsalTujuan(editingLetter.asalTujuan);
      setPerihal(editingLetter.perihal);
      setKlasifikasi(editingLetter.klasifikasi);
      setSifat(editingLetter.sifat);
      setTahunMulai(editingLetter.tahunMulai);
      setTahunMusnah(editingLetter.tahunMusnah);
      setNasibAkhir(editingLetter.nasibAkhir);
    } else {
      setJenis(initialKind);
      setNomorSurat('');
      setTanggalSurat(today);
      setTanggalDiterima(today);
      setAsalTujuan('');
      setPerihal('');
      setKlasifikasi(KLASIFIKASI_OPTIONS[0]);
      setSifat('Biasa');
      setTahunMulai(currentYear);
      setTahunMusnah(currentYear + 5);
      setNasibAkhir('Musnah');
    }
  }, [open, editingLetter, initialKind, currentYear, today]);

  if (!open) return null;

  const masaRetensi = Math.max(0, tahunMusnah - tahunMulai);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);

    try {
      let savedLetter: LetterRecord | null = null;
      const fileBuf = selectedFile ? await selectedFile.arrayBuffer() : null;

      if (!isStandaloneToken(token)) {
        const formData = new FormData();
        formData.append('jenis', jenis);
        formData.append('nomorSurat', nomorSurat);
        formData.append('tanggalSurat', tanggalSurat);
        formData.append('tanggalDiterima', tanggalDiterima);
        formData.append('asalTujuan', asalTujuan);
        formData.append('perihal', perihal);
        formData.append('klasifikasi', klasifikasi);
        formData.append('sifat', sifat);
        formData.append('tahunMulai', String(tahunMulai));
        formData.append('tahunMusnah', String(tahunMusnah));
        formData.append('masaRetensiTahun', String(masaRetensi));
        formData.append('nasibAkhir', nasibAkhir);
        if (selectedFile) {
          formData.append('file', selectedFile);
        }

        const url = editingLetter
          ? `/api/letters/${encodeURIComponent(editingLetter.id)}`
          : '/api/letters';
        const method = editingLetter ? 'PATCH' : 'POST';

        const apiRes = await fetchApiJsonSafe(url, {
          method,
          headers: {
            Authorization: `Bearer ${token}`,
          },
          body: formData,
        });

        if (apiRes.available) {
          if (!apiRes.ok) {
            setErrorMsg(
              String(apiRes.data.error || 'Gagal menyimpan surat.'),
            );
            setSubmitting(false);
            return;
          }
          savedLetter = apiRes.data.letter as LetterRecord;
        }
      }

      if (!savedLetter) {
        const now = new Date().toISOString();
        if (editingLetter) {
          savedLetter = {
            ...editingLetter,
            jenis,
            nomorSurat: nomorSurat.trim(),
            tanggalSurat,
            tanggalDiterima,
            asalTujuan: asalTujuan.trim(),
            perihal: perihal.trim(),
            klasifikasi,
            sifat,
            tahunMulai,
            masaRetensiTahun: masaRetensi,
            tahunMusnah,
            nasibAkhir,
            fileName: selectedFile ? selectedFile.name : editingLetter.fileName,
            mimeType: selectedFile
              ? selectedFile.type || 'application/octet-stream'
              : editingLetter.mimeType,
            fileSize: fileBuf ? fileBuf.byteLength : editingLetter.fileSize,
            hasFile: Boolean(selectedFile || editingLetter.hasFile),
            updatedBy: currentUser.username,
            updatedAt: now,
          };
        } else {
          const id = `ltr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          savedLetter = {
            id,
            jenis,
            nomorSurat: nomorSurat.trim(),
            tanggalSurat,
            tanggalDiterima,
            asalTujuan: asalTujuan.trim(),
            perihal: perihal.trim(),
            klasifikasi,
            sifat,
            disposisi: '',
            tujuanDisposisi: '',
            statusProses: jenis === 'masuk' ? 'Menunggu Disposisi' : 'Selesai',
            tahunMulai,
            masaRetensiTahun: masaRetensi,
            tahunMusnah,
            nasibAkhir,
            statusArsip: 'Aktif',
            catatanArsiparis: '',
            fileName: selectedFile ? selectedFile.name : null,
            mimeType: selectedFile
              ? selectedFile.type || 'application/octet-stream'
              : null,
            fileSize: fileBuf ? fileBuf.byteLength : null,
            hasFile: Boolean(selectedFile && fileBuf),
            createdBy: currentUser.username,
            updatedBy: currentUser.username,
            createdAt: now,
            updatedAt: now,
          };
        }
      }

      if (fileBuf) {
        setSessionAttachment(
          savedLetter.id,
          fileBuf,
          savedLetter.mimeType || 'application/octet-stream',
        );
      }

      if (auth.currentUser) {
        if (editingLetter) {
          await updateLetterRetentionOrRepairInFirestore(
            savedLetter,
            fileBuf,
          ).catch(() => {});
        } else {
          await saveNewLetterToFirestore(savedLetter, fileBuf).catch(() => {});
        }
      }

      onSaved(
        savedLetter,
        editingLetter
          ? 'Data surat berhasil diperbarui.'
          : `Surat ${jenis === 'masuk' ? 'masuk' : 'keluar'} berhasil diunggah dan tersimpan.`,
      );
      onClose();
    } catch {
      setErrorMsg('Terjadi gangguan saat menyimpan dokumen.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl max-h-[92vh] bg-white border border-slate-200 rounded-xl shadow-xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-5 border-b border-slate-200">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900">
              {editingLetter
                ? 'Edit / Perbaiki Data Surat'
                : jenis === 'masuk'
                  ? 'Unggah Surat Masuk Baru'
                  : 'Catat Surat Keluar Baru'}
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Lampiran PDF atau gambar akan langsung tersimpan di server dan dapat dilihat lintas perangkat.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg"
            aria-label="Tutup form"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 sm:p-7 space-y-5">
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setJenis('masuk')}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                jenis === 'masuk'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Surat Masuk
            </button>
            <button
              type="button"
              onClick={() => setJenis('keluar')}
              className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                jenis === 'keluar'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Surat Keluar
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Nomor Surat
              </label>
              <input
                type="text"
                required
                value={nomorSurat}
                onChange={(e) => setNomorSurat(e.target.value)}
                placeholder="Contoh: 005/SM-UM/XII/2026"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Sifat Surat
              </label>
              <select
                value={sifat}
                onChange={(e) => setSifat(e.target.value as LetterSensitivity)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="Biasa">Biasa</option>
                <option value="Penting">Penting</option>
                <option value="Segera">Segera</option>
                <option value="Rahasia">Rahasia</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                {jenis === 'masuk' ? 'Pengirim / Instansi Asal' : 'Instansi Tujuan'}
              </label>
              <input
                type="text"
                required
                value={asalTujuan}
                onChange={(e) => setAsalTujuan(e.target.value)}
                placeholder="Contoh: Dinas Pendidikan Kota"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Kode Klasifikasi Arsip
              </label>
              <select
                value={klasifikasi}
                onChange={(e) => setKlasifikasi(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                {KLASIFIKASI_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Perihal / Ringkasan Isi Surat
            </label>
            <input
              type="text"
              required
              value={perihal}
              onChange={(e) => setPerihal(e.target.value)}
              placeholder="Contoh: Permohonan Data Inventarisasi Arsip Inaktif"
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Tanggal Surat
              </label>
              <input
                type="date"
                required
                value={tanggalSurat}
                onChange={(e) => {
                  setTanggalSurat(e.target.value);
                  const yr = Number(e.target.value.slice(0, 4));
                  if (!editingLetter && yr >= 1970 && yr <= 2150) {
                    const diff = Math.max(1, tahunMusnah - tahunMulai);
                    setTahunMulai(yr);
                    setTahunMusnah(yr + diff);
                  }
                }}
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                {jenis === 'masuk' ? 'Tanggal Diterima' : 'Tanggal Dikirim'}
              </label>
              <input
                type="date"
                required
                value={tanggalDiterima}
                onChange={(e) => setTanggalDiterima(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <p className="text-xs font-semibold text-slate-800">
              Jadwal Retensi Arsip (Tahun Simpan hingga Tahun Pemusnahan)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs text-slate-600">
                  Dari Tahun
                </label>
                <input
                  type="number"
                  min={1970}
                  max={2150}
                  value={tahunMulai}
                  onChange={(e) => setTahunMulai(Number(e.target.value) || currentYear)}
                  className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs text-slate-600">
                  Sampai Tahun Dimusnahkan
                </label>
                <input
                  type="number"
                  min={1970}
                  max={2200}
                  value={tahunMusnah}
                  onChange={(e) => setTahunMusnah(Number(e.target.value) || currentYear + 5)}
                  className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs text-slate-600">
                  Nasib Akhir ({masaRetensi} thn)
                </label>
                <select
                  value={nasibAkhir}
                  onChange={(e) => setNasibAkhir(e.target.value as FinalDisposition)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  <option value="Musnah">Musnah</option>
                  <option value="Permanen">Permanen</option>
                  <option value="Dinilai Kembali">Dinilai Kembali</option>
                </select>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              {editingLetter
                ? 'Ganti / Unggah Lampiran Baru (Opsional)'
                : 'Unggah Berkas Surat (PDF, JPG, PNG, WEBP, TXT, DOCX — Maks 20 MB)'}
            </label>
            <label className="flex items-center justify-between gap-4 p-4 border border-dashed border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100/70 cursor-pointer transition-colors">
              <div className="flex items-center gap-3.5 min-w-0">
                <Upload className="w-5 h-5 text-blue-600 shrink-0" />
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-semibold text-slate-800 truncate">
                    {selectedFile
                      ? selectedFile.name
                      : editingLetter?.fileName
                        ? `Berkas saat ini: ${editingLetter.fileName}`
                        : 'Klik untuk memilih berkas surat'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {selectedFile
                      ? `${(selectedFile.size / 1024).toFixed(1)} KB · Siap diunggah`
                      : 'Mendukung pratinjau PDF & gambar langsung setelah diunggah'}
                  </p>
                </div>
              </div>
              <span className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-white border border-slate-300 rounded-md shrink-0">
                Pilih File
              </span>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.csv,.doc,.docx"
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                className="sr-only"
              />
            </label>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg whitespace-nowrap"
            >
              {submitting
                ? 'Menyimpan...'
                : editingLetter
                  ? 'Simpan Perubahan'
                  : 'Simpan & Unggah Surat'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
