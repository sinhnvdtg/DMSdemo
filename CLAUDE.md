# DMS — Distribution Management System

## Project Overview

Web application for managing and monitoring field sales teams (Nhân viên kinh doanh / NVKD), including route management, customer visit tracking, photo compliance, market intelligence, and regional director supervision. Runs on both desktop and mobile (PWA).

**Core users:**
- **Giám đốc khu vực (GĐ KV)** — quản lý một khu vực: dashboard, hiệu quả đội, lập tuyến và lịch thăm, giám sát thực hiện, duyệt ảnh, phản hồi đề xuất
- *(Đã bỏ vai trò Giám sát bán hàng (GSBH) theo yêu cầu người dùng; việc của GSBH do GĐ KV làm.)*
- **Nhân viên kinh doanh (NVKD)** — Field Sales Rep: execute daily route, log visits, upload photos

---

## Tech Stack

### Frontend
- **Framework**: Next.js 14 (App Router) + TypeScript
- **Styling**: Tailwind CSS + shadcn/ui components
- **State**: Zustand (client state) + TanStack Query (server state)
- **Maps**: Leaflet.js with OpenStreetMap (route visualization, real-time tracking)
- **Charts**: Recharts (dashboards, KPI charts)
- **Forms**: React Hook Form + Zod validation
- **PWA**: next-pwa (offline support, add-to-homescreen on mobile)

### Backend
- **Runtime**: Node.js + Express (REST API) or Next.js API Routes
- **Database**: PostgreSQL (via Prisma ORM)
- **Auth**: JWT + refresh tokens; role-based access control (RBAC)
- **File Storage**: Cloudinary (photo uploads — stores, product displays)
- **Geolocation**: GPS check-in via browser Geolocation API; server-side validation radius
- **Real-time**: Socket.io (live rep location to supervisor dashboard)
- **Background jobs**: node-cron (daily route reminders, report generation)

### Infrastructure
- **Deployment**: Docker + docker-compose (dev); VPS or cloud (prod)
- **CI/CD**: GitHub Actions
- **Environment**: `.env.local` (never committed)

---

## Design System

**Nguồn chuẩn: [BRAND.md](BRAND.md)** — màu, font, tương phản, kích thước chạm. Khi mâu thuẫn, BRAND.md thắng. Token đã cài trong `css/brand.css`.

Tóm tắt:
- Chữ `#222529`, chữ phụ `#5F656D`, viền `#D9D9D9`, nền khối `#EBEBEB`.
- **Bố cục web (người dùng chọn, thay cho "nền trắng" toàn trang):** kiểu phần mềm DMS doanh nghiệp — nền vùng làm việc xám nhạt `#F2F3F5`, nội dung trong thẻ trắng có bóng nhẹ, sidebar tối `#1C1F23` với mục đang chọn có vạch đỏ. Mobile giữ nền sáng, thẻ trắng (dùng ngoài trời).
- Bộ lọc danh sách: liên kết cha → con (Khách hàng: Miền → Khu vực → NVKD → Tuyến; Tuyến: Miền → Khu vực → NVKD). Mỗi cấp chỉ hiện giá trị thuộc các cấp cha đang chọn, kèm số lượng; đổi một cấp xóa các cấp con; hiện chip bộ lọc đang áp dụng.
- Đỏ `#ED2217` **chỉ** cho nút chính (`.btn-primary`), tối đa 1 nút/màn hình; không dùng cho chữ.
- Trạng thái dùng cặp chữ/nền ở BRAND.md mục 1.2, luôn kèm chữ (`DMS.ui.badge(text, 'ok'|'warn'|'info'|'err')`).
- Font Be Vietnam Pro (700 tiêu đề/nút, 600 nhấn, 400 thân).
- Mobile: ô chạm ≥ 48px, nút chính cao 56px rộng hết ngang; thao tác chính ở nửa dưới màn hình.
- Thẻ: nền trắng, viền `#D9D9D9`, bo 12px. Icon: Lucide. Toast góc phải trên, tự ẩn 4s.
- Dữ liệu minh họa, không dùng tên người/công ty thật.

### Cài đặt hiện tại (không build)
- HTML/CSS/JS thuần, mở `index.html` trực tiếp. Hash router `#/duong-dan`.
- `js/core/` (ui, store, router, session), `js/app.js` (danh sách chức năng + menu theo vai trò).
- Mỗi chức năng một file `js/modules/<ten>.js`, gọi `DMS.router.register(path, {title, icon, roles, render})`, thêm `<script>` vào `index.html` trước `js/app.js`.
- Chức năng được xây dựng **lần lượt theo yêu cầu của người dùng**; chưa làm thì hiện màn hình "Chưa làm".

---

## Feature Modules

### 1. Authentication & User Management
- Login (email/phone + password)
- Role-based routing: each role sees different sidebar/pages
- Password reset via OTP (SMS or email)
- User CRUD: Admin creates accounts, assigns role + region + supervisor

### 2. Route Management (Quản lý tuyến)
- GĐ KV creates named routes (Tuyến) with ordered customer stops
- Each route has: name, region, assigned NVKD, schedule (days of week)
- Customer stops draggable to reorder
- Route displayed on map with polyline connecting stops
- Route templates reusable week-to-week

### 3. Visit Scheduling (Lịch thăm viếng)
- GĐ KV assigns routes to NVKD for specific weeks
- Calendar view (weekly) showing each NVKD's planned visits
- NVKD can see their daily schedule on mobile
- Notifications (in-app + push PWA) for upcoming visits

