import React, {useEffect, useState} from 'react';
import {
  Archive,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCheck2,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  auth,
  FIREBASE_AUTH_SETTINGS_URL,
  onAuthStateChanged,
  signInWithGooglePopup,
  signOutFirebase,
} from '../firebase';
import {fetchRoleAccountsFromFirestore} from '../services/firestoreSync';
import {
  authenticateStandalone,
  BUILTIN_ROLE_PROFILES,
  fetchApiJsonSafe,
  getStandaloneRoleSummaries,
  normalizeRoleUsername,
  saveSelectedRoleUsername,
  saveVerifiedRoleSession,
  type StandaloneCredentialRecord,
} from '../services/standaloneAuth';
import type {AuthUser, RoleAccountSummary} from '../types';

interface LoginScreenProps {
  onLoginSuccess: (token: string, user: AuthUser) => void;
}

const ROLE_DESCRIPTIONS: Record<string, string> = {
  sekretaris: 'Unggah & registrasi surat masuk/keluar serta kelola lampiran',
  pimpinan: 'Telaah surat masuk dan berikan instruksi disposisi resmi',
  pengolah: 'Tindak lanjuti disposisi dan perbarui status penyelesaian',
  arsiparis: 'Atur tahun retensi, perbaikan arsip, dan pemusnahan berkas',
};

