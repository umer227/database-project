# RentalCar - Car Rental Business on Oracle 19c

A database course project: a complete car rental management system with an
**Oracle 19c** database (schema `RENTALCAR`), a **FastAPI** REST backend
(python-oracledb, thin mode) and a **React** frontend, deployed with
**Docker Compose**. Every number in the UI is read live from Oracle; all
business rules (availability, late fees, payments, car status) are enforced
inside the database with constraints, PL/SQL procedures/functions and triggers.

| Part | Technology |
|---|---|
| Database | Oracle 19c Enterprise (pluggable database `ORCLPDB`), SQL + PL/SQL |
| Backend | Python 3.12, FastAPI, python-oracledb 3 (thin mode), JWT login, PBKDF2 password hashes |
| Frontend | React 18 + Vite, React Router, Recharts, served by nginx |
| Deployment | Docker Compose project `rc` (`rc-backend`, `rc-frontend`, network `rc-net`) |

---

## 1. ER diagram

```mermaid
erDiagram
    BRANCH ||--o{ CAR : "is home of"
    BRANCH ||--o{ EMPLOYEE : employs
    BRANCH ||--o{ RENTAL : "pickup at"
    BRANCH |o--o{ RENTAL : "returned at"
    CAR_CATEGORY ||--o{ CAR : classifies
    CAR ||--o{ RENTAL : "is rented in"
    CAR ||--o{ MAINTENANCE : "is serviced in"
    CUSTOMER ||--o{ RENTAL : books
    EMPLOYEE |o--o{ RENTAL : "takes booking"
    EMPLOYEE |o--o{ PAYMENT : receives
    EMPLOYEE |o--o{ MAINTENANCE : "works on"
    RENTAL ||--o{ PAYMENT : "is paid by"

    BRANCH {
        NUMBER branch_id PK
        VARCHAR2 branch_code UK
        VARCHAR2 name UK
        VARCHAR2 city
        VARCHAR2 address
        VARCHAR2 phone
        VARCHAR2 email
        DATE opened_on
    }
    CAR_CATEGORY {
        NUMBER category_id PK
        VARCHAR2 name UK
        NUMBER daily_rate
        NUMBER late_fee_per_day
        NUMBER deposit_amount
        NUMBER seats
    }
    CAR {
        NUMBER car_id PK
        NUMBER category_id FK
        NUMBER branch_id FK
        VARCHAR2 plate_no UK
        VARCHAR2 vin UK
        VARCHAR2 make
        VARCHAR2 model
        NUMBER model_year
        NUMBER mileage
        VARCHAR2 fuel_type
        VARCHAR2 transmission
        NUMBER daily_rate "optional override"
        VARCHAR2 status "AVAILABLE RENTED MAINTENANCE RETIRED"
    }
    CUSTOMER {
        NUMBER customer_id PK
        VARCHAR2 first_name
        VARCHAR2 last_name
        VARCHAR2 email UK
        VARCHAR2 phone
        VARCHAR2 cnic UK
        VARCHAR2 license_no UK
        DATE license_expiry
        DATE date_of_birth
        VARCHAR2 city
    }
    EMPLOYEE {
        NUMBER employee_id PK
        NUMBER branch_id FK
        VARCHAR2 email UK
        VARCHAR2 job_role "ADMIN MANAGER AGENT MECHANIC"
        NUMBER salary
        VARCHAR2 username UK "nullable"
        VARCHAR2 password_hash "PBKDF2"
        CHAR is_active
    }
    RENTAL {
        NUMBER rental_id PK
        VARCHAR2 booking_ref UK
        NUMBER customer_id FK
        NUMBER car_id FK
        NUMBER pickup_branch_id FK
        NUMBER return_branch_id FK
        NUMBER booked_by FK
        DATE start_date
        DATE due_date
        DATE actual_return_date
        NUMBER daily_rate "price snapshot"
        NUMBER discount_pct
        NUMBER base_amount
        NUMBER late_fee
        NUMBER damage_fee
        NUMBER total_amount
        VARCHAR2 status "BOOKED ACTIVE RETURNED CANCELLED"
    }
    PAYMENT {
        NUMBER payment_id PK
        VARCHAR2 receipt_no UK
        NUMBER rental_id FK
        NUMBER amount
        DATE payment_date
        VARCHAR2 method
        VARCHAR2 payment_type "DEPOSIT RENTAL LATE_FEE DAMAGE REFUND"
        NUMBER received_by FK
    }
    MAINTENANCE {
        NUMBER maintenance_id PK
        NUMBER car_id FK
        NUMBER mechanic_id FK
        VARCHAR2 maint_type
        DATE start_date
        DATE end_date
        NUMBER cost
        VARCHAR2 status "SCHEDULED IN_PROGRESS COMPLETED"
    }
    AUDIT_LOG {
        NUMBER audit_id PK
        VARCHAR2 table_name
        NUMBER record_id
        VARCHAR2 action
        VARCHAR2 changed_by
        TIMESTAMP changed_at
        VARCHAR2 details
    }
```

