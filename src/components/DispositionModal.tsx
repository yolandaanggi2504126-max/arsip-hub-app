import React, {useEffect, useState} from 'react';
import {X} from 'lucide-react';
import {auth} from '../firebase';
import {updateLetterDispositionInFirestore} from '../services/firestoreSync';
import {fetchApiJsonSafe, isStandaloneToken} from '../services/standaloneAuth';
import type {AuthUser, LetterRecord, ProcessStatus} from '../types';

interface DispositionModalProps {
  letter: LetterRecord | null;
  currentUser: AuthUser;
  token: string;
  onClose: () => void;
  onUpdated: (letter: LetterRecord, message: string) => void;
}

export const DispositionModal: React.FC<DispositionModalProps> = ({
  letter,
  currentUser,
  token,
  onClose,
  onUpdated,
}) => {
  const [disposisi, setDisposisi] = useState('');
  const [tujuanDisposisi, setTujuanDisposisi] = useState('Unit Pengolah');
  const [statusProses, setStatusProses] =
    useState<ProcessStatus>('Sedang Diproses');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!letter) return;
    setDisposisi(letter.disposisi || '');
    setTujuanDisposisi(letter.tujuanDisposisi || 'Unit Pengolah');
    setStatusProses(letter.statusProses);
    setErrorMsg('');
  }, [letter]);

  if (!letter) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');

    try {
      let updatedLetter: LetterRecord | null = null;

      if (!isStandaloneToken(token)) {
        const formData = new FormData();
        formData.append('disposisi', disposisi);
        formData.append('tujuanDisposisi', tujuanDisposisi);
        formData.append('statusProses', statusProses);

        const apiRes = await fetchApiJsonSafe(
          `/api/letters/${encodeURIComponent(letter.id)}`,
          {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${token}`,
            },
            body: formData,
          },
        );
        if (apiRes.available) {
          if (!apiRes.ok) {
            setErrorMsg(
              String(apiRes.data.error || 'Gagal menyimpan disposisi.'),
            );
            setSaving(false);
            return;
          }
          updatedLetter = apiRes.data.letter as LetterRecord;
        }
      }

      if (!updatedLetter) {
        updatedLetter = {
          ...letter,
          disposisi: disposisi.trim(),
          tujuanDisposisi,
          statusProses,
          updatedBy: currentUser.username,
          updatedAt: new Date().toISOString(),
        };
      }

      if (auth.currentUser) {
        await updateLetterDispositionInFirestore(updatedLetter).catch(
          () => {},
        );
      }
      onUpdated(updatedLetter, 'Disposisi dan status tindak lanjut diperbarui.');
      onClose();
    } catch {
      setErrorMsg('Gagal menyimpan perubahan disposisi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-5 border-b border-slate-200">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900">
              Disposisi & Status Tindak Lanjut
            </h3>
            <p className="text-xs font-mono text-slate-500">
              {letter.nomorSurat}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-1.5">
            <p className="font-semibold text-slate-900 leading-snug">
              {letter.perihal}
            </p>
            <p>Asal / Tujuan: {letter.asalTujuan}</p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Diteruskan Kepada
            </label>
            <select
              value={tujuanDisposisi}
              onChange={(e) => setTujuanDisposisi(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="Unit Pengolah">Unit Pengolah (pengolah1)</option>
              <option value="Sekretaris">Sekretaris (sekretaris1)</option>
              <option value="Arsiparis">Arsiparis (arsiparis1)</option>
              <option value="Pimpinan">Pimpinan (pimpinan1)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Status Pemrosesan Surat
            </label>
            <select
              value={statusProses}
              onChange={(e) => setStatusProses(e.target.value as ProcessStatus)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              <option value="Menunggu Disposisi">Menunggu Disposisi</option>
              <option value="Sedang Diproses">Sedang Diproses</option>
              <option value="Selesai">Selesai</option>
              <option value="Diarsipkan">Diarsipkan</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Catatan / Instruksi ({currentUser.roleLabel})
            </label>
            <textarea
              rows={3}
              value={disposisi}
              onChange={(e) => setDisposisi(e.target.value)}
              placeholder="Tuliskan instruksi pimpinan atau catatan tindak lanjut pengolah..."
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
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
              {saving ? 'Menyimpan...' : 'Simpan Disposisi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
