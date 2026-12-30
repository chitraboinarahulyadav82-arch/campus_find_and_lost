# CampusFind – Postman API Testing Guide

Base URL: `http://localhost:5000/api`

---

## 1. Authentication Instructions (Bearer JWT Token)

1. Call `POST /api/auth/login` with one of the seeded demo accounts (password: `Password123`):
   - **Admin:** `admin@campusfind.edu`
   - **Staff:** `staff@campusfind.edu`
   - **Student:** `aarav.sharma@campusfind.edu`
2. Copy the returned `data.token` string.
3. In Postman, open the **Authorization** tab (collection or request level):
   - Type: **Bearer Token**
   - Token: paste `{{token}}`
4. Or import `tests/CampusFind.postman_collection.json` directly into Postman — its login test script automatically sets `{{studentToken}}`, `{{staffToken}}`, and `{{adminToken}}`!

---

## 2. API Endpoint Reference

### A. System & Public Metadata
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/health` | Public | SQLite & MongoDB live health status |
| GET | `/api/public/overview` | Public | Landing page live stats + 6 recent items |
| GET | `/api/categories` | Public | List active item categories with counts |
| GET | `/api/locations` | Public | List active campus locations with counts |

### B. Authentication (`/api/auth`)
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/register` | Public | Register a new student account |
| POST | `/api/auth/login` | Public | Login & receive signed JWT |
| POST | `/api/auth/logout` | Bearer | Revoke JWT in SQLite `revoked_tokens` |
| GET | `/api/auth/profile` | Bearer | Logged-in user profile + dashboard stats |
| PUT | `/api/auth/change-password` | Bearer | Update password with bcrypt re-hash |

**Sample Register Request (`POST /api/auth/register`):**
```json
{
  "full_name": "Kiran Mehta",
  "email": "kiran.mehta@campusfind.edu",
  "password": "Password123",
  "student_or_staff_id": "CS24B1120",
  "department": "Computer Science",
  "phone": "+91 98480 77889"
}
```
**Sample Response (`201 Created`):**
```json
{
  "success": true,
  "message": "Registration successful! Welcome to CampusFind.",
  "data": {
    "user": {
      "id": 6,
      "full_name": "Kiran Mehta",
      "email": "kiran.mehta@campusfind.edu",
      "role": "student",
      "is_active": true
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

### C. Lost & Found Items (`/api/items`)
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/items` | Optional | Search, filter (`type`, `category_id`, `location_id`, `status`, `date_from`, `date_to`, `mine`), sort (`newest`, `oldest`, `title_asc`, `title_desc`), paginate (`page`, `limit`) |
| POST | `/api/items/check-matches` | Bearer | Live possible match suggestions & duplicate report check |
| GET | `/api/items/:id` | Optional | Full details by numeric ID or `report_code` (includes Recovery Timeline & matches) |
| POST | `/api/items` | Bearer | Create Lost/Found item (`multipart/form-data` with optional `photo` field) |
| PUT | `/api/items/:id` | Bearer | Edit report (Owner or Staff/Admin; only Staff/Admin may change `status`) |
| DELETE | `/api/items/:id` | Bearer | Soft-delete eligible report across SQLite & MongoDB |

**Sample Create Item (`POST /api/items`, JSON or `multipart/form-data`):**
```json
{
  "report_type": "found",
  "title": "Blue Boat Airdopes Charging Case",
  "description": "Found a navy blue wireless earbuds case on the reading table near the magazines section.",
  "category_id": 1,
  "location_id": 1,
  "event_date": "2026-12-20",
  "specific_spot": "1st floor reading corner",
  "brand": "Boat",
  "color": "Navy Blue",
  "contact_info": "securitydesk@campusfind.edu",
  "verification_question": "What initials are scratched near the charging LED?",
  "verification_answer": "RM",
  "hidden_identifying_marks": "Tiny dent on lid"
}
```

