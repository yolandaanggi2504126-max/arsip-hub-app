import type {LetterRecord} from '../types';

function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export function buildValidPdfBytes(lines: string[]): Uint8Array {
  const contentOps = [
    'BT',
    '/F1 15 Tf',
    '56 760 Td',
    `(${escapePdfText(lines[0] || 'ARSIPHUB DOKUMEN')}) Tj`,
    '/F1 10 Tf',
    '0 -24 Td',
  ];

  for (let i = 1; i < lines.length; i++) {
    contentOps.push(`(${escapePdfText(lines[i])}) Tj`);
    contentOps.push('0 -18 Td');
  }
  contentOps.push('ET');
  const streamBody = contentOps.join('\n');

  const encoder = new TextEncoder();
  const streamByteLen = encoder.encode(streamBody).byteLength;

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamByteLen} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(encoder.encode(pdf).byteLength);
    pdf += obj;
  }
  const xrefPos = encoder.encode(pdf).byteLength;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return encoder.encode(pdf);
}

export function wrapLetterContentLines(
  letter: Pick<
    LetterRecord,
    | 'jenis'
    | 'nomorSurat'
    | 'tanggalSurat'
    | 'asalTujuan'
    | 'sifat'
    | 'perihal'
    | 'tahunMulai'
    | 'tahunMusnah'
  >,
  isiSurat: string,
): string[] {
  const header =
    letter.jenis === 'masuk'
      ? 'ARSIPHUB - SURAT MASUK DIGITAL'
      : 'ARSIPHUB - SURAT KELUAR RESMI';
  const wrappedBody = isiSurat
    .split(/\r?\n/)
    .flatMap((paragraph) => {
      const words = paragraph.trim().split(/\s+/).filter(Boolean);
      if (words.length === 0) return [' '];
      const out: string[] = [];
      let line = '';
      for (const w of words) {
        if ((line + ' ' + w).trim().length > 76) {
          out.push(line.trim());
          line = w;
        } else {
          line = `${line} ${w}`.trim();
        }
      }
      if (line) out.push(line);
      return out;
    })
    .slice(0, 26);

  return [
    header,
    `Nomor Surat   : ${letter.nomorSurat}`,
    `Tanggal       : ${letter.tanggalSurat}`,
    `${letter.jenis === 'masuk' ? 'Asal Surat' : 'Tujuan'}        : ${letter.asalTujuan}`,
    `Sifat         : ${letter.sifat}`,
    `Perihal       : ${letter.perihal}`,
    '----------------------------------------------------------------',
    ...wrappedBody,
    '----------------------------------------------------------------',
    `Retensi Arsip : ${letter.tahunMulai} - ${letter.tahunMusnah}`,
  ];
}

export interface SeedItemWithPdf {
  letter: LetterRecord;
  pdfBuffer: ArrayBuffer;
}

