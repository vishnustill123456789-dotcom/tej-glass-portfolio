'use strict';

const nodemailer = require('nodemailer');
const { config, getIntegrationStatus } = require('./config');
const { addOutboxEntry } = require('./store');
const { generateId, escapeHtml } = require('./security');
const { saveExcelSnapshot } = require('./excelService');

let cachedTransporter = null;

function getTransporter() {
  const status = getIntegrationStatus();
  if (!status.smtpConfigured) return null;
  if (cachedTransporter) return cachedTransporter;
  cachedTransporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: {
      user: config.smtp.user,
      pass: config.smtp.pass,
    },
  });
  return cachedTransporter;
}

function buildHtmlEmail({ title, badge, rows, bodyHtml, footerNote }) {
  const rowsHtml = (rows || [])
    .map(
      ([label, value]) => `
        <tr>
          <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-weight:600;color:#334155;width:160px;font-size:13px;">${escapeHtml(label)}</td>
          <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;">${escapeHtml(value)}</td>
        </tr>`
    )
    .join('');

  return `
  <div style="font-family:'Segoe UI',Arial,sans-serif;background:#0f172a;padding:28px;color:#0f172a;">
    <div style="max-width:620px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.35);">
      <div style="background:linear-gradient(135deg,#0891b2,#4f46e5,#7c3aed);padding:24px 28px;color:#ffffff;">
        <div style="display:inline-block;background:rgba(255,255,255,0.2);padding:4px 12px;border-radius:999px;font-size:11px;font-weight:600;letter-spacing:0.6px;text-transform:uppercase;margin-bottom:10px;">${escapeHtml(badge || 'Portfolio Alert')}</div>
        <h2 style="margin:0;font-size:22px;font-weight:700;">${escapeHtml(title)}</h2>
      </div>
      <div style="padding:24px 28px;">
        ${rowsHtml ? `<table style="width:100%;border-collapse:collapse;margin-bottom:16px;background:#f8fafc;border-radius:10px;overflow:hidden;">${rowsHtml}</table>` : ''}
        ${bodyHtml || ''}
        <p style="margin:20px 0 0;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:14px;">
          ${escapeHtml(footerNote || `Sent automatically by ${config.owner.name}'s Portfolio System • ${config.owner.email} • ${config.owner.displayPhone}`)}
        </p>
      </div>
    </div>
  </div>`;
}

async function sendOwnerEmail({
  eventType,
  subject,
  title,
  badge,
  rows,
  bodyHtml,
  attachExcel = true,
  recipient = config.owner.email,
  summaryText = '',
}) {
  let attachmentBuffer = null;
  let excelFilename = 'portfolio-users-report.xlsx';

  if (attachExcel) {
    try {
      const snap = await saveExcelSnapshot();
      attachmentBuffer = snap.buffer;
    } catch (err) {
      console.error('[Excel] Failed to build snapshot:', err.message);
    }
  }

  const html = buildHtmlEmail({ title, badge, rows, bodyHtml });
  const transporter = getTransporter();
  let deliveryStatus = 'queued_local';
  let deliveryNote = 'SMTP not configured in .env — saved in Owner Outbox & Excel updated locally.';

  if (transporter) {
    try {
      const mailOptions = {
        from: config.smtp.from,
        to: recipient,
        subject,
        html,
        text: summaryText || `${title}\n${(rows || []).map(([k, v]) => `${k}: ${v}`).join('\n')}`,
      };
      if (attachmentBuffer) {
        mailOptions.attachments = [
          {
            filename: excelFilename,
            content: attachmentBuffer,
            contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          },
        ];
      }
      await transporter.sendMail(mailOptions);
      deliveryStatus = 'sent';
      deliveryNote = `Delivered via SMTP to ${recipient}`;
    } catch (err) {
      deliveryStatus = 'error';
      deliveryNote = `SMTP send failed: ${err.message}`;
      console.error('[Email] SMTP error:', err.message);
    }
  }

  const entry = addOutboxEntry({
    id: generateId('mail'),
    channel: 'email',
    eventType,
    to: recipient,
    subject,
    summary: summaryText || title,
    hasExcelAttachment: Boolean(attachmentBuffer),
    status: deliveryStatus,
    note: deliveryNote,
    createdAt: new Date().toISOString(),
  });

  return entry;
}

async function sendOwnerSms({ eventType, message }) {
  const status = getIntegrationStatus();
  let deliveryStatus = 'queued_local';
  let deliveryNote = 'SMS gateway not configured in .env — use the one-click WhatsApp/SMS links or add FAST2SMS/TWILIO keys.';

  if (status.smsConfigured) {
    try {
      if (config.sms.provider === 'fast2sms') {
        const digits10 = config.owner.phone.replace(/\D/g, '').slice(-10);
        const resp = await fetch('https://www.fast2sms.com/dev/bulkV2', {
          method: 'POST',
          headers: {
            authorization: config.sms.fast2smsKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            route: 'q',
            message: message.slice(0, 480),
            language: 'english',
            numbers: digits10,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data.return !== false) {
          deliveryStatus = 'sent';
          deliveryNote = `Delivered via Fast2SMS to ${digits10}`;
        } else {
          deliveryStatus = 'error';
          deliveryNote = `Fast2SMS error: ${JSON.stringify(data).slice(0, 180)}`;
        }
      } else if (config.sms.provider === 'twilio') {
        const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.sms.twilioSid)}/Messages.json`;
        const auth = Buffer.from(`${config.sms.twilioSid}:${config.sms.twilioToken}`).toString('base64');
        const toNum = config.owner.phone.startsWith('+')
          ? config.owner.phone
          : `+${config.owner.whatsappDigits}`;
        const body = new URLSearchParams({
          To: toNum,
          From: config.sms.twilioFrom,
          Body: message.slice(0, 480),
        });
        const resp = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body,
        });
        if (resp.ok) {
          deliveryStatus = 'sent';
          deliveryNote = `Delivered via Twilio SMS to ${toNum}`;
        } else {
          const errText = await resp.text();
          deliveryStatus = 'error';
          deliveryNote = `Twilio error: ${errText.slice(0, 180)}`;
        }
      }
    } catch (err) {
      deliveryStatus = 'error';
      deliveryNote = `SMS error: ${err.message}`;
      console.error('[SMS] Error:', err.message);
    }
  }

  return addOutboxEntry({
    id: generateId('sms'),
    channel: 'sms',
    eventType,
    to: config.owner.displayPhone,
    subject: 'SMS Alert',
    summary: message,
    hasExcelAttachment: false,
    status: deliveryStatus,
    note: deliveryNote,
    createdAt: new Date().toISOString(),
  });
}

