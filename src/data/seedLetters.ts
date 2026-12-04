import type {
  ArchiveStatus,
  FinalDisposition,
  LetterKind,
  LetterRecord,
  LetterSensitivity,
  ProcessStatus,
} from '../types.ts';

interface KlasifikasiTemplate {
  code: string;
  shortTag: string;
  masukSubjects: string[];
  keluarSubjects: string[];
  defaultRetentionYears: number;
  defaultNasib: FinalDisposition;
}

const KLASIFIKASI_TEMPLATES: KlasifikasiTemplate[] = [
  {
    code: 'UM.01 - Tata Usaha & Umum',
    shortTag: 'TU',
    masukSubjects: [
      'Pemberitahuan Jadwal Pemeliharaan Gedung Arsip dan Ruang Tata Usaha',
      'Permohonan Peminjaman Ruang Rapat Utama untuk Koordinasi Lintas Bagian',
      'Pengiriman Daftar Inventaris Peralatan Pemindai Dokumen dan ATK Kantor',
      'Surat Edaran Penertiban Penomoran Naskah Dinas Elektronik Tahun Berjalan',
      'Pemberitahuan Pengiriman Paket Dokumen Fisik Surat Tercatat Antar Instansi',
      'Permintaan Data Kebutuhan Sarana Penyimpanan Rak Arsip Baja',
      'Laporan Kesiapan Fasilitas Pelayanan Surat Menyurat Terpadu',
    ],
    keluarSubjects: [
      'Penyampaian Jadwal Piket Layanan Persuratan dan Penerimaan Tamu Dinas',
      'Permohonan Perawatan Rutin Mesin Scanner dan Printer Arsip',
      'Surat Tugas Pengiriman Dokumen Fisik dan Pengambilan Berkas Resmi',
      'Pemberitahuan Perubahan Alamat Korespondensi dan Kontak Resmi Sekretariat',
      'Usulan Pengadaan Boks Arsip Standar ANRI dan Perlengkapan Tata Usaha',
      'Laporan Rekapitulasi Lalu Lintas Surat Masuk dan Keluar Triwulanan',
    ],
    defaultRetentionYears: 3,
    defaultNasib: 'Musnah',
  },
  {
    code: 'HM.01 - Kehumasan & Koordinasi',
    shortTag: 'HM',
    masukSubjects: [
      'Undangan Rapat Koordinasi Integrasi Layanan Informasi Publik Daerah',
      'Permohonan Narasumber Sosialisasi Keterbukaan Informasi dan Dokumentasi',
      'Undangan Forum Sinkronisasi Komunikasi Pimpinan Lintas Perangkat Daerah',
      'Permintaan Data Profil Lembaga untuk Publikasi Direktori Layanan Publik',
      'Undangan Pendampingan Kunjungan Kerja Tim Evaluasi Layanan Digital',
      'Pemberitahuan Pelaksanaan Lokakarya Tata Kelola Media Informasi Resmi',
    ],
    keluarSubjects: [
      'Undangan Rapat Koordinasi Persiapan Publikasi Capaian Kinerja Tahunan',
      'Surat Balasan Konfirmasi Kehadiran Pimpinan pada Forum Koordinasi Daerah',
      'Penyampaian Materi Paparan dan Siaran Pers Kegiatan Instansi',
      'Permohonan Liputan dan Dokumentasi Resmi Peresmian Ruang Arsip Digital',
      'Surat Ucapan Terima Kasih atas Dukungan Kegiatan Sosialisasi Publik',
    ],
    defaultRetentionYears: 5,
    defaultNasib: 'Musnah',
  },
  {
    code: 'KU.02 - Pengelolaan Keuangan',
    shortTag: 'KU',
    masukSubjects: [
      'Permintaan Verifikasi Dokumen Surat Pertanggungjawaban Belanja Operasional',
      'Pemberitahuan Jadwal Rekonsiliasi Laporan Keuangan dan Barang Milik Daerah',
      'Surat Pengantar Penyampaian Hasil Reviu Penyerapan Anggaran Semesteran',
      'Permintaan Kelengkapan Bukti Setoran Pajak dan Realisasi Pembayaran Kontrak',
      'Edaran Batas Akhir Pengajuan Surat Perintah Membayar Akhir Tahun Anggaran',
      'Undangan Desk Evaluasi Penyusunan Rencana Kerja dan Anggaran Perubahan',
    ],
    keluarSubjects: [
      'Penyampaian Laporan Realisasi Anggaran dan Berita Acara Rekonsiliasi Kas',
      'Usulan Pergeseran Rincian Belanja Pemeliharaan Sistem Informasi Kearsipan',
      'Pengiriman Dokumen Pertanggungjawaban Bendahara Pengeluaran Bulanan',
      'Surat Pernyataan Tanggung Jawab Mutlak atas Pelaksanaan Anggaran Unit',
      'Permohonan Penerbitan Surat Pengesahan Pendapatan dan Belanja Instansi',
    ],
    defaultRetentionYears: 10,
    defaultNasib: 'Permanen',
  },
  {
    code: 'KP.03 - Administrasi Kepegawaian',
    shortTag: 'KP',
    masukSubjects: [
      'Pemberitahuan Pemutakhiran Data Riwayat Jabatan dan Cuti Tahunan Pegawai',
      'Undangan Uji Kompetensi Jabatan Fungsional Arsiparis dan Pranata Komputer',
      'Permintaan Usulan Nama Calon Peserta Pendidikan dan Pelatihan Kepemimpinan',
      'Surat Pengantar Penerbitan Pertimbangan Teknis Kenaikan Pangkat Reguler',
      'Edaran Ketentuan Penilaian Kinerja Periodik dan Sasaran Kinerja Pegawai',
      'Pemberitahuan Verifikasi Berkas Pensiun dan Penghargaan Masa Kerja ASN',
    ],
    keluarSubjects: [
      'Pengiriman Usulan Penilaian Angka Kredit Jabatan Fungsional Arsiparis',
      'Surat Rekomendasi Mengikuti Bimbingan Teknis Tata Naskah Dinas Elektronik',
      'Penyampaian Daftar Rekapitulasi Kehadiran dan Pengajuan Cuti Pegawai',
      'Usulan Pembentukan Tim Penilai Kinerja Internal dan Pengelola Disiplin',
      'Surat Keterangan Aktif Bekerja dan Penugasan Staf Unit Pengolah Surat',
    ],
    defaultRetentionYears: 5,
    defaultNasib: 'Dinilai Kembali',
  },
  {
    code: 'OT.01 - Kearsipan & Penyusutan',
    shortTag: 'OT',
    masukSubjects: [
      'Pemberitahuan Jadwal Audit Pengawasan Kearsipan Internal Tingkat Instansi',
      'Permintaan Daftar Pertelaan Arsip Inaktif yang Memasuki Masa Retensi',
      'Undangan Asistensi Penyusunan Jadwal Retensi Arsip dan Klasifikasi Keamanan',
      'Surat Rekomendasi Persetujuan Pemusnahan Arsip yang Tidak Memiliki Nilai Guna',
      'Pedoman Teknis Alih Media Arsip Vital dan Penyelamatan Dokumen Terdampak',
      'Permintaan Laporan Hasil Digitalisasi Naskah Surat Masuk Periode Berjalan',
    ],
    keluarSubjects: [
      'Penyampaian Daftar Arsip Usul Musnah dan Berita Acara Penilaian Panitia',
      'Laporan Pelaksanaan Alih Media dan Restorasi Berkas Arsip Bernilai Guna',
      'Penyerahan Salinan Arsip Statis Terpilih kepada Lembaga Kearsipan Daerah',
      'Permohonan Pertimbangan Teknis Jadwal Retensi Arsip Substantif Baru',
      'Penyampaian Hasil Penataan Boks Arsip Inaktif pada Depo Penyimpanan',
    ],
    defaultRetentionYears: 5,
    defaultNasib: 'Permanen',
  },
  {
    code: 'HK.01 - Produk Hukum & Peraturan',
    shortTag: 'HK',
    masukSubjects: [
      'Permintaan Masukan Harmonisasi Rancangan Peraturan tentang Tata Naskah Dinas',
      'Penyampaian Salinan Keputusan Bersama tentang Pengamanan Informasi Rahasia',
      'Undangan Pembahasan Telaah Hukum Perjanjian Kerja Sama Layanan Digital',
      'Pemberitahuan Hasil Fasilitasi Standar Operasional Prosedur Penanganan Surat',
      'Permohonan Verifikasi Legalitas Naskah Nota Kesepahaman Antar Lembaga',
    ],
    keluarSubjects: [
      'Penyampaian Draf Akhir Keputusan Pimpinan tentang Tim Pengelola ArsipHub',
      'Surat Pengantar Permohonan Pendapat Hukum atas Kontrak Pengadaan Sistem',
      'Pengiriman Salinan Resmi Standar Operasional Prosedur Disposisi Elektronik',
      'Balasan Telaah Yuridis atas Rancangan Nota Kesepahaman Kerja Sama Data',
    ],
    defaultRetentionYears: 10,
    defaultNasib: 'Permanen',
  },
];

