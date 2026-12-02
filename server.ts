import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import dotenv from 'dotenv';
import express, {type NextFunction, type Request, type Response} from 'express';
import multer from 'multer';
import {createServer as createViteServer} from 'vite';
import type {
  ArchiveStatus,
  AuthUser,
  FinalDisposition,
  LetterKind,
  LetterRecord,
  LetterSensitivity,
  ProcessStatus,
  UserRole,
} from './src/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const DEFAULT_ROLE_PASSWORDS: Record<UserRole, string> = {
  sekretaris: process.env.DEFAULT_SEKRETARIS_PASSWORD || '123 sekertaris',
  pimpinan: process.env.DEFAULT_PIMPINAN_PASSWORD || '123 pimpinan',
  pengolah: process.env.DEFAULT_PENGOLAH_PASSWORD || '123 pengolah',
  arsiparis: process.env.DEFAULT_ARSIPARIS_PASSWORD || '123 arsiparis',
};

const DATA_DIR = path.resolve(__dirname, 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_FILE = path.resolve(DATA_DIR, 'arsiphub-db.json');

interface StoredUser extends AuthUser {
  passwordHash: string;
  passwordSalt: string;
  hasCustomPassword: boolean;
}

interface StoredLetter extends LetterRecord {
  storedFileName: string | null;
}

interface DatabaseState {
  version: number;
  updatedAt: string;
  users: StoredUser[];
  letters: StoredLetter[];
}

interface SessionPayload {
  userId: string;
  username: string;
  role: UserRole;
  exp: number;
}

interface AuthedRequest extends Request {
  authUser?: AuthUser;
}

const VALID_KINDS: readonly LetterKind[] = ['masuk', 'keluar'];
const VALID_SENSITIVITIES: readonly LetterSensitivity[] = [
  'Biasa',
  'Penting',
  'Segera',
  'Rahasia',
];
const VALID_PROCESS_STATUSES: readonly ProcessStatus[] = [
  'Menunggu Disposisi',
  'Sedang Diproses',
  'Selesai',
  'Diarsipkan',
];
const VALID_FINAL_DISPOSITIONS: readonly FinalDisposition[] = [
  'Musnah',
  'Permanen',
  'Dinilai Kembali',
];
const VALID_ARCHIVE_STATUSES: readonly ArchiveStatus[] = [
  'Aktif',
  'Inaktif',
  'Siap Dimusnahkan',
  'Diperbaiki',
  'Dimusnahkan',
];

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'text/plain',
  'text/csv',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const EXT_TO_MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.doc': 'application/msword',
  '.docx':
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

function ensureDirectories() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, {recursive: true});
  }
}

function hashPassword(password: string, salt?: string) {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, usedSalt, 64).toString('hex');
  return {salt: usedSalt, hash: derived};
}

function verifyPassword(password: string, salt: string, expectedHash: string) {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expectedBuf);
}

function signToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url',
  );
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as SessionPayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function buildValidPdfBuffer(lines: string[]): Buffer {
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

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamBody, 'utf8')} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

