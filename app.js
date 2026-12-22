/* ==========================================================
   TEJ GLASS PORTFOLIO — Client Application Logic
   ========================================================== */
(function () {
  'use strict';

  const state = {
    user: null,
    isAdmin: false,
    config: null,
    projects: [],
    activeCategory: 'All',
    adminData: null,
    activeAdminTab: 'users',
    pendingScrollToProjects: false,
  };

  // Gradient mapping for project cards
  const ACCENT_MAP = {
    'from-cyan-400 to-indigo-500': 'linear-gradient(135deg, #22d3ee, #6366f1)',
    'from-violet-400 to-fuchsia-500': 'linear-gradient(135deg, #a78bfa, #d946ef)',
    'from-emerald-400 to-cyan-500': 'linear-gradient(135deg, #34d399, #06b6d4)',
    'from-amber-400 to-rose-500': 'linear-gradient(135deg, #fbbf24, #f43f5e)',
    'from-sky-400 to-violet-500': 'linear-gradient(135deg, #38bdf8, #8b5cf6)',
    'from-teal-400 to-blue-500': 'linear-gradient(135deg, #2dd4bf, #3b82f6)',
  };

  // ---------- Helpers ----------
  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDateIST(iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return String(iso);
    }
  }

  async function api(url, options = {}) {
    const opts = {
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    };
    const resp = await fetch(url, opts);
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const err = new Error(data.error || 'Something went wrong. Please try again.');
      err.status = resp.status;
      err.code = data.code;
      throw err;
    }
    return data;
  }

  function showToast(message, type = 'info') {
    const stack = $('toastStack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'all 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 4200);
  }

  function setAlert(id, message, type = 'error') {
    const box = $(id);
    if (!box) return;
    if (!message) {
      box.classList.add('hidden');
      box.textContent = '';
      return;
    }
    box.className = `form-alert ${type}`;
    box.textContent = message;
  }

  function setButtonLoading(btn, loading, loadingLabel = 'Please wait...') {
    if (!btn) return;
    if (loading) {
      btn.dataset.origHtml = btn.innerHTML;
      btn.disabled = true;
      btn.textContent = loadingLabel;
    } else {
      btn.disabled = false;
      if (btn.dataset.origHtml) {
        btn.innerHTML = btn.dataset.origHtml;
      }
    }
  }

  function openModal(id) {
    const el = $(id);
    if (!el) return;
    el.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeModal(id) {
    const el = $(id);
    if (!el) return;
    el.classList.add('hidden');
    const anyOpen = document.querySelector('.modal-backdrop:not(.hidden)');
    if (!anyOpen) document.body.style.overflow = '';
  }

  // ---------- Theme Toggle ----------
  function initTheme() {
    const saved = localStorage.getItem('tej_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', saved);
    $('themeToggleBtn')?.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') || 'dark';
      const next = current === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('tej_theme', next);
      showToast(`Switched to ${next === 'dark' ? 'Aurora Dark' : 'Frosted Crystal'} glass theme`, 'info');
    });
  }

  function safeImgUrl(url) {
    const val = String(url || '').trim();
    if (/^https?:\/\//i.test(val) || /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(val)) return val;
    return '';
  }

  function renderAvatarInner(user) {
    const initial = escapeHtml((user?.name || user?.email || 'U').charAt(0).toUpperCase());
    const url = safeImgUrl(user?.avatarUrl);
    if (!url) return initial;
    return `<img src="${escapeHtml(url)}" alt="${escapeHtml(user?.name || 'User')} DP" referrerpolicy="no-referrer" data-fallback-initial="${initial}" />`;
  }

  function attachAvatarFallbacks(root = document) {
    root.querySelectorAll('img[data-fallback-initial]').forEach((img) => {
      img.addEventListener(
        'error',
        () => {
          const parent = img.parentElement;
          if (parent) parent.textContent = img.dataset.fallbackInitial || 'U';
        },
        { once: true }
      );
    });
  }

  function openProfileModal(promptMsg = '') {
    if (!state.user) {
      openAuthModal('login', 'Please log in first to manage your profile.');
      return;
    }
    setAlert('profileAlert', promptMsg || '', promptMsg ? 'info' : 'error');
    $('profileName').value = state.user.name || '';
    $('profileUsername').value = state.user.username || '';
    $('profilePhone').value = state.user.phone || '';
    $('profileAvatarUrl').value = state.user.avatarUrl || '';
    $('profileNewPassword').value = '';
    $('profileConfirmPassword').value = '';
    const preview = $('profileDpPreview');
    if (preview) {
      preview.innerHTML = renderAvatarInner(state.user);
      attachAvatarFallbacks(preview);
    }
    $('profileModalSubtitle').textContent = state.user.hasPassword
      ? `Signed in as @${state.user.username || ''} (${(state.user.provider || 'email').toUpperCase()}). Update your DP, username, or password.`
      : `Welcome via ${(state.user.provider || 'OAuth').toUpperCase()}! Set a portfolio password below to also log in using username & password.`;
    openModal('profileModal');
  }

  // ---------- Auth UI Sync ----------
  function renderAuthState() {
    const navAuthArea = $('navAuthArea');
    const lockBadge = $('navLockBadge');
    const drawerLockLabel = $('drawerLockLabel');
    const mobileAuthBtn = $('mobileAuthBtn');
    const heroAccessLabel = $('heroProjectAccessLabel');
    const projectsLockedView = $('projectsLockedView');
    const projectsUnlockedView = $('projectsUnlockedView');
    const projectsSub = $('projectsSectionSub');

    if (state.user) {
      const shortName = (state.user.name || state.user.username || state.user.email).split(' ')[0];
      const handle = state.user.username ? `@${state.user.username}` : '';

      navAuthArea.innerHTML = `
        <div class="user-menu-wrap">
          <button type="button" class="user-avatar-btn" id="userMenuTrigger" aria-expanded="false">
            <span class="user-avatar-circle">${renderAvatarInner(state.user)}</span>
            <span class="hide-xs">${escapeHtml(shortName)}</span>
          </button>
          <div class="user-dropdown hidden" id="userDropdown">
            <div class="user-dropdown-head">
              <div class="dropdown-user-row">
                <span class="dropdown-avatar">${renderAvatarInner(state.user)}</span>
                <div>
                  <strong>${escapeHtml(state.user.name)}</strong>
                  <span>${escapeHtml(handle || state.user.email)}</span>
                </div>
              </div>
              <span style="margin-top:6px;">${escapeHtml(state.user.email)}</span>
            </div>
            <button type="button" class="dropdown-item" id="ddProfileBtn">Profile, DP &amp; Password</button>
            <button type="button" class="dropdown-item" id="ddProjectsBtn">View Projects</button>
            <button type="button" class="dropdown-item" id="ddAdminBtn">Owner Excel Panel</button>
            <button type="button" class="dropdown-item danger" id="ddLogoutBtn">Logout</button>
          </div>
        </div>
      `;
      attachAvatarFallbacks(navAuthArea);

      $('userMenuTrigger')?.addEventListener('click', (e) => {
        e.stopPropagation();
        const dd = $('userDropdown');
        const expanded = !dd.classList.contains('hidden');
        dd.classList.toggle('hidden');
        e.currentTarget.setAttribute('aria-expanded', String(!expanded));
      });
      $('ddProfileBtn')?.addEventListener('click', () => {
        $('userDropdown')?.classList.add('hidden');
        openProfileModal();
      });
      $('ddProjectsBtn')?.addEventListener('click', () => {
        $('userDropdown')?.classList.add('hidden');
        document.getElementById('projects')?.scrollIntoView({ behavior: 'smooth' });
      });
      $('ddAdminBtn')?.addEventListener('click', () => {
        $('userDropdown')?.classList.add('hidden');
        openAdminModal();
      });
      $('ddLogoutBtn')?.addEventListener('click', handleLogout);

      if (lockBadge) {
        lockBadge.classList.add('unlocked');
        lockBadge.title = 'Projects Unlocked';
        lockBadge.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>`;
      }
      if (drawerLockLabel) {
        drawerLockLabel.textContent = 'Unlocked';
        drawerLockLabel.classList.add('unlocked');
      }
      if (mobileAuthBtn) {
        mobileAuthBtn.textContent = `Logout (${shortName})`;
      }
      if (heroAccessLabel) {
        heroAccessLabel.textContent = '"Unlocked ✓"';
      }
      if (projectsSub) {
        projectsSub.textContent = `Welcome, ${state.user.name}! Explore live case studies, architectures, and tech stacks below.`;
      }

      projectsLockedView?.classList.add('hidden');
      projectsUnlockedView?.classList.remove('hidden');
      $('unlockedUserName').textContent = state.user.name;
      if ($('unlockedUserHandle')) $('unlockedUserHandle').textContent = handle || state.user.email;
      $('unlockedUserProvider').textContent = (state.user.provider || 'email').toUpperCase();
      if ($('unlockedUserAvatar')) {
        $('unlockedUserAvatar').innerHTML = renderAvatarInner(state.user);
        attachAvatarFallbacks($('unlockedUserAvatar'));
      }
    } else {
      navAuthArea.innerHTML = `
        <button type="button" class="glass-btn glass-btn-primary glass-btn-sm" id="navLoginBtn">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>
          <span>Login</span>
        </button>
      `;
      $('navLoginBtn')?.addEventListener('click', () => openAuthModal('login'));

      if (lockBadge) {
        lockBadge.classList.remove('unlocked');
        lockBadge.title = 'Login required to view projects';
        lockBadge.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
      }
      if (drawerLockLabel) {
        drawerLockLabel.textContent = 'Locked';
        drawerLockLabel.classList.remove('unlocked');
      }
      if (mobileAuthBtn) {
        mobileAuthBtn.textContent = 'Login / Sign Up';
      }
      if (heroAccessLabel) {
        heroAccessLabel.textContent = '"Login to Unlock"';
      }
      if (projectsSub) {
        projectsSub.textContent = 'Sign in to unlock full project case studies, tech stacks, architecture highlights, and previews.';
      }

      projectsLockedView?.classList.remove('hidden');
      projectsUnlockedView?.classList.add('hidden');
      state.projects = [];
    }
  }

  // ---------- Auth Modal Tabs ----------
  function switchAuthTab(tab) {
    document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
      if (btn.classList.contains('auth-tab')) {
        btn.classList.toggle('active', btn.dataset.authTab === tab);
      }
    });
    setAlert('authAlert', '');

    const loginForm = $('loginForm');
    const registerForm = $('registerForm');
    const forgotWrap = $('forgotFormWrap');
    const socialBlock = $('socialAuthBlock');

    loginForm?.classList.toggle('hidden', tab !== 'login');
    registerForm?.classList.toggle('hidden', tab !== 'register');
    forgotWrap?.classList.toggle('hidden', tab !== 'forgot');
    socialBlock?.classList.toggle('hidden', tab === 'forgot');

    const titles = {
      login: ['Welcome Back', 'Sign in with your account to unlock all projects.'],
      register: ['Create Free Account', 'Register once — log in anytime in the future with the same details.'],
      forgot: ['Forgot Password', 'Reset safely with a 6-digit verification code.'],
    };
    const [t, s] = titles[tab] || titles.login;
    $('authModalTitle').textContent = t;
    $('authModalSubtitle').textContent = s;
  }

  function openAuthModal(tab = 'login', promptMessage = '') {
    switchAuthTab(tab);
    if (promptMessage) {
      setAlert('authAlert', promptMessage, 'info');
    }
    openModal('authModal');
  }

  // ---------- Load Projects (Gated) ----------
  async function loadProjects() {
    if (!state.user) return;
    try {
      const data = await api('/api/projects');
      state.projects = data.projects || [];
      renderProjectsGrid();
    } catch (err) {
      if (err.status === 401) {
        state.user = null;
        renderAuthState();
      } else {
        showToast(err.message, 'error');
      }
    }
  }

  function renderProjectsGrid() {
    const grid = $('projectsGrid');
    if (!grid) return;
    const filtered =
      state.activeCategory === 'All'
        ? state.projects
        : state.projects.filter((p) => p.category === state.activeCategory);

    if (!filtered.length) {
      grid.innerHTML = `<div class="empty-table-msg">No projects in this category yet.</div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((proj) => {
        const bg = ACCENT_MAP[proj.accent] || 'linear-gradient(135deg, #22d3ee, #6366f1)';
        return `
          <article class="glass-panel project-card">
            <div class="project-visual" style="background: ${bg};">
              <div class="proj-vis-top">
                <span class="proj-cat-badge">${escapeHtml(proj.category)}</span>
                <span class="proj-cat-badge">${escapeHtml(proj.year)}</span>
              </div>
              <div class="proj-vis-metric">${escapeHtml(proj.metrics)}</div>
            </div>
            <h3>${escapeHtml(proj.title)}</h3>
            <p>${escapeHtml(proj.tagline)}</p>
            <div class="project-tech-row">
              ${(proj.tech || []).map((t) => `<span class="glass-tag">${escapeHtml(t)}</span>`).join('')}
            </div>
            <div class="project-actions">
              <button type="button" class="glass-btn glass-btn-primary glass-btn-sm" data-view-project="${escapeHtml(proj.id)}">
                View Details
              </button>
              <a href="#contact" class="glass-btn glass-btn-sm">Inquire</a>
            </div>
          </article>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-view-project]').forEach((btn) => {
      btn.addEventListener('click', () => openProjectDetail(btn.dataset.viewProject));
    });
  }

  function openProjectDetail(projectId) {
    const proj = state.projects.find((p) => p.id === projectId);
    if (!proj) return;
    const bg = ACCENT_MAP[proj.accent] || 'linear-gradient(135deg, #22d3ee, #6366f1)';
    $('projectModalContent').innerHTML = `
      <div class="proj-detail-hero" style="background: ${bg};">
        <span class="proj-cat-badge" style="align-self:flex-start;">${escapeHtml(proj.category)} • ${escapeHtml(proj.year)}</span>
        <h2 id="projectModalTitle">${escapeHtml(proj.title)}</h2>
      </div>
      <p style="color:var(--text-soft);font-size:0.96rem;margin-top:0;">${escapeHtml(proj.description)}</p>
      <h4 style="margin:18px 0 8px;">Key Highlights</h4>
      <ul class="proj-detail-list">
        ${(proj.highlights || []).map((h) => `<li>${escapeHtml(h)}</li>`).join('')}
      </ul>
      <div class="pill-group" style="margin:18px 0 22px;">
        ${(proj.tech || []).map((t) => `<span class="glass-tag">${escapeHtml(t)}</span>`).join('')}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:10px;">
        <a href="#contact" class="glass-btn glass-btn-primary" data-close-and-contact="1">Request Similar Build</a>
        <a href="${escapeHtml(proj.repoUrl || 'https://github.com')}" target="_blank" rel="noopener" class="glass-btn">View Source</a>
      </div>
    `;
    $('projectModalContent').querySelector('[data-close-and-contact]')?.addEventListener('click', () => {
      closeModal('projectModal');
      $('contactSubject').value = `Inquiry about ${proj.title}`;
    });
    openModal('projectModal');
  }

  // ---------- Social Login (Real OAuth or Demo Glass Popup) ----------
  function handleSocialClick(provider) {
    const isLive = Boolean(state.config?.integrations?.oauth?.[provider]);
    if (isLive) {
      window.location.href = `/auth/${encodeURIComponent(provider)}`;
      return;
    }

    const meta = {
      google: { label: 'Google', letter: 'G', grad: 'linear-gradient(135deg,#ea4335,#fbbc05)' },
      github: { label: 'GitHub', letter: 'GH', grad: 'linear-gradient(135deg,#334155,#0f172a)' },
      linkedin: { label: 'LinkedIn', letter: 'in', grad: 'linear-gradient(135deg,#0a66c2,#38bdf8)' },
    }[provider];

    $('socialDemoProvider').value = provider;
    $('socialDemoTitle').textContent = `Continue with ${meta.label}`;
    const orb = $('socialDemoOrb');
    orb.textContent = meta.letter;
    orb.style.background = meta.grad;
    setAlert('socialDemoAlert', '');
    closeModal('authModal');
    openModal('socialDemoModal');
  }

  // ---------- Logout ----------
  async function handleLogout() {
    try {
      await api('/api/auth/logout', { method: 'POST' });
      state.user = null;
      renderAuthState();
      showToast('Logged out safely. Projects are locked again.', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  // ---------- Admin Panel & Excel Reports ----------
  async function openAdminModal() {
    openModal('adminModal');
    if (state.isAdmin) {
      await loadAdminDashboard();
    } else {
      $('adminLoginView')?.classList.remove('hidden');
      $('adminDashboardView')?.classList.add('hidden');
    }
  }

  async function loadAdminDashboard() {
    try {
      const data = await api('/api/admin/dashboard');
      state.adminData = data;
      state.isAdmin = true;
      $('adminLoginView')?.classList.add('hidden');
      $('adminDashboardView')?.classList.remove('hidden');
      renderAdminStats(data.stats);
      renderAdminTab(state.activeAdminTab);
    } catch (err) {
      if (err.status === 401) {
        state.isAdmin = false;
        $('adminLoginView')?.classList.remove('hidden');
        $('adminDashboardView')?.classList.add('hidden');
      } else {
        showToast(err.message, 'error');
      }
    }
  }

  function renderAdminStats(stats) {
    $('adminStatsGrid').innerHTML = `
      <div class="admin-stat-box"><strong>${stats.totalUsers}</strong><span>Users</span></div>
      <div class="admin-stat-box"><strong>${stats.totalLogins}</strong><span>Logins</span></div>
      <div class="admin-stat-box"><strong>${stats.totalResets}</strong><span>Resets</span></div>
      <div class="admin-stat-box"><strong>${stats.totalMessages}</strong><span>Messages</span></div>
      <div class="admin-stat-box"><strong>${stats.totalOutbox}</strong><span>Alerts</span></div>
    `;
  }

  function renderAdminTab(tab) {
    state.activeAdminTab = tab;
    document.querySelectorAll('[data-admin-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.adminTab === tab);
    });
    const container = $('adminTabContent');
    const d = state.adminData;
    if (!d || !container) return;

    if (tab === 'users') {
      if (!d.users.length) {
        container.innerHTML = `<div class="empty-table-msg">No registered users yet.</div>`;
        return;
      }
      container.innerHTML = `
        <table class="glass-table">
          <thead><tr><th>User</th><th>Username</th><th>Email</th><th>Phone</th><th>Provider</th><th>Logins</th><th>Last Login</th></tr></thead>
          <tbody>
            ${d.users
              .map(
                (u) => `
              <tr>
                <td><div class="table-user-cell"><span class="table-avatar">${renderAvatarInner(u)}</span><strong>${escapeHtml(u.name)}</strong></div></td>
                <td>@${escapeHtml(u.username || '—')}</td>
                <td>${escapeHtml(u.email)}</td>
                <td>${escapeHtml(u.phone || '—')}</td>
                <td><span class="status-tag ok">${escapeHtml((u.linkedProviders || [u.provider]).join(', ').toUpperCase())}</span></td>
                <td>${u.loginCount || 0}</td>
                <td>${escapeHtml(formatDateIST(u.lastLoginAt))}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `;
      attachAvatarFallbacks(container);
      return;
    }

    if (tab === 'logins') {
      if (!d.loginHistory.length) {
        container.innerHTML = `<div class="empty-table-msg">No login events recorded yet.</div>`;
        return;
      }
      container.innerHTML = `
        <table class="glass-table">
          <thead><tr><th>Time</th><th>Event</th><th>User</th><th>Email</th><th>Method</th><th>Status</th></tr></thead>
          <tbody>
            ${d.loginHistory
              .map(
                (l) => `
              <tr>
                <td>${escapeHtml(formatDateIST(l.timestamp))}</td>
                <td>${escapeHtml(l.eventType)}</td>
                <td>${escapeHtml(l.userName)}</td>
                <td>${escapeHtml(l.email)}</td>
                <td>${escapeHtml(l.method)}</td>
                <td><span class="status-tag ${String(l.status).includes('Failed') ? 'err' : 'ok'}">${escapeHtml(l.status)}</span></td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `;
      return;
    }

    if (tab === 'resets') {
      if (!d.passwordResets.length) {
        container.innerHTML = `<div class="empty-table-msg">No password reset requests yet.</div>`;
        return;
      }
      container.innerHTML = `
        <table class="glass-table">
          <thead><tr><th>Requested</th><th>User</th><th>Email</th><th>Phone</th><th>Status</th><th>Completed</th></tr></thead>
          <tbody>
            ${d.passwordResets
              .map(
                (r) => `
              <tr>
                <td>${escapeHtml(formatDateIST(r.requestedAt))}</td>
                <td>${escapeHtml(r.userName)}</td>
                <td>${escapeHtml(r.email)}</td>
                <td>${escapeHtml(r.phone || '—')}</td>
                <td><span class="status-tag ${r.status === 'Completed' ? 'ok' : 'warn'}">${escapeHtml(r.status)}</span></td>
                <td>${escapeHtml(formatDateIST(r.completedAt))}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `;
      return;
    }

    if (tab === 'messages') {
      if (!d.contactMessages.length) {
        container.innerHTML = `<div class="empty-table-msg">No contact messages submitted yet.</div>`;
        return;
      }
      container.innerHTML = `
        <table class="glass-table">
          <thead><tr><th>Date</th><th>Name</th><th>Email</th><th>Phone</th><th>Subject</th><th>Message</th></tr></thead>
          <tbody>
            ${d.contactMessages
              .map(
                (m) => `
              <tr>
                <td>${escapeHtml(formatDateIST(m.createdAt))}</td>
                <td><strong>${escapeHtml(m.name)}</strong></td>
                <td>${escapeHtml(m.email)}</td>
                <td>${escapeHtml(m.phone || '—')}</td>
                <td>${escapeHtml(m.subject)}</td>
                <td>${escapeHtml(m.message)}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `;
      return;
    }

    if (tab === 'outbox') {
      if (!d.outbox.length) {
        container.innerHTML = `<div class="empty-table-msg">No notifications dispatched yet.</div>`;
        return;
      }
      container.innerHTML = `
        <table class="glass-table">
          <thead><tr><th>Time</th><th>Channel</th><th>To</th><th>Subject</th><th>Excel</th><th>Status</th><th>Note</th></tr></thead>
          <tbody>
            ${d.outbox
              .map(
                (o) => `
              <tr>
                <td>${escapeHtml(formatDateIST(o.createdAt))}</td>
                <td><strong>${escapeHtml(String(o.channel || '').toUpperCase())}</strong></td>
                <td>${escapeHtml(o.to)}</td>
                <td>${escapeHtml(o.subject)}</td>
                <td>${o.hasExcelAttachment ? 'Attached' : '—'}</td>
                <td><span class="status-tag ${o.status === 'sent' ? 'ok' : o.status === 'error' ? 'err' : 'warn'}">${escapeHtml(o.status)}</span></td>
                <td>${escapeHtml(o.note || '')}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      `;
      return;
    }

    if (tab === 'integrations') {
      const i = d.integrations;
      container.innerHTML = `
        <div class="int-grid">
          <div class="int-card">
            <h4>SMTP Email (Gmail) <span class="status-tag ${i.smtpConfigured ? 'ok' : 'warn'}">${i.smtpConfigured ? 'LIVE' : 'DEMO / OUTBOX'}</span></h4>
            <p>Set <code>SMTP_USER</code> &amp; <code>SMTP_PASS</code> (Gmail App Password) in <code>.env</code> to auto-email Excel attachments to <strong>${escapeHtml(d.owner.email)}</strong>.</p>
          </div>
          <div class="int-card">
            <h4>SMS Gateway <span class="status-tag ${i.smsConfigured ? 'ok' : 'warn'}">${i.smsConfigured ? 'LIVE' : 'DEMO / OUTBOX'}</span></h4>
            <p>Set <code>SMS_PROVIDER=fast2sms</code> (or <code>twilio</code>) and API keys in <code>.env</code> to auto-SMS <strong>${escapeHtml(d.owner.phone)}</strong>.</p>
          </div>
          <div class="int-card">
            <h4>Google OAuth 2.0 <span class="status-tag ${i.oauth.google ? 'ok' : 'warn'}">${i.oauth.google ? 'LIVE' : 'DEMO POPUP'}</span></h4>
            <p>Add <code>GOOGLE_CLIENT_ID</code> &amp; <code>GOOGLE_CLIENT_SECRET</code> in <code>.env</code> for live Google redirect sign-in.</p>
          </div>
          <div class="int-card">
            <h4>GitHub &amp; LinkedIn OAuth <span class="status-tag ${i.oauth.github && i.oauth.linkedin ? 'ok' : 'warn'}">${i.oauth.github ? 'GH LIVE' : 'GH DEMO'} • ${i.oauth.linkedin ? 'LI LIVE' : 'LI DEMO'}</span></h4>
            <p>Add <code>GITHUB_CLIENT_ID/SECRET</code> and <code>LINKEDIN_CLIENT_ID/SECRET</code> in <code>.env</code> to enable real provider redirects.</p>
          </div>
        </div>
      `;
    }
  }

  function renderPublicIntegrations(integrations) {
    const el = $('publicIntegrationStatus');
    if (!el || !integrations) return;
    el.innerHTML = `
      <span class="int-pill ${integrations.smtpConfigured ? 'live' : 'demo'}">Email: ${integrations.smtpConfigured ? 'Live SMTP' : 'Outbox + Mailto'}</span>
      <span class="int-pill ${integrations.smsConfigured ? 'live' : 'demo'}">SMS: ${integrations.smsConfigured ? 'Live Gateway' : 'WhatsApp / SMS Handoff'}</span>
      <span class="int-pill ${integrations.oauth?.google ? 'live' : 'demo'}">OAuth: ${integrations.oauth?.google || integrations.oauth?.github || integrations.oauth?.linkedin ? 'Live Configured' : 'Demo Preview'}</span>
    `;
  }

  // ---------- Event Binding ----------
  function bindEvents() {
    // Year
    const yr = $('yearNow');
    if (yr) yr.textContent = String(new Date().getFullYear());

    // Close modals via close button or backdrop click
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bd) => {
      bd.addEventListener('click', (e) => {
        if (e.target === bd) closeModal(bd.id);
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop:not(.hidden)').forEach((m) => closeModal(m.id));
        $('userDropdown')?.classList.add('hidden');
      }
    });
    document.addEventListener('click', () => {
      $('userDropdown')?.classList.add('hidden');
    });

    // Mobile drawer
    $('mobileMenuBtn')?.addEventListener('click', (e) => {
      const drawer = $('mobileDrawer');
      const isOpen = drawer.classList.toggle('open');
      e.currentTarget.setAttribute('aria-expanded', String(isOpen));
      drawer.setAttribute('aria-hidden', String(!isOpen));
    });
    document.querySelectorAll('.drawer-link').forEach((link) => {
      link.addEventListener('click', () => {
        $('mobileDrawer')?.classList.remove('open');
        $('mobileMenuBtn')?.setAttribute('aria-expanded', 'false');
      });
    });

    // Intercept Projects navigation when logged out -> trigger transparent Login Popup!
    function handleProjectsGate(e) {
      if (!state.user) {
        e.preventDefault();
        state.pendingScrollToProjects = true;
        openAuthModal('login', 'Please log in to unlock and view Tej’s projects.');
        document.getElementById('projects')?.scrollIntoView({ behavior: 'smooth' });
      }
    }
    $('navProjectsLink')?.addEventListener('click', handleProjectsGate);
    $('drawerProjectsLink')?.addEventListener('click', handleProjectsGate);
    $('heroProjectsBtn')?.addEventListener('click', () => {
      if (state.user) {
        document.getElementById('projects')?.scrollIntoView({ behavior: 'smooth' });
      } else {
        state.pendingScrollToProjects = true;
        openAuthModal('login', 'Please log in to unlock and view Tej’s projects.');
      }
    });

    // Buttons opening Auth Modal
    document.querySelectorAll('[data-open-auth]').forEach((btn) => {
      btn.addEventListener('click', () => openAuthModal(btn.dataset.openAuth));
    });
    document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchAuthTab(btn.dataset.authTab));
    });

    // Mobile auth button
    $('mobileAuthBtn')?.addEventListener('click', () => {
      $('mobileDrawer')?.classList.remove('open');
      if (state.user) handleLogout();
      else openAuthModal('login');
    });

    // Admin modal triggers
    $('adminBtn')?.addEventListener('click', openAdminModal);
    $('mobileAdminBtn')?.addEventListener('click', () => {
      $('mobileDrawer')?.classList.remove('open');
      openAdminModal();
    });

    // Social login buttons
    document.querySelectorAll('[data-social]').forEach((btn) => {
      btn.addEventListener('click', () => handleSocialClick(btn.dataset.social));
    });

    // Show/hide password toggles
    document.querySelectorAll('[data-toggle-pwd]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = $(btn.dataset.togglePwd);
        if (!input) return;
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.textContent = show ? 'Hide' : 'Show';
      });
    });

    // Copy email
    $('copyEmailBtn')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(state.config?.owner?.email || 'tejvg24@gmail.com');
        showToast('Email copied: tejvg24@gmail.com', 'success');
      } catch {
        showToast('Email: tejvg24@gmail.com', 'info');
      }
    });

    // Category filters
    $('projectFilters')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-pill');
      if (!btn) return;
      state.activeCategory = btn.dataset.category;
      document.querySelectorAll('.filter-pill').forEach((p) => p.classList.toggle('active', p === btn));
      renderProjectsGrid();
    });

    // ---------- Form: Login ----------
    $('loginForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setAlert('authAlert', '');
      const btn = $('loginSubmitBtn');
      setButtonLoading(btn, true, 'Signing in...');
      try {
        const data = await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            identifier: $('loginEmail').value.trim(),
            email: $('loginEmail').value.trim(),
            password: $('loginPassword').value,
            remember: $('loginRemember').checked,
          }),
        });
        state.user = data.user;
        renderAuthState();
        await loadProjects();
        closeModal('authModal');
        showToast(data.message || 'Welcome back!', 'success');
        $('loginPassword').value = '';
        if (state.pendingScrollToProjects) {
          state.pendingScrollToProjects = false;
          document.getElementById('projects')?.scrollIntoView({ behavior: 'smooth' });
        }
      } catch (err) {
        setAlert('authAlert', err.message, 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    });

    // ---------- Form: Register ----------
    $('registerForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setAlert('authAlert', '');
      const password = $('regPassword').value;
      const confirmPassword = $('regConfirm').value;
      if (password !== confirmPassword) {
        setAlert('authAlert', 'Password and confirm password do not match.', 'error');
        return;
      }
      const btn = $('registerSubmitBtn');
      setButtonLoading(btn, true, 'Creating account...');
      try {
        const data = await api('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: $('regName').value.trim(),
            username: $('regUsername')?.value.trim() || '',
            email: $('regEmail').value.trim(),
            phone: $('regPhone').value.trim(),
            password,
            confirmPassword,
          }),
        });
        state.user = data.user;
        renderAuthState();
        await loadProjects();
        closeModal('authModal');
        showToast('Account created! Projects are now unlocked.', 'success');
        e.target.reset();
        document.getElementById('projects')?.scrollIntoView({ behavior: 'smooth' });
      } catch (err) {
        setAlert('authAlert', err.message, 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    });

    // ---------- Form: Forgot Password Step 1 ----------
    $('forgotRequestForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setAlert('authAlert', '');
      const btn = $('forgotRequestBtn');
      setButtonLoading(btn, true, 'Generating code...');
      try {
        const identifier = $('forgotEmail').value.trim();
        const data = await api('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ identifier, email: identifier }),
        });
        state.resolvedForgotEmail = data.email || identifier;
        setAlert('authAlert', data.message, 'success');
        $('forgotRequestForm')?.classList.add('hidden');
        $('forgotResetForm')?.classList.remove('hidden');
        if (data.demoOtp) {
          $('demoOtpValue').textContent = data.demoOtp;
          $('demoOtpNotice')?.classList.remove('hidden');
          $('resetOtp').value = data.demoOtp;
        } else {
          $('demoOtpNotice')?.classList.add('hidden');
        }
        showToast('Password reset event logged in Excel & owner notified.', 'info');
      } catch (err) {
        setAlert('authAlert', err.message, 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    });

    $('resetBackBtn')?.addEventListener('click', () => {
      $('forgotRequestForm')?.classList.remove('hidden');
      $('forgotResetForm')?.classList.add('hidden');
      $('demoOtpNotice')?.classList.add('hidden');
      setAlert('authAlert', '');
    });

    // ---------- Form: Forgot Password Step 2 ----------
    $('forgotResetForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setAlert('authAlert', '');
      const newPassword = $('resetNewPassword').value;
      const confirmPassword = $('resetConfirmPassword').value;
      if (newPassword !== confirmPassword) {
        setAlert('authAlert', 'New password and confirm password do not match.', 'error');
        return;
      }
      const btn = $('forgotResetBtn');
      setButtonLoading(btn, true, 'Updating password...');
      try {
        const email = state.resolvedForgotEmail || $('forgotEmail').value.trim();
        const data = await api('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({
            email,
            otp: $('resetOtp').value.trim(),
            newPassword,
            confirmPassword,
          }),
        });
        switchAuthTab('login');
        $('loginEmail').value = email;
        $('forgotRequestForm')?.classList.remove('hidden');
        $('forgotResetForm')?.classList.add('hidden');
        $('demoOtpNotice')?.classList.add('hidden');
        e.target.reset();
        setAlert('authAlert', data.message, 'success');
        showToast('Password reset complete! You can log in now.', 'success');
      } catch (err) {
        setAlert('authAlert', err.message, 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    });

    // ---------- Form: Social Demo Sign-In ----------
    $('socialDemoForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setAlert('socialDemoAlert', '');
      const btn = $('socialDemoSubmitBtn');
      setButtonLoading(btn, true, 'Signing in...');
      try {
        const data = await api('/api/auth/social-demo', {
          method: 'POST',
          body: JSON.stringify({
            provider: $('socialDemoProvider').value,
            name: $('socialDemoName').value.trim(),
            username: $('socialDemoUsername')?.value.trim() || '',
            email: $('socialDemoEmail').value.trim(),
            avatarUrl: $('socialDemoAvatar')?.value.trim() || '',
          }),
        });
        state.user = data.user;
        renderAuthState();
        await loadProjects();
        closeModal('socialDemoModal');
        showToast(data.message, 'success');
        e.target.reset();
        document.getElementById('projects')?.scrollIntoView({ behavior: 'smooth' });
        if (data.needsPasswordSetup) {
          setTimeout(() => {
            openProfileModal('Optional: set a portfolio password so you can also log in anytime using your @username & password!');
          }, 450);
        }
      } catch (err) {
        setAlert('socialDemoAlert', err.message, 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    });

    // ---------- Live DP Preview & Form: Profile / Set Portfolio Password ----------
    $('profileAvatarUrl')?.addEventListener('input', (e) => {
      const preview = $('profileDpPreview');
      if (!preview) return;
      preview.innerHTML = renderAvatarInner({
        name: $('profileName').value || state.user?.name || 'U',
        avatarUrl: e.target.value.trim(),
      });
      attachAvatarFallbacks(preview);
    });

    $('profileForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setAlert('profileAlert', '');
      const newPassword = $('profileNewPassword').value;
      const confirmPassword = $('profileConfirmPassword').value;
      if (newPassword && newPassword !== confirmPassword) {
        setAlert('profileAlert', 'New password and confirm password do not match.', 'error');
        return;
      }
      const btn = $('profileSaveBtn');
      setButtonLoading(btn, true, 'Saving...');
      try {
        const data = await api('/api/auth/profile', {
          method: 'POST',
          body: JSON.stringify({
            name: $('profileName').value.trim(),
            username: $('profileUsername').value.trim(),
            phone: $('profilePhone').value.trim(),
            avatarUrl: $('profileAvatarUrl').value.trim(),
            newPassword,
            confirmPassword,
          }),
        });
        state.user = data.user;
        renderAuthState();
        $('profileNewPassword').value = '';
        $('profileConfirmPassword').value = '';
        setAlert('profileAlert', data.message, 'success');
        showToast(data.message, 'success');
      } catch (err) {
        setAlert('profileAlert', err.message, 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    });

    // ---------- Form: Contact ----------
    $('contactForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setAlert('contactAlert', '');
      const btn = $('contactSubmitBtn');
      setButtonLoading(btn, true, 'Sending message...');
      try {
        const data = await api('/api/contact', {
          method: 'POST',
          body: JSON.stringify({
            name: $('contactName').value.trim(),
            phone: $('contactPhone').value.trim(),
            email: $('contactEmail').value.trim(),
            subject: $('contactSubject').value.trim(),
            message: $('contactMessage').value.trim(),
          }),
        });
        $('contactForm').classList.add('hidden');
        $('contactSuccessBox').classList.remove('hidden');
        $('contactSuccessMsg').textContent =
          data.notifications?.emailStatus === 'sent'
            ? 'Delivered to tejvg24@gmail.com with Excel attachment!'
            : 'Saved securely for Tej (tejvg24@gmail.com / 7619397346). Use the instant links below to send directly via WhatsApp, SMS, or Email right now.';
        $('quickWhatsappLink').href = data.quickLinks.whatsappUrl;
        $('quickSmsLink').href = data.quickLinks.smsUrl;
        $('quickMailLink').href = data.quickLinks.mailtoUrl;
        showToast('Inquiry submitted successfully!', 'success');
      } catch (err) {
        setAlert('contactAlert', err.message, 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    });

    $('sendAnotherMsgBtn')?.addEventListener('click', () => {
      $('contactForm').reset();
      $('contactForm').classList.remove('hidden');
      $('contactSuccessBox').classList.add('hidden');
    });

    // ---------- Admin Panel Forms & Actions ----------
    $('adminLoginForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setAlert('adminLoginAlert', '');
      const btn = $('adminLoginSubmitBtn');
      setButtonLoading(btn, true, 'Checking...');
      try {
        await api('/api/admin/login', {
          method: 'POST',
          body: JSON.stringify({
            email: $('adminEmailInput').value.trim(),
            password: $('adminPasswordInput').value,
          }),
        });
        $('adminPasswordInput').value = '';
        await loadAdminDashboard();
        showToast('Owner Admin dashboard unlocked!', 'success');
      } catch (err) {
        setAlert('adminLoginAlert', err.message, 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    });

    document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', () => renderAdminTab(btn.dataset.adminTab));
    });

    $('adminRefreshBtn')?.addEventListener('click', loadAdminDashboard);

    $('emailExcelBtn')?.addEventListener('click', async () => {
      const btn = $('emailExcelBtn');
      setButtonLoading(btn, true, 'Sending...');
      try {
        const data = await api('/api/admin/email-excel', { method: 'POST' });
        showToast(data.message, data.entry?.status === 'sent' ? 'success' : 'info');
        await loadAdminDashboard();
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        setButtonLoading(btn, false);
      }
    });

    $('adminLogoutBtn')?.addEventListener('click', async () => {
      await api('/api/admin/logout', { method: 'POST' });
      state.isAdmin = false;
      state.adminData = null;
      $('adminLoginView')?.classList.remove('hidden');
      $('adminDashboardView')?.classList.add('hidden');
      showToast('Signed out of Owner Admin panel.', 'info');
    });

    // Active nav highlight on scroll
    const sections = ['home', 'about', 'skills', 'projects', 'contact'];
    window.addEventListener('scroll', () => {
      const y = window.scrollY + 140;
      let current = 'home';
      for (const id of sections) {
        const el = document.getElementById(id);
        if (el && el.offsetTop <= y) current = id;
      }
      document.querySelectorAll('.nav-pill[data-section]').forEach((a) => {
        a.classList.toggle('active', a.dataset.section === current);
      });
    }, { passive: true });
  }

  // ---------- Query Param Alerts (OAuth callbacks) ----------
  function handleQueryFlags() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('auth_error')) {
      showToast(params.get('auth_error'), 'error');
      openAuthModal('login', params.get('auth_error'));
    } else if (params.get('oauth_demo')) {
      handleSocialClick(params.get('oauth_demo'));
    } else if (params.get('auth_success')) {
      showToast('Signed in successfully! Projects are unlocked.', 'success');
      if (params.get('setup_password') === '1') {
        state.openPasswordSetupAfterBoot = true;
      }
    }
    if ([...params.keys()].length) {
      window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
    }
  }

  // ---------- Boot ----------
  async function init() {
    initTheme();
    bindEvents();

    try {
      const [cfg, me] = await Promise.all([api('/api/public-config'), api('/api/auth/me')]);
      state.config = cfg;
      state.user = me.user;
      state.isAdmin = Boolean(me.isAdmin);
      if (cfg.totalProjects) {
        $('statProjectsCount').textContent = `${cfg.totalProjects}+`;
        $('lockedCountText').textContent = String(cfg.totalProjects);
      }
      renderPublicIntegrations(cfg.integrations);
      renderAuthState();
      if (state.user) {
        await loadProjects();
      }
    } catch (err) {
      console.error('Initialization error:', err);
      renderAuthState();
    }

    handleQueryFlags();
    if (state.openPasswordSetupAfterBoot && state.user) {
      state.openPasswordSetupAfterBoot = false;
      openProfileModal('Welcome! Set a portfolio password below if you also want to log in with your @username & password.');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
