# MedLink Frontend Integration Guide

This guide explains how to connect any frontend (React, Next.js, Vue, Flutter, etc.) to the **MedLink Backend API**.

- **Base URL (local):** `http://localhost:4000/api`
- **Interactive Swagger Docs:** `http://localhost:4000/api/docs`
- **Raw OpenAPI 3.0 Spec (for codegen / Postman import):** `http://localhost:4000/api/openapi.json`

---

## 1. Consistent Response Format

Every endpoint returns a predictable JSON envelope:

**Success:**
```json
{
  "success": true,
  "data": { ... },
  "meta": { "count": 4 }
}
```

**Error:**
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [{ "path": "chiefComplaint", "message": "Required" }]
  }
}
```

---

## 2. Authentication & Role-Based Access

1. Call `POST /api/auth/login` (or `POST /api/auth/register`).
2. Store the returned `data.token` (JWT).
3. Send `Authorization: Bearer <token>` on protected requests.

### Seeded Demo Accounts
All seeded accounts share password: `Password@123`

| Role | Email | Typical Frontend View |
|---|---|---|
| `HOSPITAL_ADMIN` | `admin@medlink.local` | Control dashboard, bed/medicine stock editor, ambulance & emergency dispatch |
| `DOCTOR` | `dr.sharma@medlink.local`, `dr.khan@medlink.local` | Triage queue, manual triage override, remote consultations, prescription approvals |
| `AMBULANCE` | `ambulance1@medlink.local`, `rural.responder@medlink.local` | Assigned emergencies & medicine deliveries, GPS/status updates |
| `PATIENT` | `patient@medlink.local`, `village.patient@medlink.local` | SOS button, nearby hospital/bed/medicine finder, doctor advice, medicine delivery |

> Note: `POST /api/emergencies`, `POST /api/triage/assess`, `GET /api/facilities/nearby`, `GET /api/medicines`, and `GET /api/ambulances/nearest` work **without authentication** so guests can always trigger SOS or find nearby hospitals.

---

## 3. Reusable Frontend API Client (`apiClient.ts`)

Drop this helper into your React / Next.js / Vite frontend:

```ts
const API_BASE = import.meta.env.VITE_API_URL ?? "http://localhost:4000/api";

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<{ data: T; meta?: Record<string, unknown> }> {
  const token = localStorage.getItem("medlink_token");

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  const json = await res.json();
  if (!res.ok || !json.success) {
    throw new Error(json?.error?.message || `Request failed (${res.status})`);
  }
  return { data: json.data as T, meta: json.meta };
}
```

---

## 4. Mapping the 4 Core Pages to Endpoints

### Page 1 — Emergency SOS (Patient / Guest)
- Live severity preview while typing symptoms: `POST /api/triage/assess`
- Submit SOS (returns `severityScore`, `triageLevel`, `triageReasons`, plus nearest available ambulance & hospital with open beds): `POST /api/emergencies`
- View my emergency history: `GET /api/emergencies`

### Page 2 — Triage Priority Queue (Doctor / Hospital Admin / Ambulance)
- Active queue sorted strictly by `severityScore DESC, createdAt ASC`: `GET /api/emergencies/queue?lat=28.62&lng=77.21`
- Override severity with reason: `PATCH /api/emergencies/:id/triage`
- One-click auto-dispatch nearest ambulance + hospital: `POST /api/emergencies/:id/dispatch` with `{ "autoAssignNearest": true }`
- Update case status (`EN_ROUTE`, `AT_SCENE`, `ADMITTED`, `RESOLVED`): `PATCH /api/emergencies/:id/status`
- Add coordination timeline note: `POST /api/emergencies/:id/notes`

### Page 3 — Hospital, Bed & Medicine Locator (Public / All Roles)
- Find nearest hospitals with ICU/Oxygen/Emergency beds or a specific medicine:
  `GET /api/facilities/nearby?lat=28.62&lng=77.21&bedType=ICU&minAvailableBeds=1`
  `GET /api/facilities/nearby?lat=28.84&lng=77.04&medicineName=insulin`
- Search medicine catalog: `GET /api/medicines?q=venom`
- Find every facility stocking a medicine (distance-sorted): `GET /api/medicines/:id/availability?lat=28.84&lng=77.04`
- Admin/Doctor bed updater: `PATCH /api/facilities/:id/beds`
- Admin stock updater: `PATCH /api/facilities/:id/medicines`

### Page 4 — Remote Coordination (Patients ↔ Doctors ↔ Ambulances)
- **Remote Doctor Advice**
  - List available doctors: `GET /api/auth/doctors?available=true&supportsRemoteAdvice=true`
  - Request advice: `POST /api/consultations`
  - Urgency-sorted queue: `GET /api/consultations`
  - Doctor claims case: `POST /api/consultations/:id/claim`
  - Send advice / mark `isPrescription: true`: `POST /api/consultations/:id/messages`
  - Escalate straight to Emergency Queue: `POST /api/consultations/:id/escalate`
- **Remote Medicine Distribution**
  - Request delivery: `POST /api/medicine-deliveries`
  - Doctor approves prescription order: `POST /api/medicine-deliveries/:id/approve`
  - Auto-select nearest hospital with stock (decrements quantity!) & nearest ambulance/rural bike: `POST /api/medicine-deliveries/:id/dispatch`
  - Track/update delivery status (`IN_TRANSIT`, `DELIVERED`): `PATCH /api/medicine-deliveries/:id/status`
- **Ambulance Tracking & Assignments**
  - Nearest available units with ETA: `GET /api/ambulances/nearest?lat=28.84&lng=77.04&isRemoteArea=true`
  - Live GPS update: `PATCH /api/ambulances/:id/location`
  - Driver's active emergencies & deliveries: `GET /api/ambulances/:id/assignments`
- **Control Center Overview**
  - Single dashboard payload (triage counts, ambulance counts, beds by type, low-stock alerts): `GET /api/dashboard/overview`

---

## 5. Switching from SQLite to PostgreSQL Later

1. Update `prisma/schema.prisma`:
   ```prisma
   datasource db {
     provider = "postgresql"
     url      = env("DATABASE_URL")
   }
   ```
2. Update `DATABASE_URL` in `.env` to your Postgres connection string.
3. Run:
   ```bash
   npm run db:generate
   npm run db:push
   npm run db:seed
   ```
No application code changes are required.