### 4. Field Execution — NVKD Mobile
- **Check-in**: GPS verification at customer location (radius: configurable, default 100m)
- **Photo capture**: Required photos per visit (store front, product display, competitor products)
  - Photo categories defined by Admin per customer type (Danh mục)
  - Metadata: timestamp, GPS coordinates embedded
- **Customer feedback**: Structured form (satisfaction rating, notes, issues)
- **Market intelligence**: Competitor product info (price, promotions, stock, new SKUs)
- **Check-out**: Confirm visit completion, auto-calculate visit duration
- **Offline mode**: Queue actions locally if no connection, sync when online

### 5. Compliance Monitoring (Giám sát thực hiện)
- Real-time map: GĐ KV sees NVKD locations vs. planned route
- Visit status per customer: Planned / Checked-in / Completed / Missed
- Route adherence score per NVKD per day
- Photo review: GĐ KV reviews uploaded photos, mark Approved/Rejected with comment
- Late/missed visit alerts

### 6. Customer Management (Quản lý khách hàng)
- Customer list with search/filter (by region, route, tier)
- Customer profile: contact info, address, GPS coordinates, visit history
- Import customers via CSV
- Customer tiers (A/B/C or custom)

### 7. Dashboard & Reports
- **GĐ KV dashboard**: Regional KPIs — total visits, compliance rate, photo approval rate, market intel submitted
- **NVKD dashboard**: Personal today's route, visit count, pending tasks
- **Reports**: Exportable PDF/Excel — weekly visit summary, route compliance, photo report, competitor intel

### 8. Notifications
- In-app notification center
- PWA push notifications (visit reminders, photo rejections, new schedule published)

---

## Data Models (Prisma Schema outline)

```
User          — id, name, phone, email, role, regionId, supervisorId
Region        — id, name, gđkvId
Customer      — id, name, address, lat, lng, tier, regionId
Route         — id, name, regionId, nvkvId, schedule[]
RouteStop     — id, routeId, customerId, order
VisitSchedule — id, routeId, date, status
Visit         — id, scheduleId, nvkvId, customerId, checkInAt, checkOutAt, lat, lng
Photo         — id, visitId, category, url, approved, reviewNote
Feedback      — id, visitId, rating, notes
MarketIntel   — id, visitId, competitor, product, price, promo, notes
Notification  — id, userId, type, message, read, createdAt
```

---

## Project Structure

```
project-dms/
├── apps/
│   ├── web/                   # Next.js frontend
│   │   ├── app/
│   │   │   ├── (auth)/        # login, forgot-password
│   │   │   ├── (dashboard)/   # protected routes by role
│   │   │   │   ├── admin/
│   │   │   │   ├── gd-kv/
│   │   │   │   └── nvkd/
│   │   │   └── api/           # Next.js API routes (or proxy to backend)
│   │   ├── components/
│   │   │   ├── ui/            # shadcn base components
│   │   │   ├── layout/        # Sidebar, Header, MobileNav
│   │   │   ├── maps/          # RouteMap, LiveTrackingMap
│   │   │   ├── visits/        # CheckInCard, PhotoUpload, FeedbackForm
│   │   │   └── reports/       # KPICard, ChartWidgets
│   │   ├── lib/
│   │   │   ├── api.ts         # API client (TanStack Query hooks)
│   │   │   ├── auth.ts        # JWT helpers
│   │   │   └── utils.ts
│   │   └── public/
│   │       └── manifest.json  # PWA manifest
│   └── api/                   # Express backend (optional separate service)
│       ├── routes/
│       ├── controllers/
│       ├── middleware/
│       └── prisma/
│           └── schema.prisma
├── docker-compose.yml
├── .env.example
└── CLAUDE.md
```

---

## Development Conventions

### Code Style
- TypeScript strict mode enabled
- ESLint + Prettier (run on save)
- Path aliases: `@/` maps to `src/` or `app/`
- No `any` types — use proper types or `unknown`

### API Conventions
- RESTful endpoints: `/api/v1/{resource}`
- Response format: `{ data, meta, error }`
- Auth: `Authorization: Bearer <token>` header
- Dates: ISO 8601 UTC strings
- Pagination: `?page=1&limit=20` with `meta.total`

### Component Conventions
- One component per file; filename = PascalCase
- Props interface defined with `type Props = {}`
- No inline styles — Tailwind classes only
- Client components: `'use client'` directive at top
- Server components: default (no directive)

### Git Conventions
- Branches: `feat/`, `fix/`, `chore/`, `refactor/`
- Commits: conventional commits (`feat: add check-in GPS validation`)
- PRs require passing lint + type-check

---

## Environment Variables

```bash
# Database
DATABASE_URL=postgresql://user:pass@localhost:5432/dms

# Auth
JWT_SECRET=
JWT_REFRESH_SECRET=
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d

# Cloudinary (photo storage)
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=

# App
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_MAP_TILE_URL=https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png

# GPS check-in radius (meters)
CHECKIN_RADIUS_METERS=100
```

---

## Mobile-First Considerations

- NVKD screens: max-w-sm layouts, large touch targets (min 44px), bottom navigation bar
- Camera access: `<input type="file" accept="image/*" capture="environment">`
- GPS: `navigator.geolocation.getCurrentPosition()` with fallback message
- Offline: Service worker caches API responses; IndexedDB queues pending actions
- PWA: installable on iOS (Safari Add to Homescreen) and Android (Chrome prompt)

---

## Key Constraints

- All Vietnamese language UI (labels, messages, error text in Vietnamese)
- GPS must work without dedicated hardware — browser Geolocation API only
- Photo upload compressed client-side before upload (max 1MB per photo)
- Role permissions strictly enforced server-side — never trust client role claim
- Audit trail: all check-ins, photo approvals, route changes logged with timestamp + userId
