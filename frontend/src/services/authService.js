// Talks to Cognito (Floci while developing). It only proves who the person is:
// what they may do is always decided by the backend, from app_users.

const ROLES = ['OWNER', 'PRODUCT_MANAGER', 'CASHIER'];

export class AuthError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// One message for a wrong email or a wrong password, so nobody can find out which emails exist.
const MESSAGES = {
  NotAuthorizedException: 'The email or password is wrong.',
  UserNotFoundException: 'The email or password is wrong.',
  UserNotConfirmedException: 'This account is not confirmed yet. Ask the Owner.',
  PasswordResetRequiredException: 'Your password must be reset. Ask the Owner.',
  TooManyRequestsException: 'Too many attempts. Wait a minute and try again.',
  LimitExceededException: 'Too many attempts. Wait a minute and try again.',
  CodeMismatchException: 'This step expired. Sign in again.',
  ExpiredCodeException: 'This step expired. Sign in again.',
  NETWORK: 'The sign-in service cannot be reached. Check that Floci is running.',
};

export function decodeToken(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '=')), (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new AuthError('INVALID_TOKEN', 'The sign-in answer could not be read. Try again.');
  }
}

// shortcut: the page reads the role from the Cognito group only to choose menus.
// Move to GET /api/me when the backend has it; the backend never trusts this value.
export function userFromTokens(idToken, accessToken) {
  const id = decodeToken(idToken);
  const access = decodeToken(accessToken);
  const known = (access['cognito:groups'] ?? id['cognito:groups'] ?? []).filter((group) => ROLES.includes(group));
  return {
    id: id.sub,
    email: id.email ?? null,
    name: id.name ?? id.email ?? 'Signed in',
    // Exactly one role, otherwise none: two roles would make the menus guess.
    role: known.length === 1 ? known[0] : null,
  };
}

export function createAuthService({ endpoint, clientId, fetchImpl }) {
  async function call(action, body) {
    if (!clientId) throw new AuthError('NOT_CONFIGURED', 'Sign-in is not set up. Add VITE_COGNITO_CLIENT_ID to frontend/.env.local.');
    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': `AWSCognitoIdentityProviderService.${action}` },
        body: JSON.stringify({ ClientId: clientId, ...body }),
      });
    } catch {
      throw new AuthError('NETWORK', MESSAGES.NETWORK);
    }
    const data = await response.json().catch(() => ({}));
    if (response.ok) return data;
    const code = String(data.__type ?? data.code ?? 'UNKNOWN').split('#').pop();
    // Cognito's own text explains password rules better than a fixed message.
    const message = code === 'InvalidPasswordException' ? data.message : MESSAGES[code];
    throw new AuthError(code, message ?? 'Sign-in failed. Try again.');
  }

  function toSession({ AccessToken, IdToken, RefreshToken, ExpiresIn }, refreshToken) {
    const { exp } = decodeToken(AccessToken);
    return {
      accessToken: AccessToken,
      idToken: IdToken,
      refreshToken: RefreshToken ?? refreshToken,
      expiresAt: exp ? exp * 1000 : Date.now() + ExpiresIn * 1000,
      user: userFromTokens(IdToken, AccessToken),
    };
  }

  function finish(data, email) {
    if (data.AuthenticationResult) return { session: toSession(data.AuthenticationResult) };
    if (data.ChallengeName === 'NEW_PASSWORD_REQUIRED') return { challenge: { email, session: data.Session } };
    throw new AuthError('UNSUPPORTED_CHALLENGE', 'This account needs a sign-in step that is not supported here. Ask the Owner.');
  }

  return {
    async signIn(email, password) {
      const data = await call('InitiateAuth', { AuthFlow: 'USER_PASSWORD_AUTH', AuthParameters: { USERNAME: email, PASSWORD: password } });
      return finish(data, email);
    },

    // A user created by the Owner signs in with a temporary password and must choose a new one.
    async completeNewPassword({ email, session }, newPassword) {
      const data = await call('RespondToAuthChallenge', {
        ChallengeName: 'NEW_PASSWORD_REQUIRED', Session: session, ChallengeResponses: { USERNAME: email, NEW_PASSWORD: newPassword },
      });
      return finish(data, email);
    },

    async refresh(refreshToken) {
      const data = await call('InitiateAuth', { AuthFlow: 'REFRESH_TOKEN_AUTH', AuthParameters: { REFRESH_TOKEN: refreshToken } });
      return toSession(data.AuthenticationResult, refreshToken);
    },

    // Signing out works on this device even if Cognito cannot be reached.
    async signOut(refreshToken) {
      if (refreshToken) await call('RevokeToken', { Token: refreshToken }).catch(() => {});
    },
  };
}

const settings = import.meta.env ?? {};
export const authService = createAuthService({
  endpoint: settings.VITE_COGNITO_ENDPOINT || '/cognito',
  clientId: settings.VITE_COGNITO_CLIENT_ID,
  fetchImpl: (...args) => fetch(...args),
});