`AUDIT_LOG` has no foreign keys on purpose: it is written only by triggers and
must keep its history even after a referenced row is deleted.

## 2. Schema explanation

Objects in `RENTALCAR`: 9 tables, 8 views, 8 functions, 6 procedures,
14 triggers, 2 business sequences (+ 9 identity sequences), 44 indexes.

**Normalisation (3NF).** Every table has a surrogate primary key (identity
column); natural keys (plate number, VIN, CNIC, licence number, e-mails,
usernames, booking references, receipt numbers) are protected by `UNIQUE`
constraints. Prices live in `CAR_CATEGORY` (a car may override its category
rate). Two deliberate, documented "snapshots":

* `RENTAL.daily_rate` stores the price that was valid **at booking time** -
  later price changes must not change old invoices.
* `RENTAL.base_amount / late_fee / damage_fee / total_amount` are the final
  invoice of a rental; they are computed by PL/SQL, never typed by users.
  What has been *paid* is not stored in `RENTAL`; it is always derived from `PAYMENT`.

**Constraints.** 9 tables with 9 primary keys, 12 foreign keys, 12 unique
constraints and 39 named check constraints (plus NOT NULLs), e.g. `due_date > start_date`, `status IN (...)`, `mileage >= 0`,
CNIC format via `REGEXP_LIKE`, a returned rental must have a return date,
a login username requires a password hash. Two **function-based unique
indexes** turn business rules into constraints:

* `ux_rental_one_active_per_car` - a car can have only one picked-up rental.
* `ux_maintenance_one_open_per_car` - only one workshop job in progress per car.

**Sequences & identity.** PKs use `GENERATED BY DEFAULT ON NULL AS IDENTITY`
(`AUDIT_LOG` uses `GENERATED ALWAYS`). Human-readable numbers come from
sequences: `RENTAL_REF_SEQ` (booking ref `RC-2026-001001`) and
`RECEIPT_NO_SEQ` (receipt `RCP-050001`).

**Indexes.** All foreign-key columns are indexed (avoids table locks on
parent deletes and speeds up joins); plus `car(status)`,
`car(UPPER(make), UPPER(model))`, `customer(UPPER(last_name), UPPER(first_name))`,
`rental(car_id, start_date, due_date)` for the availability check, and
`payment(payment_date)` for monthly reports.

### Views (`db/03_views.sql`)

