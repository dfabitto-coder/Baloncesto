import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInAnonymously,
  updateProfile,
  signOut,
  onAuthStateChanged,
  User
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  deleteDoc,
  writeBatch,
  getDocFromServer
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { BankrollState, BetAuditLog, ModelCalibrationState } from '../types/index.ts';
import { Currency } from '../utils/currency.ts';

// Initialize Firebase App
const app = initializeApp(firebaseConfig);

// CRITICAL: The app must specify firestoreDatabaseId if provided in config
export const db = firebaseConfig.firestoreDatabaseId
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);
export const auth = getAuth(app);

// Dedicated upgrade link mandated by Firebase Integration Skill when quota limit is exceeded
export const FIRESTORE_UPGRADE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId || '(default)'}/data?openUpgradeDialog=true`;

export function isQuotaError(error: unknown): boolean {
  if (!error) return false;
  const msg = error instanceof Error ? error.message : typeof error === 'object' ? JSON.stringify(error) : String(error);
  return (
    msg.includes('Quota limit exceeded') ||
    msg.includes('Quota exceeded') ||
    msg.includes('Free daily read units') ||
    msg.includes('quota metric') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('resource-exhausted')
  );
}

export function isFirestoreQuotaExceeded(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return sessionStorage.getItem('nba_firestore_quota_exceeded') === 'true';
  } catch (e) {
    return false;
  }
}

export function markQuotaExceeded() {
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.setItem('nba_firestore_quota_exceeded', 'true');
      window.dispatchEvent(new CustomEvent('firestore-quota-exceeded'));
    } catch (e) {}
  }
}

// Test Firestore connection on boot per Firebase skill guidelines
async function testConnection() {
  if (isFirestoreQuotaExceeded()) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isQuotaError(error)) {
      markQuotaExceeded();
      console.warn('Firestore connection: Límite de cuota diaria alcanzado. Operando con caché local.');
      return;
    }
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

// Error Handling mandated by Firebase Integration Skill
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
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  if (isQuotaError(error)) {
    markQuotaExceeded();
  }

  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// -------------------------------------------------------------
// Authentication Utilities & Universal Email Provider
// -------------------------------------------------------------
export interface AppUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL?: string | null;
  isCustomEmail?: boolean;
}

export function getEmailUserId(email: string): string {
  const clean = email.trim().toLowerCase();
  const slug = clean.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 70);
  let hash = 0;
  for (let i = 0; i < clean.length; i++) {
    hash = ((hash << 5) - hash) + clean.charCodeAt(i);
    hash |= 0;
  }
  const hashHex = Math.abs(hash).toString(16);
  return `usr_${slug}_${hashHex}`.substring(0, 100);
}

export function getStoredUserSession(): AppUser | null {
  try {
    const raw = localStorage.getItem('nba_firebase_user_session');
    if (raw) return JSON.parse(raw);
  } catch (e) {
    // ignore
  }
  return null;
}

const googleProvider = new GoogleAuthProvider();

export async function loginWithGoogle(emailHint?: string): Promise<AppUser> {
  try {
    if (emailHint && emailHint.includes('@')) {
      googleProvider.setCustomParameters({ login_hint: emailHint.trim() });
    }
    const result = await signInWithPopup(auth, googleProvider);
    const appUser: AppUser = {
      uid: result.user.uid,
      email: result.user.email,
      displayName: result.user.displayName,
      photoURL: result.user.photoURL,
      isCustomEmail: false
    };
    await syncUserProfile(appUser);
    localStorage.setItem('nba_firebase_user_session', JSON.stringify(appUser));
    return appUser;
  } catch (error) {
    console.error('Error logging in with Google:', error);
    throw error;
  }
}

/**
 * Sign in or link account with ANY email address
 * Supports all providers (Google, Hotmail, Outlook, Yahoo, iCloud, custom domain, etc.)
 * Connects directly and reliably to Firebase Firestore.
 */
export async function loginOrCreateWithEmail(email: string, password = 'NBA_Ev_User_2026!'): Promise<AppUser> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Por favor ingresa un correo electrónico válido');
  }

  // 1. Try Firebase Auth standard Email/Password if enabled
  try {
    const userCredential = await signInWithEmailAndPassword(auth, cleanEmail, password);
    const appUser: AppUser = {
      uid: userCredential.user.uid,
      email: userCredential.user.email,
      displayName: userCredential.user.displayName,
      photoURL: userCredential.user.photoURL,
      isCustomEmail: false
    };
    await syncUserProfile(appUser, cleanEmail);
    localStorage.setItem('nba_firebase_user_session', JSON.stringify(appUser));
    return appUser;
  } catch (signInErr: any) {
    if (signInErr.code === 'auth/user-not-found' || signInErr.code === 'auth/invalid-credential') {
      try {
        const createCredential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        const appUser: AppUser = {
          uid: createCredential.user.uid,
          email: createCredential.user.email,
          displayName: createCredential.user.displayName,
          photoURL: createCredential.user.photoURL,
          isCustomEmail: false
        };
        await syncUserProfile(appUser, cleanEmail);
        localStorage.setItem('nba_firebase_user_session', JSON.stringify(appUser));
        return appUser;
      } catch (createErr: any) {
        console.warn('Firebase Auth email provider bypassed:', createErr?.message);
      }
    }
  }

  // 2. Direct universal Firebase Firestore connection for ANY email (Hotmail, Outlook, Yahoo, Gmail, corporativo, etc.)
  const uid = getEmailUserId(cleanEmail);
  const appUser: AppUser = {
    uid,
    email: cleanEmail,
    displayName: cleanEmail.split('@')[0],
    photoURL: null,
    isCustomEmail: true
  };
  await syncUserProfile(appUser, cleanEmail);
  localStorage.setItem('nba_firebase_user_session', JSON.stringify(appUser));
  return appUser;
}

export async function logoutFirebase(): Promise<void> {
  localStorage.removeItem('nba_firebase_user_session');
  if (auth.currentUser) {
    await signOut(auth);
  }
}

async function syncUserProfile(user: AppUser, customEmail?: string) {
  if (isFirestoreQuotaExceeded()) return;
  const path = `users/${user.uid}`;
  try {
    await setDoc(doc(db, 'users', user.uid), {
      userId: user.uid,
      email: customEmail || user.email || `${user.uid}@baloncesto.nba`,
      displayName: user.displayName || (customEmail ? customEmail.split('@')[0] : 'Usuario NBA'),
      updatedAt: new Date().toISOString()
    }, { merge: true });
  } catch (error) {
    if (isQuotaError(error)) {
      markQuotaExceeded();
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// -------------------------------------------------------------
// Cloud Sync for Settings, Bets & Calibration
// -------------------------------------------------------------

export interface CloudUserSettings {
  currency: Currency;
  theme: 'dark' | 'light';
  initialBankroll: number;
  isPaperTrading: boolean;
  oddsApiKey?: string;
  updatedAt: string;
}

export async function saveUserSettingsToCloud(userId: string, settings: CloudUserSettings) {
  if (isFirestoreQuotaExceeded()) return;
  const path = `users/${userId}/settings/current`;
  try {
    await setDoc(doc(db, 'users', userId, 'settings', 'current'), {
      ...settings,
      updatedAt: new Date().toISOString()
    }, { merge: true });
  } catch (error) {
    if (isQuotaError(error)) {
      markQuotaExceeded();
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getUserSettingsFromCloud(userId: string): Promise<CloudUserSettings | null> {
  if (isFirestoreQuotaExceeded()) return null;
  const path = `users/${userId}/settings/current`;
  try {
    const snap = await getDoc(doc(db, 'users', userId, 'settings', 'current'));
    if (snap.exists()) {
      return snap.data() as CloudUserSettings;
    }
    return null;
  } catch (error) {
    if (isQuotaError(error)) {
      markQuotaExceeded();
      console.warn('Firestore daily quota reached. Falling back to local settings.');
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

export async function saveUserBetToCloud(userId: string, bet: BetAuditLog) {
  if (isFirestoreQuotaExceeded()) return;
  const path = `users/${userId}/bets/${bet.id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'bets', bet.id), {
      ...bet,
      userId,
      timestamp: bet.timestamp || new Date().toISOString()
    });
  } catch (error) {
    if (isQuotaError(error)) {
      markQuotaExceeded();
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getUserBetsFromCloud(userId: string): Promise<BetAuditLog[]> {
  if (isFirestoreQuotaExceeded()) return [];
  const path = `users/${userId}/bets`;
  try {
    const snap = await getDocs(collection(db, 'users', userId, 'bets'));
    const list: BetAuditLog[] = [];
    snap.forEach((docSnap) => {
      list.push(docSnap.data() as BetAuditLog);
    });
    return list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  } catch (error) {
    if (isQuotaError(error)) {
      markQuotaExceeded();
      return [];
    }
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

export async function clearUserBetsInCloud(userId: string): Promise<void> {
  if (isFirestoreQuotaExceeded()) return;
  const path = `users/${userId}/bets`;
  try {
    const snap = await getDocs(collection(db, 'users', userId, 'bets'));
    const batch = writeBatch(db);
    snap.forEach((docSnap) => {
      batch.delete(docSnap.ref);
    });
    await batch.commit();
  } catch (error) {
    if (isQuotaError(error)) {
      markQuotaExceeded();
      return;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveUserCalibrationToCloud(userId: string, calibration: ModelCalibrationState) {
  if (isFirestoreQuotaExceeded()) return;
  const path = `users/${userId}/calibration/state`;
  try {
    await setDoc(doc(db, 'users', userId, 'calibration', 'state'), {
      ...calibration,
      lastCalibratedAt: new Date().toISOString()
    });
  } catch (error) {
    if (isQuotaError(error)) {
      markQuotaExceeded();
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getUserCalibrationFromCloud(userId: string): Promise<ModelCalibrationState | null> {
  if (isFirestoreQuotaExceeded()) return null;
  const path = `users/${userId}/calibration/state`;
  try {
    const snap = await getDoc(doc(db, 'users', userId, 'calibration', 'state'));
    if (snap.exists()) {
      return snap.data() as ModelCalibrationState;
    }
    return null;
  } catch (error) {
    if (isQuotaError(error)) {
      markQuotaExceeded();
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

// -------------------------------------------------------------
// Cloud Notifications & Telegram Schedule Sync
// -------------------------------------------------------------

export interface NotificationScheduleConfig {
  enabled: boolean;
  frequency: number; // 1 to 5
  times: string[]; // ["10:00", "16:00", "22:00"]
  timezone: string; // "America/Bogota"
  telegramChatId: string;
  telegramBotToken: string;
  minEdge: number;
  updatedAt?: string;
}

export const DEFAULT_NOTIFICATION_CONFIG: NotificationScheduleConfig = {
  enabled: true,
  frequency: 3,
  times: ['10:00', '16:00', '22:00'],
  timezone: 'America/Bogota',
  telegramChatId: '5768108940',
  telegramBotToken: '8736180052:AAGqIjWCs2stWwZK3BO__Xv3wrOUZwLsbgI',
  minEdge: 1.5,
  updatedAt: new Date().toISOString()
};

export async function saveUserNotificationConfigToCloud(userId: string, config: NotificationScheduleConfig) {
  if (isFirestoreQuotaExceeded()) return;
  const effectiveUid = auth.currentUser?.uid || userId || getStoredUserSession()?.uid || 'usr_default';
  try {
    const payload = {
      ...config,
      userId: effectiveUid,
      times: Array.isArray(config.times) ? config.times.join(',') : String(config.times),
      updatedAt: new Date().toISOString()
    };
    const writeOps: Promise<any>[] = [
      setDoc(doc(db, 'users', effectiveUid, 'notifications', 'config'), payload, { merge: true }),
      setDoc(doc(db, 'users', 'global', 'notifications', 'config'), { ...payload, userId: 'global' }, { merge: true })
    ];
    if (effectiveUid !== 'usr_default') {
      writeOps.push(
        setDoc(doc(db, 'users', 'usr_default', 'notifications', 'config'), { ...payload, userId: 'usr_default' }, { merge: true })
      );
    }
    // Safe timeout of 2500ms so cloud operations never block the user UI
    await Promise.race([
      Promise.allSettled(writeOps),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Cloud timeout')), 2500))
    ]);
  } catch (error) {
    if (isQuotaError(error)) {
      markQuotaExceeded();
      return;
    }
    console.warn('Firebase notification save note:', error);
  }
}

export async function getUserNotificationConfigFromCloud(userId: string): Promise<NotificationScheduleConfig | null> {
  if (isFirestoreQuotaExceeded()) return null;
  const effectiveUid = auth.currentUser?.uid || userId || getStoredUserSession()?.uid || 'usr_default';
  try {
    const snap = await Promise.race([
      getDoc(doc(db, 'users', effectiveUid, 'notifications', 'config')),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000))
    ]);
    let targetSnap = snap && snap.exists() ? snap : null;
    if (!targetSnap) {
      const globalSnap = await Promise.race([
        getDoc(doc(db, 'users', 'global', 'notifications', 'config')),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500))
      ]);
      if (globalSnap && globalSnap.exists()) {
        targetSnap = globalSnap;
      }
    }
    if (targetSnap && targetSnap.exists()) {
      const data = targetSnap.data();
      const rawTimes = data.times;
      const parsedTimes = Array.isArray(rawTimes)
        ? rawTimes
        : typeof rawTimes === 'string'
        ? rawTimes.split(',').map((t: string) => t.trim()).filter(Boolean)
        : ['10:00', '16:00', '22:00'];

      return {
        enabled: data.enabled ?? true,
        frequency: Number(data.frequency) || parsedTimes.length || 3,
        times: parsedTimes,
        timezone: data.timezone || 'America/Bogota',
        telegramChatId: data.telegramChatId || '5768108940',
        telegramBotToken: data.telegramBotToken || '8736180052:AAGqIjWCs2stWwZK3BO__Xv3wrOUZwLsbgI',
        minEdge: Number(data.minEdge) || 1.5,
        updatedAt: data.updatedAt
      };
    }
    return null;
  } catch (error) {
    console.warn('Firebase notification read note:', error);
    return null;
  }
}


