'use strict';

const fs = require('fs');
const ExcelJS = require('exceljs');
const { config } = require('./config');
const { getAllData } = require('./store');

function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return String(iso);
  }
}

function styleHeaderRow(row, argbColor = 'FF0F172A') {
  row.height = 26;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11, name: 'Calibri' };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: argbColor },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF334155' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      bottom: { style: 'medium', color: { argb: 'FF38BDF8' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });
}

function styleDataRows(sheet, startRow = 2) {
  for (let i = startRow; i <= sheet.rowCount; i += 1) {
    const row = sheet.getRow(i);
    row.height = 21;
    const isEven = i % 2 === 0;
    row.eachCell((cell) => {
      cell.font = { size: 10, name: 'Calibri', color: { argb: 'FF0F172A' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isEven ? 'FFF8FAFC' : 'FFFFFFFF' },
      };
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFF1F5F9' } },
      };
    });
  }
}

async function buildWorkbook() {
  const data = getAllData();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = `${config.owner.name} Portfolio System`;
  workbook.created = new Date();
  workbook.modified = new Date();

  // Sheet 1: Summary
  const summary = workbook.addWorksheet('Summary', {
    views: [{ showGridLines: true }],
  });
  summary.columns = [
    { header: 'Metric', key: 'metric', width: 34 },
    { header: 'Value', key: 'value', width: 36 },
  ];
  styleHeaderRow(summary.getRow(1), 'FF1E293B');
  summary.addRows([
    { metric: 'Portfolio Owner', value: config.owner.name },
    { metric: 'Owner Email', value: config.owner.email },
    { metric: 'Owner Phone', value: config.owner.displayPhone },
    { metric: 'Report Generated (IST)', value: formatDate(new Date().toISOString()) },
    { metric: 'Total Registered Users', value: data.users.length },
    { metric: 'Total Login Events', value: data.loginHistory.length },
    { metric: 'Total Password Reset Events', value: data.passwordResets.length },
    { metric: 'Total Contact Messages', value: data.contactMessages.length },
    {
      metric: 'Security Note',
      value: 'Passwords are never stored or exported in plaintext. Only hashed reset/audit metadata is recorded.',
    },
  ]);
  styleDataRows(summary);

  // Sheet 2: Registered Users
  const usersSheet = workbook.addWorksheet('Users', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  usersSheet.columns = [
    { header: 'User ID', key: 'id', width: 24 },
    { header: 'Full Name', key: 'name', width: 24 },
    { header: 'Username', key: 'username', width: 20 },
    { header: 'Email', key: 'email', width: 30 },
    { header: 'Phone', key: 'phone', width: 18 },
    { header: 'Primary Provider', key: 'provider', width: 16 },
    { header: 'Linked Providers', key: 'linkedProviders', width: 24 },
    { header: 'Profile DP URL', key: 'avatarUrl', width: 36 },
    { header: 'Role', key: 'role', width: 12 },
    { header: 'Registered At (IST)', key: 'createdAt', width: 24 },
    { header: 'Last Login At (IST)', key: 'lastLoginAt', width: 24 },
    { header: 'Login Count', key: 'loginCount', width: 14 },
  ];
  styleHeaderRow(usersSheet.getRow(1), 'FF0E7490');
  data.users.forEach((u) => {
    usersSheet.addRow({
      id: u.id,
      name: u.name,
      username: u.username || '—',
      email: u.email,
      phone: u.phone || '—',
      provider: (u.provider || 'email').toUpperCase(),
      linkedProviders: Array.isArray(u.linkedProviders)
        ? u.linkedProviders.map((p) => p.toUpperCase()).join(', ')
        : (u.provider || 'email').toUpperCase(),
      avatarUrl: u.avatarUrl || '—',
      role: u.role || 'customer',
      createdAt: formatDate(u.createdAt),
      lastLoginAt: formatDate(u.lastLoginAt),
      loginCount: u.loginCount || 0,
    });
  });
  styleDataRows(usersSheet);

  // Sheet 3: Login History
  const loginsSheet = workbook.addWorksheet('Login History', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  loginsSheet.columns = [
    { header: 'Event ID', key: 'id', width: 24 },
    { header: 'Timestamp (IST)', key: 'timestamp', width: 24 },
    { header: 'Event Type', key: 'eventType', width: 18 },
    { header: 'User Name', key: 'userName', width: 22 },
    { header: 'Email', key: 'email', width: 30 },
    { header: 'Provider / Method', key: 'method', width: 18 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'IP Address', key: 'ip', width: 18 },
    { header: 'Browser / Device', key: 'userAgent', width: 42 },
  ];
  styleHeaderRow(loginsSheet.getRow(1), 'FF4F46E5');
  data.loginHistory.forEach((e) => {
    loginsSheet.addRow({
      id: e.id,
      timestamp: formatDate(e.timestamp),
      eventType: e.eventType || 'Login',
      userName: e.userName || '—',
      email: e.email,
      method: e.method || 'email',
      status: e.status || 'Success',
      ip: e.ip || '—',
      userAgent: e.userAgent || '—',
    });
  });
  styleDataRows(loginsSheet);

  // Sheet 4: Password Resets (NO plaintext passwords!)
  const resetsSheet = workbook.addWorksheet('Password Resets', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  resetsSheet.columns = [
    { header: 'Reset ID', key: 'id', width: 24 },
    { header: 'User Name', key: 'userName', width: 22 },
    { header: 'Email', key: 'email', width: 30 },
    { header: 'Phone', key: 'phone', width: 18 },
    { header: 'Status', key: 'status', width: 16 },
    { header: 'Requested At (IST)', key: 'requestedAt', width: 24 },
    { header: 'Expires At (IST)', key: 'expiresAt', width: 24 },
    { header: 'Completed At (IST)', key: 'completedAt', width: 24 },
    { header: 'IP Address', key: 'ip', width: 18 },
    { header: 'Browser / Device', key: 'userAgent', width: 40 },
    { header: 'Credential Security', key: 'note', width: 36 },
  ];
  styleHeaderRow(resetsSheet.getRow(1), 'FF7C3AED');
  data.passwordResets.forEach((r) => {
    resetsSheet.addRow({
      id: r.id,
      userName: r.userName || '—',
      email: r.email,
      phone: r.phone || '—',
      status: r.status,
      requestedAt: formatDate(r.requestedAt),
      expiresAt: formatDate(r.expiresAt),
      completedAt: formatDate(r.completedAt),
      ip: r.ip || '—',
      userAgent: r.userAgent || '—',
      note: 'Reset via 6-digit OTP (password never stored in plaintext)',
    });
  });
  styleDataRows(resetsSheet);

  // Sheet 5: Contact Messages
  const contactSheet = workbook.addWorksheet('Contact Messages', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  contactSheet.columns = [
    { header: 'Message ID', key: 'id', width: 24 },
    { header: 'Received At (IST)', key: 'createdAt', width: 24 },
    { header: 'Name', key: 'name', width: 22 },
    { header: 'Email', key: 'email', width: 30 },
    { header: 'Phone', key: 'phone', width: 18 },
    { header: 'Subject', key: 'subject', width: 28 },
    { header: 'Message', key: 'message', width: 52 },
    { header: 'IP Address', key: 'ip', width: 18 },
  ];
  styleHeaderRow(contactSheet.getRow(1), 'FF0F766E');
  data.contactMessages.forEach((m) => {
    contactSheet.addRow({
      id: m.id,
      createdAt: formatDate(m.createdAt),
      name: m.name,
      email: m.email,
      phone: m.phone || '—',
      subject: m.subject || 'General Inquiry',
      message: m.message,
      ip: m.ip || '—',
    });
  });
  styleDataRows(contactSheet);

  return workbook;
}

async function generateExcelBuffer() {
  const workbook = await buildWorkbook();
  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}

async function saveExcelSnapshot() {
  if (!fs.existsSync(config.paths.dataDir)) {
    fs.mkdirSync(config.paths.dataDir, { recursive: true });
  }
  const buffer = await generateExcelBuffer();
  fs.writeFileSync(config.paths.excelFile, buffer);
  return { filePath: config.paths.excelFile, buffer };
}

module.exports = {
  buildWorkbook,
  generateExcelBuffer,
  saveExcelSnapshot,
  formatDate,
};
