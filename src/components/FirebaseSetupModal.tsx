import { useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2, X } from 'lucide-react';
import { getAdminEmail, getCloudinaryConfig, saveRuntimeConfig } from '../lib/firebase';
import type { FirebaseConfigInput } from '../types/deal';

interface FirebaseSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConnected: () => void;
}

function parseFirebaseConfigInput(raw: string): FirebaseConfigInput | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Try direct JSON first
  try {
    const parsed = JSON.parse(trimmed) as FirebaseConfigInput;
    if (parsed?.apiKey && parsed?.projectId && parsed?.appId) return parsed;
  } catch {
    // Fallback: extract JS object fields from Firebase Console snippet (`const firebaseConfig = { ... };`)
  }

  const keys = [
    'apiKey',
    'authDomain',
    'projectId',
    'storageBucket',
    'messagingSenderId',
    'appId',
    'databaseId',
    'firestoreDatabaseId',
  ] as const;

  const extracted: Record<string, string> = {};
  for (const key of keys) {
    const regex = new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`);
    const match = trimmed.match(regex);
    if (match?.[1]) {
      extracted[key] = match[1].trim();
    }
  }

  if (extracted.apiKey && extracted.authDomain && extracted.projectId && extracted.appId) {
    return extracted as unknown as FirebaseConfigInput;
  }
  return null;
}

export function FirebaseSetupModal({ isOpen, onClose, onConnected }: FirebaseSetupModalProps) {
  const existingCloudinary = getCloudinaryConfig();
  const [configText, setConfigText] = useState('');
  const [adminEmail, setAdminEmail] = useState(getAdminEmail());
  const [cloudName, setCloudName] = useState(existingCloudinary.cloudName);
  const [uploadPreset, setUploadPreset] = useState(existingCloudinary.uploadPreset);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setError('');

    const parsedConfig = parseFirebaseConfigInput(configText);
    if (!parsedConfig) {
      setError('Paste a valid Firebase config JSON or snippet containing apiKey, authDomain, projectId, and appId.');
      return;
    }

    const cleanEmail = adminEmail.trim().toLowerCase();
    if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(cleanEmail)) {
      setError('Enter a valid Admin Gmail address.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/setup-firebase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firebaseConfig: parsedConfig,
          adminEmail: cleanEmail,
          cloudinaryCloudName: cloudName.trim(),
          cloudinaryUploadPreset: uploadPreset.trim(),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Could not save .env configuration.');
      }

      saveRuntimeConfig({
        firebaseConfig: parsedConfig,
        adminEmail: cleanEmail,
        cloudinaryCloudName: cloudName.trim(),
        cloudinaryUploadPreset: uploadPreset.trim(),
      });

      onConnected();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect Firebase.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="firebase-setup-title"
    >
      <div className="bg-white rounded-[16px] border border-[#EFE6DD] shadow-xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="firebase-setup-title" className="font-display text-xl font-bold text-[#1F1F1F]">
              Connect Firebase in 3 Steps
            </h2>
            <p className="text-xs text-[#6B625B] mt-1">
              Paste your Firebase web config once—SmartPick saves it to <code className="font-mono">.env</code> and connects automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup"
            className="p-2 rounded-xl hover:bg-[#FAF6F2] text-[#6B625B] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <ol className="space-y-2 text-xs text-[#4A443F] bg-[#FFF7F0] rounded-xl p-4 border border-[#FFE5D1]">
          <li>
            <strong className="text-[#1F1F1F]">1. Create or open a Firebase Project</strong> in Firebase Console, enable{' '}
            <strong>Google Sign-In</strong> under Authentication, and create a <strong>Firestore Database</strong>.
          </li>
          <li>
            <strong className="text-[#1F1F1F]">2. Register a Web App</strong> in Project Settings and copy your{' '}
            <code className="font-mono">firebaseConfig</code> object below.
          </li>
          <li>
            <strong className="text-[#1F1F1F]">3. Confirm your Admin Gmail</strong> so only your account can access{' '}
            <code className="font-mono">/admin</code>.
          </li>
        </ol>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="fb_config_json" className="block text-xs font-semibold text-[#1F1F1F]">
              Firebase Config JSON <span className="text-[#E53E00]">*</span>
            </label>
            <textarea
              id="fb_config_json"
              rows={5}
              required
              value={configText}
              onChange={(e) => setConfigText(e.target.value)}
              placeholder={`{\n  "apiKey": "...",\n  "authDomain": "your-app.firebaseapp.com",\n  "projectId": "your-app",\n  "storageBucket": "your-app.appspot.com",\n  "messagingSenderId": "...",\n  "appId": "..."\n}`}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5DDD5] font-mono text-xs focus:outline-none focus:border-[#FF7A00]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="admin_email_input" className="block text-xs font-semibold text-[#1F1F1F]">
              Admin Gmail Address <span className="text-[#E53E00]">*</span>
            </label>
            <input
              id="admin_email_input"
              type="email"
              required
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5DDD5] text-sm focus:outline-none focus:border-[#FF7A00]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="cloud_name" className="block text-xs font-semibold text-[#4A443F]">
                Cloudinary Cloud Name (optional)
              </label>
              <input
                id="cloud_name"
                type="text"
                value={cloudName}
                onChange={(e) => setCloudName(e.target.value)}
                placeholder="my-cloud"
                className="w-full px-3.5 py-2 rounded-xl border border-[#E5DDD5] text-sm focus:outline-none focus:border-[#FF7A00]"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="upload_preset" className="block text-xs font-semibold text-[#4A443F]">
                Unsigned Upload Preset (optional)
              </label>
              <input
                id="upload_preset"
                type="text"
                value={uploadPreset}
                onChange={(e) => setUploadPreset(e.target.value)}
                placeholder="smartpick_unsigned"
                className="w-full px-3.5 py-2 rounded-xl border border-[#E5DDD5] text-sm focus:outline-none focus:border-[#FF7A00]"
              />
            </div>
          </div>

          {error && (
            <p className="text-xs font-medium text-[#C53030] bg-[#FFF5F5] border border-[#FED7D7] rounded-xl px-3.5 py-2.5">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[#E5DDD5] text-sm font-medium text-[#4A443F] cursor-pointer min-h-[44px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-brand-gradient bg-brand-gradient-hover text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer min-h-[44px] disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>Save & Connect</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
