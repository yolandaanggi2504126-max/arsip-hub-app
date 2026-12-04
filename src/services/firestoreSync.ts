import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {isDeterministicSeedLetterId} from '../data/seedLetters';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {LetterRecord} from '../types';

const WORKSPACE_ID = 'arsiphub-main';
const CHUNK_CHAR_LIMIT = 450000;
const MAX_CHUNKS = 20;

export interface CloudLetterRecord extends LetterRecord {
  chunkCount?: number;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.length > 0) {
    return val;
  }
  return new Date().toISOString();
}

function mapDocToLetter(raw: Record<string, unknown>): CloudLetterRecord {
  return {
    id: String(raw.id || ''),
    jenis: raw.jenis === 'keluar' ? 'keluar' : 'masuk',
    nomorSurat: String(raw.nomorSurat || ''),
    tanggalSurat: String(raw.tanggalSurat || ''),
    tanggalDiterima: String(raw.tanggalDiterima || ''),
    asalTujuan: String(raw.asalTujuan || ''),
    perihal: String(raw.perihal || ''),
    klasifikasi: String(raw.klasifikasi || ''),
    sifat: (raw.sifat as LetterRecord['sifat']) || 'Biasa',
    disposisi: String(raw.disposisi || ''),
    tujuanDisposisi: String(raw.tujuanDisposisi || ''),
    statusProses:
      (raw.statusProses as LetterRecord['statusProses']) || 'Menunggu Disposisi',
    tahunMulai: Number(raw.tahunMulai) || new Date().getFullYear(),
    masaRetensiTahun: Number(raw.masaRetensiTahun) || 5,
    tahunMusnah: Number(raw.tahunMusnah) || new Date().getFullYear() + 5,
    nasibAkhir: (raw.nasibAkhir as LetterRecord['nasibAkhir']) || 'Musnah',
    statusArsip: (raw.statusArsip as LetterRecord['statusArsip']) || 'Aktif',
    catatanArsiparis: String(raw.catatanArsiparis || ''),
    fileName: typeof raw.fileName === 'string' ? raw.fileName : null,
    mimeType: typeof raw.mimeType === 'string' ? raw.mimeType : null,
    fileSize: typeof raw.fileSize === 'number' ? raw.fileSize : null,
    hasFile: Boolean(raw.hasFile),
    chunkCount: typeof raw.chunkCount === 'number' ? raw.chunkCount : 0,
    createdBy: String(raw.createdBy || ''),
    updatedBy: String(raw.updatedBy || ''),
    createdAt: toIsoString(raw.createdAt),
    updatedAt: toIsoString(raw.updatedAt),
  };
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function subscribeLettersFromFirestore(
  onUpdate: (letters: CloudLetterRecord[]) => void,
  onError?: (err: unknown) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'letters'),
    where('sharedWorkspace', '==', WORKSPACE_ID),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapDocToLetter(d.data()))
        .sort((a, b) => {
          const diff =
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
          if (Math.abs(diff) > 2000) return diff;
          const dateDiff = b.tanggalSurat.localeCompare(a.tanggalSurat);
          if (dateDiff !== 0) return dateDiff;
          return a.id.localeCompare(b.id);
        });
      onUpdate(items);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, 'letters');
      }
    },
  );
}

async function uploadAttachmentChunksToFirestore(
  letterId: string,
  buffer: ArrayBuffer,
  uid: string,
): Promise<number> {
  const base64 = arrayBufferToBase64(buffer);
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += CHUNK_CHAR_LIMIT) {
    chunks.push(base64.slice(i, i + CHUNK_CHAR_LIMIT));
  }
  if (chunks.length > MAX_CHUNKS) {
    throw new Error('Ukuran berkas melebihi batas penyimpanan cloud (maks 6 MB).');
  }

  for (let i = 0; i < chunks.length; i++) {
    const chunkPath = `letters/${letterId}/chunks/c${i}`;
    try {
      await setDoc(doc(db, 'letters', letterId, 'chunks', `c${i}`), {
        index: i,
        data: chunks[i],
        sharedWorkspace: WORKSPACE_ID,
        authorUid: uid,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, chunkPath);
    }
  }
  return chunks.length;
}

