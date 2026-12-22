'use strict';

require('dotenv').config();

const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');

const { config, getIntegrationStatus } = require('./src/config');
const store = require('./src/store');
const {
  hashPassword,
  verifyPassword,
  hashValue,
  generateOtp,
  generateId,
  signToken,
  verifyToken,
  normalizeEmail,
  sanitizePhone,
  isValidEmail,
  safeCompareStrings,
} = require('./src/security');
const { generateExcelBuffer, saveExcelSnapshot, formatDate } = require('./src/excelService');
const {
  sendOwnerEmail,
  sendOwnerSms,
  sendUserResetOtpEmail,
  buildQuickContactLinks,
} = require('./src/notificationService');
const { buildAuthUrl, consumeState, exchangeOAuthCode } = require('./src/oauthService');
const { PORTFOLIO_PROJECTS } = require('./src/portfolioData');

const app = express();
const USER_COOKIE = 'tej_session';
const ADMIN_COOKIE = 'tej_admin';
const IS_PROD = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());

// Lightweight in-memory rate limiter
function createRateLimiter({ windowMs, max, message }) {
  const hits = new Map();
  return (req, res, next) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const record = hits.get(key);
    if (!record || now > record.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (record.count >= max) {
      return res.status(429).json({
        error: message || 'Too many requests. Please wait a moment and try again.',
      });
    }
    record.count += 1;
    return next();
  };
}

const authLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Too many authentication attempts. Please try again in a minute.',
});

const contactLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 12,
  message: 'Too many messages submitted. Please try again shortly.',
});

function getClientMeta(req) {
  return {
    ip: req.ip || req.socket?.remoteAddress || 'unknown',
    userAgent: String(req.headers['user-agent'] || 'unknown').slice(0, 180),
  };
}

function setSessionCookie(res, user, remember = true) {
  const maxAgeSec = remember ? 60 * 60 * 24 * 30 : 60 * 60 * 24;
  const token = signToken(
    {
      sub: user.id,
      email: user.email,
      role: user.role || 'customer',
      typ: 'user',
    },
    maxAgeSec
  );
  res.cookie(USER_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: IS_PROD,
    maxAge: maxAgeSec * 1000,
    path: '/',
  });
}

function setAdminCookie(res) {
  const maxAgeSec = 60 * 60 * 12;
  const token = signToken(
    {
      sub: 'owner_admin',
      email: config.admin.email,
      role: 'admin',
      typ: 'admin',
    },
    maxAgeSec
  );
  res.cookie(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: IS_PROD,
    maxAge: maxAgeSec * 1000,
    path: '/',
  });
}

function getCurrentUser(req) {
  const token = req.cookies[USER_COOKIE];
  const payload = verifyToken(token);
  if (!payload || payload.typ !== 'user' || !payload.sub) return null;
  return store.findUserById(payload.sub);
}

function isAdminRequest(req) {
  const adminToken = req.cookies[ADMIN_COOKIE];
  const adminPayload = verifyToken(adminToken);
  if (adminPayload && adminPayload.typ === 'admin' && adminPayload.role === 'admin') {
    return true;
  }
  return false;
}

function requireAuth(req, res, next) {
  const user = getCurrentUser(req);
  if (!user) {
    return res.status(401).json({
      error: 'Please log in to view projects.',
      code: 'AUTH_REQUIRED',
    });
  }
  req.user = user;
  return next();
}

function requireAdmin(req, res, next) {
  if (!isAdminRequest(req)) {
    return res.status(401).json({
      error: 'Owner admin login required.',
      code: 'ADMIN_REQUIRED',
    });
  }
  return next();
}

function sanitizeAvatarUrl(raw) {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (/^https?:\/\//i.test(val)) return val.slice(0, 600);
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(val) && val.length <= 250000) return val;
  return '';
}