async function sendUserResetOtpEmail({ email, name, otp, expiresMinutes }) {
  const transporter = getTransporter();
  const subject = `Your Password Reset Code — ${config.owner.name} Portfolio`;
  const html = buildHtmlEmail({
    badge: 'Password Reset',
    title: `Hi ${name || 'there'}, reset your password`,
    rows: [
      ['Account Email', email],
      ['Verification Code', otp],
      ['Valid For', `${expiresMinutes} minutes`],
    ],
    bodyHtml: `<p style="color:#334155;font-size:14px;line-height:1.6;">Enter this 6-digit code in the Forgot Password popup to set a new password. If you did not request this, you can safely ignore this email.</p>`,
  });

  if (transporter) {
    try {
      await transporter.sendMail({
        from: config.smtp.from,
        to: email,
        subject,
        html,
        text: `Your password reset code is ${otp}. It expires in ${expiresMinutes} minutes.`,
      });
      return { sent: true };
    } catch (err) {
      console.error('[Email] OTP send error:', err.message);
      return { sent: false, error: err.message };
    }
  }
  return { sent: false, demo: true };
}

function buildQuickContactLinks({ name, email, phone, subject, message }) {
  const text = [
    `New Portfolio Inquiry for ${config.owner.name}`,
    `Name: ${name}`,
    `Email: ${email}`,
    `Phone: ${phone || 'Not provided'}`,
    `Subject: ${subject || 'General Inquiry'}`,
    `Message: ${message}`,
  ].join('\n');

  return {
    whatsappUrl: `https://wa.me/${config.owner.whatsappDigits}?text=${encodeURIComponent(text)}`,
    smsUrl: `sms:${config.owner.displayPhone}?body=${encodeURIComponent(text)}`,
    mailtoUrl: `mailto:${config.owner.email}?subject=${encodeURIComponent(`Portfolio Inquiry: ${subject || 'Hello Tej'}`)}&body=${encodeURIComponent(text)}`,
  };
}

module.exports = {
  sendOwnerEmail,
  sendOwnerSms,
  sendUserResetOtpEmail,
  buildQuickContactLinks,
};