export const LoginScreen: React.FC<LoginScreenProps> = ({onLoginSuccess}) => {
  const [roles, setRoles] = useState<RoleAccountSummary[]>([]);
  const [username, setUsername] = useState('sekretaris1');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [needsAuthorizedDomain, setNeedsAuthorizedDomain] = useState(false);
  const [googleUserLabel, setGoogleUserLabel] = useState<string | null>(() => {
    const u = auth.currentUser;
    if (u && !u.isAnonymous && u.emailVerified) {
      return u.email || u.displayName || 'Akun Google terhubung';
    }
    return null;
  });

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser && !fbUser.isAnonymous && fbUser.emailVerified) {
        setGoogleUserLabel(
          fbUser.email || fbUser.displayName || 'Akun Google terhubung',
        );
      } else {
        setGoogleUserLabel(null);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    let active = true;
    fetchApiJsonSafe('/api/auth/roles').then(async (apiRes) => {
      if (!active) return;
      if (apiRes.available && Array.isArray(apiRes.data.roles)) {
        setRoles(apiRes.data.roles as RoleAccountSummary[]);
        return;
      }
      const fallbackRoles = await getStandaloneRoleSummaries();
      if (active) setRoles(fallbackRoles);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setNeedsAuthorizedDomain(false);
    setLoading(true);

    try {
      // Trigger Google sign-in popup immediately (before any await) if not yet signed in,
      // so browsers never treat the popup as blocked while still enforcing the role password.
      const existingGoogleUser =
        auth.currentUser &&
        !auth.currentUser.isAnonymous &&
        auth.currentUser.emailVerified
          ? auth.currentUser
          : null;

      let verifiedGoogleUser = existingGoogleUser;
      if (!verifiedGoogleUser) {
        const gRes = await signInWithGooglePopup();
        if (!gRes.ok || !gRes.user) {
          setErrorMsg(
            gRes.error ||
              'Login Google diperlukan agar data surat tersimpan di cloud.',
          );
          setNeedsAuthorizedDomain(Boolean(gRes.unauthorizedDomain));
          setLoading(false);
          return;
        }
        verifiedGoogleUser = gRes.user;
      }

      const normalized = normalizeRoleUsername(username);
      saveSelectedRoleUsername(normalized);

      // 1. Check Express server auth if available
      const apiRes = await fetchApiJsonSafe('/api/auth/login', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({username, password}),
      });

      if (apiRes.available) {
        if (!apiRes.ok) {
          setErrorMsg(
            String(
              apiRes.data.error ||
                'Nama akun atau kata sandi peran tidak sesuai.',
            ),
          );
          setLoading(false);
          return;
        }
        saveVerifiedRoleSession(normalized);
        onLoginSuccess(
          String(apiRes.data.token),
          apiRes.data.user as AuthUser,
        );
        return;
      }

      // 2. Standalone / Static mode: verify role password against Firestore + local defaults
      const docs = await fetchRoleAccountsFromFirestore();
      const cloudAccounts: StandaloneCredentialRecord[] = docs.map((d) => ({
        id: `usr-${d.role}`,
        username: d.username,
        displayName: d.displayName,
        role: d.role,
        roleLabel: d.roleLabel,
        unit: d.unit,
        passwordSalt: d.passwordSalt,
        passwordHash: d.passwordHash,
        hasCustomPassword: d.hasCustomPassword,
      }));

      const authResult = await authenticateStandalone(
        username,
        password,
        cloudAccounts,
      );
      if (!authResult.ok) {
        setErrorMsg(authResult.error);
        setLoading(false);
        return;
      }

      saveVerifiedRoleSession(authResult.user.username);
      onLoginSuccess(`google-${verifiedGoogleUser.uid}`, {
        ...authResult.user,
        displayName:
          verifiedGoogleUser.displayName ||
          verifiedGoogleUser.email ||
          authResult.user.displayName,
      });
    } catch {
      setErrorMsg('Gagal memverifikasi akun. Silakan coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  const roleList: RoleAccountSummary[] =
    roles.length > 0
      ? roles
      : BUILTIN_ROLE_PROFILES.map((p) => ({
          username: p.username,
          role: p.role,
          roleLabel: p.roleLabel,
          displayName: p.displayName,
          unit: p.unit,
          hasCustomPassword: false,
        }));

  const normalizedInput = username.trim().toLowerCase().replace(/\s+/g, '');

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Left Institutional Panel */}
      <aside className="lg:w-[44%] bg-slate-900 text-slate-100 p-8 sm:p-12 lg:p-16 flex flex-col justify-between">
        <div className="space-y-12">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center text-white shrink-0">
              <Archive className="w-5 h-5" />
            </div>
            <span className="text-xl font-bold tracking-tight text-white">
              ArsipHub
            </span>
          </div>

          <div className="max-w-md space-y-4">
            <p className="text-xs font-medium tracking-wide text-blue-400">
              Portal Persuratan & Kearsipan Instansi
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
              Kelola surat masuk, disposisi, dan jadwal retensi dalam satu ruang kerja.
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Setiap unggahan dokumen tersimpan langsung di cloud sehingga pratinjau lampiran, pembaruan disposisi, dan penyusutan arsip otomatis sinkron di seluruh perangkat.
            </p>
          </div>
        </div>

        <div className="mt-14 pt-8 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-8 text-sm">
          <div className="flex items-start gap-3.5">
            <FileCheck2 className="w-4 h-4 text-blue-400 mt-1 shrink-0" />
            <div className="space-y-1">
              <p className="font-semibold text-white">Pratinjau Dokumen Langsung</p>
              <p className="text-xs text-slate-400 leading-relaxed">
                PDF, gambar pindai, dan dokumen surat tampil langsung tanpa eror.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3.5">
            <ShieldCheck className="w-4 h-4 text-blue-400 mt-1 shrink-0" />
            <div className="space-y-1">
              <p className="font-semibold text-white">Sandi Peran + Google Cloud</p>
              <p className="text-xs text-slate-400 leading-relaxed">
                Verifikasi kata sandi peran sekaligus tersambung otomatis ke akun Google Anda.
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* Right Login Panel */}
      <main className="flex-1 flex items-center justify-center p-6 sm:p-12 lg:p-16">
        <div className="w-full max-w-lg space-y-7">
          <div className="space-y-2">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              Masuk ke Akun Peran
            </h2>
            <p className="text-sm text-slate-500 leading-relaxed">
              Pilih peran akses, masukkan kata sandi peran, dan akun Google akan terhubung otomatis untuk sinkronisasi lintas perangkat.
            </p>
          </div>

          {googleUserLabel && (
            <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="truncate">
                  Google terhubung otomatis:{' '}
                  <strong className="font-semibold">{googleUserLabel}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => signOutFirebase()}
                className="text-emerald-800 hover:text-emerald-950 font-semibold underline shrink-0"
              >
                Ganti Google
              </button>
            </div>
          )}

          {/* Role Quick Selector Grid */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-600">
              Pilih Peran Akses
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {roleList.map((item) => {
                const selected = normalizedInput === item.username;
                return (
                  <button
                    key={item.username}
                    type="button"
                    onClick={() => {
                      setUsername(item.username);
                      saveSelectedRoleUsername(item.username);
                      setErrorMsg('');
                    }}
                    className={`text-left p-4 rounded-xl border transition-colors space-y-1.5 ${
                      selected
                        ? 'border-blue-600 bg-blue-50/70 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {item.roleLabel}
                      </span>
                      <span className="font-mono text-xs text-slate-500">
                        {item.username}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      {ROLE_DESCRIPTIONS[item.role] || item.unit}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleSubmit} autoComplete="off" className="space-y-5">
            <div className="space-y-1.5">
              <label
                htmlFor="login-username"
                className="block text-sm font-medium text-slate-700"
              >
                Nama Akun
              </label>
              <div className="relative">
                <UserCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-username"
                  type="text"
                  autoComplete="off"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Contoh: sekretaris1"
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-slate-700"
              >
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="w-full pl-10 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700 leading-relaxed space-y-2.5"
              >
                <p>{errorMsg}</p>
                {needsAuthorizedDomain && (
                  <a
                    href={FIREBASE_AUTH_SETTINGS_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center px-3 py-1.5 rounded-lg bg-red-700 text-white font-semibold hover:bg-red-800"
                  >
                    Tambahkan Domain di Firebase Settings
                  </a>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 py-3 px-5 bg-blue-700 hover:bg-blue-800 disabled:bg-blue-400 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
            >
              <span>
                {loading
                  ? 'Memverifikasi Sandi & Google...'
                  : googleUserLabel
                    ? 'Masuk ke Workspace'
                    : 'Masuk dengan Sandi & Google'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
