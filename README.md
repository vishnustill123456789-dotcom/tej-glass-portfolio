# Tej • Transparent Glassmorphism Portfolio

A responsive, transparent glassmorphism portfolio web application with:
- **Floating Glass Navigation Bar & Glass Buttons** (Aurora Dark Glass & Frosted Crystal Light Glass themes + mobile drawer)
- **Owner Contact Details**: Phone `7619397346` & Email `tejvg24@gmail.com`
- **Contact Form Alerts**: Persists submissions, updates the `.xlsx` Excel workbook, emails `tejvg24@gmail.com` (when SMTP is configured), sends SMS to `7619397346` (when Fast2SMS/Twilio is configured), and provides instant **WhatsApp / SMS / Email** quick-send buttons
- **Customer Authentication** (all in the exact same transparent glass theme):
  - **Email & Password Registration & Login** (salted `scrypt` hashing + signed HTTP-only cookies — users can log in again anytime in the future without errors)
  - **Google, GitHub & LinkedIn Login** (supports real OAuth 2.0 when keys are set in `.env`, and a clearly labeled transparent Demo OAuth popup before keys are added)
  - **Forgot Password** (6-digit OTP reset flow + updates `Password Resets` sheet in Excel & emails owner)
- **Gated Projects Section**: Blurred locked overlay & transparent glass login prompt popup when logged out; unlocks interactive filterable projects + detail modal once signed in
- **Owner Admin Dashboard & Excel (`.xlsx`) Reports**: View Users, Login History, Password Resets, Contact Messages, Outbox, and Integrations — download or email the styled 5-sheet `.xlsx` workbook anytime!

## Quick Start

```bash
npm install
copy .env.example .env
npm start
```

Open **http://localhost:3000** in your browser.

## Default Owner Admin Login (Local Dev)
- Email: `tejvg24@gmail.com`
- Password: `TejAdmin@2026` (change `ADMIN_PASSWORD` in `.env` before deploying!)

## Enabling Live Email, SMS & Social Login

Edit `.env` (copied from `.env.example`):

### 1. Live Gmail Delivery with Excel Attachments
1. Turn on **2-Step Verification** on `tejvg24@gmail.com`.
2. Generate an **App Password** at https://myaccount.google.com/apppasswords.
3. Fill in `.env`:
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=465
   SMTP_SECURE=true
   SMTP_USER=tejvg24@gmail.com
   SMTP_PASS=your-16-char-app-password
   ```

### 2. Live SMS to `7619397346`
Set either **Fast2SMS** (`SMS_PROVIDER=fast2sms` + `FAST2SMS_API_KEY`) or **Twilio** (`SMS_PROVIDER=twilio` + `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`).

### 3. Live Official Google / GitHub / LinkedIn OAuth 2.0 (with Official DP & Username)
Deploy this `main` branch (`npm start`) to a Node.js host (e.g., Render, Railway, Fly.io, or a VPS) because static GitHub Pages cannot hold OAuth Client Secrets.

Set `APP_URL` to your deployed backend URL (e.g. `https://your-app.onrender.com`), create OAuth apps, and set their redirect/callback URLs to:
- **Google Cloud Console:** `<APP_URL>/auth/google/callback`
- **GitHub Developer Settings:** `<APP_URL>/auth/github/callback`
- **LinkedIn Developer Portal:** `<APP_URL>/auth/linkedin/callback`

Add the `GOOGLE_CLIENT_ID/SECRET`, `GITHUB_CLIENT_ID/SECRET`, and `LINKEDIN_CLIENT_ID/SECRET` pairs to `.env`. Once configured:
- Clicking Google, GitHub, or LinkedIn redirects users straight to the **real official login page** (`accounts.google.com`, `github.com`, `linkedin.com`).
- After verification, users return logged in with their **official DP (`avatarUrl`)** and **official `@username`** synced automatically in the navbar, dropdown, unlocked projects banner, and Owner Excel workbook.
- First-time OAuth users are invited to set a dedicated **portfolio password** (because Google/GitHub/LinkedIn never share a user's official password with third-party websites) so they can also log in anytime using **Username/Email + Password**.

## Security Note on Passwords
Customer passwords are **never** stored in plaintext or emailed inside Excel spreadsheets. Passwords are protected using per-user salted `scrypt` hashing, and forgotten passwords are reset safely via expiring 6-digit OTP verification codes. The owner's Excel workbook tracks full reset metadata (`Reset ID`, `User Name`, `Email`, `Phone`, `Status`, timestamps, IP, device) across 5 formatted sheets.