| View | Purpose |
|---|---|
| `V_AVAILABLE_CARS` | cars that can be rented right now, with effective price and branch |
| `V_RENTAL_DETAILS` | rental + customer + car + branches + amount paid + balance + days overdue |
| `V_BRANCH_REVENUE` | per branch: fleet size, rentals, billed vs collected vs outstanding |
| `V_MONTHLY_REVENUE` | payments per month (gross, refunds, net) |
| `V_CAR_UTILIZATION` | per car: rentals, days rented, revenue, maintenance cost, net contribution |
| `V_CUSTOMER_SUMMARY` | per customer: rentals, total spent, outstanding balance |
| `V_OVERDUE_RENTALS` | active rentals past their due date with the late fee so far |
| `V_INVOICE` | one invoice per rental (`INV-2026-001008`): customer, car, branch address, days, late days, charges, paid, balance - used by the printable invoice page |

**Payment methods** (`CK_PAYMENT_METHOD`): `CASH`, `DEBIT_CARD`, `CREDIT_CARD`, `BANK_TRANSFER`, `ONLINE`.
**Several cars per customer:** nothing in the schema limits a customer to one rental; each car gets its own
`RENTAL` row (own booking ref, invoice and payments), and `fn_is_car_available` only blocks the *car*.

## 3. PL/SQL objects (`db/04_plsql.sql`)

**Functions**

| Function | Returns |
|---|---|
| `fn_is_car_available(car, start, end [, exclude_rental])` | 1/0 - no overlapping BOOKED/ACTIVE rental, no scheduled maintenance, car not retired/in workshop (usable inside SQL) |
| `fn_effective_rate(car)` | car rate override or category rate |
| `fn_rental_days(start, end)` | charged days (per started day, minimum 1) |
| `fn_calc_base_amount(rate, start, end, discount%)` | rental price |
| `fn_calc_late_fee(rental, return_date)` | late days x category late fee |
| `fn_rental_paid(rental)` / `fn_rental_balance(rental)` | net paid (refunds subtracted) / amount still due |
| `fn_audit_user` | logged-in app user (CLIENT_IDENTIFIER) or DB user, for the audit log |

**Procedures** (they never `COMMIT`; the caller owns the transaction)

| Procedure | What it does |
|---|---|
| `sp_create_booking` | validates dates (not in the past, max 90 days), customer licence validity and age >= 18, locks the car row (`FOR UPDATE`), checks availability, snapshots the price, generates the booking ref; OUT: id, ref, estimated total |
| `sp_start_rental` | pickup: BOOKED -> ACTIVE, records start mileage |
| `sp_return_car` | ACTIVE -> RETURNED: final bill = base (days actually used, capped at the booked period) + late fee + damage fee; updates car mileage and branch; OUT: base, late fee, total, balance |
| `sp_cancel_booking` | BOOKED -> CANCELLED, amount set to 0 (paid deposit becomes refundable) |
| `sp_record_payment` | rejects overpayment, refunds larger than the overpaid amount, and payments on cancelled bookings; generates receipt no. |
| `sp_complete_maintenance` | closes a workshop job with end date and final cost |

Business errors use `RAISE_APPLICATION_ERROR(-20001 .. -20099)`; the API
returns those messages to the UI unchanged.

**Triggers**

| Trigger | Purpose |
|---|---|
| `trg_rental_car_status` | rental becomes ACTIVE -> car `RENTED`; ACTIVE -> RETURNED/CANCELLED -> car `AVAILABLE` |
| `trg_maintenance_car_status` | job IN_PROGRESS -> car `MAINTENANCE` (refused while the car is rented); job finished -> `AVAILABLE` |
| `trg_rental_audit`, `trg_payment_audit`, `trg_car_audit`, `trg_customer_audit` | write `AUDIT_LOG` rows (who/when/what) |
| `trg_rental_bd` | active or completed rentals cannot be deleted |
| `trg_customer_biu` | normalises e-mail/licence, enforces age >= 18 (SYSDATE is not allowed in CHECK constraints) |
| `trg_*_biu` / `trg_*_bu` | normalise codes/plates/usernames and maintain `updated_at` |