### D. Ownership Claims (`/api/claims`)
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/claims` | Bearer | Submit ownership claim (`multipart/form-data` with optional `proof` file) |
| GET | `/api/claims` | Bearer | Students see own claims; Staff/Admin see all claims |
| GET | `/api/claims/:id` | Bearer | View claim details (Staff/Admin see expected verification answer) |
| PUT | `/api/claims/:id/status` | Staff / Admin | Set `Pending`, `Under Review`, `Approved`, or `Rejected` |

**Sample Update Claim Status (`PUT /api/claims/CLM-2026-9001A/status`):**
```json
{
  "status": "Approved",
  "reviewer_notes": "Student ID matched roll number and IEEE lanyard confirmed.",
  "handover_location": "Main Gate & Reception Security Desk"
}
```

### E. Users (`/api/users`)
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/users` | Admin | List all users with report/claim counts |
| POST | `/api/users` | Admin | Create new staff, student, or admin user |
| GET | `/api/users/:id` | Self / Admin | Get single user profile |
| PUT | `/api/users/:id` | Self / Admin | Update profile (only Admin can change `role` or `is_active`) |
| DELETE | `/api/users/:id` | Admin | Remove user account |

### F. Admin, Analytics, Streams & Logs (`/api/admin`)
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/admin/dashboard` | Staff / Admin | Live KPIs, chart arrays, recent activity & DB health |
| GET | `/api/admin/statistics` | Staff / Admin | Chart-ready statistics JSON |
| GET | `/api/admin/export/reports.csv` | Staff / Admin | Streams all reports as CSV via Transform stream |
| GET | `/api/admin/activity` | Admin | Query MongoDB `activity_logs` |
| GET | `/api/admin/logs?type=access` | Admin | Read tail of `logs/access.log` or `logs/error.log` |
| POST | `/api/admin/categories` | Admin | Add item category |
| DELETE | `/api/admin/categories/:id` | Admin | Delete unused category |
| POST | `/api/admin/locations` | Admin | Add campus location |
| DELETE | `/api/admin/locations/:id` | Admin | Delete unused location |

### G. Notifications & Files
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/api/notifications` | Bearer | List user notifications + `unread_count` |
| PUT | `/api/notifications/read-all` | Bearer | Mark all unread alerts as read |
| PUT | `/api/notifications/:id/read` | Bearer | Mark one alert as read |
| GET | `/api/files/items/:filename` | Public | Stream item photograph |
| GET | `/api/files/proofs/:filename` | Bearer | Authorized proof stream (claimant, staff, admin only) |
| GET | `/api/files/buffer-preview/:folder/:filename` | Bearer | Buffer + Base64 + magic-byte hex preview |

---

## 3. Error Response Examples

**400 Validation Error:**
```json
{
  "success": false,
  "code": "BAD_REQUEST",
  "message": "Password must be at least 6 characters long.",
  "details": [{ "field": "password", "message": "Password must be at least 6 characters long." }]
}
```
**401 Unauthorized:**
```json
{
  "success": false,
  "code": "UNAUTHORIZED",
  "message": "Missing authentication token. Please sign in."
}
```
**403 Forbidden (RBAC):**
```json
{
  "success": false,
  "code": "FORBIDDEN",
  "message": "Access denied. Required role: admin. Your role: student."
}
```

---

## 4. Recommended Postman Test Cases

1. **Auth & Validation:** Register with weak password -> `400`; Register valid student -> `201`; Duplicate email -> `409`; Login -> `200` + JWT; Protected route without token -> `401`.
2. **RBAC Security:** Student calling `GET /api/admin/activity` -> `403`; Student calling `GET /api/users` -> `403`; Student calling `PUT /api/claims/:id/status` -> `403`.
3. **CRUD & Dual-DB Sync:** Create item with `photo` upload -> `201` with `possible_matches` & `mongo_item_id`; `GET /api/items?search=sony&type=found&sort=newest` -> `200`; `PUT` edit -> `200`; `DELETE` -> `200`.
4. **Claims & Recovery Workflow:** Student submits claim on found item -> `201`; duplicate open claim by same student -> `409`; Staff updates claim to `Approved` -> `200` and item status automatically transitions to `Verified` with timeline entry!
5. **File Security & Streams:** Upload disguised `.txt` renamed to `.png` -> `400` rejected by Buffer magic-byte check; Stream CSV via `GET /api/admin/export/reports.csv` -> `200 text/csv`.
6. **Logout Revocation:** Call `POST /api/auth/logout` -> reuse same token on `GET /api/auth/profile` -> `401`.
