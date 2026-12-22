'use strict';

const fs = require('fs');
const path = require('path');
const { config } = require('./config');

const DEFAULT_STORE = {
  users: [],
  loginHistory: [],
  passwordResets: [],
  contactMessages: [],
  outbox: [],
};

let cache = null;

function ensureDataDir() {
  if (!fs.existsSync(config.paths.dataDir)) {
    fs.mkdirSync(config.paths.dataDir, { recursive: true });
  }
}

function loadStore() {
  if (cache) return cache;
  ensureDataDir();
  if (!fs.existsSync(config.paths.storeFile)) {
    cache = structuredClone(DEFAULT_STORE);
    persistStore();
    return cache;
  }
  try {
    const raw = fs.readFileSync(config.paths.storeFile, 'utf8');
    const parsed = JSON.parse(raw);
    cache = {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      loginHistory: Array.isArray(parsed.loginHistory) ? parsed.loginHistory : [],
      passwordResets: Array.isArray(parsed.passwordResets) ? parsed.passwordResets : [],
      contactMessages: Array.isArray(parsed.contactMessages) ? parsed.contactMessages : [],
      outbox: Array.isArray(parsed.outbox) ? parsed.outbox : [],
    };
  } catch (err) {
    console.error('[Store] Failed to parse store.json, backing up and resetting:', err.message);
    const backupPath = path.join(config.paths.dataDir, `store.backup.${Date.now()}.json`);
    try {
      fs.copyFileSync(config.paths.storeFile, backupPath);
    } catch {
      // ignore backup error
    }
    cache = structuredClone(DEFAULT_STORE);
    persistStore();
  }
  return cache;
}

function persistStore() {
  ensureDataDir();
  const data = cache || structuredClone(DEFAULT_STORE);
  const tmpFile = `${config.paths.storeFile}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpFile, config.paths.storeFile);
}

function toPublicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    username: user.username || (user.email ? user.email.split('@')[0] : ''),
    email: user.email,
    phone: user.phone || '',
    provider: user.provider || 'email',
    linkedProviders: Array.isArray(user.linkedProviders) ? user.linkedProviders : [user.provider || 'email'],
    avatarUrl: user.avatarUrl || '',
    role: user.role || 'customer',
    hasPassword: Boolean(user.passwordHash),
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt || user.createdAt,
    loginCount: user.loginCount || 0,
  };
}

function normalizeUsername(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 32);
}

function findUserByUsername(username) {
  const store = loadStore();
  const norm = normalizeUsername(username);
  if (!norm) return null;
  return store.users.find((u) => normalizeUsername(u.username || '') === norm) || null;
}

function findUserByIdentifier(identifier) {
  const raw = String(identifier || '').trim().toLowerCase();
  if (!raw) return null;
  return findUserByEmail(raw) || findUserByUsername(raw);
}

function generateUniqueUsername(preferred, email, excludeUserId = null) {
  const store = loadStore();
  const baseRaw = normalizeUsername(preferred) || normalizeUsername(String(email || '').split('@')[0]) || 'user';
  const base = baseRaw.length >= 3 ? baseRaw : `${baseRaw}user`;
  let candidate = base;
  let counter = 1;
  while (
    store.users.some(
      (u) => u.id !== excludeUserId && normalizeUsername(u.username || '') === candidate
    )
  ) {
    counter += 1;
    candidate = `${base.slice(0, 26)}${counter}`;
  }
  return candidate;
}

function findUserByEmail(email) {
  const store = loadStore();
  const norm = String(email || '').trim().toLowerCase();
  return store.users.find((u) => u.email.toLowerCase() === norm) || null;
}

function findUserById(id) {
  const store = loadStore();
  return store.users.find((u) => u.id === id) || null;
}

function addUser(user) {
  const store = loadStore();
  store.users.push(user);
  persistStore();
  return user;
}

function updateUser(id, updater) {
  const store = loadStore();
  const idx = store.users.findIndex((u) => u.id === id);
  if (idx === -1) return null;
  const updated = updater({ ...store.users[idx] });
  store.users[idx] = updated;
  persistStore();
  return updated;
}

function addLoginEvent(event) {
  const store = loadStore();
  store.loginHistory.unshift(event);
  if (store.loginHistory.length > 2000) {
    store.loginHistory = store.loginHistory.slice(0, 2000);
  }
  persistStore();
  return event;
}

function addPasswordReset(resetRecord) {
  const store = loadStore();
  store.passwordResets.unshift(resetRecord);
  if (store.passwordResets.length > 1000) {
    store.passwordResets = store.passwordResets.slice(0, 1000);
  }
  persistStore();
  return resetRecord;
}

function updatePasswordReset(id, updater) {
  const store = loadStore();
  const idx = store.passwordResets.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  const updated = updater({ ...store.passwordResets[idx] });
  store.passwordResets[idx] = updated;
  persistStore();
  return updated;
}

function findLatestActiveReset(email) {
  const store = loadStore();
  const norm = String(email || '').trim().toLowerCase();
  const now = Date.now();
  return (
    store.passwordResets.find(
      (r) =>
        r.email.toLowerCase() === norm &&
        r.status === 'Pending' &&
        new Date(r.expiresAt).getTime() > now
    ) || null
  );
}

function addContactMessage(msg) {
  const store = loadStore();
  store.contactMessages.unshift(msg);
  if (store.contactMessages.length > 1000) {
    store.contactMessages = store.contactMessages.slice(0, 1000);
  }
  persistStore();
  return msg;
}

function addOutboxEntry(entry) {
  const store = loadStore();
  store.outbox.unshift(entry);
  if (store.outbox.length > 500) {
    store.outbox = store.outbox.slice(0, 500);
  }
  persistStore();
  return entry;
}

function getAllData() {
  const store = loadStore();
  return {
    users: store.users,
    loginHistory: store.loginHistory,
    passwordResets: store.passwordResets,
    contactMessages: store.contactMessages,
    outbox: store.outbox,
  };
}

module.exports = {
  loadStore,
  persistStore,
  toPublicUser,
  findUserByEmail,
  findUserByUsername,
  findUserByIdentifier,
  generateUniqueUsername,
  normalizeUsername,
  findUserById,
  addUser,
  updateUser,
  addLoginEvent,
  addPasswordReset,
  updatePasswordReset,
  findLatestActiveReset,
  addContactMessage,
  addOutboxEntry,
  getAllData,
};
