'use strict';

const crypto = require('crypto');
const { config, getIntegrationStatus } = require('./config');

// In-memory CSRF state store (short TTL: 10 minutes)
const oauthStates = new Map();

function createState(provider) {
  const state = crypto.randomBytes(20).toString('hex');
  oauthStates.set(state, { provider, createdAt: Date.now() });
  // Cleanup expired states
  for (const [k, v] of oauthStates.entries()) {
    if (Date.now() - v.createdAt > 10 * 60 * 1000) oauthStates.delete(k);
  }
  return state;
}

function consumeState(state, expectedProvider) {
  const record = oauthStates.get(state);
  oauthStates.delete(state);
  if (!record) return false;
  if (record.provider !== expectedProvider) return false;
  return Date.now() - record.createdAt <= 10 * 60 * 1000;
}

function getRedirectUri(provider) {
  return `${config.appUrl}/auth/${provider}/callback`;
}

function buildAuthUrl(provider) {
  const status = getIntegrationStatus();
  if (!status.oauth[provider]) return null;
  const state = createState(provider);
  const redirectUri = getRedirectUri(provider);

  if (provider === 'google') {
    const params = new URLSearchParams({
      client_id: config.oauth.google.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      access_type: 'online',
      prompt: 'select_account',
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  if (provider === 'github') {
    const params = new URLSearchParams({
      client_id: config.oauth.github.clientId,
      redirect_uri: redirectUri,
      scope: 'read:user user:email',
      state,
    });
    return `https://github.com/login/oauth/authorize?${params.toString()}`;
  }

  if (provider === 'linkedin') {
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: config.oauth.linkedin.clientId,
      redirect_uri: redirectUri,
      scope: 'openid profile email',
      state,
    });
    return `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
  }

  return null;
}

async function exchangeOAuthCode(provider, code) {
  const redirectUri = getRedirectUri(provider);

  if (provider === 'google') {
    const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: config.oauth.google.clientId,
        client_secret: config.oauth.google.clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    const tokenData = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || 'Google token exchange failed');
    }
    const profileResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = await profileResp.json();
    if (!profile.email) throw new Error('Google profile did not return an email address');
    return {
      provider: 'google',
      name: profile.name || profile.email.split('@')[0],
      username: (profile.email.split('@')[0] || 'user').toLowerCase().replace(/[^a-z0-9._-]/g, ''),
      email: profile.email,
      avatarUrl: profile.picture || '',
    };
  }

  if (provider === 'github') {
    const tokenResp = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: config.oauth.github.clientId,
        client_secret: config.oauth.github.clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });
    const tokenData = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || 'GitHub token exchange failed');
    }
    const ghHeaders = {
      Authorization: `Bearer ${tokenData.access_token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'TejGlassPortfolio',
    };
    const [profileResp, emailsResp] = await Promise.all([
      fetch('https://api.github.com/user', { headers: ghHeaders }),
      fetch('https://api.github.com/user/emails', { headers: ghHeaders }),
    ]);
    const profile = await profileResp.json();
    const emails = await emailsResp.json().catch(() => []);
    const primaryEmail = Array.isArray(emails)
      ? (emails.find((e) => e.primary && e.verified) || emails.find((e) => e.primary) || emails[0])?.email
      : null;
    const email = profile.email || primaryEmail;
    if (!email) throw new Error('GitHub account has no accessible email address');
    return {
      provider: 'github',
      name: profile.name || profile.login || email.split('@')[0],
      username: String(profile.login || email.split('@')[0]).toLowerCase().replace(/[^a-z0-9._-]/g, ''),
      email,
      avatarUrl: profile.avatar_url || '',
    };
  }

  if (provider === 'linkedin') {
    const tokenResp = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        client_id: config.oauth.linkedin.clientId,
        client_secret: config.oauth.linkedin.clientSecret,
      }),
    });
    const tokenData = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || 'LinkedIn token exchange failed');
    }
    const profileResp = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = await profileResp.json();
    if (!profile.email) throw new Error('LinkedIn profile did not return an email address');
    return {
      provider: 'linkedin',
      name: profile.name || [profile.given_name, profile.family_name].filter(Boolean).join(' ') || profile.email.split('@')[0],
      username: (profile.email.split('@')[0] || 'user').toLowerCase().replace(/[^a-z0-9._-]/g, ''),
      email: profile.email,
      avatarUrl: profile.picture || '',
    };
  }

  throw new Error('Unsupported OAuth provider');
}

module.exports = {
  buildAuthUrl,
  consumeState,
  exchangeOAuthCode,
};
