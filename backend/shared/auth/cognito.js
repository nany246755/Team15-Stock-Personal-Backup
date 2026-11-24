import { CognitoJwtVerifier } from 'aws-jwt-verify';

// Returns a function that checks a Cognito access token and gives back its content.
export function createTokenVerifier({ userPoolId, clientId }) {
  if (!userPoolId || !clientId) throw new Error('COGNITO_USER_POOL_ID or COGNITO_CLIENT_ID is missing.');
  const verifier = CognitoJwtVerifier.create({ userPoolId, clientId, tokenUse: 'access' });
  return (token) => verifier.verify(token);
}
