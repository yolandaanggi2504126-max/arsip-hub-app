export type UserRole = 'sekretaris' | 'pimpinan' | 'pengolah' | 'arsiparis';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  roleLabel: string;
  unit: string;
}

export type LetterKind = 'masuk' | 'keluar';

export type LetterSensitivity = 'Biasa' | 'Penting' | 'Segera' | 'Rahasia';

export type ProcessStatus =
  | 'Menunggu Disposisi'
  | 'Sedang Diproses'
  | 'Selesai'
  | 'Diarsipkan';

export type FinalDisposition = 'Musnah' | 'Permanen' | 'Dinilai Kembali';

export type ArchiveStatus =
  | 'Aktif'
  | 'Inaktif'
  | 'Siap Dimusnahkan'
  | 'Diperbaiki'
  | 'Dimusnahkan';

export interface LetterRecord {
  id: string;
  jenis: LetterKind;
  nomorSurat: string;
  tanggalSurat: string;
  tanggalDiterima: string;
  asalTujuan: string;
  perihal: string;
  klasifikasi: string;
  sifat: LetterSensitivity;
  disposisi: string;
  tujuanDisposisi: string;
  statusProses: ProcessStatus;
  tahunMulai: number;
  masaRetensiTahun: number;
  tahunMusnah: number;
  nasibAkhir: FinalDisposition;
  statusArsip: ArchiveStatus;
  catatanArsiparis: string;
  fileName: string | null;
  mimeType: string | null;
  fileSize: number | null;
  hasFile: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface RoleAccountSummary {
  username: string;
  displayName: string;
  role: UserRole;
  roleLabel: string;
  unit: string;
  hasCustomPassword: boolean;
}