`db/06_demo_plsql.sql` runs every procedure, provokes each important error
(double booking, overpayment, maintenance on a rented car, duplicate plate ...),
prints the audit trail and then **rolls everything back** - handy for a live demo.

## 4. Running the SQL scripts

| Script | Run as | Content |
|---|---|---|
| `db/00_open_pdb.sql` | SYSDBA (CDB root) | only if the PDB is MOUNTED: opens it and saves the open state |
| `db/01_create_user.sql` | SYSDBA (CDB root) | creates user `RENTALCAR` in the PDB with only CREATE SESSION/TABLE/VIEW/SEQUENCE/PROCEDURE/TRIGGER + quota |
| `db/00_reset_schema.sql` | RENTALCAR | drops all project objects (safe on an empty schema) |
| `db/02_tables.sql` | RENTALCAR | sequences, tables, constraints, indexes |
| `db/03_views.sql` | RENTALCAR | views |
| `db/04_plsql.sql` | RENTALCAR | functions, procedures, triggers (fails if anything compiles with errors) |
| `db/05_seed.sql` | RENTALCAR | sample data: 5 branches, 6 categories, 33 cars, 40 customers, 15 employees, 66 rentals, 101 payments, 20 maintenance jobs (dates relative to today) |
| `db/06_demo_plsql.sql` | RENTALCAR | PL/SQL demo/test, rolls back |
| `db/07_upgrade_v2.sql` | RENTALCAR | in-place upgrade of an existing v1 schema **without losing data**: new payment methods (old `CARD` -> `DEBIT_CARD`), view `V_INVOICE`, recompile; re-runnable |

All in one go (reads the connection settings from `.env`):

```powershell
copy .env.example .env      # then edit ORACLE_PASSWORD / JWT_SECRET
powershell -NoProfile -ExecutionPolicy Bypass -File db\run_all.ps1 -CreateUser   # first time
powershell -NoProfile -ExecutionPolicy Bypass -File db\run_all.ps1 -Reset        # rebuild + reseed later
powershell -NoProfile -ExecutionPolicy Bypass -File db\run_all.ps1 -Upgrade      # v1 -> v2 upgrade, keeps all data
# optional: -Port 1522 -Service XEPDB1 to target another database than the one in .env
```

Or manually in SQL*Plus:

```sql
-- as SYSDBA
sqlplus / as sysdba @db/01_create_user.sql ORCLPDB RENTALCAR <password>
-- as the application user
sqlplus RENTALCAR/<password>@//127.0.0.1:1521/orclpdb
SQL> @db/02_tables.sql
SQL> @db/03_views.sql
SQL> @db/04_plsql.sql
SQL> @db/05_seed.sql
SQL> @db/06_demo_plsql.sql
```

