'use strict';

// Sample portfolio projects served ONLY to authenticated users via /api/projects
// Edit this file anytime to replace with your real live projects.
const PORTFOLIO_PROJECTS = [
  {
    id: 'proj-aurora-commerce',
    title: 'Aurora Glass Commerce',
    category: 'Full Stack',
    tagline: 'Next-gen transparent UI e-commerce storefront with real-time cart & analytics.',
    description:
      'A blazing-fast full-stack shopping experience featuring frosted glass product cards, instant search filters, secure JWT checkout flows, inventory management dashboard, and automated invoice emails.',
    tech: ['React', 'Node.js', 'Express', 'PostgreSQL', 'Tailwind'],
    metrics: '99 Lighthouse • <1.1s LCP',
    accent: 'from-cyan-400 to-indigo-500',
    liveUrl: '#contact',
    repoUrl: 'https://github.com',
    year: '2026',
    highlights: [
      'Responsive frosted-glass storefront optimized for mobile & desktop',
      'Role-based admin dashboard with Excel order export',
      'Automated transactional email confirmations',
    ],
  },
  {
    id: 'proj-pulse-crm',
    title: 'Pulse Lead & CRM Studio',
    category: 'Web Apps',
    tagline: 'Customer onboarding, follow-up tracking, and automated Excel reporting hub.',
    description:
      'Built for small agencies and freelancers to capture leads, send instant WhatsApp/Email replies, monitor customer login activity, and download clean multi-sheet Excel reports in one click.',
    tech: ['JavaScript', 'Node.js', 'ExcelJS', 'Nodemailer', 'REST API'],
    metrics: '4x faster lead response',
    accent: 'from-violet-400 to-fuchsia-500',
    liveUrl: '#contact',
    repoUrl: 'https://github.com',
    year: '2026',
    highlights: [
      'One-click Excel (.xlsx) report generation across 5 sheets',
      'Instant multi-channel notification alerts (Email + WhatsApp + SMS)',
      'Clean searchable customer timeline & audit log',
    ],
  },
  {
    id: 'proj-prism-design-system',
    title: 'Prism Glass UI System',
    category: 'UI/UX',
    tagline: 'Accessible glassmorphism component library with adaptive light & dark crystals.',
    description:
      'A handcrafted design system containing 40+ responsive translucent UI components: navbars, modal popups, buttons with specular sheen, form controls, toast queues, and crisp keyboard focus states.',
    tech: ['CSS3', 'Design Tokens', 'Figma', 'WCAG AA', 'Motion'],
    metrics: '40+ accessible components',
    accent: 'from-emerald-400 to-cyan-500',
    liveUrl: '#contact',
    repoUrl: 'https://github.com',
    year: '2025',
    highlights: [
      'True backdrop-filter depth with specular inner borders',
      'Dark Aurora & Light Frosted Crystal theme modes',
      'Reduced-motion safe animations across every interaction',
    ],
  },
  {
    id: 'proj-finflow-mobile',
    title: 'FinFlow Expense Companion',
    category: 'Mobile',
    tagline: 'Smart daily budget & UPI receipt tracker with clean monthly insights.',
    description:
      'A mobile-first progressive web app for tracking daily expenses, split bills, recurring subscriptions, and monthly savings goals with exportable spreadsheets and offline persistence.',
    tech: ['PWA', 'TypeScript', 'Chart.js', 'IndexedDB', 'Node.js'],
    metrics: 'Offline-first • 10k+ logs',
    accent: 'from-amber-400 to-rose-500',
    liveUrl: '#contact',
    repoUrl: 'https://github.com',
    year: '2025',
    highlights: [
      'Installable mobile-first glass interface with gesture drawers',
      'Real-time category breakdowns & savings alerts',
      'One-tap CSV/Excel monthly statement export',
    ],
  },
  {
    id: 'proj-devvault-auth',
    title: 'DevVault Secure Auth Kit',
    category: 'Full Stack',
    tagline: 'Production-ready authentication with OAuth 2.0, OTP reset, and scrypt hashing.',
    description:
      'Drop-in authentication microservice supporting email/password sign-in, Google/GitHub/LinkedIn OAuth 2.0, expiring 6-digit OTP password resets, rate limiting, and audit trails.',
    tech: ['Node.js', 'OAuth 2.0', 'Crypto Scrypt', 'HMAC JWT', 'Cookies'],
    metrics: 'Zero plaintext passwords',
    accent: 'from-sky-400 to-violet-500',
    liveUrl: '#contact',
    repoUrl: 'https://github.com',
    year: '2026',
    highlights: [
      'Per-user random salt scrypt hashing & timing-safe comparison',
      'CSRF-protected OAuth 2.0 state verification',
      'Full login history & password reset audit logging',
    ],
  },
  {
    id: 'proj-skyline-booking',
    title: 'Skyline Studio Booking',
    category: 'Web Apps',
    tagline: 'Interactive client scheduling and instant confirmation portal for creators.',
    description:
      'Streamlines project discovery calls and slot booking with time-zone aware calendars, glass card previews, automated owner reminders, and direct WhatsApp confirmation handoffs.',
    tech: ['HTML5', 'CSS3', 'JavaScript', 'Express', 'WhatsApp API'],
    metrics: '98% booking completion',
    accent: 'from-teal-400 to-blue-500',
    liveUrl: '#contact',
    repoUrl: 'https://github.com',
    year: '2025',
    highlights: [
      'Frictionless 3-step booking flow with clear inline validation',
      'Pre-filled WhatsApp/SMS confirmation messages',
      'Mobile drawer navigation & responsive calendar cards',
    ],
  },
];

module.exports = { PORTFOLIO_PROJECTS };