const EXTERNAL_AGENCIES: Array<{name: string; abbr: string}> = [
  {name: 'Dinas Komunikasi dan Informatika', abbr: 'DISKOMINFO'},
  {name: 'Badan Keuangan Daerah', abbr: 'BKD'},
  {name: 'Biro Kepegawaian Pusat', abbr: 'BKP'},
  {name: 'Arsip Nasional Republik Indonesia (ANRI)', abbr: 'ANRI'},
  {name: 'Inspektorat Jenderal Daerah', abbr: 'ITJEN'},
  {name: 'Badan Perencanaan Pembangunan Daerah (Bappeda)', abbr: 'BAPPEDA'},
  {name: 'Dinas Perpustakaan dan Kearsipan Provinsi', abbr: 'DISPUSIP'},
  {name: 'Badan Kepegawaian Negara (BKN)', abbr: 'BKN'},
  {name: 'Kantor Pelayanan Perbendaharaan Negara (KPPN)', abbr: 'KPPN'},
  {name: 'Sekretariat Daerah Provinsi', abbr: 'SETDA'},
  {name: 'Dinas Pendidikan dan Kebudayaan', abbr: 'DISDIKBUD'},
  {name: 'Kementerian Dalam Negeri Republik Indonesia', abbr: 'KEMENDAGRI'},
  {name: 'Badan Pemeriksa Keuangan Perwakilan', abbr: 'BPK'},
  {name: 'Biro Hukum dan Organisasi Sekretariat Wilayah', abbr: 'BIROHK'},
  {name: 'Lembaga Kebijakan Pengadaan Barang/Jasa (LKPP)', abbr: 'LKPP'},
  {name: 'Dinas Pekerjaan Umum dan Penataan Ruang', abbr: 'DPUPR'},
  {name: 'Ombudsman RI Perwakilan Wilayah', abbr: 'OMBUDSMAN'},
  {name: 'Balai Pelatihan Aparatur Sipil Negara', abbr: 'BPASN'},
  {name: 'Pusat Data dan Informasi Kementerian', abbr: 'PUSDATIN'},
  {name: 'Unit Layanan Pengadaan Terpadu Daerah', abbr: 'ULPTD'},
];

