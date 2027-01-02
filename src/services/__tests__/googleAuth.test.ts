import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockSignOut = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
const mockAuthInstance = { signOut: mockSignOut };
const mockSetPersistence = vi.fn().mockResolvedValue(undefined);
const mockSignInWithPopup = vi.fn();
const mockOnAuthStateChanged = vi.fn();
const mockAddScope = vi.fn();
const mockSetCustomParameters = vi.fn();
const mockCredentialFromResult = vi.fn();

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({})),
}));

vi.mock('firebase/auth', () => {
  class MockGoogleAuthProvider {
    addScope = mockAddScope;
    setCustomParameters = mockSetCustomParameters;
    static credentialFromResult = mockCredentialFromResult;
  }
  return {
    browserLocalPersistence: 'LOCAL_PERSISTENCE',
    browserSessionPersistence: 'SESSION_PERSISTENCE',
    getAuth: vi.fn(() => mockAuthInstance),
    GoogleAuthProvider: MockGoogleAuthProvider,
    onAuthStateChanged: mockOnAuthStateChanged,
    setPersistence: mockSetPersistence,
    signInWithPopup: mockSignInWithPopup,
  };
});

describe('googleAuth', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('VITE_FIREBASE_API_KEY', 'test-api-key');
    vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', 'test.firebaseapp.com');
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'test-project');
    mockSignOut.mockClear();
    mockSetPersistence.mockClear();
    mockSignInWithPopup.mockReset();
    mockOnAuthStateChanged.mockReset();
    mockAddScope.mockClear();
    mockSetCustomParameters.mockClear();
    mockCredentialFromResult.mockReset();
  });

  // Verifies read-only scopes, persistence selection, login_hint, and in-memory token storage
  it('signs in with read-only scopes and keeps access token in memory only', async () => {
    const mockUser = { uid: 'u1', email: 'aquarist@example.com' };
    mockSignInWithPopup.mockResolvedValueOnce({ user: mockUser });
    mockCredentialFromResult.mockReturnValueOnce({ accessToken: 'mem-token-123' });

    const authMod = await import('../googleAuth');
    const result = await authMod.googleSignIn({
      loginHint: 'aquarist@example.com',
      rememberMe: true,
    });

    expect(result).toEqual({ user: mockUser, accessToken: 'mem-token-123' });
    expect(mockSetPersistence).toHaveBeenCalledWith(mockAuthInstance, 'LOCAL_PERSISTENCE');
    expect(mockAddScope).toHaveBeenCalledWith(
      'https://www.googleapis.com/auth/drive.metadata.readonly'
    );
    expect(mockAddScope).toHaveBeenCalledWith(
      'https://www.googleapis.com/auth/spreadsheets.readonly'
    );
    expect(mockSetCustomParameters).toHaveBeenCalledWith({
      login_hint: 'aquarist@example.com',
    });
    expect(authMod.getAccessToken()).toBe('mem-token-123');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  // Verifies rememberMe=false selects session persistence and promptAccountSelect overrides login_hint
  it('uses session persistence when rememberMe is false and prompts account selection', async () => {
    mockSignInWithPopup.mockResolvedValueOnce({ user: { uid: 'u2' } });
    mockCredentialFromResult.mockReturnValueOnce({ accessToken: 'tok-2' });

    const authMod = await import('../googleAuth');
    await authMod.googleSignIn({
      loginHint: 'ignored@example.com',
      promptAccountSelect: true,
      rememberMe: false,
    });

    expect(mockSetPersistence).toHaveBeenCalledWith(mockAuthInstance, 'SESSION_PERSISTENCE');
    expect(mockSetCustomParameters).toHaveBeenCalledWith({
      prompt: 'select_account',
    });
  });

  // Verifies missing OAuth credential throws an explicit error
  it('throws when Firebase result lacks Google Workspace access token', async () => {
    mockSignInWithPopup.mockResolvedValueOnce({ user: { uid: 'u3' } });
    mockCredentialFromResult.mockReturnValueOnce(null);

    const authMod = await import('../googleAuth');
    await expect(authMod.googleSignIn()).rejects.toThrow(
      'Could not obtain Google Workspace access token.'
    );
  });

  // Verifies initAuth clears in-memory token when user becomes null and logout calls signOut
  it('clears in-memory token on sign-out and null auth state', async () => {
    const holder: { cb?: (user: unknown) => void } = {};
    mockOnAuthStateChanged.mockImplementationOnce((_auth, cb) => {
      holder.cb = cb;
      return vi.fn();
    });
    mockSignInWithPopup.mockResolvedValueOnce({ user: { uid: 'u1' } });
    mockCredentialFromResult.mockReturnValueOnce({ accessToken: 'live-tok' });

    const authMod = await import('../googleAuth');
    const onAuthState = vi.fn();
    authMod.initAuth(onAuthState);

    await authMod.googleSignIn();
    expect(authMod.getAccessToken()).toBe('live-tok');

    holder.cb?.(null);
    expect(authMod.getAccessToken()).toBeNull();
    expect(onAuthState).toHaveBeenCalledWith(null, null);

    await authMod.logout();
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(authMod.getAccessToken()).toBeNull();
  });

  // Verifies clearAccessToken resets the cached token synchronously
  it('clears access token explicitly via clearAccessToken', async () => {
    mockSignInWithPopup.mockResolvedValueOnce({ user: { uid: 'u1' } });
    mockCredentialFromResult.mockReturnValueOnce({ accessToken: 'temp-tok' });

    const authMod = await import('../googleAuth');
    await authMod.googleSignIn();
    expect(authMod.getAccessToken()).toBe('temp-tok');

    authMod.clearAccessToken();
    expect(authMod.getAccessToken()).toBeNull();
  });

  // Verifies logout revokes the Google OAuth access token via POST body and still signs out on network error
  it('revokes in-memory OAuth token on logout and still signs out if revoke fails', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 200 }));
    mockSignInWithPopup.mockResolvedValueOnce({ user: { uid: 'u1' } });
    mockCredentialFromResult.mockReturnValueOnce({ accessToken: 'revoke-me' });

    const authMod = await import('../googleAuth');
    await authMod.googleSignIn();
    await authMod.logout();

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://oauth2.googleapis.com/revoke',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      })
    );
    const body = fetchSpy.mock.calls[0][1]?.body as URLSearchParams;
    expect(body.get('token')).toBe('revoke-me');
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(authMod.getAccessToken()).toBeNull();

    // Even if revoke fails, signOut must still complete
    fetchSpy.mockRejectedValueOnce(new Error('network down'));
    mockSignInWithPopup.mockResolvedValueOnce({ user: { uid: 'u1' } });
    mockCredentialFromResult.mockReturnValueOnce({ accessToken: 'revoke-fail' });
    await authMod.googleSignIn();
    await authMod.logout();
    expect(mockSignOut).toHaveBeenCalledTimes(2);
    expect(authMod.getAccessToken()).toBeNull();
  });
});