async function handleOAuthUserLogin({ provider, name, username, email, avatarUrl }, req, res) {
  const normEmail = normalizeEmail(email);
  const cleanAvatar = sanitizeAvatarUrl(avatarUrl);
  const nowIso = new Date().toISOString();
  const meta = getClientMeta(req);
  let user = store.findUserByEmail(normEmail);
  let isNewUser = false;

  if (!user) {
    isNewUser = true;
    const uniqueUsername = store.generateUniqueUsername(username, normEmail);
    user = store.addUser({
      id: generateId('usr'),
      name: String(name || normEmail.split('@')[0]).trim().slice(0, 80),
      username: uniqueUsername,
      email: normEmail,
      phone: '',
      passwordHash: null,
      provider,
      linkedProviders: [provider],
      avatarUrl: cleanAvatar,
      role: 'customer',
      createdAt: nowIso,
      lastLoginAt: nowIso,
      loginCount: 1,
    });
  } else {
    const linked = Array.isArray(user.linkedProviders) ? [...user.linkedProviders] : [user.provider || 'email'];
    if (!linked.includes(provider)) linked.push(provider);
    const nextUsername = user.username || store.generateUniqueUsername(username, normEmail, user.id);
    user = store.updateUser(user.id, (u) => ({
      ...u,
      name: u.name || name,
      username: nextUsername,
      // Always sync the latest official provider DP when present
      avatarUrl: cleanAvatar || u.avatarUrl || '',
      linkedProviders: linked,
      lastLoginAt: nowIso,
      loginCount: (u.loginCount || 0) + 1,
    }));
  }

  store.addLoginEvent({
    id: generateId('log'),
    userId: user.id,
    userName: user.name,
    email: user.email,
    eventType: isNewUser ? 'New Registration' : 'Login',
    method: provider.toUpperCase(),
    status: 'Success',
    timestamp: nowIso,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });

  // Notify owner asynchronously so UX stays instant
  const emailSubject = isNewUser
    ? `New Registration (${provider.toUpperCase()}): ${user.name}`
    : `User Login (${provider.toUpperCase()}): ${user.name}`;

  const emailEntry = await sendOwnerEmail({
    eventType: isNewUser ? 'new_registration' : 'user_login',
    subject: emailSubject,
    badge: isNewUser ? `New Customer via ${provider.toUpperCase()}` : `Login via ${provider.toUpperCase()}`,
    title: isNewUser
      ? `${user.name} registered using ${provider.toUpperCase()}`
      : `${user.name} logged in using ${provider.toUpperCase()}`,
    rows: [
      ['Full Name', user.name],
      ['Username', user.username || '—'],
      ['Email', user.email],
      ['Auth Provider', provider.toUpperCase()],
      ['Official DP', user.avatarUrl || 'Not provided'],
      ['Total Logins', String(user.loginCount)],
      ['Time (IST)', formatDate(nowIso)],
      ['Total Users', String(store.getAllData().users.length)],
    ],
    bodyHtml: `<p style="font-size:13px;color:#334155;line-height:1.6;">The latest Excel workbook (<strong>portfolio-users-report.xlsx</strong>) with all registered customers, login history, password resets, and contact messages is attached.</p>`,
    attachExcel: true,
    summaryText: `${emailSubject} | @${user.username} | ${user.email} | Total logins: ${user.loginCount}`,
  });

  if (isNewUser) {
    await sendOwnerSms({
      eventType: 'new_registration_sms',
      message: `New registration on Tej Portfolio (${provider.toUpperCase()}): ${user.name} (@${user.username}, ${user.email}).`,
    });
  }

  setSessionCookie(res, user, true);
  return {
    user: store.toPublicUser(user),
    isNewUser,
    needsPasswordSetup: !user.passwordHash,
    emailStatus: emailEntry.status,
  };
}

// ---------- Static Assets ----------
app.use(express.static(config.paths.publicDir));

