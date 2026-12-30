# CampusFind

Campus lost and found management with Express, Mongoose, MongoDB, Socket.IO and the existing HTML frontend. The active API reads and writes MongoDB. SQLite is retained only for the one-time import of the previous project.

## Run locally

1. Install Node.js 20.19+ and MongoDB Community Server.
2. Run `npm install` and copy `.env.example` to `.env` if you do not already have an environment file. Set `MONGODB_MODE=local` for this workflow and remove `MONGODB_DB_NAME` to use the database in the local URI.
3. Run `npm run mongo:local` in PowerShell to start and initialize the local single-node replica set. The script finds `mongod.exe` on PATH or under `.local-tools`.
4. For an existing SQLite installation, back up the database and run `npm run migrate:live` once. The importer refuses nonempty target collections and leaves the original database untouched. Skip this step for a fresh database.
5. Run `npm start` and open [CampusFind](http://localhost:5000).

For the current workspace, the legacy records have already been imported into the local MongoDB database. The local MongoDB binary is in `.local-tools` and its data is in `.mongo-data`. Both directories are excluded from source control. The imported accounts retain their passwords.

MongoDB transactions require a replica set or sharded cluster. Startup fails if MongoDB is unavailable or configured as a standalone server. The API does not fall back to SQLite.

## Environment

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string, for example `mongodb://127.0.0.1:27017/campusfind?replicaSet=campusfind-rs` |
| `PORT` | HTTP port, default 5000 |
| `NODE_ENV` | Environment, usually development or production |
| `JWT_SECRET` | Long, random signing secret |
| `JWT_EXPIRES_IN` | Token lifetime |
| `BCRYPT_SALT_ROUNDS` | Password hashing cost |
| `CORS_ORIGIN` | Allowed browser origin |
| `UPLOAD_DIR`, `LOG_DIR`, `MAX_FILE_SIZE_MB` | File storage and limits |
| `SQLITE_DB_PATH` | Legacy import source only |

## MongoDB Atlas

1. In Atlas, use the existing Cluster0. Give a database user `readWrite` access to `CampusFindDB` and allow the application's public IP in Network Access.
2. In the private root `.env`, set `MONGODB_MODE=atlas`, `MONGODB_DB_NAME=CampusFindDB` and `MONGODB_ATLAS_URI` to the driver's connection string. URL-encode special characters in the password. Keep `.env` out of source control. Set a strong `JWT_SECRET` and the appropriate `CORS_ORIGIN`.
3. Run `npm start`. Startup verifies the connection and transaction support before accepting requests. Atlas mode never falls back to local MongoDB or SQLite. Check [the health endpoint](http://localhost:5000/api/health).
4. For a new empty database, create the first admin explicitly with `npm run admin:create`. Supply `CAMPUSFIND_ADMIN_NAME`, `CAMPUSFIND_ADMIN_EMAIL` and `CAMPUSFIND_ADMIN_PASSWORD` in the process environment. Remove the password variable after use. The command refuses to create another admin if one already exists. Use the admin dashboard to add real categories and locations.
5. Import the Postman collection below. Log in as a registered user, fetch categories and locations, and use their numeric IDs in Create found item. The response contains `report_code`. In Atlas Data Explorer, open `CampusFindDB` → `items` and filter by that report code. The same record is available from `GET /api/items` and in the frontend.
6. For a read-only check from the command line, run `npm run atlas:verify` or `npm run atlas:verify -- <report_code>`. It reports collection counts and optionally verifies the exact item. No sample records are inserted by verification.

Mongoose initializes the collection indexes automatically at startup. Collections may therefore appear before they contain records. The `counters` collection also supports the existing numeric IDs. No seed data is created automatically.

For local development only, set `MONGODB_MODE=local` and `MONGODB_URI` to the local replica-set URI. Remove or change `MONGODB_DB_NAME` if you want the URI's database to be used. Local tests use a separate disposable database.

## Collections

| Collection | Contents |
| --- | --- |
| `users` | Accounts, roles, password hashes, active status and session version |
| `items` | Unique report codes and IDs, owner, category and location references, full descriptions, status, private verification fields and recovery timeline |
| `claims` | Item and claimant references, evidence, reviewer and decision status |
| `notifications` | Recipient, related item/claim, message and read status |
| `activityLogs` | Unique ID, user, action, item reference, status, timestamp and IP |
| `categories`, `locations` | Managed reference data |
| `counters` | Numeric IDs for compatibility with existing pages |

Mongoose validates documents and creates indexes. Item creation, modification, archival and claim decisions use MongoDB transactions with their audit records and notifications. Deletion archives items to preserve history. Private verification answers and proofs are restricted to authorized users. Students can read only their own activity logs.

## API

All routes use the `/api` prefix. Protected routes accept `Authorization: Bearer <token>`.

| Method | Route |
| --- | --- |
| GET | `/health`, `/public/overview`, `/categories`, `/locations` |
| POST | `/auth/register`, `/auth/login`, `/auth/logout` |
| GET / PUT | `/auth/profile` (GET), `/auth/change-password` (PUT) |
| GET / POST | `/items` |
| GET | `/items/search`, `/items/:id` |
| POST | `/items/check-matches` |
| PUT / DELETE | `/items/:id` |
| GET / POST | `/claims` |
| GET | `/claims/:id` |
| PUT | `/claims/:id/status` |
| GET | `/logs`, `/logs/recent`, `/logs/:id`, `/logs/user/:userId`, `/admin/activity` |
| GET | `/dashboard/stats`, `/dashboard/recent-items`, `/dashboard/recent-activity`, `/admin/dashboard`, `/admin/statistics` |
| GET / POST | `/users` |
| GET / PUT / DELETE | `/users/:id` |
| POST / DELETE | `/admin/categories`, `/admin/categories/:id`, `/admin/locations`, `/admin/locations/:id` |
| GET / PUT | `/notifications` (GET), `/notifications/read-all`, `/notifications/:id/read` (PUT) |
| GET | `/files/items/:filename`, `/files/samples/:filename`, `/files/proofs/:filename`, `/files/buffer-preview/:folder/:filename` |
| GET | `/admin/logs`, `/admin/export/reports.csv` |

Items accept numeric IDs, MongoDB IDs or report codes. List filters include `query` or `search`, `category`, `location`, `category_id`, `location_id`, `status`, `type`, `sortBy=createdAt&order=desc`, `page` and `limit`. Log filters include `userId`, `action`, `status`, `dateFrom`, `dateTo`, `entityType`, `page` and `limit`. Dashboard and administrative routes require staff or admin permissions as appropriate.

## Postman

Import `tests/CampusFind-Live.postman_collection.json`. Set the collection variables `baseUrl`, `email` and `password`, then run Login. The token and created IDs are saved to collection variables. Fetch categories and locations first and change the example IDs to existing values. Use a second student token for claims and a staff or admin token for approval and recovery. Open the browser on the same base URL to see changes.

## Synchronization

The frontend and Postman call the same Express API. Successful writes commit to MongoDB together with their audit records. After commit, Socket.IO sends change notifications. Browsers fetch fresh data from the API on receipt and after reconnection. Private notification events are sent only to the recipient's authenticated room. Admin activity events are limited to administrators. External writes made directly in MongoDB do not trigger socket events.

## Tests

Run `npm test` with the local replica set running. The test uses a uniquely named disposable database and port 5017. It launches two independent Chromium browser contexts, submits and deletes through the UI, exercises API creation and updates, verifies MongoDB records, approves a claim through the admin UI and checks audit access. Set `TEST_BROWSER_PATH` if Chrome or Edge is installed elsewhere. The test drops only its generated test database.

## Project structure

```text
backend/
  models/live.js              Mongoose collections and indexes
  routes/live.js              Active API routes
  services/live*.js           Accounts, items, claims, audit, dashboard and events
  database/migrateLive.js      One-time legacy import
  app.js, server.js           Express and Socket.IO startup
frontend/
  js/api.js, js/live.js        API client and live connections
  js/pages/                   Existing interactive pages
scripts/                      Local MongoDB initialization
tests/                        Browser integration test and Postman collection
```

The previous SQLite services remain in the repository for migration and historical reference. They are not mounted by the active API.
