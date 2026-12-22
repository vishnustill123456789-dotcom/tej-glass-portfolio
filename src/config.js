'use strict';

const path = require('path');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');

const config = {
  port: Number(process.env.PORT || 3000),
  appUrl: (process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, ''),
  sessionSecret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  usingEphemeralSecret: !process.env.SESSION_SECRET,

  owner: {
    name: process.env.OWNER_NAME || 'Tej',
    email: process.env.OWNER_EMAIL || 'tejvg24@gmail.com',
    phone: (process.env.OWNER_PHONE || '7619397346').replace(/[^\d+]/g, ''),
    displayPhone: process.env.OWNER_PHONE || '7619397346',
    whatsappDigits: (process.env.OWNER_PHONE || '7619397346').replace(/\D/g, '').replace(/^(\d{10})$/, '91$1'),
  },

  admin: {
    email: (process.env.ADMIN_EMAIL || process.env.OWNER_EMAIL || 'tejvg24@gmail.com').toLowerCase(),
    password: process.env.ADMIN_PASSWORD || 'TejAdmin@2026',
  },

  paths: {
    rootDir: ROOT_DIR,
    dataDir: DATA_DIR,
    storeFile: path.join(DATA_DIR, 'store.json'),
    excelFile: path.join(DATA_DIR, 'portfolio-users-report.xlsx'),
    publicDir: path.join(ROOT_DIR, 'public'),
  },

  smtp: {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 465),
    secure: String(process.env.SMTP_SECURE || 'true').toLowerCase() === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || `"${process.env.OWNER_NAME || 'Tej'} Portfolio" <${process.env.SMTP_USER || process.env.OWNER_EMAIL || 'tejvg24@gmail.com'}>`,
  },

  sms: {
    provider: (process.env.SMS_PROVIDER || '').toLowerCase(),
    fast2smsKey: process.env.FAST2SMS_API_KEY || '',
    twilioSid: process.env.TWILIO_ACCOUNT_SID || '',
    twilioToken: process.env.TWILIO_AUTH_TOKEN || '',
    twilioFrom: process.env.TWILIO_FROM_NUMBER || '',
  },

  oauth: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
    },
    github: {
      clientId: process.env.GITHUB_CLIENT_ID || '',
      clientSecret: process.env.GITHUB_CLIENT_SECRET || '',
    },
    linkedin: {
      clientId: process.env.LINKEDIN_CLIENT_ID || '',
      clientSecret: process.env.LINKEDIN_CLIENT_SECRET || '',
    },
  },
};

function getIntegrationStatus() {
  return {
    smtpConfigured: Boolean(config.smtp.user && config.smtp.pass),
    smsConfigured: Boolean(
      (config.sms.provider === 'fast2sms' && config.sms.fast2smsKey) ||
      (config.sms.provider === 'twilio' && config.sms.twilioSid && config.sms.twilioToken && config.sms.twilioFrom)
    ),
    smsProvider: config.sms.provider || 'none',
    oauth: {
      google: Boolean(config.oauth.google.clientId && config.oauth.google.clientSecret),
      github: Boolean(config.oauth.github.clientId && config.oauth.github.clientSecret),
      linkedin: Boolean(config.oauth.linkedin.clientId && config.oauth.linkedin.clientSecret),
    },
  };
}

module.exports = { config, getIntegrationStatus };
