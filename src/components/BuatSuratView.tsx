import React, {useState} from 'react';
import {FilePlus2, Upload} from 'lucide-react';
import {auth} from '../firebase';
import {saveNewLetterToFirestore} from '../services/firestoreSync';
import {buildValidPdfBytes, wrapLetterContentLines} from '../services/localPdf';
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

interface BuatSuratViewProps {
  token: string;
  currentUser: AuthUser;
  onCreated: (letter: LetterRecord, message: string) => void;
}

const KLASIFIKASI_OPTIONS = [
  'UM.01 - Tata Usaha & Umum',
  'HM.01 - Kehumasan & Koordinasi',
  'KU.02 - Pengelolaan Keuangan',
  'KP.03 - Administrasi Kepegawaian',
  'OT.01 - Kearsipan & Penyusutan',
  'HK.01 - Produk Hukum & Peraturan',
];

export const BuatSuratView: React.FC<BuatSuratViewProps> = ({
  token,
  currentUser,
  onCreated,
}) => {
  const currentYear = new Date().getFullYear();
  const today = new Date().toISOString().slice(0, 10);

  const [jenis, setJenis] = useState<LetterKind>('keluar');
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
  const [isiSurat, setIsiSurat] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const masaRetensi = Math.max(0, tahunMusnah - tahunMulai);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);

    try {
      let createdLetter: LetterRecord | null = null;
      let fileBuf: ArrayBuffer | null = null;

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
        if (isiSurat.trim()) {
          formData.append('isiSurat', isiSurat.trim());
        }
        if (selectedFile) {
          formData.append('file', selectedFile);
        }

        const apiRes = await fetchApiJsonSafe('/api/letters', {
          method: 'POST',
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
          createdLetter = apiRes.data.letter as LetterRecord;
          if (selectedFile) {
            fileBuf = await selectedFile.arrayBuffer();
          } else if (createdLetter.hasFile) {
            const pdfRes = await fetch(
              `/api/letters/${encodeURIComponent(createdLetter.id)}/file`,
              {headers: {Authorization: `Bearer ${token}`}},
            );
            const ct = pdfRes.headers.get('content-type') || '';
            if (pdfRes.ok && !ct.includes('text/html')) {
              fileBuf = await pdfRes.arrayBuffer();
            }
          }
        }
      }

      if (!createdLetter) {
        const now = new Date().toISOString();
        const id = `ltr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        let fileName: string | null = null;
        let mimeType: string | null = null;
        let fileSize: number | null = null;
        let hasFile = false;

        if (selectedFile) {
          fileBuf = await selectedFile.arrayBuffer();
          fileName = selectedFile.name;
          mimeType = selectedFile.type || 'application/octet-stream';
          fileSize = fileBuf.byteLength;
          hasFile = true;
        } else if (isiSurat.trim()) {
          const lines = wrapLetterContentLines(
            {
              jenis,
              nomorSurat,
              tanggalSurat,
              asalTujuan,
              sifat,
              perihal,
              tahunMulai,
              tahunMusnah,
            },
            isiSurat.trim(),
          );
          const bytes = buildValidPdfBytes(lines);
          fileBuf = bytes.buffer.slice(
            bytes.byteOffset,
            bytes.byteOffset + bytes.byteLength,
          ) as ArrayBuffer;
          const slug =
            nomorSurat.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || id;
          fileName = `surat_${slug}.pdf`;
          mimeType = 'application/pdf';
          fileSize = fileBuf.byteLength;
          hasFile = true;
        }

        createdLetter = {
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
          fileName,
          mimeType,
          fileSize,
          hasFile,
          createdBy: currentUser.username,
          updatedBy: currentUser.username,
          createdAt: now,
          updatedAt: now,
        };
      }

      if (fileBuf && createdLetter.hasFile) {
        setSessionAttachment(
          createdLetter.id,
          fileBuf,
          createdLetter.mimeType || 'application/pdf',
        );
      }

      if (auth.currentUser) {
        await saveNewLetterToFirestore(createdLetter, fileBuf).catch(() => {});
      }

      setNomorSurat('');
      setAsalTujuan('');
      setPerihal('');
      setIsiSurat('');
      setSelectedFile(null);

      onCreated(
        createdLetter,
        `Surat ${jenis === 'masuk' ? 'masuk' : 'keluar'} (${createdLetter.nomorSurat}) berhasil dibuat dan tersimpan.`,
      );
    } catch {
      setErrorMsg('Terjadi gangguan saat menyimpan surat.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-5 border-b border-slate-200 bg-slate-50/60 flex items-start gap-3.5">
        <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 shrink-0 mt-0.5">
          <FilePlus2 className="w-4 h-4" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900">
            Buat & Registrasi Surat Baru
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Lengkapi identitas surat, tulis naskah (otomatis dibuatkan PDF) atau unggah berkas lampiran, lalu tetapkan jadwal retensi arsip.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-8">
        {/* Section 01: Identitas & Klasifikasi */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h3 className="text-sm font-semibold text-slate-900">
              01. Identitas & Klasifikasi Surat
            </h3>

            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setJenis('keluar')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  jenis === 'keluar'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Buat Surat Keluar
              </button>
              <button
                type="button"
                onClick={() => setJenis('masuk')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  jenis === 'masuk'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Catat Surat Masuk
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Nomor Surat
              </label>
              <input
                type="text"
                required
                value={nomorSurat}
                onChange={(e) => setNomorSurat(e.target.value)}
                placeholder="Contoh: 024/SK-TU/XII/2026"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Sifat Surat
              </label>
              <select
                value={sifat}
                onChange={(e) => setSifat(e.target.value as LetterSensitivity)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                <option value="Biasa">Biasa</option>
                <option value="Penting">Penting</option>
                <option value="Segera">Segera</option>
                <option value="Rahasia">Rahasia</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                {jenis === 'masuk' ? 'Pengirim / Instansi Asal' : 'Instansi / Penerima Tujuan'}
              </label>
              <input
                type="text"
                required
                value={asalTujuan}
                onChange={(e) => setAsalTujuan(e.target.value)}
                placeholder="Contoh: Dinas Pendidikan Kota"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Kode Klasifikasi Arsip
              </label>
              <select
                value={klasifikasi}
                onChange={(e) => setKlasifikasi(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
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
              Perihal Surat
            </label>
            <input
              type="text"
              required
              value={perihal}
              onChange={(e) => setPerihal(e.target.value)}
              placeholder="Contoh: Undangan Rapat Evaluasi Kearsipan Semester II"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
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
                  if (yr >= 1970 && yr <= 2150) {
                    const diff = Math.max(1, tahunMusnah - tahunMulai);
                    setTahunMulai(yr);
                    setTahunMusnah(yr + diff);
                  }
                }}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                {jenis === 'masuk' ? 'Tanggal Diterima / Simpan' : 'Tanggal Dikirim / Simpan'}
              </label>
              <input
                type="date"
                required
                value={tanggalDiterima}
                onChange={(e) => setTanggalDiterima(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>
          </div>
        </section>

        {/* Section 02: Naskah & Berkas Lampiran */}
        <section className="pt-6 border-t border-slate-200 space-y-5">
          <h3 className="text-sm font-semibold text-slate-900">
            02. Naskah & Berkas Lampiran
          </h3>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Isi / Naskah Surat (Opsional — jika diisi tanpa lampiran, sistem membuat PDF otomatis)
            </label>
            <textarea
              rows={5}
              value={isiSurat}
              onChange={(e) => setIsiSurat(e.target.value)}
              placeholder="Tuliskan isi pokok surat di sini..."
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Unggah Berkas Lampiran (Opsional jika sudah menulis isi surat)
            </label>
            <label className="flex items-center justify-between gap-4 p-4 border border-dashed border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100/70 cursor-pointer transition-colors">
              <div className="flex items-center gap-3.5 min-w-0">
                <Upload className="w-5 h-5 text-blue-600 shrink-0" />
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs font-semibold text-slate-800 truncate">
                    {selectedFile
                      ? selectedFile.name
                      : 'Klik untuk memilih berkas PDF, JPG, PNG, atau DOCX'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {selectedFile
                      ? `${(selectedFile.size / 1024).toFixed(1)} KB · Siap diunggah`
                      : 'Maksimal 20 MB · Dapat langsung dilihat setelah tersimpan'}
                  </p>
                </div>
              </div>
              <span className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-white border border-slate-300 rounded-md shrink-0 whitespace-nowrap">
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
        </section>

        {/* Section 03: Jadwal Retensi */}
        <section className="pt-6 border-t border-slate-200 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            03. Jadwal Retensi Arsip
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600">Dari Tahun</label>
              <input
                type="number"
                min={1970}
                max={2150}
                value={tahunMulai}
                onChange={(e) =>
                  setTahunMulai(Number(e.target.value) || currentYear)
                }
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600">
                Sampai Tahun Dimusnahkan
              </label>
              <input
                type="number"
                min={1970}
                max={2200}
                value={tahunMusnah}
                onChange={(e) =>
                  setTahunMusnah(Number(e.target.value) || currentYear + 5)
                }
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600">
                Nasib Akhir ({masaRetensi} thn)
              </label>
              <select
                value={nasibAkhir}
                onChange={(e) =>
                  setNasibAkhir(e.target.value as FinalDisposition)
                }
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Musnah">Musnah</option>
                <option value="Permanen">Permanen</option>
                <option value="Dinilai Kembali">Dinilai Kembali</option>
              </select>
            </div>
          </div>
        </section>

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700"
          >
            {errorMsg}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-5 border-t border-slate-200">
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 rounded-lg whitespace-nowrap"
          >
            {submitting ? 'Menyimpan Surat...' : 'Simpan & Terbitkan Surat'}
          </button>
        </div>
      </form>
    </div>
  );
};