// ---------- Public Config & Health ----------
app.get('/api/health', (req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

app.get('/api/public-config', (req, res) => {
  const integrationStatus = getIntegrationStatus();
  res.json({
    owner: {
      name: config.owner.name,
      email: config.owner.email,
      phone: config.owner.displayPhone,
      whatsappDigits: config.owner.whatsappDigits,
    },
    integrations: integrationStatus,
    projectsPreview: PORTFOLIO_PROJECTS.map((p) => ({
      id: p.id,
      title: p.title,
      category: p.category,
      year: p.year,
      accent: p.accent,
    })),
    totalProjects: PORTFOLIO_PROJECTS.length,
  });
});

// ---------- Auth Endpoints ----------
app.get('/api/auth/me', (req, res) => {
  const user = getCurrentUser(req);
  res.json({
    authenticated: Boolean(user),
    user: user ? store.toPublicUser(user) : null,
    isAdmin: isAdminRequest(req),
  });
});

app.post('/api/auth/register', authLimiter, async (req, res) => {
  try {
    const name = String(req.body.name || '').trim().slice(0, 80);
    const requestedUsername = store.normalizeUsername(req.body.username);
    const email = normalizeEmail(req.body.email);
    const phone = sanitizePhone(req.body.phone);
    const password = String(req.body.password || '');
    const confirmPassword = String(req.body.confirmPassword || '');

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
    }
    if (requestedUsername && requestedUsername.length < 3) {
      return res.status(400).json({ error: 'Username must be at least 3 characters (letters, numbers, . _ -).' });
    }
    if (requestedUsername && store.findUserByUsername(requestedUsername)) {
      return res.status(409).json({ error: `Username "@${requestedUsername}" is already taken. Please pick another.` });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }
    if (confirmPassword && password !== confirmPassword) {
      return res.status(400).json({ error: 'Password and confirm password do not match.' });
    }

    const existing = store.findUserByEmail(email);
    if (existing) {
      const providers = (existing.linkedProviders || [existing.provider]).map((p) => p.toUpperCase()).join(', ');
      return res.status(409).json({
        error: `An account with ${email} already exists (signed up via ${providers}). Please switch to Login or use Forgot Password.`,
      });
    }

    const username = requestedUsername || store.generateUniqueUsername('', email);
    const nowIso = new Date().toISOString();
    const meta = getClientMeta(req);
    const user = store.addUser({
      id: generateId('usr'),
      name,
      username,
      email,
      phone,
      passwordHash: hashPassword(password),
      provider: 'email',
      linkedProviders: ['email'],
      avatarUrl: sanitizeAvatarUrl(req.body.avatarUrl),
      role: 'customer',
      createdAt: nowIso,
      lastLoginAt: nowIso,
      loginCount: 1,
    });

    store.addLoginEvent({
      id: generateId('log'),
      userId: user.id,
      userName: user.name,
      email: user.email,
      eventType: 'New Registration',
      method: 'EMAIL',
      status: 'Success',
      timestamp: nowIso,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    const emailEntry = await sendOwnerEmail({
      eventType: 'new_registration',
      subject: `New Customer Registration: ${user.name} (@${user.username})`,
      badge: 'New Registration',
      title: `New Customer Registered on ${config.owner.name} Portfolio`,
      rows: [
        ['Full Name', user.name],
        ['Username', `@${user.username}`],
        ['Email', user.email],
        ['Phone', user.phone || 'Not provided'],
        ['Sign-Up Method', 'Username / Email & Password'],
        ['Registered At (IST)', formatDate(nowIso)],
        ['Total Registered Users', String(store.getAllData().users.length)],
      ],
      bodyHtml: `<p style="font-size:13px;color:#334155;line-height:1.6;">Your updated customer directory is attached as <strong>portfolio-users-report.xlsx</strong>. For security, customer passwords are encrypted and never included in emails or spreadsheets.</p>`,
      attachExcel: true,
      summaryText: `New Registration: ${user.name} (@${user.username}, ${user.email}) Phone: ${user.phone || 'N/A'}`,
    });

    const smsEntry = await sendOwnerSms({
      eventType: 'new_registration_sms',
      message: `New registration on Tej Portfolio: ${user.name}, Email: ${user.email}, Phone: ${user.phone || 'N/A'}.`,
    });

    setSessionCookie(res, user, true);

    return res.status(201).json({
      message: 'Account created successfully! Welcome to the portfolio.',
      user: store.toPublicUser(user),
      notifications: {
        emailStatus: emailEntry.status,
        smsStatus: smsEntry.status,
      },
    });
  } catch (err) {
    console.error('[Register] Error:', err);
    return res.status(500).json({ error: 'Unable to complete registration right now. Please try again.' });
  }
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  try {
    const identifier = String(req.body.identifier || req.body.email || req.body.username || '').trim();
    const password = String(req.body.password || '');
    const remember = req.body.remember !== false;

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Please enter your username or email and password.' });
    }

    const user = store.findUserByIdentifier(identifier);
    const meta = getClientMeta(req);
    const nowIso = new Date().toISOString();

    if (!user) {
      store.addLoginEvent({
        id: generateId('log'),
        userId: null,
        userName: 'Unknown',
        email: identifier,
        eventType: 'Login Attempt',
        method: 'USERNAME/EMAIL',
        status: 'Failed (Not Found)',
        timestamp: nowIso,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return res.status(401).json({
        error: 'No account found with that username or email. Please create an account or sign in with Google/GitHub/LinkedIn.',
      });
    }

    if (!user.passwordHash) {
      const providers = (user.linkedProviders || [user.provider]).map((p) => p.toUpperCase()).join(', ');
      return res.status(401).json({
        error: `This account was created via ${providers}. Click ${providers} above to sign in — then set a portfolio password in your Profile if you want to log in with username & password too.`,
      });
    }

    if (!verifyPassword(password, user.passwordHash)) {
      store.addLoginEvent({
        id: generateId('log'),
        userId: user.id,
        userName: user.name,
        email: user.email,
        eventType: 'Login Attempt',
        method: 'EMAIL',
        status: 'Failed (Wrong Password)',
        timestamp: nowIso,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return res.status(401).json({
        error: 'Incorrect password. Please try again or click Forgot Password.',
      });
    }

    const updatedUser = store.updateUser(user.id, (u) => ({
      ...u,
      lastLoginAt: nowIso,
      loginCount: (u.loginCount || 0) + 1,
    }));

    store.addLoginEvent({
      id: generateId('log'),
      userId: updatedUser.id,
      userName: updatedUser.name,
      email: updatedUser.email,
      eventType: 'Login',
      method: 'EMAIL',
      status: 'Success',
      timestamp: nowIso,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    const emailEntry = await sendOwnerEmail({
      eventType: 'user_login',
      subject: `User Login Alert: ${updatedUser.name} (${updatedUser.email})`,
      badge: 'Customer Login',
      title: `${updatedUser.name} logged into your portfolio`,
      rows: [
        ['Full Name', updatedUser.name],
        ['Email', updatedUser.email],
        ['Phone', updatedUser.phone || 'Not provided'],
        ['Login Method', 'Email & Password'],
        ['Login Count', String(updatedUser.loginCount)],
        ['Time (IST)', formatDate(nowIso)],
      ],
      bodyHtml: `<p style="font-size:13px;color:#334155;line-height:1.6;">Updated user list & login history attached as <strong>portfolio-users-report.xlsx</strong>.</p>`,
      attachExcel: true,
      summaryText: `Login: ${updatedUser.name} (${updatedUser.email}) — login #${updatedUser.loginCount}`,
    });

    setSessionCookie(res, updatedUser, remember);

    return res.json({
      message: `Welcome back, ${updatedUser.name}! Projects are now unlocked.`,
      user: store.toPublicUser(updatedUser),
      notifications: { emailStatus: emailEntry.status },
    });
  } catch (err) {
    console.error('[Login] Error:', err);
    return res.status(500).json({ error: 'Unable to log in right now. Please try again.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie(USER_COOKIE, { path: '/' });
  res.json({ message: 'You have been logged out safely.' });
});

app.post('/api/auth/profile', authLimiter, requireAuth, async (req, res) => {
  try {
    const name = String(req.body.name || req.user.name || '').trim().slice(0, 80);
    const phone = sanitizePhone(req.body.phone !== undefined ? req.body.phone : req.user.phone);
    const requestedUsername = req.body.username !== undefined
      ? store.normalizeUsername(req.body.username)
      : req.user.username;
    const newPassword = String(req.body.newPassword || '');
    const confirmPassword = String(req.body.confirmPassword || '');
    const avatarUrl = req.body.avatarUrl !== undefined
      ? sanitizeAvatarUrl(req.body.avatarUrl)
      : req.user.avatarUrl;

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    }
    if (requestedUsername && requestedUsername.length < 3) {
      return res.status(400).json({ error: 'Username must be at least 3 characters (letters, numbers, . _ -).' });
    }
    if (requestedUsername) {
      const conflict = store.findUserByUsername(requestedUsername);
      if (conflict && conflict.id !== req.user.id) {
        return res.status(409).json({ error: `Username "@${requestedUsername}" is already taken.` });
      }
    }
    if (newPassword) {
      if (newPassword.length < 6) {
        return res.status(400).json({ error: 'Portfolio password must be at least 6 characters long.' });
      }
      if (confirmPassword && newPassword !== confirmPassword) {
        return res.status(400).json({ error: 'New password and confirm password do not match.' });
      }
    }

    const updated = store.updateUser(req.user.id, (u) => {
      const linked = Array.isArray(u.linkedProviders) ? [...u.linkedProviders] : [u.provider || 'email'];
      if (newPassword && !linked.includes('email')) linked.push('email');
      return {
        ...u,
        name,
        phone,
        username: requestedUsername || u.username || store.generateUniqueUsername('', u.email, u.id),
        avatarUrl,
        passwordHash: newPassword ? hashPassword(newPassword) : u.passwordHash,
        linkedProviders: linked,
      };
    });

    await saveExcelSnapshot().catch(() => {});

    return res.json({
      message: newPassword
        ? 'Profile & portfolio password saved! You can now log in using your username/email and password too.'
        : 'Profile updated successfully!',
      user: store.toPublicUser(updated),
    });
  } catch (err) {
    console.error('[Profile] Error:', err);
    return res.status(500).json({ error: 'Could not update profile right now.' });
  }
});

// ---------- Forgot Password & Reset ----------
app.post('/api/auth/forgot-password', authLimiter, async (req, res) => {
  try {
    const identifier = String(req.body.identifier || req.body.email || '').trim();
    if (!identifier) {
      return res.status(400).json({ error: 'Please enter your registered username or email address.' });
    }

    const user = store.findUserByIdentifier(identifier);
    if (!user) {
      return res.status(404).json({
        error: 'We could not find an account with that username or email address. Please register first.',
      });
    }
    const email = user.email;

    const otp = generateOtp();
    const expiresMinutes = 15;
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + expiresMinutes * 60 * 1000).toISOString();
    const meta = getClientMeta(req);

    // Expire any previous pending resets for this email
    const existing = store.findLatestActiveReset(email);
    if (existing) {
      store.updatePasswordReset(existing.id, (r) => ({ ...r, status: 'Superseded' }));
    }

    const resetRecord = store.addPasswordReset({
      id: generateId('rst'),
      userId: user.id,
      userName: user.name,
      email: user.email,
      phone: user.phone || '',
      otpHash: hashValue(otp),
      status: 'Pending',
      requestedAt: nowIso,
      expiresAt,
      completedAt: null,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    // Email user the OTP if SMTP configured
    const userOtpResult = await sendUserResetOtpEmail({
      email: user.email,
      name: user.name,
      otp,
      expiresMinutes,
    });

    // Email owner with Excel report containing the Password Resets sheet
    const ownerMail = await sendOwnerEmail({
      eventType: 'password_reset_request',
      subject: `Password Reset Request (Excel Attached): ${user.name}`,
      badge: 'Forgot Password Alert',
      title: `Password reset requested by ${user.name}`,
      rows: [
        ['Reset ID', resetRecord.id],
        ['Full Name', user.name],
        ['Email', user.email],
        ['Phone', user.phone || 'Not provided'],
        ['Status', 'Pending OTP Verification'],
        ['Requested At (IST)', formatDate(nowIso)],
        ['Expires At (IST)', formatDate(expiresAt)],
        ['IP Address', meta.ip],
      ],
      bodyHtml: `<p style="font-size:13px;color:#334155;line-height:1.6;">The updated Excel sheet (<strong>portfolio-users-report.xlsx</strong>) with the <em>Password Resets</em> tab is attached. For customer security, plaintext passwords are never stored or emailed — customers reset using a one-time 6-digit OTP.</p>`,
      attachExcel: true,
      summaryText: `Password reset requested: ${user.name} (${user.email})`,
    });

    const integrationStatus = getIntegrationStatus();
    return res.json({
      message: userOtpResult.sent
        ? `A 6-digit reset code has been emailed to ${email}.`
        : 'Reset code generated! Since live SMTP is not configured yet, use the preview code shown below.',
      email,
      expiresMinutes,
      emailSentToUser: Boolean(userOtpResult.sent),
      ownerEmailStatus: ownerMail.status,
      // Only expose demo OTP when live SMTP is not configured
      demoOtp: integrationStatus.smtpConfigured ? undefined : otp,
    });
  } catch (err) {
    console.error('[ForgotPassword] Error:', err);
    return res.status(500).json({ error: 'Could not start password reset. Please try again.' });
  }
});

app.post('/api/auth/reset-password', authLimiter, async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const otp = String(req.body.otp || '').trim();
    const newPassword = String(req.body.newPassword || '');
    const confirmPassword = String(req.body.confirmPassword || '');

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).json({ error: 'Please enter the 6-digit reset code.' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    }
    if (confirmPassword && newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'New password and confirm password do not match.' });
    }

    const activeReset = store.findLatestActiveReset(email);
    if (!activeReset) {
      return res.status(400).json({
        error: 'Reset code is expired or invalid. Please request a new reset code.',
      });
    }

    if (!safeCompareStrings(hashValue(otp), activeReset.otpHash)) {
      return res.status(400).json({
        error: 'Incorrect 6-digit reset code. Please check and try again.',
      });
    }

    const user = store.findUserByEmail(email);
    if (!user) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    const nowIso = new Date().toISOString();
    const meta = getClientMeta(req);

    const linked = Array.isArray(user.linkedProviders) ? [...user.linkedProviders] : [user.provider || 'email'];
    if (!linked.includes('email')) linked.push('email');

    store.updateUser(user.id, (u) => ({
      ...u,
      passwordHash: hashPassword(newPassword),
      linkedProviders: linked,
    }));

    store.updatePasswordReset(activeReset.id, (r) => ({
      ...r,
      status: 'Completed',
      completedAt: nowIso,
    }));

    store.addLoginEvent({
      id: generateId('log'),
      userId: user.id,
      userName: user.name,
      email: user.email,
      eventType: 'Password Reset',
      method: 'OTP RESET',
      status: 'Completed',
      timestamp: nowIso,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    await sendOwnerEmail({
      eventType: 'password_reset_completed',
      subject: `Password Reset Completed (Excel Attached): ${user.name}`,
      badge: 'Reset Completed',
      title: `${user.name} completed a password reset`,
      rows: [
        ['Reset ID', activeReset.id],
        ['Full Name', user.name],
        ['Email', user.email],
        ['Phone', user.phone || 'Not provided'],
        ['Status', 'Completed'],
        ['Completed At (IST)', formatDate(nowIso)],
      ],
      bodyHtml: `<p style="font-size:13px;color:#334155;line-height:1.6;">Updated Excel sheet attached. The user can now sign in with their new password seamlessly.</p>`,
      attachExcel: true,
      summaryText: `Password reset completed for ${user.name} (${user.email})`,
    });

    return res.json({
      message: 'Password updated successfully! You can now log in with your new password.',
    });
  } catch (err) {
    console.error('[ResetPassword] Error:', err);
    return res.status(500).json({ error: 'Unable to reset password right now. Please try again.' });
  }
});

// ---------- Social OAuth (Real + Clearly Labeled Demo Fallback) ----------
const SUPPORTED_PROVIDERS = ['google', 'github', 'linkedin'];

app.get('/auth/:provider', (req, res) => {
  const provider = String(req.params.provider || '').toLowerCase();
  if (!SUPPORTED_PROVIDERS.includes(provider)) {
    return res.status(400).send('Unsupported OAuth provider');
  }
  const authUrl = buildAuthUrl(provider);
  if (!authUrl) {
    return res.redirect(`/?oauth_demo=${encodeURIComponent(provider)}`);
  }
  return res.redirect(authUrl);
});

app.get('/auth/:provider/callback', async (req, res) => {
  const provider = String(req.params.provider || '').toLowerCase();
  const { code, state, error } = req.query;

  if (error || !SUPPORTED_PROVIDERS.includes(provider)) {
    return res.redirect(`/?auth_error=${encodeURIComponent(error || 'OAuth login cancelled')}`);
  }
  if (!code || !state || !consumeState(String(state), provider)) {
    return res.redirect(`/?auth_error=${encodeURIComponent('OAuth session expired or invalid. Please try again.')}`);
  }

  try {
    const profile = await exchangeOAuthCode(provider, String(code));
    const result = await handleOAuthUserLogin(profile, req, res);
    const setupFlag = result.needsPasswordSetup ? '&setup_password=1' : '';
    return res.redirect(`/?auth_success=1${setupFlag}#projects`);
  } catch (err) {
    console.error(`[OAuth:${provider}] Callback error:`, err.message);
    return res.redirect(`/?auth_error=${encodeURIComponent(err.message || 'OAuth login failed')}`);
  }
});

app.post('/api/auth/social-demo', authLimiter, async (req, res) => {
  try {
    const provider = String(req.body.provider || '').toLowerCase();
    const name = String(req.body.name || '').trim().slice(0, 80);
    const username = store.normalizeUsername(req.body.username);
    const email = normalizeEmail(req.body.email);
    const avatarUrl = sanitizeAvatarUrl(req.body.avatarUrl);

    if (!SUPPORTED_PROVIDERS.includes(provider)) {
      return res.status(400).json({ error: 'Unsupported social login provider.' });
    }
    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Please enter your name for social sign-in.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const result = await handleOAuthUserLogin(
      { provider, name, username, email, avatarUrl },
      req,
      res
    );

    return res.json({
      message: result.isNewUser
        ? `Registered & signed in with ${provider.toUpperCase()}!`
        : `Welcome back, ${result.user.name}! Signed in with ${provider.toUpperCase()}.`,
      user: result.user,
      isNewUser: result.isNewUser,
      needsPasswordSetup: result.needsPasswordSetup,
      notifications: { emailStatus: result.emailStatus },
    });
  } catch (err) {
    console.error('[SocialDemo] Error:', err);
    return res.status(500).json({ error: 'Social sign-in failed. Please try again.' });
  }
});

// ---------- Gated Projects ----------
app.get('/api/projects', requireAuth, (req, res) => {
  res.json({
    projects: PORTFOLIO_PROJECTS,
    unlockedFor: store.toPublicUser(req.user),
  });
});

// ---------- Contact Form ----------
app.post('/api/contact', contactLimiter, async (req, res) => {
  try {
    const name = String(req.body.name || '').trim().slice(0, 80);
    const email = normalizeEmail(req.body.email);
    const phone = sanitizePhone(req.body.phone);
    const subject = String(req.body.subject || 'Portfolio Project Inquiry').trim().slice(0, 120);
    const message = String(req.body.message || '').trim().slice(0, 2000);

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Please enter your name.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!message || message.length < 5) {
      return res.status(400).json({ error: 'Please enter a short message (at least 5 characters).' });
    }

    const nowIso = new Date().toISOString();
    const meta = getClientMeta(req);

    const record = store.addContactMessage({
      id: generateId('msg'),
      name,
      email,
      phone,
      subject,
      message,
      createdAt: nowIso,
      ip: meta.ip,
    });

    const emailEntry = await sendOwnerEmail({
      eventType: 'contact_form',
      subject: `New Portfolio Message from ${name}: ${subject}`,
      badge: 'Contact Form Alert',
      title: `New message from ${name}`,
      rows: [
        ['Message ID', record.id],
        ['Sender Name', name],
        ['Sender Email', email],
        ['Sender Phone', phone || 'Not provided'],
        ['Subject', subject],
        ['Received At (IST)', formatDate(nowIso)],
      ],
      bodyHtml: `<div style="background:#f1f5f9;border-left:4px solid #0891b2;padding:14px 16px;border-radius:8px;font-size:14px;color:#0f172a;white-space:pre-wrap;line-height:1.6;">${require('./src/security').escapeHtml(message)}</div>`,
      attachExcel: true,
      summaryText: `Contact from ${name} (${email} / ${phone || 'N/A'}): ${subject} — ${message}`,
    });

    const smsEntry = await sendOwnerSms({
      eventType: 'contact_form_sms',
      message: `Tej Portfolio msg from ${name} (${phone || email}): ${subject} - ${message.slice(0, 120)}`,
    });

    const quickLinks = buildQuickContactLinks({ name, email, phone, subject, message });

    return res.status(201).json({
      message: 'Message received! Thank you for reaching out.',
      recordId: record.id,
      notifications: {
        emailStatus: emailEntry.status,
        emailNote: emailEntry.note,
        smsStatus: smsEntry.status,
        smsNote: smsEntry.note,
      },
      quickLinks,
    });
  } catch (err) {
    console.error('[Contact] Error:', err);
    return res.status(500).json({ error: 'Unable to submit your message right now. Please try again.' });
  }
});

// ---------- Owner Admin Panel & Excel Reports ----------
app.post('/api/admin/login', authLimiter, (req, res) => {
  const email = normalizeEmail(req.body.email);
  const password = String(req.body.password || '');

  if (email !== config.admin.email || !safeCompareStrings(password, config.admin.password)) {
    return res.status(401).json({ error: 'Invalid owner email or admin password.' });
  }

  setAdminCookie(res);
  return res.json({ message: 'Owner Admin access granted.', isAdmin: true });
});

app.post('/api/admin/logout', (req, res) => {
  res.clearCookie(ADMIN_COOKIE, { path: '/' });
  res.json({ message: 'Signed out of Owner Admin panel.' });
});

app.get('/api/admin/dashboard', requireAdmin, (req, res) => {
  const data = store.getAllData();
  res.json({
    stats: {
      totalUsers: data.users.length,
      totalLogins: data.loginHistory.length,
      totalResets: data.passwordResets.length,
      totalMessages: data.contactMessages.length,
      totalOutbox: data.outbox.length,
    },
    users: data.users.map((u) => store.toPublicUser(u)),
    loginHistory: data.loginHistory.slice(0, 100),
    passwordResets: data.passwordResets.slice(0, 100).map((r) => ({
      id: r.id,
      userName: r.userName,
      email: r.email,
      phone: r.phone,
      status: r.status,
      requestedAt: r.requestedAt,
      expiresAt: r.expiresAt,
      completedAt: r.completedAt,
      ip: r.ip,
    })),
    contactMessages: data.contactMessages.slice(0, 100),
    outbox: data.outbox.slice(0, 100),
    integrations: getIntegrationStatus(),
    owner: {
      name: config.owner.name,
      email: config.owner.email,
      phone: config.owner.displayPhone,
    },
  });
});

app.get('/api/admin/export-excel', requireAdmin, async (req, res) => {
  try {
    const buffer = await generateExcelBuffer();
    const dateStamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="tej-portfolio-report-${dateStamp}.xlsx"`);
    return res.send(buffer);
  } catch (err) {
    console.error('[ExportExcel] Error:', err);
    return res.status(500).json({ error: 'Could not generate Excel file.' });
  }
});

app.post('/api/admin/email-excel', requireAdmin, async (req, res) => {
  try {
    const data = store.getAllData();
    const entry = await sendOwnerEmail({
      eventType: 'manual_excel_report',
      subject: `Full Portfolio Users & Activity Excel Report (${data.users.length} Users)`,
      badge: 'Excel Report',
      title: 'Your Requested Portfolio Excel Workbook',
      rows: [
        ['Total Registered Users', String(data.users.length)],
        ['Total Login Events', String(data.loginHistory.length)],
        ['Total Password Resets', String(data.passwordResets.length)],
        ['Total Contact Messages', String(data.contactMessages.length)],
        ['Generated At (IST)', formatDate(new Date().toISOString())],
      ],
      bodyHtml: `<p style="font-size:13px;color:#334155;line-height:1.6;">Attached is your complete 5-sheet workbook: <strong>Summary</strong>, <strong>Users</strong>, <strong>Login History</strong>, <strong>Password Resets</strong>, and <strong>Contact Messages</strong>.</p>`,
      attachExcel: true,
      summaryText: `Manual Excel Report: ${data.users.length} users, ${data.loginHistory.length} logins, ${data.passwordResets.length} resets, ${data.contactMessages.length} messages.`,
    });
    return res.json({
      message:
        entry.status === 'sent'
          ? `Excel report emailed to ${config.owner.email}!`
          : 'Excel report generated & saved in Outbox. Configure SMTP in .env to deliver straight to your Gmail inbox.',
      entry,
    });
  } catch (err) {
    console.error('[EmailExcel] Error:', err);
    return res.status(500).json({ error: 'Could not dispatch Excel report.' });
  }
});

// SPA Fallback (Express 5 compatible)
app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found.' });
  }
  return res.sendFile(path.join(config.paths.publicDir, 'index.html'));
});

// Initialize store & initial Excel snapshot on startup
store.loadStore();
saveExcelSnapshot().catch((err) => console.error('[Startup Excel] Error:', err.message));

const server = app.listen(config.port, () => {
  const status = getIntegrationStatus();
  console.log('');
  console.log(`✨ ${config.owner.name} Glass Portfolio running at: ${config.appUrl}`);
  console.log(`   Owner Email : ${config.owner.email}`);
  console.log(`   Owner Phone : ${config.owner.displayPhone}`);
  console.log(`   Admin Login : ${config.admin.email} (set ADMIN_PASSWORD in .env)`);
  console.log(`   SMTP Email  : ${status.smtpConfigured ? 'LIVE' : 'DEMO/OUTBOX (add SMTP_USER & SMTP_PASS in .env)'}`);
  console.log(`   SMS Gateway : ${status.smsConfigured ? `LIVE (${status.smsProvider})` : 'DEMO/OUTBOX (add Fast2SMS/Twilio keys in .env)'}`);
  console.log(
    `   OAuth Live  : Google=${status.oauth.google ? 'YES' : 'DEMO'}, GitHub=${status.oauth.github ? 'YES' : 'DEMO'}, LinkedIn=${status.oauth.linkedin ? 'YES' : 'DEMO'}`
  );
  if (config.usingEphemeralSecret) {
    console.log('   Note: Using ephemeral SESSION_SECRET (set SESSION_SECRET in .env for persistent cookies across restarts).');
  }
  console.log('');
});

module.exports = { app, server };