const UNIT_PENGOLAH_POOL = [
  'Unit Pengolah',
  'Sekretaris',
  'Arsiparis',
  'Pimpinan',
] as const;

const ROMAN_MONTHS = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
];

const DISPOSISI_NOTES: Record<ProcessStatus, string[]> = {
  'Menunggu Disposisi': [
    'Telah dicatat oleh Sekretariat dan menunggu arahan disposisi Pimpinan.',
    'Menunggu penjadwalan tindak lanjut dan penunjukan penanggung jawab unit.',
    '',
  ],
  'Sedang Diproses': [
    'Mohon Unit Pengolah segera menindaklanjuti dan melaporkan hasilnya minggu ini.',
    'Koordinasikan dengan bagian terkait untuk menyiapkan bahan tanggapan tertulis.',
    'Lakukan verifikasi data pendukung sebelum konsep surat balasan diajukan.',
    'Segera telaah isi surat dan jadwalkan rapat teknis bersama pimpinan unit.',
  ],
  Selesai: [
    'Tindak lanjut telah diselesaikan dan surat balasan resmi telah dikirimkan.',
    'Kegiatan telah terlaksana sesuai instruksi pimpinan; berkas siap diarsipkan.',
    'Verifikasi selesai dengan berita acara terlampir pada naskah dinas.',
  ],
  Diarsipkan: [
    'Proses selesai dan naskah asli beserta lampiran telah ditata dalam arsip aktif/inaktif.',
    'Sudah diregistrasi dalam daftar pertelaan arsip sesuai kode klasifikasi.',
    'Tindak lanjut tuntas dan disimpan sesuai jadwal retensi arsip instansi.',
  ],
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function addDaysIso(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return dt.toISOString().slice(0, 10);
}

function slugFileName(nomorSurat: string, id: string): string {
  const cleaned = nomorSurat
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `${cleaned || id}.pdf`;
}

function buildInitialFourLetters(): LetterRecord[] {
  return [
    {
      id: 'ltr-2026-001',
      jenis: 'masuk',
      nomorSurat: '440/102/DISKOMINFO/XI/2026',
      tanggalSurat: '2026-11-24',
      tanggalDiterima: '2026-11-25',
      asalTujuan: 'Dinas Komunikasi dan Informatika',
      perihal: 'Undangan Rapat Koordinasi Sistem Informasi Kearsipan Terpadu',
      klasifikasi: 'HM.01 - Kehumasan & Koordinasi',
      sifat: 'Penting',
      disposisi:
        'Mohon Unit Pengolah hadir dan siapkan paparan kesiapan arsip digital.',
      tujuanDisposisi: 'Unit Pengolah',
      statusProses: 'Sedang Diproses',
      tahunMulai: 2026,
      masaRetensiTahun: 5,
      tahunMusnah: 2031,
      nasibAkhir: 'Musnah',
      statusArsip: 'Aktif',
      catatanArsiparis:
        'Retensi aktif 2 tahun, inaktif 3 tahun sesuai JRA Umum.',
      fileName: 'surat_masuk_diskominfo_2026.pdf',
      mimeType: 'application/pdf',
      fileSize: 1320,
      hasFile: true,
      createdBy: 'sekretaris1',
      updatedBy: 'pimpinan1',
      createdAt: '2026-11-25T08:30:00.000Z',
      updatedAt: '2026-11-26T09:15:00.000Z',
    },
    {
      id: 'ltr-2026-002',
      jenis: 'masuk',
      nomorSurat: '005/BKD-KEU/XI/2026',
      tanggalSurat: '2026-11-28',
      tanggalDiterima: '2026-11-29',
      asalTujuan: 'Badan Keuangan Daerah',
      perihal: 'Permintaan Verifikasi Laporan Realisasi Anggaran Triwulan IV',
      klasifikasi: 'KU.02 - Pengelolaan Keuangan',
      sifat: 'Segera',
      disposisi: 'Menunggu arahan Pimpinan untuk verifikasi laporan triwulan.',
      tujuanDisposisi: 'Pimpinan',
      statusProses: 'Menunggu Disposisi',
      tahunMulai: 2026,
      masaRetensiTahun: 10,
      tahunMusnah: 2036,
      nasibAkhir: 'Permanen',
      statusArsip: 'Aktif',
      catatanArsiparis:
        'Dokumen pertanggungjawaban keuangan bernilai guna permanen.',
      fileName: 'surat_masuk_verifikasi_anggaran_2026.pdf',
      mimeType: 'application/pdf',
      fileSize: 1180,
      hasFile: true,
      createdBy: 'sekretaris1',
      updatedBy: 'sekretaris1',
      createdAt: '2026-11-29T10:05:00.000Z',
      updatedAt: '2026-11-29T10:05:00.000Z',
    },
    {
      id: 'ltr-2021-003',
      jenis: 'masuk',
      nomorSurat: '800/041/SDM/III/2021',
      tanggalSurat: '2021-03-14',
      tanggalDiterima: '2021-03-15',
      asalTujuan: 'Biro Kepegawaian Pusat',
      perihal:
        'Pemberitahuan Jadwal Pembaruan Data Cuti Tahunan Pegawai 2021',
      klasifikasi: 'KP.03 - Administrasi Kepegawaian',
      sifat: 'Biasa',
      disposisi: 'Sudah ditindaklanjuti oleh bagian kepegawaian.',
      tujuanDisposisi: 'Unit Pengolah',
      statusProses: 'Diarsipkan',
      tahunMulai: 2021,
      masaRetensiTahun: 5,
      tahunMusnah: 2026,
      nasibAkhir: 'Musnah',
      statusArsip: 'Siap Dimusnahkan',
      catatanArsiparis:
        'Masa retensi 2021-2026 telah terpenuhi. Siap dinilai untuk pemusnahan.',
      fileName: 'arsip_cuti_pegawai_2021.pdf',
      mimeType: 'application/pdf',
      fileSize: 1120,
      hasFile: true,
      createdBy: 'sekretaris1',
      updatedBy: 'arsiparis1',
      createdAt: '2021-03-15T09:00:00.000Z',
      updatedAt: '2026-11-20T14:20:00.000Z',
    },
    {
      id: 'ltr-2026-004',
      jenis: 'keluar',
      nomorSurat: '019/SK-TU/XI/2026',
      tanggalSurat: '2026-11-27',
      tanggalDiterima: '2026-11-27',
      asalTujuan: 'Arsip Nasional Republik Indonesia (ANRI)',
      perihal:
        'Penyampaian Daftar Usulan Pemusnahan Arsip Inaktif Tahun 2026',
      klasifikasi: 'OT.01 - Kearsipan & Penyusutan',
      sifat: 'Penting',
      disposisi: 'Tembusan untuk pimpinan dan arsiparis.',
      tujuanDisposisi: 'Arsiparis',
      statusProses: 'Selesai',
      tahunMulai: 2026,
      masaRetensiTahun: 5,
      tahunMusnah: 2031,
      nasibAkhir: 'Permanen',
      statusArsip: 'Aktif',
      catatanArsiparis: 'Surat keluar resmi penyusutan arsip.',
      fileName: 'surat_keluar_usulan_pemusnahan_2026.pdf',
      mimeType: 'application/pdf',
      fileSize: 1160,
      hasFile: true,
      createdBy: 'arsiparis1',
      updatedBy: 'arsiparis1',
      createdAt: '2026-11-27T11:40:00.000Z',
      updatedAt: '2026-11-27T11:40:00.000Z',
    },
  ];
}

let cached250SeedLetters: LetterRecord[] | null = null;

/**
 * Generates a deterministic, realistic institutional dataset of 250 letters
 * (140 surat masuk & 110 surat keluar) spanning 2019–2026 with full classification,
 * processing unit, disposition status, storage date, and retention schedule.
 */
export function buildAll250SeedLetters(): LetterRecord[] {
  if (cached250SeedLetters) {
    return cached250SeedLetters.map((item) => ({...item}));
  }

  const records: LetterRecord[] = [...buildInitialFourLetters()];
  const currentYear = 2026;

  // Remaining 246 records (indices 5..250):
  // 137 masuk + 109 keluar (+ initial 3 masuk & 1 keluar = 140 masuk, 110 keluar)
  for (let idx = 5; idx <= 250; idx++) {
    const seqOffset = idx - 5;
    const isMasuk = seqOffset < 137;
    const jenis: LetterKind = isMasuk ? 'masuk' : 'keluar';

    const klasTemplate =
      KLASIFIKASI_TEMPLATES[(idx * 7 + (isMasuk ? 1 : 3)) % KLASIFIKASI_TEMPLATES.length];
    const agency =
      EXTERNAL_AGENCIES[(idx * 5 + (isMasuk ? 2 : 9)) % EXTERNAL_AGENCIES.length];

    // Spread dates realistically across 2019..2026 (weighted toward 2024–2026)
    const yearDistribution = [
      2026, 2026, 2026, 2025, 2025, 2024, 2023, 2022, 2021, 2020, 2019,
    ];
    const tahun = yearDistribution[(idx * 3) % yearDistribution.length];
    const month =
      tahun === 2026
        ? ((idx * 5) % 11) + 1 // Jan..Nov 2026
        : ((idx * 5) % 12) + 1;
    const day = ((idx * 7) % 27) + 1;

    const tanggalSurat = `${tahun}-${pad2(month)}-${pad2(day)}`;
    const storageDelayDays = isMasuk ? (idx % 3) + 1 : 0;
    const tanggalDiterima = addDaysIso(tanggalSurat, storageDelayDays);

    const romanMonth = ROMAN_MONTHS[month - 1];
    const seqNo = String(100 + idx).padStart(3, '0');
    const nomorSurat = isMasuk
      ? `${klasTemplate.shortTag}.${seqNo}/${agency.abbr}/${romanMonth}/${tahun}`
      : `${seqNo}/SK-${klasTemplate.shortTag}/${romanMonth}/${tahun}`;

    const subjectPool = isMasuk
      ? klasTemplate.masukSubjects
      : klasTemplate.keluarSubjects;
    const baseSubject = subjectPool[(idx + month) % subjectPool.length];
    const perihal = `${baseSubject} (${agency.abbr} ${tahun})`;

    const sensitivities: LetterSensitivity[] = [
      'Biasa',
      'Biasa',
      'Penting',
      'Segera',
      'Rahasia',
    ];
    const sifat = sensitivities[(idx * 3) % sensitivities.length];

    // Processing status & unit pengolah
    let statusProses: ProcessStatus;
    if (tahun <= 2023) {
      statusProses = idx % 3 === 0 ? 'Selesai' : 'Diarsipkan';
    } else if (tahun === 2024 || tahun === 2025) {
      const pool: ProcessStatus[] = ['Diarsipkan', 'Selesai', 'Sedang Diproses'];
      statusProses = pool[idx % pool.length];
    } else if (isMasuk) {
      const pool: ProcessStatus[] = [
        'Menunggu Disposisi',
        'Menunggu Disposisi',
        'Sedang Diproses',
        'Sedang Diproses',
        'Selesai',
        'Diarsipkan',
      ];
      statusProses = pool[idx % pool.length];
    } else {
      const pool: ProcessStatus[] = [
        'Selesai',
        'Selesai',
        'Sedang Diproses',
        'Diarsipkan',
      ];
      statusProses = pool[idx % pool.length];
    }

    const tujuanDisposisi =
      statusProses === 'Menunggu Disposisi'
        ? idx % 2 === 0
          ? 'Pimpinan'
          : 'Sekretaris'
        : UNIT_PENGOLAH_POOL[(idx + (isMasuk ? 0 : 2)) % UNIT_PENGOLAH_POOL.length];

    const dispPool = DISPOSISI_NOTES[statusProses];
    const disposisi = dispPool[idx % dispPool.length];

    // Retention schedule
    const tahunMulai = tahun;
    const retentionOffsets = [3, 5, 5, 10];
    const masaRetensiTahun =
      klasTemplate.defaultRetentionYears === 10
        ? idx % 4 === 0
          ? 5
          : 10
        : retentionOffsets[idx % retentionOffsets.length];
    const tahunMusnah = tahunMulai + masaRetensiTahun;

    const nasibAkhir: FinalDisposition =
      idx % 11 === 0
        ? 'Dinilai Kembali'
        : klasTemplate.defaultNasib === 'Permanen' && idx % 3 !== 0
          ? 'Permanen'
          : 'Musnah';

    let statusArsip: ArchiveStatus = 'Aktif';
    if (tahunMusnah <= currentYear && nasibAkhir === 'Musnah') {
      statusArsip = idx % 4 === 0 ? 'Dimusnahkan' : 'Siap Dimusnahkan';
    } else if (tahun <= 2021 && idx % 7 === 0) {
      statusArsip = 'Diperbaiki';
    } else if (tahun <= 2023) {
      statusArsip = idx % 5 === 0 ? 'Aktif' : 'Inaktif';
    } else if (tahun === 2024 && idx % 3 === 0) {
      statusArsip = 'Inaktif';
    }

    const catatanArsiparis =
      statusArsip === 'Siap Dimusnahkan'
        ? `Masa retensi ${tahunMulai}-${tahunMusnah} telah terpenuhi. Siap dinilai untuk pemusnahan.`
        : statusArsip === 'Dimusnahkan'
          ? `Telah dimusnahkan sesuai Berita Acara Penyusutan Tahun ${tahunMusnah}.`
          : statusArsip === 'Diperbaiki'
            ? 'Berkas fisik telah dialihmediakan dan direstorasi ulang oleh Arsiparis.'
            : statusArsip === 'Inaktif'
              ? `Memasuki masa inaktif di Depo Arsip (retensi hingga ${tahunMusnah}).`
              : `Arsip ${klasTemplate.shortTag} aktif dengan masa simpan ${masaRetensiTahun} tahun (${tahunMulai}-${tahunMusnah}).`;

    const id = `ltr-db-${String(idx).padStart(3, '0')}`;
    const createdBy = isMasuk
      ? 'sekretaris1'
      : idx % 3 === 0
        ? 'arsiparis1'
        : 'pengolah1';
    const updatedBy =
      statusArsip === 'Siap Dimusnahkan' ||
      statusArsip === 'Dimusnahkan' ||
      statusArsip === 'Diperbaiki'
        ? 'arsiparis1'
        : statusProses === 'Sedang Diproses'
          ? 'pimpinan1'
          : createdBy;

    const hour = pad2(8 + (idx % 9));
    const min = pad2((idx * 7) % 60);
    const createdAt = `${tanggalDiterima}T${hour}:${min}:00.000Z`;
    const updatedDay =
      tahun === 2026 ? tanggalDiterima : `${currentYear}-${pad2(month)}-${pad2(day)}`;
    const updatedAt =
      statusArsip !== 'Aktif' && tahun < 2026
        ? `${updatedDay}T${hour}:${min}:00.000Z`
        : createdAt;

    records.push({
      id,
      jenis,
      nomorSurat,
      tanggalSurat,
      tanggalDiterima,
      asalTujuan: agency.name,
      perihal,
      klasifikasi: klasTemplate.code,
      sifat,
      disposisi,
      tujuanDisposisi,
      statusProses,
      tahunMulai,
      masaRetensiTahun,
      tahunMusnah,
      nasibAkhir,
      statusArsip,
      catatanArsiparis,
      fileName: slugFileName(nomorSurat, id),
      mimeType: 'application/pdf',
      fileSize: 1180 + (idx % 340),
      hasFile: true,
      createdBy,
      updatedBy,
      createdAt,
      updatedAt,
    });
  }

  records.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );
  cached250SeedLetters = records;
  return records.map((item) => ({...item}));
}