**Interactive SQL*Plus session without typing the password** (reads `.env`, logs in once with
`-L`, starts in the repo root with readable output settings):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File db\connect.ps1
```

Logging in by hand at SQL*Plus's `Enter user-name:` prompt: the Start-menu SQL*Plus connects to
the CDB root (`orcl`), where RENTALCAR does not exist, so give the PDB address **in double quotes**:
`RENTALCAR@"//127.0.0.1:1521/orclpdb"` (without the quotes the `/` is read as a password separator).
Careful: the DEFAULT profile locks an account for one day after 10 failed logins - and that
would also stop the app.

`db/05_seed.sql` is generated by `python db/tools/generate_seed.py`
(deterministic, re-generates the same data).

## 5. Run with Docker (recommended)

Requirements: Docker Desktop, Oracle listening on the Windows host port 1521, a filled `.env`.

```powershell
docker compose up -d --build     # build + start rc-backend and rc-frontend
docker compose ps
docker compose logs -f rc-backend
docker compose down              # stop and remove the containers (images stay)
```

* UI: <http://127.0.0.1:8088> (nginx; `/api` is proxied to the backend)
* API + Swagger docs: <http://127.0.0.1:8010/docs>
* Health check: <http://127.0.0.1:8010/api/health> (shows PDB, schema, Oracle version)

Ports are published on `127.0.0.1` only. The backend container connects to the
host's Oracle through `host.docker.internal:1521` (Docker Desktop forwards it to
the Windows loopback, so the listener did **not** need to be changed).

## 6. Run locally without Docker

```powershell
# backend (Python 3.12+)
cd backend
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn app.main:app --port 8000 --reload
# frontend (Node 20+), in a second terminal
cd frontend
npm install
npm run dev        # http://localhost:5173 , proxies /api to 127.0.0.1:8000
```

Smoke test of the whole API (writes one test customer/rental):

```powershell
python tests\api_smoke_test.py http://127.0.0.1:8010
```

## 7. Demo logins

| Username | Password | Role |
|---|---|---|
| `admin` | `Admin@2026` | ADMIN (everything) |
| `manager` | `Manager@2026` | MANAGER (no branch/employee delete) |
| `agent` | `Agent@2026` | AGENT (front desk: bookings, returns, payments) |

Passwords are stored only as PBKDF2-SHA256 hashes (`EMPLOYEE.PASSWORD_HASH`).

## 8. REST API

All endpoints except `/api/health` and `/api/auth/login` need `Authorization: Bearer <token>`.
A Postman collection is in [`docs/RentalCar.postman_collection.json`](docs/RentalCar.postman_collection.json).

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | DB connectivity, PDB name, Oracle version |
| POST | `/api/auth/login` | `{username, password}` -> JWT |
| GET | `/api/auth/me` | current user |
| GET | `/api/dashboard` | KPIs, monthly revenue, fleet, branches, recent/overdue/upcoming rentals |
| GET/POST | `/api/branches` | list / create (ADMIN, MANAGER) |
| GET/PUT/DELETE | `/api/branches/{id}` | read / update / delete (ADMIN) |
| GET/POST | `/api/categories`, GET/PUT/DELETE `/api/categories/{id}` | car categories and prices |
| GET | `/api/cars?q=&status=&branch_id=&category_id=&fuel_type=&sort=` | search / filter cars |
| GET | `/api/cars/available?start_date=&end_date=&branch_id=&category_id=&discount_pct=` | free cars + price (PL/SQL functions) |
| POST | `/api/cars`, GET/PUT/DELETE `/api/cars/{id}` | car CRUD (GET includes history + stats) |
| GET/POST | `/api/customers?q=&city=`, GET/PUT/DELETE `/api/customers/{id}` | customer CRUD (+ rental history) |
| GET/POST | `/api/employees`, GET/PUT/DELETE `/api/employees/{id}` | staff CRUD (ADMIN, MANAGER) |
| GET | `/api/rentals?status=BOOKED/ACTIVE/OVERDUE/RETURNED/CANCELLED&q=` | rentals (`V_RENTAL_DETAILS`) |
| POST | `/api/rentals` | new booking -> `sp_create_booking` |
| POST | `/api/rentals/multi` | `{customer_id, car_ids:[...1-5], start_date, due_date, discount_pct}`: one customer books several cars for the same dates in **one transaction** (`sp_create_booking` per car; if one car fails, nothing is saved) |
| GET | `/api/rentals/{id}/invoice` | invoice (`V_INVOICE`) + its payments |
| GET | `/api/pricing/info` | AI model: dataset, accuracy, learned effects, upcoming Pakistan holidays/Eid |
| POST | `/api/pricing/predict` | `{car_id, start_date, end_date, customer_type, channel, adjustments}` -> per-day AI rate and final rate |
| GET | `/api/rentals/{id}` | rental + payments |
| POST | `/api/rentals/{id}/pickup` | `sp_start_rental` |
| GET | `/api/rentals/{id}/return-quote?return_date=&damage_fee=` | bill preview (no changes) |
| POST | `/api/rentals/{id}/return` | `sp_return_car` |
| POST | `/api/rentals/{id}/cancel` | `sp_cancel_booking` |
| DELETE | `/api/rentals/{id}` | only cancelled/booked rentals without payments |
| GET/POST | `/api/payments` | list (filters) / record -> `sp_record_payment` |
| GET/POST | `/api/maintenance`, GET/PUT/DELETE `/api/maintenance/{id}` | workshop jobs |
| POST | `/api/maintenance/{id}/complete` | `sp_complete_maintenance` |
| GET | `/api/reports/branch-revenue`, `monthly-revenue`, `car-utilization`, `category-performance`, `top-customers`, `outstanding`, `overdue`, `audit-log` | reports built on the views |

**Errors** are JSON `{"detail": "...", "code": "ORA-xxxxx"}` with friendly text, e.g.
`409 A car with this plate number already exists.` (ORA-00001 on `UQ_CAR_PLATE`),
`409 This record cannot be deleted because the customer has rental history.` (ORA-02292),
`409 The car is not available for ... (already booked, rented or in maintenance).` (ORA-20001 from PL/SQL),
`422 cnic: has an invalid format` (input validation).

## 8b. AI rate prediction (machine learning)

Page **AI rate prediction** (sidebar) predicts the daily rate of any car for chosen dates and labels every day
as weekday, weekend, public holiday, *before Eid (travel rush)* or Eid.

| Part | What it does |
|---|---|
| Dataset | `car-rental-dataset.csv` (10,000 rentals, Australia 2022-2025) from [github.com/yasintpl/car-rental-demand-forecasting](https://github.com/yasintpl/car-rental-demand-forecasting). No licence is stated, so it is **not committed**; it is downloaded to `pricing/dataset/` (git-ignored). |
| Model | scikit-learn `HistGradientBoostingRegressor` learns *paid rate / base rate* from car class, fuel, customer type, booking channel, rental length, month, day of week and public holiday (yearly price level removed). Test set: **R² 0.83, average error 3.7 %** (guessing the average: 8.7 %). Report: [`pricing/model/TRAINING_REPORT.md`](pricing/model/TRAINING_REPORT.md). |
| Pakistan calendar | `pricing/calendar_pk.py`: Eid ul Fitr, Eid ul Adha (3 days each, expected dates), 3 travel-rush days before Eid, Ashura, Eid Milad un Nabi, fixed national holidays (2025-2028). |
| Service | container `rc-pricing` (FastAPI, internal only). The backend reads the car (category, fuel, `fn_effective_rate`) from Oracle and asks the service. |
| Two rates | **AI rate** = Oracle list rate x model multiplier for that day vs the car's average day. **Final rate** = AI rate + the manager's % per day type (default weekend +10 %, holiday +15 %, before Eid +25 %, Eid +40 %; editable on the page). |

**What the data says, honestly:** in this dataset a weekend costs +0.1 % vs a weekday and a public holiday
-0.2 % (after removing inflation), so the AI moves prices only by about +-2 % (season, car class, fuel).
No public dataset contains Eid prices; the Pakistani weekend/Eid demand is therefore the manager's %
business rule, shown separately from the AI rate.

Re-train (after downloading the CSV into `pricing/dataset/`):

```powershell
docker run --rm --user root -v "${PWD}\pricing:/app" -w /app rc-pricing:1.0 python train.py
docker compose up -d --build rc-pricing
```

## 9. Project layout

```
db/            numbered SQL scripts, run_all.ps1, seed generator
backend/       FastAPI app (app/routers/*), Dockerfile
frontend/      React app (src/pages/*), nginx.conf, Dockerfile
pricing/       AI rate predictor: train.py, app.py (service), calendar_pk.py, model/ (trained model)
tests/         api_smoke_test.py (end-to-end API test)
docs/          Postman collection, DECISIONS.md, MORNING_SUMMARY.md
docker-compose.yml
```