function createSeedDatabase(): DatabaseState {
  ensureDirectories();
  const now = new Date().toISOString();

  const defaultCreds = (
    username: string,
    displayName: string,
    role: UserRole,
    roleLabel: string,
    unit: string,
  ): StoredUser => {
    const {salt, hash} = hashPassword(DEFAULT_ROLE_PASSWORDS[role]);
    return {
      id: `usr-${role}`,
      username,
      displayName,
      role,
      roleLabel,
      unit,
      passwordHash: hash,
      passwordSalt: salt,
      hasCustomPassword: false,
    };
  };

  const users: StoredUser[] = [
    defaultCreds(
      'sekretaris1',
      'Sekretaris Tata Usaha',
      'sekretaris',
      'Sekretaris',
      'Subbagian Persuratan & Umum',
    ),
    defaultCreds(
      'pimpinan1',
      'Pimpinan Instansi',
      'pimpinan',
      'Pimpinan',
      'Direktorat Utama',
    ),
    defaultCreds(
      'pengolah1',
      'Staf Unit Pengolah',
      'pengolah',
      'Pengolah',
      'Bidang Operasional & Tindak Lanjut',
    ),
    defaultCreds(
      'arsiparis1',
      'Arsiparis Muda',
      'arsiparis',
      'Arsiparis',
      'Unit Kearsipan & Penyusutan',
    ),
  ];

  const seedSpecs: Array<
    Omit<StoredLetter, 'storedFileName' | 'fileName' | 'mimeType' | 'fileSize' | 'hasFile'> & {
      pdfFileName: string;
      pdfLines: string[];
    }
  > = [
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
      disposisi: 'Mohon Unit Pengolah hadir dan siapkan paparan kesiapan arsip digital.',
      tujuanDisposisi: 'Unit Pengolah',
      statusProses: 'Sedang Diproses',
      tahunMulai: 2026,
      masaRetensiTahun: 5,
      tahunMusnah: 2031,
      nasibAkhir: 'Musnah',
      statusArsip: 'Aktif',
      catatanArsiparis: 'Retensi aktif 2 tahun, inaktif 3 tahun sesuai JRA Umum.',
      createdBy: 'sekretaris1',
      updatedBy: 'pimpinan1',
      createdAt: '2026-11-25T08:30:00.000Z',
      updatedAt: '2026-11-26T09:15:00.000Z',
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
      id: 'ltr-2026-002',
      jenis: 'masuk',
      nomorSurat: '005/BKD-KEU/XI/2026',
      tanggalSurat: '2026-11-28',
      tanggalDiterima: '2026-11-29',
      asalTujuan: 'Badan Keuangan Daerah',
      perihal: 'Permintaan Verifikasi Laporan Realisasi Anggaran Triwulan IV',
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
      catatanArsiparis: 'Dokumen pertanggungjawaban keuangan bernilai guna permanen.',
      createdBy: 'sekretaris1',
      updatedBy: 'sekretaris1',
      createdAt: '2026-11-29T10:05:00.000Z',
      updatedAt: '2026-11-29T10:05:00.000Z',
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
      id: 'ltr-2021-003',
      jenis: 'masuk',
      nomorSurat: '800/041/SDM/III/2021',
      tanggalSurat: '2021-03-14',
      tanggalDiterima: '2021-03-15',
      asalTujuan: 'Biro Kepegawaian Pusat',
      perihal: 'Pemberitahuan Jadwal Pembaruan Data Cuti Tahunan Pegawai 2021',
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
      catatanArsiparis: 'Masa retensi 2021-2026 telah terpenuhi. Siap dinilai untuk pemusnahan.',
      createdBy: 'sekretaris1',
      updatedBy: 'arsiparis1',
      createdAt: '2021-03-15T09:00:00.000Z',
      updatedAt: '2026-11-20T14:20:00.000Z',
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
      id: 'ltr-2026-004',
      jenis: 'keluar',
      nomorSurat: '019/SK-TU/XI/2026',
      tanggalSurat: '2026-11-27',
      tanggalDiterima: '2026-11-27',
      asalTujuan: 'Arsip Nasional Republik Indonesia (ANRI)',
      perihal: 'Penyampaian Daftar Usulan Pemusnahan Arsip Inaktif Tahun 2026',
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

  const letters: StoredLetter[] = seedSpecs.map((spec) => {
    const storedName = `${spec.id}.pdf`;
    const targetPath = path.resolve(UPLOADS_DIR, storedName);
    const pdfBuf = buildValidPdfBuffer(spec.pdfLines);
    fs.writeFileSync(targetPath, pdfBuf);

    const {pdfFileName, pdfLines: _omit, ...rest} = spec;
    return {
      ...rest,
      storedFileName: storedName,
      fileName: pdfFileName,
      mimeType: 'application/pdf',
      fileSize: pdfBuf.length,
      hasFile: true,
    };
  });

  const db: DatabaseState = {
    version: 1,
    updatedAt: now,
    users,
    letters,
  };
  saveDatabase(db);
  return db;
}

function saveDatabase(db: DatabaseState) {
  ensureDirectories();
  const tempPath = `${DB_FILE}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tempPath, DB_FILE);
}

function loadDatabase(): DatabaseState {
  ensureDirectories();
  if (!fs.existsSync(DB_FILE)) {
    return createSeedDatabase();
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as DatabaseState;
    if (!Array.isArray(parsed.users) || !Array.isArray(parsed.letters)) {
      return createSeedDatabase();
    }
    let changed = false;
    for (const user of parsed.users) {
      if (!user.hasCustomPassword) {
        const expectedDefault = DEFAULT_ROLE_PASSWORDS[user.role];
        if (
          expectedDefault &&
          !verifyPassword(expectedDefault, user.passwordSalt, user.passwordHash)
        ) {
          const {salt, hash} = hashPassword(expectedDefault);
          user.passwordSalt = salt;
          user.passwordHash = hash;
          changed = true;
        }
      }
    }
    if (changed) {
      saveDatabase(parsed);
    }
    return parsed;
  } catch {
    return createSeedDatabase();
  }
}

let dbState: DatabaseState = loadDatabase();

function bumpVersion() {
  dbState.version += 1;
  dbState.updatedAt = new Date().toISOString();
  saveDatabase(dbState);
}

function sanitizePublicUser(user: StoredUser): AuthUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    roleLabel: user.roleLabel,
    unit: user.unit,
  };
}

function sanitizePublicLetter(letter: StoredLetter): LetterRecord {
  const {storedFileName: _omit, ...rest} = letter;
  return rest;
}

function normalizeUsername(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, '');
  const aliases: Record<string, string> = {
    sekretaris: 'sekretaris1',
    sekertaris: 'sekretaris1',
    sekertaris1: 'sekretaris1',
    pimpinan: 'pimpinan1',
    pengolah: 'pengolah1',
    pengelolah: 'pengolah1',
    pengelolah1: 'pengolah1',
    arsiparis: 'arsiparis1',
  };
  return aliases[cleaned] || cleaned;
}

function safeUploadPath(storedFileName: string): string | null {
  if (!storedFileName || storedFileName.includes('..') || storedFileName.includes('/') || storedFileName.includes('\\')) {
    return null;
  }
  const resolved = path.resolve(UPLOADS_DIR, storedFileName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

function removeStoredFile(storedFileName: string | null) {
  if (!storedFileName) return;
  const fullPath = safeUploadPath(storedFileName);
  if (fullPath && fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // Ignore cleanup error on missing/locked file
    }
  }
}

function resolveMimeType(file: Express.Multer.File): string {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (EXT_TO_MIME[ext]) {
    return EXT_TO_MIME[ext];
  }
  if (file.mimetype && ALLOWED_MIME_TYPES.has(file.mimetype)) {
    return file.mimetype;
  }
  return 'application/octet-stream';
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ALLOWED_MIME_TYPES.has(file.mimetype) || Boolean(EXT_TO_MIME[ext])) {
      cb(null, true);
      return;
    }
    cb(
      new Error(
        'Format file tidak didukung. Gunakan PDF, JPG, PNG, WEBP, GIF, TXT, CSV, atau DOC/DOCX.',
      ),
    );
  },
});

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({error: 'Sesi tidak valid. Silakan login kembali.'});
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res
      .status(401)
      .json({error: 'Sesi telah berakhir. Silakan login kembali.'});
    return;
  }
  const user = dbState.users.find((u) => u.id === payload.userId);
  if (!user) {
    res.status(401).json({error: 'Akun pengguna tidak ditemukan.'});
    return;
  }
  req.authUser = sanitizePublicUser(user);
  next();
}

function parseBoundedInt(
  raw: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  const intVal = Math.trunc(num);
  if (intVal < min) return min;
  if (intVal > max) return max;
  return intVal;
}

function parseSafeString(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  return raw.trim().slice(0, maxLen);
}

async function startServer() {
  const app = express();
  app.use(express.json({limit: '2mb'}));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ok: true, version: dbState.version});
  });

  // Public role directory (usernames & labels only, no secrets)
  app.get('/api/auth/roles', (_req, res) => {
    res.json({
      roles: dbState.users.map((u) => ({
        username: u.username,
        displayName: u.displayName,
        role: u.role,
        roleLabel: u.roleLabel,
        unit: u.unit,
        hasCustomPassword: u.hasCustomPassword,
      })),
    });
  });

  // Direct username + password login
  app.post('/api/auth/login', (req, res) => {
    const normalizedUsername = normalizeUsername(req.body?.username);
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';

    if (!normalizedUsername || !password) {
      res
        .status(400)
        .json({error: 'Nama akun dan kata sandi wajib diisi.'});
      return;
    }

    const user = dbState.users.find(
      (u) => normalizeUsername(u.username) === normalizedUsername,
    );

    const candidatePasswords = [password, password.trim()];
    if (user && !user.hasCustomPassword) {
      const compact = password
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '')
        .replace('sekretaris', 'sekertaris')
        .replace('pengelolah', 'pengolah');
      if (compact.startsWith('123') && compact.length > 3) {
        candidatePasswords.push(`123 ${compact.slice(3)}`);
      }
    }

    const passwordMatches =
      user &&
      candidatePasswords.some(
        (cand) =>
          cand.length > 0 &&
          verifyPassword(cand, user.passwordSalt, user.passwordHash),
      );

    if (!user || !passwordMatches) {
      res
        .status(401)
        .json({error: 'Nama akun atau kata sandi tidak sesuai.'});
      return;
    }

    const token = signToken({
      userId: user.id,
      username: user.username,
      role: user.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
    });

    res.json({
      token,
      user: sanitizePublicUser(user),
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({user: req.authUser});
  });

  // Change password (own account, or secretary/archivist setting password for another role)
  app.post(
    '/api/auth/change-password',
    requireAuth,
    (req: AuthedRequest, res) => {
      const currentActor = req.authUser!;
      const targetUsername = normalizeUsername(
        req.body?.targetUsername || currentActor.username,
      );
      const currentPassword =
        typeof req.body?.currentPassword === 'string'
          ? req.body.currentPassword
          : '';
      const newPassword =
        typeof req.body?.newPassword === 'string'
          ? req.body.newPassword.trim()
          : '';

      if (!newPassword || newPassword.length < 3 || newPassword.length > 64) {
        res
          .status(400)
          .json({error: 'Kata sandi baru minimal 3 karakter dan maksimal 64 karakter.'});
        return;
      }

      const actorRecord = dbState.users.find((u) => u.id === currentActor.id);
      if (!actorRecord) {
        res.status(401).json({error: 'Akun aktif tidak valid.'});
        return;
      }

      const isSelf =
        normalizeUsername(actorRecord.username) === targetUsername;
      const canManageOthers =
        currentActor.role === 'arsiparis' ||
        currentActor.role === 'sekretaris';

      if (!isSelf && !canManageOthers) {
        res.status(403).json({
          error:
            'Hanya Sekretaris atau Arsiparis yang dapat mengubah sandi akun peran lain.',
        });
        return;
      }

      if (
        !verifyPassword(
          currentPassword,
          actorRecord.passwordSalt,
          actorRecord.passwordHash,
        )
      ) {
        res
          .status(400)
          .json({error: 'Kata sandi Anda saat ini salah.'});
        return;
      }

      const targetRecord = dbState.users.find(
        (u) => normalizeUsername(u.username) === targetUsername,
      );
      if (!targetRecord) {
        res.status(404).json({error: 'Akun target tidak ditemukan.'});
        return;
      }

      const {salt, hash} = hashPassword(newPassword);
      targetRecord.passwordSalt = salt;
      targetRecord.passwordHash = hash;
      targetRecord.hasCustomPassword = true;
      bumpVersion();

      res.json({
        ok: true,
        message: `Kata sandi untuk akun ${targetRecord.username} berhasil diperbarui.`,
        roles: dbState.users.map((u) => ({
          username: u.username,
          displayName: u.displayName,
          role: u.role,
          roleLabel: u.roleLabel,
          unit: u.unit,
          hasCustomPassword: u.hasCustomPassword,
        })),
      });
    },
  );

  // Sync version endpoint for cross-device automatic updates
  app.get('/api/sync-version', requireAuth, (_req, res) => {
    res.json({
      version: dbState.version,
      updatedAt: dbState.updatedAt,
    });
  });

  // List all letters
  app.get('/api/letters', requireAuth, (_req, res) => {
    const sorted = [...dbState.letters]
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      )
      .map(sanitizePublicLetter);
    res.json({
      version: dbState.version,
      updatedAt: dbState.updatedAt,
      letters: sorted,
    });
  });

  // Upload & create a new letter
  app.post(
    '/api/letters',
    requireAuth,
    (req: AuthedRequest, res: Response, next: NextFunction) => {
      upload.single('file')(req, res, (err) => {
        if (err) {
          res.status(400).json({error: err.message || 'Gagal mengunggah file.'});
          return;
        }
        next();
      });
    },
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const body = req.body || {};

      const jenisRaw = parseSafeString(body.jenis, 20, 'masuk') as LetterKind;
      const jenis: LetterKind = VALID_KINDS.includes(jenisRaw)
        ? jenisRaw
        : 'masuk';

      const nomorSurat = parseSafeString(body.nomorSurat, 120);
      const asalTujuan = parseSafeString(body.asalTujuan, 160);
      const perihal = parseSafeString(body.perihal, 300);

      if (!nomorSurat || !asalTujuan || !perihal) {
        res.status(400).json({
          error: 'Nomor surat, asal/tujuan, dan perihal wajib diisi.',
        });
        return;
      }

      const today = new Date().toISOString().slice(0, 10);
      const tanggalSurat = parseSafeString(body.tanggalSurat, 20, today) || today;
      const tanggalDiterima =
        parseSafeString(body.tanggalDiterima, 20, today) || today;
      const klasifikasi =
        parseSafeString(body.klasifikasi, 120, 'UM.01 - Umum') ||
        'UM.01 - Umum';

      const sifatRaw = parseSafeString(body.sifat, 20, 'Biasa') as LetterSensitivity;
      const sifat: LetterSensitivity = VALID_SENSITIVITIES.includes(sifatRaw)
        ? sifatRaw
        : 'Biasa';

      const defaultYear =
        Number(tanggalSurat.slice(0, 4)) || new Date().getFullYear();
      const tahunMulai = parseBoundedInt(
        body.tahunMulai,
        defaultYear,
        1970,
        2150,
      );
      const masaRetensiTahun = parseBoundedInt(
        body.masaRetensiTahun,
        5,
        0,
        100,
      );
      const tahunMusnah = parseBoundedInt(
        body.tahunMusnah,
        tahunMulai + masaRetensiTahun,
        1970,
        2200,
      );

      const nasibRaw = parseSafeString(
        body.nasibAkhir,
        30,
        'Musnah',
      ) as FinalDisposition;
      const nasibAkhir: FinalDisposition = VALID_FINAL_DISPOSITIONS.includes(
        nasibRaw,
      )
        ? nasibRaw
        : 'Musnah';

      const currentYear = new Date().getFullYear();
      const defaultArchiveStatus: ArchiveStatus =
        currentYear >= tahunMusnah && nasibAkhir === 'Musnah'
          ? 'Siap Dimusnahkan'
          : 'Aktif';

      const statusArsipRaw = parseSafeString(
        body.statusArsip,
        30,
        defaultArchiveStatus,
      ) as ArchiveStatus;
      const statusArsip: ArchiveStatus = VALID_ARCHIVE_STATUSES.includes(
        statusArsipRaw,
      )
        ? statusArsipRaw
        : defaultArchiveStatus;

      const statusProsesRaw = parseSafeString(
        body.statusProses,
        30,
        jenis === 'masuk' ? 'Menunggu Disposisi' : 'Selesai',
      ) as ProcessStatus;
      const statusProses: ProcessStatus = VALID_PROCESS_STATUSES.includes(
        statusProsesRaw,
      )
        ? statusProsesRaw
        : 'Menunggu Disposisi';

      const disposisi = parseSafeString(body.disposisi, 600);
      const tujuanDisposisi = parseSafeString(body.tujuanDisposisi, 120);
      const catatanArsiparis = parseSafeString(body.catatanArsiparis, 600);
      const isiSurat = parseSafeString(body.isiSurat, 4000);

      let storedFileName: string | null = null;
      let fileName: string | null = null;
      let mimeType: string | null = null;
      let fileSize: number | null = null;

      if (req.file) {
        const ext = path.extname(req.file.originalname || '').toLowerCase() || '.bin';
        const safeExt = /^[.a-z0-9]{2,10}$/.test(ext) ? ext : '.bin';
        const generatedName = `${crypto.randomUUID()}${safeExt}`;
        const destPath = safeUploadPath(generatedName);
        if (!destPath) {
          res.status(400).json({error: 'Nama file tidak valid.'});
          return;
        }
        fs.writeFileSync(destPath, req.file.buffer);
        storedFileName = generatedName;
        fileName = req.file.originalname.slice(0, 180) || generatedName;
        mimeType = resolveMimeType(req.file);
        fileSize = req.file.size;
      } else if (isiSurat) {
        const generatedName = `${crypto.randomUUID()}.pdf`;
        const destPath = safeUploadPath(generatedName);
        if (destPath) {
          const wrappedLines: string[] = [
            jenis === 'masuk'
              ? 'ARSIPHUB - DOKUMEN SURAT MASUK'
              : 'ARSIPHUB - SURAT KELUAR RESMI',
            `Nomor Surat : ${nomorSurat}`,
            `Tanggal     : ${tanggalSurat}`,
            `${jenis === 'masuk' ? 'Pengirim' : 'Tujuan'}      : ${asalTujuan}`,
            `Sifat       : ${sifat}`,
            `Perihal     : ${perihal}`,
            '----------------------------------------------------------------',
          ];
          for (const rawLine of isiSurat.split(/\r?\n/)) {
            const trimmed = rawLine.trim();
            if (!trimmed) {
              wrappedLines.push(' ');
              continue;
            }
            for (let i = 0; i < trimmed.length; i += 74) {
              wrappedLines.push(trimmed.slice(i, i + 74));
            }
          }
          const pdfBuf = buildValidPdfBuffer(wrappedLines.slice(0, 36));
          fs.writeFileSync(destPath, pdfBuf);
          storedFileName = generatedName;
          const safeSlug = nomorSurat.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
          fileName = `surat_${safeSlug || 'dokumen'}.pdf`;
          mimeType = 'application/pdf';
          fileSize = pdfBuf.length;
        }
      }

      const now = new Date().toISOString();
      const created: StoredLetter = {
        id: `ltr-${crypto.randomUUID().slice(0, 8)}`,
        jenis,
        nomorSurat,
        tanggalSurat,
        tanggalDiterima,
        asalTujuan,
        perihal,
        klasifikasi,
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
        storedFileName,
        fileName,
        mimeType,
        fileSize,
        hasFile: Boolean(storedFileName),
        createdBy: actor.username,
        updatedBy: actor.username,
        createdAt: now,
        updatedAt: now,
      };

      dbState.letters.unshift(created);
      bumpVersion();

      res.status(201).json({
        letter: sanitizePublicLetter(created),
        version: dbState.version,
      });
    },
  );

  // Update letter metadata, disposition, retention schedule, repair status, or replace file
  app.patch(
    '/api/letters/:id',
    requireAuth,
    (req: AuthedRequest, res: Response, next: NextFunction) => {
      upload.single('file')(req, res, (err) => {
        if (err) {
          res.status(400).json({error: err.message || 'Gagal mengunggah file.'});
          return;
        }
        next();
      });
    },
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const letter = dbState.letters.find((l) => l.id === req.params.id);
      if (!letter) {
        res.status(404).json({error: 'Surat atau arsip tidak ditemukan.'});
        return;
      }

      const body = req.body || {};

      if (typeof body.jenis === 'string' && VALID_KINDS.includes(body.jenis as LetterKind)) {
        letter.jenis = body.jenis as LetterKind;
      }
      if (typeof body.nomorSurat === 'string' && body.nomorSurat.trim()) {
        letter.nomorSurat = parseSafeString(body.nomorSurat, 120, letter.nomorSurat);
      }
      if (typeof body.tanggalSurat === 'string' && body.tanggalSurat.trim()) {
        letter.tanggalSurat = parseSafeString(body.tanggalSurat, 20, letter.tanggalSurat);
      }
      if (typeof body.tanggalDiterima === 'string' && body.tanggalDiterima.trim()) {
        letter.tanggalDiterima = parseSafeString(body.tanggalDiterima, 20, letter.tanggalDiterima);
      }
      if (typeof body.asalTujuan === 'string' && body.asalTujuan.trim()) {
        letter.asalTujuan = parseSafeString(body.asalTujuan, 160, letter.asalTujuan);
      }
      if (typeof body.perihal === 'string' && body.perihal.trim()) {
        letter.perihal = parseSafeString(body.perihal, 300, letter.perihal);
      }
      if (typeof body.klasifikasi === 'string' && body.klasifikasi.trim()) {
        letter.klasifikasi = parseSafeString(body.klasifikasi, 120, letter.klasifikasi);
      }
      if (
        typeof body.sifat === 'string' &&
        VALID_SENSITIVITIES.includes(body.sifat as LetterSensitivity)
      ) {
        letter.sifat = body.sifat as LetterSensitivity;
      }

      // Disposition & processing updates (Pimpinan, Pengolah, Sekretaris, Arsiparis)
      if (typeof body.disposisi === 'string') {
        letter.disposisi = parseSafeString(body.disposisi, 600);
      }
      if (typeof body.tujuanDisposisi === 'string') {
        letter.tujuanDisposisi = parseSafeString(body.tujuanDisposisi, 120);
      }
      if (
        typeof body.statusProses === 'string' &&
        VALID_PROCESS_STATUSES.includes(body.statusProses as ProcessStatus)
      ) {
        letter.statusProses = body.statusProses as ProcessStatus;
      }

      // Retention & archive repair updates (especially Arsiparis)
      if (body.tahunMulai !== undefined) {
        letter.tahunMulai = parseBoundedInt(
          body.tahunMulai,
          letter.tahunMulai,
          1970,
          2150,
        );
      }
      if (body.tahunMusnah !== undefined) {
        letter.tahunMusnah = parseBoundedInt(
          body.tahunMusnah,
          letter.tahunMusnah,
          1970,
          2200,
        );
        letter.masaRetensiTahun = Math.max(
          0,
          letter.tahunMusnah - letter.tahunMulai,
        );
      } else if (body.masaRetensiTahun !== undefined) {
        letter.masaRetensiTahun = parseBoundedInt(
          body.masaRetensiTahun,
          letter.masaRetensiTahun,
          0,
          100,
        );
        letter.tahunMusnah = letter.tahunMulai + letter.masaRetensiTahun;
      }

      if (
        typeof body.nasibAkhir === 'string' &&
        VALID_FINAL_DISPOSITIONS.includes(body.nasibAkhir as FinalDisposition)
      ) {
        letter.nasibAkhir = body.nasibAkhir as FinalDisposition;
      }
      if (
        typeof body.statusArsip === 'string' &&
        VALID_ARCHIVE_STATUSES.includes(body.statusArsip as ArchiveStatus)
      ) {
        letter.statusArsip = body.statusArsip as ArchiveStatus;
      }
      if (typeof body.catatanArsiparis === 'string') {
        letter.catatanArsiparis = parseSafeString(body.catatanArsiparis, 600);
      }

      // Replace attachment if a repaired/new file was uploaded
      if (req.file) {
        const ext = path.extname(req.file.originalname || '').toLowerCase() || '.bin';
        const safeExt = /^[.a-z0-9]{2,10}$/.test(ext) ? ext : '.bin';
        const generatedName = `${crypto.randomUUID()}${safeExt}`;
        const destPath = safeUploadPath(generatedName);
        if (!destPath) {
          res.status(400).json({error: 'Nama file tidak valid.'});
          return;
        }
        fs.writeFileSync(destPath, req.file.buffer);
        removeStoredFile(letter.storedFileName);
        letter.storedFileName = generatedName;
        letter.fileName = req.file.originalname.slice(0, 180) || generatedName;
        letter.mimeType = resolveMimeType(req.file);
        letter.fileSize = req.file.size;
        letter.hasFile = true;
      }

      letter.updatedBy = actor.username;
      letter.updatedAt = new Date().toISOString();
      bumpVersion();

      res.json({
        letter: sanitizePublicLetter(letter),
        version: dbState.version,
      });
    },
  );

  // Stream / view uploaded file securely with proper Content-Type
  app.get('/api/letters/:id/file', requireAuth, (req: AuthedRequest, res) => {
    const letter = dbState.letters.find((l) => l.id === req.params.id);
    if (!letter || !letter.storedFileName) {
      res.status(404).json({error: 'Lampiran file tidak ditemukan.'});
      return;
    }

    const fullPath = safeUploadPath(letter.storedFileName);
    if (!fullPath || !fs.existsSync(fullPath)) {
      res.status(404).json({error: 'File fisik tidak tersedia di server.'});
      return;
    }

    const download = req.query.download === '1';
    const safeName = (letter.fileName || 'dokumen').replace(/["\r\n]/g, '_');
    res.setHeader(
      'Content-Type',
      letter.mimeType || 'application/octet-stream',
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename="${safeName}"`,
    );
    res.sendFile(fullPath);
  });

  // Delete letter permanently (and remove stored file)
  app.delete('/api/letters/:id', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const idx = dbState.letters.findIndex((l) => l.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({error: 'Surat tidak ditemukan.'});
      return;
    }

    const target = dbState.letters[idx];
    const canDelete =
      actor.role === 'sekretaris' ||
      actor.role === 'arsiparis' ||
      target.createdBy === actor.username;

    if (!canDelete) {
      res.status(403).json({
        error:
          'Penghapusan permanen hanya dapat dilakukan oleh Sekretaris, Arsiparis, atau pengunggah surat.',
      });
      return;
    }

    removeStoredFile(target.storedFileName);
    dbState.letters.splice(idx, 1);
    bumpVersion();

    res.json({
      ok: true,
      deletedId: target.id,
      version: dbState.version,
    });
  });

  // Vite dev middleware or production static serving
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');
  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ArsipHub server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ArsipHub server:', err);
  process.exit(1);
});
