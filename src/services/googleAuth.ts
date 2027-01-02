import { initializeApp } from 'firebase/app';
import {
  Auth,
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  User,
} from 'firebase/auth';

export const SCOPES = [
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
];

let cachedAuth: Auth | null = null;

function getFirebaseAuth(): Auth {
  if (cachedAuth) return cachedAuth;

  const firebaseConfig = {
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || undefined,
  };

  if (!firebaseConfig.apiKey || !firebaseConfig.authDomain || !firebaseConfig.projectId) {
    throw new Error(
      'Missing required Firebase environment variables (VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID). Configure them in .env.'
    );
  }

  const app = initializeApp(firebaseConfig);
  cachedAuth = getAuth(app);
  return cachedAuth;
}

function createGoogleProvider(options?: {
  loginHint?: string | null;
  promptAccountSelect?: boolean;
}): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    provider.addScope(scope);
  }
  if (options?.promptAccountSelect) {
    provider.setCustomParameters({ prompt: 'select_account' });
  } else if (options?.loginHint) {
    provider.setCustomParameters({ login_hint: options.loginHint });
  }
  return provider;
}

// Keep access token strictly in memory — never persist to localStorage/sessionStorage.
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export const initAuth = (
  onAuthState: (user: User | null, token: string | null) => void
) => {
  return onAuthStateChanged(getFirebaseAuth(), (user: User | null) => {
    if (isSigningIn) return;
    if (user) {
      onAuthState(user, cachedAccessToken);
    } else {
      cachedAccessToken = null;
      onAuthState(null, null);
    }
  });
};

export interface GoogleSignInOptions {
  loginHint?: string | null;
  promptAccountSelect?: boolean;
  rememberMe?: boolean;
}

export const googleSignIn = async (
  options?: GoogleSignInOptions
): Promise<{
  user: User;
  accessToken: string;
}> => {
  const auth = getFirebaseAuth();
  try {
    isSigningIn = true;
    await setPersistence(
      auth,
      options?.rememberMe === false
        ? browserSessionPersistence
        : browserLocalPersistence
    );
    const provider = createGoogleProvider({
      loginHint: options?.loginHint,
      promptAccountSelect: options?.promptAccountSelect,
    });
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Workspace access token.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => cachedAccessToken;

export const clearAccessToken = (): void => {
  cachedAccessToken = null;
};

export const logout = async (): Promise<void> => {
  const tokenToRevoke = cachedAccessToken;
  cachedAccessToken = null;
  if (tokenToRevoke) {
    try {
      await fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: tokenToRevoke }),
      });
    } catch {
      // Best-effort revocation; always proceed with Firebase sign-out
    }
  }
  await getFirebaseAuth().signOut();
};
