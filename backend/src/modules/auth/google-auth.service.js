import { OAuth2Client } from 'google-auth-library';

const PLACEHOLDER_CLIENT_ID = 'your_google_client_id';
const PLACEHOLDER_CLIENT_SECRET = 'your_google_client_secret';

export function isGoogleOAuthConfigured() {
  const clientId = process.env.GOOGLE_CLIENT_ID || '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || '';

  return Boolean(
    clientId
      && !clientId.includes(PLACEHOLDER_CLIENT_ID)
      && clientSecret
      && !clientSecret.includes(PLACEHOLDER_CLIENT_SECRET)
  );
}

export function googleRedirectUri(req) {
  const configured = process.env.GOOGLE_CALLBACK_URL;
  if (configured && !configured.includes('your_google_callback_url')) {
    return configured;
  }
  return `${req.protocol}://${req.get('host')}/api/auth/google/callback`;
}

export function createOAuthClient(redirectUri) {
  return new OAuth2Client({
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    redirectUri,
  });
}

export function buildGoogleAuthUrl(client, state) {
  return client.generateAuthUrl({
    access_type: 'online',
    scope: ['openid', 'email', 'profile'],
    prompt: 'select_account',
    state,
  });
}