async function clearLetterChunksInFirestore(letterId: string): Promise<void> {
  const chunksCol = collection(db, 'letters', letterId, 'chunks');
  const q = query(chunksCol, where('sharedWorkspace', '==', WORKSPACE_ID));
  try {
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      await deleteDoc(d.ref);
    }
  } catch {
    // Ignore if no chunks exist
  }
}

export async function saveNewLetterToFirestore(
  letter: LetterRecord,
  fileBuffer?: ArrayBuffer | null,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  const base64Len = fileBuffer ? Math.ceil((fileBuffer.byteLength * 4) / 3) : 0;
  const expectedChunks = fileBuffer
    ? Math.min(MAX_CHUNKS, Math.ceil(base64Len / CHUNK_CHAR_LIMIT))
    : 0;

  const docPath = `letters/${letter.id}`;
  try {
    await setDoc(doc(db, 'letters', letter.id), {
      id: letter.id,
      sharedWorkspace: WORKSPACE_ID,
      jenis: letter.jenis,
      nomorSurat: letter.nomorSurat.slice(0, 120),
      tanggalSurat: letter.tanggalSurat.slice(0, 20),
      tanggalDiterima: letter.tanggalDiterima.slice(0, 20),
      asalTujuan: letter.asalTujuan.slice(0, 160),
      perihal: letter.perihal.slice(0, 300),
      klasifikasi: letter.klasifikasi.slice(0, 120),
      sifat: letter.sifat,
      disposisi: (letter.disposisi || '').slice(0, 600),
      tujuanDisposisi: (letter.tujuanDisposisi || '').slice(0, 120),
      statusProses: letter.statusProses,
      tahunMulai: Math.trunc(letter.tahunMulai),
      masaRetensiTahun: Math.trunc(letter.masaRetensiTahun),
      tahunMusnah: Math.trunc(letter.tahunMusnah),
      nasibAkhir: letter.nasibAkhir,
      statusArsip: letter.statusArsip,
      catatanArsiparis: (letter.catatanArsiparis || '').slice(0, 600),
      fileName: letter.fileName ? letter.fileName.slice(0, 180) : null,
      mimeType: letter.mimeType ? letter.mimeType.slice(0, 120) : null,
      fileSize:
        typeof letter.fileSize === 'number' ? Math.trunc(letter.fileSize) : null,
      hasFile: Boolean(fileBuffer && expectedChunks > 0),
      chunkCount: expectedChunks,
      createdBy: letter.createdBy.slice(0, 64),
      updatedBy: letter.updatedBy.slice(0, 64),
      authorUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (fileBuffer && expectedChunks > 0) {
      await uploadAttachmentChunksToFirestore(letter.id, fileBuffer, uid);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateLetterDispositionInFirestore(
  letter: LetterRecord,
): Promise<void> {
  if (!auth.currentUser) return;
  const docPath = `letters/${letter.id}`;
  try {
    await updateDoc(doc(db, 'letters', letter.id), {
      disposisi: (letter.disposisi || '').slice(0, 600),
      tujuanDisposisi: (letter.tujuanDisposisi || '').slice(0, 120),
      statusProses: letter.statusProses,
      updatedBy: letter.updatedBy.slice(0, 64),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function updateLetterRetentionOrRepairInFirestore(
  letter: LetterRecord,
  newFileBuffer?: ArrayBuffer | null,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const docPath = `letters/${letter.id}`;

  let chunkCountUpdate: number | undefined;
  if (newFileBuffer) {
    await clearLetterChunksInFirestore(letter.id);
    chunkCountUpdate = await uploadAttachmentChunksToFirestore(
      letter.id,
      newFileBuffer,
      uid,
    );
  }

  try {
    const payload: Record<string, unknown> = {
      jenis: letter.jenis,
      nomorSurat: letter.nomorSurat.slice(0, 120),
      tanggalSurat: letter.tanggalSurat.slice(0, 20),
      tanggalDiterima: letter.tanggalDiterima.slice(0, 20),
      asalTujuan: letter.asalTujuan.slice(0, 160),
      perihal: letter.perihal.slice(0, 300),
      klasifikasi: letter.klasifikasi.slice(0, 120),
      sifat: letter.sifat,
      tahunMulai: Math.trunc(letter.tahunMulai),
      masaRetensiTahun: Math.trunc(letter.masaRetensiTahun),
      tahunMusnah: Math.trunc(letter.tahunMusnah),
      nasibAkhir: letter.nasibAkhir,
      statusArsip: letter.statusArsip,
      statusProses: letter.statusProses,
      catatanArsiparis: (letter.catatanArsiparis || '').slice(0, 600),
      updatedBy: letter.updatedBy.slice(0, 64),
      updatedAt: serverTimestamp(),
    };

    if (newFileBuffer && chunkCountUpdate !== undefined) {
      payload.fileName = letter.fileName ? letter.fileName.slice(0, 180) : null;
      payload.mimeType = letter.mimeType ? letter.mimeType.slice(0, 120) : null;
      payload.fileSize =
        typeof letter.fileSize === 'number' ? Math.trunc(letter.fileSize) : null;
      payload.hasFile = true;
      payload.chunkCount = chunkCountUpdate;
    }

    await updateDoc(doc(db, 'letters', letter.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteLetterFromFirestore(letterId: string): Promise<void> {
  if (!auth.currentUser) return;
  const docPath = `letters/${letterId}`;
  try {
    await clearLetterChunksInFirestore(letterId);
    await deleteDoc(doc(db, 'letters', letterId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function fetchLetterFileFromFirestore(
  letterId: string,
): Promise<ArrayBuffer | null> {
  if (!auth.currentUser) return null;
  const path = `letters/${letterId}/chunks`;
  try {
    const q = query(
      collection(db, 'letters', letterId, 'chunks'),
      where('sharedWorkspace', '==', WORKSPACE_ID),
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;

    const sorted = snap.docs
      .map((d) => d.data() as {index: number; data: string})
      .sort((a, b) => a.index - b.index);
    const fullBase64 = sorted.map((c) => c.data).join('');
    return base64ToArrayBuffer(fullBase64);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

async function batchSeedMissingLettersToFirestore(
  items: LetterRecord[],
  existingIds: Set<string>,
  uid: string,
): Promise<void> {
  const missing = items.filter((item) => !existingIds.has(item.id));
  if (missing.length === 0) return;

  const BATCH_LIMIT = 200;
  for (let i = 0; i < missing.length; i += BATCH_LIMIT) {
    const slice = missing.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const letter of slice) {
      batch.set(doc(db, 'letters', letter.id), {
        id: letter.id,
        sharedWorkspace: WORKSPACE_ID,
        jenis: letter.jenis,
        nomorSurat: letter.nomorSurat.slice(0, 120),
        tanggalSurat: letter.tanggalSurat.slice(0, 20),
        tanggalDiterima: letter.tanggalDiterima.slice(0, 20),
        asalTujuan: letter.asalTujuan.slice(0, 160),
        perihal: letter.perihal.slice(0, 300),
        klasifikasi: letter.klasifikasi.slice(0, 120),
        sifat: letter.sifat,
        disposisi: (letter.disposisi || '').slice(0, 600),
        tujuanDisposisi: (letter.tujuanDisposisi || '').slice(0, 120),
        statusProses: letter.statusProses,
        tahunMulai: Math.trunc(letter.tahunMulai),
        masaRetensiTahun: Math.trunc(letter.masaRetensiTahun),
        tahunMusnah: Math.trunc(letter.tahunMusnah),
        nasibAkhir: letter.nasibAkhir,
        statusArsip: letter.statusArsip,
        catatanArsiparis: (letter.catatanArsiparis || '').slice(0, 600),
        fileName: letter.fileName ? letter.fileName.slice(0, 180) : null,
        mimeType: letter.mimeType ? letter.mimeType.slice(0, 120) : null,
        fileSize:
          typeof letter.fileSize === 'number'
            ? Math.trunc(letter.fileSize)
            : null,
        hasFile: Boolean(letter.hasFile),
        chunkCount: 0,
        createdBy: letter.createdBy.slice(0, 64),
        updatedBy: letter.updatedBy.slice(0, 64),
        authorUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }
}

export async function seedCloudIfEmpty(
  serverLetters: LetterRecord[],
  authToken: string,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    const q = query(
      collection(db, 'letters'),
      where('sharedWorkspace', '==', WORKSPACE_ID),
    );
    const existingSnap = await getDocs(q);
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const hasExpandedDataset = existingSnap.docs.some((d) =>
      d.id.startsWith('ltr-db-'),
    );
    if (!existingSnap.empty && (hasExpandedDataset || existingSnap.size >= 50)) {
      return;
    }

    const seedRecords = serverLetters.filter((item) =>
      isDeterministicSeedLetterId(item.id),
    );
    const customRecords = serverLetters.filter(
      (item) => !isDeterministicSeedLetterId(item.id) && !existingIds.has(item.id),
    );

    await batchSeedMissingLettersToFirestore(seedRecords, existingIds, uid);

    for (const item of customRecords) {
      let buf: ArrayBuffer | null = null;
      if (item.hasFile) {
        try {
          const res = await fetch(
            `/api/letters/${encodeURIComponent(item.id)}/file`,
            {
              headers: {Authorization: `Bearer ${authToken}`},
            },
          );
          if (res.ok) {
            const ct = res.headers.get('content-type') || '';
            if (!ct.includes('text/html')) {
              buf = await res.arrayBuffer();
            }
          }
        } catch {
          // Ignore file fetch error during seed
        }
      }
      await saveNewLetterToFirestore(item, buf);
    }
  } catch {
    // Seed best-effort only
  }
}

export async function seedStandaloneCloudIfEmpty(
  seedLetters: LetterRecord[],
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    const q = query(
      collection(db, 'letters'),
      where('sharedWorkspace', '==', WORKSPACE_ID),
    );
    const existingSnap = await getDocs(q);
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const hasExpandedDataset = existingSnap.docs.some((d) =>
      d.id.startsWith('ltr-db-'),
    );
    if (!existingSnap.empty && (hasExpandedDataset || existingSnap.size >= 50)) {
      return;
    }

    await batchSeedMissingLettersToFirestore(seedLetters, existingIds, uid);
  } catch {
    // Best-effort seed
  }
}

export interface FirestoreRoleAccountDoc {
  username: string;
  role: 'sekretaris' | 'pimpinan' | 'pengolah' | 'arsiparis';
  roleLabel: string;
  displayName: string;
  unit: string;
  passwordSalt: string;
  passwordHash: string;
  hasCustomPassword: boolean;
}

export async function fetchRoleAccountsFromFirestore(): Promise<
  FirestoreRoleAccountDoc[]
> {
  if (!auth.currentUser) return [];
  try {
    const q = query(
      collection(db, 'roleAccounts'),
      where('sharedWorkspace', '==', WORKSPACE_ID),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        username: String(data.username || d.id),
        role: data.role as FirestoreRoleAccountDoc['role'],
        roleLabel: String(data.roleLabel || ''),
        displayName: String(data.displayName || ''),
        unit: String(data.unit || ''),
        passwordSalt: String(data.passwordSalt || ''),
        passwordHash: String(data.passwordHash || ''),
        hasCustomPassword: Boolean(data.hasCustomPassword),
      };
    });
  } catch {
    return [];
  }
}

export async function saveRoleAccountToFirestore(
  account: FirestoreRoleAccountDoc,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const docPath = `roleAccounts/${account.username}`;
  try {
    await setDoc(doc(db, 'roleAccounts', account.username), {
      username: account.username,
      role: account.role,
      roleLabel: account.roleLabel.slice(0, 40),
      displayName: account.displayName.slice(0, 80),
      unit: account.unit.slice(0, 60),
      passwordSalt: account.passwordSalt.slice(0, 128),
      passwordHash: account.passwordHash.slice(0, 256),
      hasCustomPassword: account.hasCustomPassword,
      sharedWorkspace: WORKSPACE_ID,
      authorUid: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

