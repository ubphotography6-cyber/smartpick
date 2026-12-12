import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import type { FirebaseConfigInput } from '../types/deal';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

const RUNTIME_CONFIG_KEY = 'smartpick_firebase_config';
const RUNTIME_ADMIN_EMAIL_KEY = 'smartpick_admin_email';
const RUNTIME_CLOUDINARY_KEY = 'smartpick_cloudinary_config';

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage;
  projectId: string;
}

let cachedServices: FirebaseServices | null = null;
let connectionTestedForProject: string | null = null;

export function getStoredRuntimeConfig(): FirebaseConfigInput | null {
  try {
    const raw = localStorage.getItem(RUNTIME_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FirebaseConfigInput;
    if (parsed?.apiKey && parsed?.projectId && parsed?.appId) {
      return parsed;
    }
  } catch {
    // ignore corrupted local storage
  }
  return null;
}

export function getActiveFirebaseConfig(): FirebaseConfigInput | null {
  const envKey = import.meta.env.VITE_FIREBASE_API_KEY;
  const envProject = import.meta.env.VITE_FIREBASE_PROJECT_ID;
  const envAppId = import.meta.env.VITE_FIREBASE_APP_ID;
  const envAuthDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN;

  if (envKey && envProject && envAppId && envAuthDomain) {
    return {
      apiKey: envKey,
      authDomain: envAuthDomain,
      projectId: envProject,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
      appId: envAppId,
      databaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID || '',
    };
  }

  return getStoredRuntimeConfig();
}

export function isFirebaseConfigured(): boolean {
  return getActiveFirebaseConfig() !== null;
}

export function getAdminEmail(): string {
  const envEmail = import.meta.env.VITE_ADMIN_EMAIL;
  if (envEmail && typeof envEmail === 'string' && envEmail.trim()) {
    return envEmail.trim().toLowerCase();
  }
  try {
    const stored = localStorage.getItem(RUNTIME_ADMIN_EMAIL_KEY);
    if (stored && stored.trim()) return stored.trim().toLowerCase();
  } catch {
    // ignore
  }
  return 'modernworld891@gmail.com';
}

export function getCloudinaryConfig(): { cloudName: string; uploadPreset: string } {
  const envCloud = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '';
  const envPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || '';
  if (envCloud && envPreset) {
    return { cloudName: envCloud, uploadPreset: envPreset };
  }
  try {
    const raw = localStorage.getItem(RUNTIME_CLOUDINARY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { cloudName?: string; uploadPreset?: string };
      return {
        cloudName: parsed.cloudName || envCloud,
        uploadPreset: parsed.uploadPreset || envPreset,
      };
    }
  } catch {
    // ignore
  }
  return { cloudName: envCloud, uploadPreset: envPreset };
}

export function saveRuntimeConfig(params: {
  firebaseConfig: FirebaseConfigInput;
  adminEmail: string;
  cloudinaryCloudName?: string;
  cloudinaryUploadPreset?: string;
}): void {
  localStorage.setItem(RUNTIME_CONFIG_KEY, JSON.stringify(params.firebaseConfig));
  localStorage.setItem(RUNTIME_ADMIN_EMAIL_KEY, params.adminEmail.trim().toLowerCase());
  localStorage.setItem(
    RUNTIME_CLOUDINARY_KEY,
    JSON.stringify({
      cloudName: params.cloudinaryCloudName?.trim() || '',
      uploadPreset: params.cloudinaryUploadPreset?.trim() || '',
    }),
  );
  cachedServices = null;
}

export function getFirebaseServices(): FirebaseServices | null {
  const config = getActiveFirebaseConfig();
  if (!config) return null;

  if (cachedServices && cachedServices.projectId === config.projectId) {
    return cachedServices;
  }

  const app = getApps().length ? getApp() : initializeApp(config);
  const auth = getAuth(app);
  const dbId = config.firestoreDatabaseId || config.databaseId;
  const resolvedDbId = dbId && dbId !== '(default)' ? dbId : undefined;
  let db: Firestore;
  try {
    db = initializeFirestore(
      app,
      { experimentalAutoDetectLongPolling: true },
      resolvedDbId,
    );
  } catch {
    db = resolvedDbId ? getFirestore(app, resolvedDbId) : getFirestore(app);
  }
  const storage = getStorage(app);

  cachedServices = {
    app,
    auth,
    db,
    storage,
    projectId: config.projectId,
  };

  if (connectionTestedForProject !== config.projectId) {
    connectionTestedForProject = config.projectId;
    void testConnection(db);
  }

  return cachedServices;
}

export async function testConnection(db: Firestore): Promise<'ok' | 'offline'> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return 'ok';
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore client is offline or database is not yet initialized.');
      return 'offline';
    }
    return 'ok';
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const services = getFirebaseServices();
  const currentUser = services?.auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