export function buildStandaloneSeedLetters(): SeedItemWithPdf[] {
  const specs: Array<{
    letter: Omit<LetterRecord, 'fileName' | 'mimeType' | 'fileSize' | 'hasFile'>;
    pdfFileName: string;
    pdfLines: string[];
  }> = [
    {
      letter: {
        id: 'ltr-2026-001',
        jenis: 'masuk',
        nomorSurat: '440/102/DISKOMINFO/XI/2026',
        tanggalSurat: '2026-11-24',
        tanggalDiterima: '2026-11-25',
        asalTujuan: 'Dinas Komunikasi dan Informatika',
        perihal:
          'Undangan Rapat Koordinasi Sistem Informasi Kearsipan Terpadu',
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
        createdBy: 'sekretaris1',
        updatedBy: 'pimpinan1',
        createdAt: '2026-11-25T08:30:00.000Z',
        updatedAt: '2026-11-26T09:15:00.000Z',
      },
      pdfFileName: 'surat_masuk_diskominfo_2026.pdf',
      pdfLines: [
        'PEMERINTAH PROVINSI - DINAS KOMUNIKASI DAN INFORMATIKA',
        'Nomor Surat   : 440/102/DISKOMINFO/XI/2026',
        'Tanggal       : 24 November 2026',
        'Sifat         : Penting',
        'Perihal       : Undangan Rapat Koordinasi Kearsipan Terpadu',
        '----------------------------------------------------------------',
        'Dengan hormat,',
        'Sehubungan dengan integrasi sistem persuratan elektronik dan',
        'jadwal retensi arsip instansi tahun 2026, kami mengundang',
        'perwakilan instansi Bapak/Ibu untuk menghadiri rapat koordinasi',
        'yang akan membahas tata kelola arsip digital lintas unit.',
        '----------------------------------------------------------------',
        'Status Lampiran: Terarsip di ArsipHub (Retensi 2026 - 2031)',
      ],
    },
    {
      letter: {
        id: 'ltr-2026-002',
        jenis: 'masuk',
        nomorSurat: '005/BKD-KEU/XI/2026',
        tanggalSurat: '2026-11-28',
        tanggalDiterima: '2026-11-29',
        asalTujuan: 'Badan Keuangan Daerah',
        perihal:
          'Permintaan Verifikasi Laporan Realisasi Anggaran Triwulan IV',
        klasifikasi: 'KU.02 - Pengelolaan Keuangan',
        sifat: 'Segera',
        disposisi: '',
        tujuanDisposisi: '',
        statusProses: 'Menunggu Disposisi',
        tahunMulai: 2026,
        masaRetensiTahun: 10,
        tahunMusnah: 2036,
        nasibAkhir: 'Permanen',
        statusArsip: 'Aktif',
        catatanArsiparis:
          'Dokumen pertanggungjawaban keuangan bernilai guna permanen.',
        createdBy: 'sekretaris1',
        updatedBy: 'sekretaris1',
        createdAt: '2026-11-29T10:05:00.000Z',
        updatedAt: '2026-11-29T10:05:00.000Z',
      },
      pdfFileName: 'surat_masuk_verifikasi_anggaran_2026.pdf',
      pdfLines: [
        'BADAN KEUANGAN DAERAH',
        'Nomor Surat   : 005/BKD-KEU/XI/2026',
        'Tanggal       : 28 November 2026',
        'Sifat         : Segera',
        'Perihal       : Permintaan Verifikasi Realisasi Anggaran TW IV',
        '----------------------------------------------------------------',
        'Mohon segera melakukan verifikasi dokumen realisasi anggaran',
        'dan mengunggah berita acara rekonsiliasi sebelum penutupan',
        'tahun anggaran berjalan.',
      ],
    },
    {
      letter: {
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
        createdBy: 'sekretaris1',
        updatedBy: 'arsiparis1',
        createdAt: '2021-03-15T09:00:00.000Z',
        updatedAt: '2026-11-20T14:20:00.000Z',
      },
      pdfFileName: 'arsip_cuti_pegawai_2021.pdf',
      pdfLines: [
        'BIRO KEPEGAWAIAN PUSAT',
        'Nomor Surat   : 800/041/SDM/III/2021',
        'Tanggal       : 14 Maret 2021',
        'Perihal       : Pembaruan Data Cuti Tahunan Pegawai 2021',
        '----------------------------------------------------------------',
        'Arsip ini memiliki masa retensi 5 tahun (2021 s.d. 2026).',
        'Status saat ini: Siap Dimusnahkan sesuai Jadwal Retensi Arsip.',
      ],
    },
    {
      letter: {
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
        createdBy: 'arsiparis1',
        updatedBy: 'arsiparis1',
        createdAt: '2026-11-27T11:40:00.000Z',
        updatedAt: '2026-11-27T11:40:00.000Z',
      },
      pdfFileName: 'surat_keluar_usulan_pemusnahan_2026.pdf',
      pdfLines: [
        'ARSIPHUB - SURAT KELUAR RESMI',
        'Nomor Surat   : 019/SK-TU/XI/2026',
        'Tujuan        : Arsip Nasional Republik Indonesia (ANRI)',
        'Tanggal       : 27 November 2026',
        'Perihal       : Daftar Usulan Pemusnahan Arsip Inaktif 2026',
        '----------------------------------------------------------------',
        'Bersama ini kami sampaikan daftar arsip yang telah melewati',
        'masa retensi aktif dan inaktif untuk proses penilaian akhir.',
      ],
    },
  ];

  return specs.map((spec) => {
    const bytes = buildValidPdfBytes(spec.pdfLines);
    const pdfBuffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    return {
      letter: {
        ...spec.letter,
        fileName: spec.pdfFileName,
        mimeType: 'application/pdf',
        fileSize: bytes.byteLength,
        hasFile: true,
      },
      pdfBuffer,
    };
  });
}
