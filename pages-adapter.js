/* ==========================================================
   TEJ GLASS PORTFOLIO — GitHub Pages Static Mode Adapter
   Intercepts /api/* requests in the browser using localStorage,
   Web Crypto (salted SHA-256), and SheetJS (.xlsx) download so
   the full portfolio works cleanly on static GitHub Pages.
   (For live server DB, SMTP email, SMS & real OAuth, run server.js)
   ========================================================== */
(function () {
  'use strict';

  const STORE_KEY = 'tej_glass_portfolio_static_v1';
  const SESSION_KEY = 'tej_glass_portfolio_session_v1';
  const ADMIN_KEY = 'tej_glass_portfolio_admin_v1';

  const OWNER = {
    name: 'Tej',
    email: 'tejvg24@gmail.com',
    phone: '7619397346',
    whatsappDigits: '917619397346',
  };

  const PROJECTS = window.__TEJ_PORTFOLIO_PROJECTS__ || [];

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          users: Array.isArray(parsed.users) ? parsed.users : [],
          loginHistory: Array.isArray(parsed.loginHistory) ? parsed.loginHistory : [],
          passwordResets: Array.isArray(parsed.passwordResets) ? parsed.passwordResets : [],
          contactMessages: Array.isArray(parsed.contactMessages) ? parsed.contactMessages : [],
          outbox: Array.isArray(parsed.outbox) ? parsed.outbox : [],
        };
      }
    } catch {
      // ignore corrupted storage
    }
    return { users: [], loginHistory: [], passwordResets: [], contactMessages: [], outbox: [] };
  }

  function saveStore(data) {
    localStorage.setItem(STORE_KEY, JSON.stringify(data));
  }

  function genId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function bytesToHex(buf) {
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  async function sha256Hex(str) {
    if (window.crypto && window.crypto.subtle) {
      const enc = new TextEncoder().encode(str);
      const digest = await window.crypto.subtle.digest('SHA-256', enc);
      return bytesToHex(digest);
    }
    // Minimal fallback only for non-secure contexts
    let h = 0;
    for (let i = 0; i < str.length; i += 1) {
      h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
    }
    return String(h >>> 0);
  }

  function randomSalt() {
    if (window.crypto && window.crypto.getRandomValues) {
      const arr = new Uint8Array(16);
      window.crypto.getRandomValues(arr);
      return bytesToHex(arr);
    }
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  async function hashPassword(password) {
    const salt = randomSalt();
    const hash = await sha256Hex(`${salt}:${password}`);
    return `${salt}:${hash}`;
  }

  async function verifyPassword(password, stored) {
    if (!stored || !stored.includes(':')) return false;
    const [salt, expected] = stored.split(':');
    const actual = await sha256Hex(`${salt}:${password}`);
    return actual === expected;
  }

  function normalizeUsername(raw) {
    return String(raw || '')
      .trim()
      .toLowerCase()
      .replace(/^@+/, '')
      .replace(/[^a-z0-9._-]/g, '')
      .slice(0, 32);
  }

  function sanitizeAvatarUrl(raw) {
    const val = String(raw || '').trim();
    if (!val) return '';
    if (/^https?:\/\//i.test(val)) return val.slice(0, 600);
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(val) && val.length <= 250000) return val;
    return '';
  }

  function generateUniqueUsername(store, preferred, email, excludeId = null) {
    const baseRaw = normalizeUsername(preferred) || normalizeUsername(String(email || '').split('@')[0]) || 'user';
    const base = baseRaw.length >= 3 ? baseRaw : `${baseRaw}user`;
    let candidate = base;
    let counter = 1;
    while (store.users.some((u) => u.id !== excludeId && normalizeUsername(u.username || '') === candidate)) {
      counter += 1;
      candidate = `${base.slice(0, 26)}${counter}`;
    }
    return candidate;
  }

  function findUserByIdentifier(store, identifier) {
    const raw = String(identifier || '').trim().toLowerCase();
    if (!raw) return null;
    const uname = normalizeUsername(raw);
    return (
      store.users.find((u) => u.email.toLowerCase() === raw) ||
      store.users.find((u) => uname && normalizeUsername(u.username || '') === uname) ||
      null
    );
  }

  function toPublicUser(u) {
    if (!u) return null;
    return {
      id: u.id,
      name: u.name,
      username: u.username || (u.email ? u.email.split('@')[0] : ''),
      email: u.email,
      phone: u.phone || '',
      provider: u.provider || 'email',
      linkedProviders: Array.isArray(u.linkedProviders) ? u.linkedProviders : [u.provider || 'email'],
      avatarUrl: u.avatarUrl || '',
      hasPassword: Boolean(u.passwordHash),
      role: u.role || 'customer',
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt || u.createdAt,
      loginCount: u.loginCount || 0,
    };
  }

  function getSessionUser(store) {
    const id = localStorage.getItem(SESSION_KEY);
    if (!id) return null;
    return store.users.find((u) => u.id === id) || null;
  }

  function isAdmin() {
    return localStorage.getItem(ADMIN_KEY) === '1';
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim());
  }

  function jsonResponse(obj, status = 200) {
    return new Response(JSON.stringify(obj), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  function addOutbox(store, channel, eventType, to, subject, summary, hasExcel) {
    store.outbox.unshift({
      id: genId(channel),
      channel,
      eventType,
      to,
      subject,
      summary,
      hasExcelAttachment: Boolean(hasExcel),
      status: 'queued_local',
      note: 'GitHub Pages Static Mode — saved in browser storage. Deploy server.js for live SMTP/SMS.',
      createdAt: new Date().toISOString(),
    });
  }

  function buildQuickLinks({ name, email, phone, subject, message }) {
    const text = [
      `New Portfolio Inquiry for ${OWNER.name}`,
      `Name: ${name}`,
      `Email: ${email}`,
      `Phone: ${phone || 'Not provided'}`,
      `Subject: ${subject || 'General Inquiry'}`,
      `Message: ${message}`,
    ].join('\n');
    return {
      whatsappUrl: `https://wa.me/${OWNER.whatsappDigits}?text=${encodeURIComponent(text)}`,
      smsUrl: `sms:${OWNER.phone}?body=${encodeURIComponent(text)}`,
      mailtoUrl: `mailto:${OWNER.email}?subject=${encodeURIComponent(`Portfolio Inquiry: ${subject || 'Hello Tej'}`)}&body=${encodeURIComponent(text)}`,
    };
  }

  function exportExcelInBrowser() {
    const store = loadStore();
    const dateStamp = new Date().toISOString().slice(0, 10);

    if (window.XLSX) {
      const wb = window.XLSX.utils.book_new();
      const summaryRows = [
        { Metric: 'Portfolio Owner', Value: OWNER.name },
        { Metric: 'Owner Email', Value: OWNER.email },
        { Metric: 'Owner Phone', Value: OWNER.phone },
        { Metric: 'Hosting Mode', Value: 'GitHub Pages (Static Browser Storage)' },
        { Metric: 'Total Users', Value: store.users.length },
        { Metric: 'Total Login Events', Value: store.loginHistory.length },
        { Metric: 'Total Password Resets', Value: store.passwordResets.length },
        { Metric: 'Total Contact Messages', Value: store.contactMessages.length },
        { Metric: 'Security Note', Value: 'Passwords are never stored or exported in plaintext.' },
      ];
      window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(summaryRows), 'Summary');
      window.XLSX.utils.book_append_sheet(
        wb,
        window.XLSX.utils.json_to_sheet(
          store.users.map((u) => ({
            UserID: u.id,
            Name: u.name,
            Username: u.username || '',
            Email: u.email,
            Phone: u.phone || '',
            Provider: (u.provider || 'email').toUpperCase(),
            LinkedProviders: (u.linkedProviders || [u.provider || 'email']).join(', ').toUpperCase(),
            ProfileDP: u.avatarUrl || '',
            Logins: u.loginCount || 0,
            RegisteredAt: u.createdAt,
            LastLoginAt: u.lastLoginAt,
          }))
        ),
        'Users'
      );
      window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(store.loginHistory), 'Login History');
      window.XLSX.utils.book_append_sheet(
        wb,
        window.XLSX.utils.json_to_sheet(
          store.passwordResets.map((r) => ({
            ResetID: r.id,
            Name: r.userName,
            Email: r.email,
            Phone: r.phone || '',
            Status: r.status,
            RequestedAt: r.requestedAt,
            CompletedAt: r.completedAt || '',
          }))
        ),
        'Password Resets'
      );
      window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(store.contactMessages), 'Contact Messages');
      window.XLSX.writeFile(wb, `tej-portfolio-report-${dateStamp}.xlsx`);
      return;
    }

    // Fallback CSV if SheetJS CDN is blocked
    const rows = [
      ['Name', 'Email', 'Phone', 'Provider', 'Logins', 'RegisteredAt', 'LastLoginAt'],
      ...store.users.map((u) => [
        u.name,
        u.email,
        u.phone || '',
        u.provider || 'email',
        u.loginCount || 0,
        u.createdAt,
        u.lastLoginAt,
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `tej-portfolio-users-${dateStamp}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  window.__exportPortfolioExcel = exportExcelInBrowser;

  const originalFetch = window.fetch.bind(window);
  window.fetch = async function patchedFetch(input, init = {}) {
    const rawUrl = typeof input === 'string' ? input : input?.url || '';
    const parsedUrl = new URL(rawUrl, window.location.origin);
    const apiPath = parsedUrl.pathname;

    if (!apiPath.startsWith('/api/')) {
      return originalFetch(input, init);
    }

    const method = String(init.method || 'GET').toUpperCase();
    let body = {};
    if (init.body && typeof init.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = {};
      }
    }

    const store = loadStore();
    const nowIso = new Date().toISOString();

    if (apiPath === '/api/public-config') {
      return jsonResponse({
        owner: OWNER,
        integrations: {
          smtpConfigured: false,
          smsConfigured: false,
          smsProvider: 'none',
          oauth: { google: false, github: false, linkedin: false },
        },
        projectsPreview: PROJECTS.map((p) => ({
          id: p.id,
          title: p.title,
          category: p.category,
          year: p.year,
          accent: p.accent,
        })),
        totalProjects: PROJECTS.length,
        staticMode: true,
      });
    }

    if (apiPath === '/api/auth/me') {
      const user = getSessionUser(store);
      return jsonResponse({
        authenticated: Boolean(user),
        user: toPublicUser(user),
        isAdmin: isAdmin(),
      });
    }

    if (apiPath === '/api/auth/register' && method === 'POST') {
      const name = String(body.name || '').trim();
      const requestedUsername = normalizeUsername(body.username);
      const email = String(body.email || '').trim().toLowerCase();
      const phone = String(body.phone || '').trim();
      const password = String(body.password || '');
      const confirmPassword = String(body.confirmPassword || '');

      if (name.length < 2) return jsonResponse({ error: 'Please enter your full name (at least 2 characters).' }, 400);
      if (requestedUsername && requestedUsername.length < 3) {
        return jsonResponse({ error: 'Username must be at least 3 characters (letters, numbers, . _ -).' }, 400);
      }
      if (requestedUsername && store.users.some((u) => normalizeUsername(u.username || '') === requestedUsername)) {
        return jsonResponse({ error: `Username "@${requestedUsername}" is already taken.` }, 409);
      }
      if (!isValidEmail(email)) return jsonResponse({ error: 'Please enter a valid email address.' }, 400);
      if (password.length < 6) return jsonResponse({ error: 'Password must be at least 6 characters long.' }, 400);
      if (confirmPassword && password !== confirmPassword) return jsonResponse({ error: 'Passwords do not match.' }, 400);

      if (store.users.some((u) => u.email.toLowerCase() === email)) {
        return jsonResponse({ error: `An account with ${email} already exists. Please log in instead.` }, 409);
      }

      const username = requestedUsername || generateUniqueUsername(store, '', email);
      const user = {
        id: genId('usr'),
        name,
        username,
        email,
        phone,
        passwordHash: await hashPassword(password),
        provider: 'email',
        linkedProviders: ['email'],
        avatarUrl: sanitizeAvatarUrl(body.avatarUrl),
        role: 'customer',
        createdAt: nowIso,
        lastLoginAt: nowIso,
        loginCount: 1,
      };
      store.users.push(user);
      store.loginHistory.unshift({
        id: genId('log'),
        userName: name,
        email,
        eventType: 'New Registration',
        method: 'EMAIL',
        status: 'Success',
        timestamp: nowIso,
      });
      addOutbox(store, 'email', 'new_registration', OWNER.email, `New Registration: ${name}`, `@${username} (${email})`, true);
      saveStore(store);
      localStorage.setItem(SESSION_KEY, user.id);

      return jsonResponse({
        message: 'Account created! Projects are now unlocked (saved locally on GitHub Pages).',
        user: toPublicUser(user),
      }, 201);
    }

    if (apiPath === '/api/auth/login' && method === 'POST') {
      const identifier = String(body.identifier || body.email || body.username || '').trim();
      const password = String(body.password || '');
      const user = findUserByIdentifier(store, identifier);
      if (!user) return jsonResponse({ error: 'No account found with that username or email. Please register first.' }, 401);
      if (!user.passwordHash) {
        return jsonResponse({ error: `This account uses ${(user.linkedProviders || [user.provider]).join(', ').toUpperCase()}. Sign in with that button, then set a portfolio password in your Profile.` }, 401);
      }
      const ok = await verifyPassword(password, user.passwordHash);
      if (!ok) {
        store.loginHistory.unshift({
          id: genId('log'),
          userName: user.name,
          email: user.email,
          eventType: 'Login Attempt',
          method: 'USERNAME/EMAIL',
          status: 'Failed (Wrong Password)',
          timestamp: nowIso,
        });
        saveStore(store);
        return jsonResponse({ error: 'Incorrect password. Try again or use Forgot Password.' }, 401);
      }
      user.lastLoginAt = nowIso;
      user.loginCount = (user.loginCount || 0) + 1;
      store.loginHistory.unshift({
        id: genId('log'),
        userName: user.name,
        email: user.email,
        eventType: 'Login',
        method: 'USERNAME/EMAIL',
        status: 'Success',
        timestamp: nowIso,
      });
      addOutbox(store, 'email', 'user_login', OWNER.email, `User Login: ${user.name}`, `@${user.username} login #${user.loginCount}`, true);
      saveStore(store);
      localStorage.setItem(SESSION_KEY, user.id);

      return jsonResponse({
        message: `Welcome back, ${user.name}! Projects are unlocked.`,
        user: toPublicUser(user),
      });
    }

    if (apiPath === '/api/auth/profile' && method === 'POST') {
      const user = getSessionUser(store);
      if (!user) return jsonResponse({ error: 'Please log in first.' }, 401);
      const name = String(body.name || user.name || '').trim();
      const username = body.username !== undefined ? normalizeUsername(body.username) : user.username;
      const phone = String(body.phone !== undefined ? body.phone : user.phone || '').trim();
      const avatarUrl = body.avatarUrl !== undefined ? sanitizeAvatarUrl(body.avatarUrl) : user.avatarUrl;
      const newPassword = String(body.newPassword || '');
      const confirmPassword = String(body.confirmPassword || '');

      if (name.length < 2) return jsonResponse({ error: 'Full name must be at least 2 characters.' }, 400);
      if (username && username.length < 3) return jsonResponse({ error: 'Username must be at least 3 characters.' }, 400);
      if (username && store.users.some((u) => u.id !== user.id && normalizeUsername(u.username || '') === username)) {
        return jsonResponse({ error: `Username "@${username}" is already taken.` }, 409);
      }
      if (newPassword) {
        if (newPassword.length < 6) return jsonResponse({ error: 'Password must be at least 6 characters.' }, 400);
        if (confirmPassword && newPassword !== confirmPassword) return jsonResponse({ error: 'Passwords do not match.' }, 400);
        user.passwordHash = await hashPassword(newPassword);
        if (!user.linkedProviders.includes('email')) user.linkedProviders.push('email');
      }
      user.name = name;
      user.username = username || generateUniqueUsername(store, '', user.email, user.id);
      user.phone = phone;
      user.avatarUrl = avatarUrl;
      saveStore(store);
      return jsonResponse({
        message: newPassword
          ? 'Profile & portfolio password saved! You can now log in using your @username or email + password.'
          : 'Profile & DP updated!',
        user: toPublicUser(user),
      });
    }

    if (apiPath === '/api/auth/logout' && method === 'POST') {
      localStorage.removeItem(SESSION_KEY);
      return jsonResponse({ message: 'Logged out safely.' });
    }

    if (apiPath === '/api/auth/forgot-password' && method === 'POST') {
      const identifier = String(body.identifier || body.email || '').trim();
      const user = findUserByIdentifier(store, identifier);
      if (!user) return jsonResponse({ error: 'No account found with that username or email address.' }, 404);
      const email = user.email;
      const otp = String(Math.floor(100000 + Math.random() * 900000));
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      store.passwordResets.unshift({
        id: genId('rst'),
        userName: user.name,
        email: user.email,
        phone: user.phone || '',
        otpHash: await sha256Hex(otp),
        status: 'Pending',
        requestedAt: nowIso,
        expiresAt,
        completedAt: null,
      });
      addOutbox(store, 'email', 'password_reset_request', OWNER.email, `Password Reset: ${user.name}`, `Reset requested for ${email}`, true);
      saveStore(store);
      return jsonResponse({
        message: '6-digit reset code generated! Use the preview code below (GitHub Pages static mode).',
        email,
        expiresMinutes: 15,
        demoOtp: otp,
      });
    }

    if (apiPath === '/api/auth/reset-password' && method === 'POST') {
      const email = String(body.email || '').trim().toLowerCase();
      const otp = String(body.otp || '').trim();
      const newPassword = String(body.newPassword || '');
      if (!/^\d{6}$/.test(otp)) return jsonResponse({ error: 'Enter the 6-digit reset code.' }, 400);
      if (newPassword.length < 6) return jsonResponse({ error: 'Password must be at least 6 characters.' }, 400);
      const rec = store.passwordResets.find(
        (r) => r.email.toLowerCase() === email && r.status === 'Pending' && new Date(r.expiresAt).getTime() > Date.now()
      );
      if (!rec) return jsonResponse({ error: 'Reset code expired or invalid.' }, 400);
      if ((await sha256Hex(otp)) !== rec.otpHash) return jsonResponse({ error: 'Incorrect 6-digit code.' }, 400);
      const user = store.users.find((u) => u.email.toLowerCase() === email);
      if (!user) return jsonResponse({ error: 'Account not found.' }, 404);
      user.passwordHash = await hashPassword(newPassword);
      if (!user.linkedProviders.includes('email')) user.linkedProviders.push('email');
      rec.status = 'Completed';
      rec.completedAt = nowIso;
      store.loginHistory.unshift({
        id: genId('log'),
        userName: user.name,
        email,
        eventType: 'Password Reset',
        method: 'OTP RESET',
        status: 'Completed',
        timestamp: nowIso,
      });
      saveStore(store);
      return jsonResponse({ message: 'Password updated! You can log in with your new password now.' });
    }

    if (apiPath === '/api/auth/social-demo' && method === 'POST') {
      const provider = String(body.provider || '').toLowerCase();
      const name = String(body.name || '').trim();
      const username = normalizeUsername(body.username);
      const email = String(body.email || '').trim().toLowerCase();
      const avatarUrl = sanitizeAvatarUrl(body.avatarUrl);
      if (!['google', 'github', 'linkedin'].includes(provider)) {
        return jsonResponse({ error: 'Unsupported provider.' }, 400);
      }
      if (name.length < 2 || !isValidEmail(email)) {
        return jsonResponse({ error: 'Please enter a valid name and email.' }, 400);
      }
      let user = store.users.find((u) => u.email.toLowerCase() === email);
      let isNew = false;
      if (!user) {
        isNew = true;
        user = {
          id: genId('usr'),
          name,
          username: generateUniqueUsername(store, username, email),
          email,
          phone: '',
          passwordHash: null,
          provider,
          linkedProviders: [provider],
          avatarUrl,
          role: 'customer',
          createdAt: nowIso,
          lastLoginAt: nowIso,
          loginCount: 1,
        };
        store.users.push(user);
      } else {
        if (!user.linkedProviders.includes(provider)) user.linkedProviders.push(provider);
        user.username = user.username || generateUniqueUsername(store, username, email, user.id);
        user.avatarUrl = avatarUrl || user.avatarUrl || '';
        user.lastLoginAt = nowIso;
        user.loginCount = (user.loginCount || 0) + 1;
      }
      store.loginHistory.unshift({
        id: genId('log'),
        userName: user.name,
        email,
        eventType: isNew ? 'New Registration' : 'Login',
        method: provider.toUpperCase(),
        status: 'Success',
        timestamp: nowIso,
      });
      addOutbox(store, 'email', isNew ? 'new_registration' : 'user_login', OWNER.email, `${provider.toUpperCase()} Login: ${user.name}`, `@${user.username} • ${email}`, true);
      saveStore(store);
      localStorage.setItem(SESSION_KEY, user.id);
      return jsonResponse({
        message: isNew
          ? `Registered & signed in with ${provider.toUpperCase()}!`
          : `Welcome back, ${user.name}! Signed in with ${provider.toUpperCase()}.`,
        user: toPublicUser(user),
        needsPasswordSetup: !user.passwordHash,
      });
    }

    if (apiPath === '/api/projects') {
      const user = getSessionUser(store);
      if (!user) return jsonResponse({ error: 'Please log in to view projects.', code: 'AUTH_REQUIRED' }, 401);
      return jsonResponse({ projects: PROJECTS, unlockedFor: toPublicUser(user) });
    }

    if (apiPath === '/api/contact' && method === 'POST') {
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const phone = String(body.phone || '').trim();
      const subject = String(body.subject || 'Portfolio Project Inquiry').trim();
      const message = String(body.message || '').trim();
      if (name.length < 2 || !isValidEmail(email) || message.length < 5) {
        return jsonResponse({ error: 'Please enter a valid name, email, and message (at least 5 characters).' }, 400);
      }
      const record = { id: genId('msg'), name, email, phone, subject, message, createdAt: nowIso };
      store.contactMessages.unshift(record);
      addOutbox(store, 'email', 'contact_form', OWNER.email, `Contact: ${name} - ${subject}`, message.slice(0, 120), true);
      addOutbox(store, 'sms', 'contact_form_sms', OWNER.phone, 'SMS Alert', `From ${name}: ${subject}`, false);
      saveStore(store);
      return jsonResponse({
        message: 'Message saved! Use the instant buttons below to send straight to WhatsApp, SMS (7619397346), or Email (tejvg24@gmail.com).',
        recordId: record.id,
        notifications: { emailStatus: 'queued_local', smsStatus: 'queued_local' },
        quickLinks: buildQuickLinks({ name, email, phone, subject, message }),
      }, 201);
    }

    if (apiPath === '/api/admin/login' && method === 'POST') {
      const email = String(body.email || '').trim().toLowerCase();
      if (email !== OWNER.email) {
        return jsonResponse({ error: `Enter owner email (${OWNER.email}) to open the static preview dashboard.` }, 401);
      }
      localStorage.setItem(ADMIN_KEY, '1');
      return jsonResponse({ message: 'Static Demo Admin Dashboard unlocked!', isAdmin: true });
    }

    if (apiPath === '/api/admin/logout' && method === 'POST') {
      localStorage.removeItem(ADMIN_KEY);
      return jsonResponse({ message: 'Signed out of Demo Admin panel.' });
    }

    if (apiPath === '/api/admin/dashboard') {
      if (!isAdmin()) return jsonResponse({ error: 'Owner admin login required.' }, 401);
      return jsonResponse({
        stats: {
          totalUsers: store.users.length,
          totalLogins: store.loginHistory.length,
          totalResets: store.passwordResets.length,
          totalMessages: store.contactMessages.length,
          totalOutbox: store.outbox.length,
        },
        users: store.users.map(toPublicUser),
        loginHistory: store.loginHistory,
        passwordResets: store.passwordResets.map((r) => ({
          id: r.id,
          userName: r.userName,
          email: r.email,
          phone: r.phone,
          status: r.status,
          requestedAt: r.requestedAt,
          completedAt: r.completedAt,
        })),
        contactMessages: store.contactMessages,
        outbox: store.outbox,
        integrations: {
          smtpConfigured: false,
          smsConfigured: false,
          oauth: { google: false, github: false, linkedin: false },
        },
        owner: OWNER,
      });
    }

    if (apiPath === '/api/admin/email-excel' && method === 'POST') {
      if (!isAdmin()) return jsonResponse({ error: 'Owner admin login required.' }, 401);
      exportExcelInBrowser();
      return jsonResponse({
        message: 'Excel workbook downloaded directly in your browser! (Deploy server.js for automated SMTP emailing to tejvg24@gmail.com.)',
        entry: { status: 'queued_local' },
      });
    }

    return jsonResponse({ error: 'Endpoint not available in static mode.' }, 404);
  };

  // Wire Download Excel link on static Pages to browser Excel export
  document.addEventListener('DOMContentLoaded', () => {
    const dl = document.getElementById('downloadExcelBtn');
    if (dl) {
      dl.addEventListener('click', (e) => {
        e.preventDefault();
        exportExcelInBrowser();
      });
    }
    const adminHint = document.querySelector('#adminLoginForm .tiny-note');
    if (adminHint) {
      adminHint.innerHTML = '<strong>GitHub Pages Static Mode:</strong> Data lives in your browser storage. Enter <code>tejvg24@gmail.com</code> (any password) to preview &amp; export Excel. Deploy <code>server.js</code> for live server auth &amp; SMTP emails.';
    }
    const badge = document.createElement('div');
    badge.style.cssText = 'position:fixed;left:14px;bottom:14px;z-index:80;font-size:11px;padding:6px 12px;border-radius:999px;background:rgba(15,23,48,0.72);backdrop-filter:blur(14px);border:1px solid rgba(255,255,255,0.18);color:rgba(226,232,240,0.88);pointer-events:auto;';
    badge.innerHTML = 'Live Static Preview (GitHub Pages) &bull; <a href="https://github.com/vishnustill123456789-dotcom/tej-glass-portfolio" target="_blank" rel="noopener" style="color:#38bdf8;text-decoration:underline;">Source</a>';
    document.body.appendChild(badge);
  });
})();