export function isDeterministicSeedLetterId(id: string): boolean {
  return (
    id === 'ltr-2026-001' ||
    id === 'ltr-2026-002' ||
    id === 'ltr-2021-003' ||
    id === 'ltr-2026-004' ||
    id.startsWith('ltr-db-')
  );
}

export function buildSeedPdfLinesForLetter(letter: LetterRecord): string[] {
  const header =
    letter.jenis === 'masuk'
      ? 'ARSIPHUB - ARSIP SURAT MASUK DIGITAL'
      : 'ARSIPHUB - ARSIP SURAT KELUAR RESMI';

  const wrapField = (label: string, text: string): string[] => {
    const clean = text.trim();
    if (clean.length <= 54) {
      return [`${label}: ${clean}`];
    }
    return [
      `${label}: ${clean.slice(0, 54)}`,
      `              ${clean.slice(54, 114)}`,
    ];
  };

  return [
    header,
    `Nomor Surat   : ${letter.nomorSurat}`,
    `Tanggal Surat : ${letter.tanggalSurat}`,
    `Tgl Simpan    : ${letter.tanggalDiterima}`,
    `${letter.jenis === 'masuk' ? 'Instansi Asal' : 'Instansi Tujuan'}: ${letter.asalTujuan}`,
    `Klasifikasi   : ${letter.klasifikasi}`,
    `Sifat         : ${letter.sifat}`,
    ...wrapField('Perihal      ', letter.perihal),
    '----------------------------------------------------------------',
    `Unit Pengolah : ${letter.tujuanDisposisi || 'Sekretariat / Unit Pengolah'}`,
    `Status Proses : ${letter.statusProses}`,
    ...wrapField(
      'Disposisi    ',
      letter.disposisi || 'Tercatat pada basis data utama ArsipHub.',
    ),
    '----------------------------------------------------------------',
    `Jadwal Retensi: ${letter.tahunMulai} - ${letter.tahunMusnah} (${letter.masaRetensiTahun} tahun)`,
    `Nasib Akhir   : ${letter.nasibAkhir} | Status Arsip: ${letter.statusArsip}`,
    ...(letter.catatanArsiparis
      ? wrapField('Catatan Arsip', letter.catatanArsiparis)
      : []),
    '----------------------------------------------------------------',
    'Dokumen ini terarsip secara digital di Basis Data ArsipHub.',
  ];
}
