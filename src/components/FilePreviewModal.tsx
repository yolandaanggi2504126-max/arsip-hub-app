import React, {useEffect, useState} from 'react';
import {Download, FileText, Trash2, X} from 'lucide-react';
import {isDeterministicSeedLetterId} from '../data/seedLetters';
import {auth} from '../firebase';
import {fetchLetterFileFromFirestore} from '../services/firestoreSync';
import {generatePdfBufferForLetter} from '../services/localPdf';
import {
  getSessionAttachment,
  isStandaloneToken,
} from '../services/standaloneAuth';
import type {AuthUser, LetterRecord} from '../types';
import {PdfCanvasPreview} from './PdfCanvasPreview';

interface FilePreviewModalProps {
  letter: LetterRecord | null;
  token: string;
  currentUser: AuthUser;
  onClose: () => void;
  onRequestDisposition?: (letter: LetterRecord) => void;
  onRequestDelete?: (letter: LetterRecord) => void;
}

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({
  letter,
  token,
  currentUser,
  onClose,
  onRequestDisposition,
  onRequestDelete,
}) => {
  const [loadingFile, setLoadingFile] = useState(false);
  const [fileError, setFileError] = useState('');
  const [pdfBuffer, setPdfBuffer] = useState<ArrayBuffer | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [downloadBlobUrl, setDownloadBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!letter || !letter.hasFile) {
      setPdfBuffer(null);
      setImageUrl(null);
      setTextContent(null);
      setDownloadBlobUrl(null);
      setFileError('');
      return;
    }

    let cancelled = false;
    let createdObjectUrl: string | null = null;
    let createdDownloadUrl: string | null = null;

    setLoadingFile(true);
    setFileError('');
    setPdfBuffer(null);
    setImageUrl(null);
    setTextContent(null);
    setDownloadBlobUrl(null);

    const loadAttachment = async () => {
      if (auth.currentUser) {
        try {
          const cloudBuf = await fetchLetterFileFromFirestore(letter.id);
          if (cloudBuf && cloudBuf.byteLength > 0) {
            return {
              buf: cloudBuf,
              contentType: letter.mimeType || 'application/pdf',
            };
          }
        } catch {
          // Fallback to local cache or Express endpoint
        }
      }

      const cached = getSessionAttachment(letter.id);
      if (cached && cached.buf.byteLength > 0) {
        return cached;
      }

      if (isDeterministicSeedLetterId(letter.id)) {
        return {
          buf: generatePdfBufferForLetter(letter),
          contentType: 'application/pdf',
        };
      }

      if (isStandaloneToken(token)) {
        throw new Error(
          'Lampiran tersimpan di cloud Firestore atau unggah ulang berkas pada sesi ini.',
        );
      }

      const res = await fetch(
        `/api/letters/${encodeURIComponent(letter.id)}/file`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );
      const ct = res.headers.get('Content-Type') || '';
      if (!res.ok || ct.includes('text/html')) {
        const data = ct.includes('application/json')
          ? await res.json().catch(() => ({}))
          : {};
        throw new Error(
          (data as {error?: string}).error || 'Gagal memuat file lampiran.',
        );
      }
      const contentType =
        ct || letter.mimeType || 'application/octet-stream';
      const buf = await res.arrayBuffer();
      return {buf, contentType};
    };

    loadAttachment()
      .then(({buf, contentType}) => {
        if (cancelled) return;
        const mime = contentType.toLowerCase();
        const blob = new Blob([buf], {type: contentType});
        createdDownloadUrl = URL.createObjectURL(blob);
        setDownloadBlobUrl(createdDownloadUrl);

        if (
          mime.includes('pdf') ||
          (letter.fileName || '').toLowerCase().endsWith('.pdf')
        ) {
          setPdfBuffer(buf);
        } else if (mime.startsWith('image/')) {
          createdObjectUrl = URL.createObjectURL(blob);
          setImageUrl(createdObjectUrl);
        } else if (mime.startsWith('text/')) {
          const decoder = new TextDecoder('utf-8');
          setTextContent(decoder.decode(buf));
        }
        setLoadingFile(false);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setFileError(
            err instanceof Error
              ? err.message
              : 'Lampiran surat tidak dapat dibuka.',
          );
          setLoadingFile(false);
        }
      });

    return () => {
      cancelled = true;
      if (createdObjectUrl) URL.revokeObjectURL(createdObjectUrl);
      if (createdDownloadUrl) URL.revokeObjectURL(createdDownloadUrl);
    };
  }, [letter, token]);

  if (!letter) return null;

  const canDelete =
    currentUser.role === 'sekretaris' ||
    currentUser.role === 'arsiparis' ||
    letter.createdBy === currentUser.username;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-6xl h-[90vh] bg-white border border-slate-200 rounded-xl shadow-xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-white">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{letter.jenis === 'masuk' ? 'Surat Masuk' : 'Surat Keluar'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-700">{letter.nomorSurat}</span>
              <span aria-hidden="true">·</span>
              <span>{letter.sifat}</span>
            </div>
            <h3 className="text-base font-bold text-slate-900 truncate">
              {letter.perihal}
            </h3>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {downloadBlobUrl && (
              <a
                href={downloadBlobUrl}
                download={letter.fileName || `${letter.nomorSurat}.pdf`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh File</span>
              </a>
            )}
            {onRequestDisposition && (
              <button
                type="button"
                onClick={() => onRequestDisposition(letter)}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
              >
                Disposisi / Tindak Lanjut
              </button>
            )}
            {canDelete && onRequestDelete && (
              <button
                type="button"
                onClick={() => onRequestDelete(letter)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label="Tutup pratinjau"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body: Left Metadata + Right Document Viewer */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
          <aside className="lg:w-84 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/70 p-6 overflow-y-auto shrink-0 space-y-5 text-xs">
            <div className="space-y-1">
              <p className="text-slate-500">
                {letter.jenis === 'masuk' ? 'Pengirim / Instansi Asal' : 'Instansi Tujuan'}
              </p>
              <p className="text-sm font-semibold text-slate-900 leading-snug">
                {letter.asalTujuan}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-200">
              <div className="space-y-1">
                <p className="text-slate-500">Tanggal Surat</p>
                <p className="font-mono text-slate-800 tabular-nums">
                  {letter.tanggalSurat}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-slate-500">Tanggal Diterima</p>
                <p className="font-mono text-slate-800 tabular-nums">
                  {letter.tanggalDiterima}
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="space-y-1">
                <p className="text-slate-500">Klasifikasi Arsip</p>
                <p className="font-medium text-slate-800 leading-snug">
                  {letter.klasifikasi}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-slate-500">Status Proses</p>
                <p className="font-semibold text-slate-900">
                  {letter.statusProses}
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-2">
              <p className="font-semibold text-slate-800">Disposisi & Instruksi</p>
              <p className="text-slate-600 leading-relaxed">
                {letter.disposisi || 'Belum ada catatan disposisi pimpinan.'}
              </p>
              {letter.tujuanDisposisi && (
                <p className="text-slate-500">
                  Tujuan:{' '}
                  <span className="font-medium text-slate-800">
                    {letter.tujuanDisposisi}
                  </span>
                </p>
              )}
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-2">
              <p className="font-semibold text-slate-800">Jadwal Retensi Arsip</p>
              <p className="font-mono tabular-nums text-slate-700">
                Tahun {letter.tahunMulai} – {letter.tahunMusnah} ({letter.masaRetensiTahun} thn)
              </p>
              <p className="text-slate-600">
                Nasib Akhir:{' '}
                <span className="font-medium text-slate-900">
                  {letter.nasibAkhir}
                </span>
              </p>
              <p className="text-slate-600">
                Status Arsip:{' '}
                <span className="font-semibold text-slate-900">
                  {letter.statusArsip}
                </span>
              </p>
              {letter.catatanArsiparis && (
                <p className="text-slate-500 pt-1 leading-relaxed">
                  Catatan: {letter.catatanArsiparis}
                </p>
              )}
            </div>

            <div className="pt-4 border-t border-slate-200 text-slate-500 space-y-1.5 leading-relaxed">
              <p>Lampiran: {letter.fileName || 'Tidak ada berkas'}</p>
              <p className="font-mono tabular-nums">
                Ukuran: {formatBytes(letter.fileSize)}
              </p>
              <p>
                Diperbarui oleh{' '}
                <span className="font-medium text-slate-700">
                  {letter.updatedBy}
                </span>
              </p>
            </div>
          </aside>

          {/* Document Viewport */}
          <div className="flex-1 min-h-0 flex flex-col bg-slate-100">
            {!letter.hasFile ? (
              <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-500 space-y-2">
                <FileText className="w-10 h-10 text-slate-300 mb-2" />
                <p className="text-sm font-medium text-slate-700">
                  Surat ini belum memiliki lampiran dokumen digital.
                </p>
                <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
                  Sekretaris atau Arsiparis dapat mengunggah lampiran melalui menu Edit / Perbaiki Arsip.
                </p>
              </div>
            ) : loadingFile ? (
              <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
                Mengambil berkas dokumen dari server...
              </div>
            ) : fileError ? (
              <div className="flex-1 flex flex-col items-center justify-center p-10 text-center">
                <p className="text-sm font-medium text-red-700">{fileError}</p>
              </div>
            ) : pdfBuffer ? (
              <PdfCanvasPreview
                data={pdfBuffer}
                fileName={letter.fileName || 'dokumen.pdf'}
              />
            ) : imageUrl ? (
              <div className="flex-1 overflow-auto p-6 flex items-center justify-center bg-slate-200/70">
                <img
                  src={imageUrl}
                  alt={letter.fileName || letter.perihal}
                  className="max-w-full max-h-full object-contain bg-white border border-slate-300 rounded shadow-sm"
                  referrerPolicy="no-referrer"
                />
              </div>
            ) : textContent !== null ? (
              <div className="flex-1 overflow-auto p-8 bg-white">
                <pre className="font-mono text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {textContent}
                </pre>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-3">
                <FileText className="w-10 h-10 text-slate-400" />
                <p className="text-sm font-semibold text-slate-800">
                  {letter.fileName}
                </p>
                <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
                  Format dokumen ini tidak mendukung pratinjau langsung di browser. Silakan unduh berkas untuk membukanya.
                </p>
                {downloadBlobUrl && (
                  <a
                    href={downloadBlobUrl}
                    download={letter.fileName || 'dokumen'}
                    className="mt-2 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                  >
                    <Download className="w-4 h-4" />
                    <span>Unduh Sekarang</span>
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
