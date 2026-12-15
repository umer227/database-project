# Morning summary - RentalCar (car rental business on Oracle 19c)

## TL;DR

* The full project is built, committed and pushed to `main` of
  <https://github.com/umer227/database-project>: Oracle SQL/PL-SQL scripts, FastAPI
  backend, React frontend, Docker Compose, README with ER diagram, Postman collection.
* Your pluggable database **ORCLPDB was MOUNTED (closed)**. After your approval it was
  opened with `db/00_open_pdb.sql` (open + `SAVE STATE`), and the `RENTALCAR` schema was
  created in it with `run_all.ps1 -CreateUser`.
* **The app now runs on your Oracle 19c** (`/api/health` reports `ORCLPDB`, `RENTALCAR`,
  `19.3.0.0.0`). Scripts, PL/SQL demo, API smoke test and a browser booking/return were all
  verified there - see "What was verified".
* Before the PDB could be opened, everything had also been tested on a throwaway Oracle XE
  21c container (`rc-oracle-test`, 127.0.0.1:1522). At your request it and its image have
  since been removed.

## Dark mode (15 Dec 2026)

* **Dark mode / Light mode** button at the top of the sidebar next to "RentalCar" (also next to Log out, in the
  mobile top bar and on the login page). `index.html` is sent with `Cache-Control: no-cache`, so a new build shows on reload. The choice is remembered; with no choice the computer's own light/dark setting is used.
* Every colour is a CSS variable (`frontend/src/styles.css`), so all pages, tables, badges, forms, modals and
  charts switch together. The invoice stays white like paper, so it prints the same in both modes.
* Dark mode colours: black and graphite surfaces with a red-orange (ember) accent - gradient buttons and active
  menu item, orange charts, warm red/orange login background. Light mode keeps the indigo look.

## Update v3 (15 Dec 2026): AI rate prediction

* New page **AI rate prediction**: pick a car and dates (or click an upcoming Eid/holiday) and get the rate of
  every day - weekday, weekend, public holiday, before-Eid rush, Eid - as an **AI rate** and a **final rate**.
* Model: scikit-learn gradient boosting trained on a public GitHub dataset (10,000 rentals); test R2 0.83,
  average error 3.7 %. Runs in the new container `rc-pricing` (internal, no host port, 256 MB limit).
* The data shows almost no weekend/holiday effect and has no Eid prices, so Eid/weekend demand is the
  manager's % (editable, default Eid +40 %), shown separately. Smoke test passes incl. pricing checks.

## Update v2 (15 Dec 2026)

* **Several cars per customer:** New booking lets you tick up to 5 cars for one customer and the same
  dates; they are booked in one Oracle transaction (`POST /api/rentals/multi`).
  "Add customer" on that page also asks *Cars needed at the same time* (1-5); after saving, the new
  customer is selected, free cars are listed and Confirm stays disabled until that many cars are picked.
* **Invoices:** view `V_INVOICE` + printable invoice page (Print / Save as PDF), opened right after a
  payment and reachable from Bookings, Payments and the booking details.
* **Debit card / credit card** payment methods (`CK_PAYMENT_METHOD`); old `CARD` rows became `DEBIT_CARD`.
* New booking and Return car pages use the full screen width; empty placeholders removed.
* Applied to your 19c with `run_all.ps1 -Upgrade` (`db/07_upgrade_v2.sql`, data kept, 100/100 objects
  VALID). Smoke test 60/60; in the browser booked 2 cars for Haris Aslam (RC-2026-001008/001009),
  paid by debit and credit card, printed both invoices, checked the rows in SQL*Plus.

## What was built

| Area | Content |
|---|---|
| Oracle schema `RENTALCAR` | 9 tables (BRANCH, CAR_CATEGORY, CAR, CUSTOMER, EMPLOYEE, RENTAL, PAYMENT, MAINTENANCE, AUDIT_LOG), 9 PK, 12 FK, 12 UNIQUE, 39 CHECK constraints, 2 business sequences + identity PKs, 44 indexes (incl. 2 function-based unique indexes), 8 views (incl. V_INVOICE), 8 functions, 6 procedures, 14 triggers |
| Sample data | 5 branches, 6 categories, 33 cars, 40 customers, 15 employees, 66 rentals (47 returned, 7 active of which 2 overdue, 8 future bookings, 4 cancelled), 101 payments, 20 maintenance jobs, ~250 audit rows - dates relative to the day the seed runs |
| SQL scripts | `db/00_reset_schema.sql`, `01_create_user.sql`, `02_tables.sql`, `03_views.sql`, `04_plsql.sql`, `05_seed.sql`, `06_demo_plsql.sql`, `run_all.ps1` |
| Backend | FastAPI + python-oracledb thin mode, ~45 endpoints, JWT login, PBKDF2 hashes, Oracle errors -> friendly messages |
| Frontend | React: login, dashboard (KPIs + charts), cars (search/filter/CRUD), customers, booking wizard, bookings list, return car (live bill preview), payments, maintenance, reports, branches & categories, employees |
| Docker | `docker-compose.yml`, project `rc`: containers `rc-backend`, `rc-frontend`, network `rc-net`, images `rc-backend:1.0`, `rc-frontend:1.0` |
| Docs | `README.md`, `docs/DECISIONS.md`, `docs/RentalCar.postman_collection.json`, this file |
| Tests | `tests/api_smoke_test.py` (60 checks incl. error cases) |

## URLs, ports, logins

| What | Where |
|---|---|
| Web app | <http://127.0.0.1:8088> |
| API / Swagger | <http://127.0.0.1:8010/docs> |
| Health (shows which DB is used) | <http://127.0.0.1:8010/api/health> |
| Oracle (your 19c) | `127.0.0.1:1521`, service `orclpdb`, user `RENTALCAR` - password in `.env` (git-ignored) |

Demo logins (passwords are stored only as PBKDF2 hashes in `EMPLOYEE.PASSWORD_HASH`):

| Username | Password | Role |
|---|---|---|
| `admin` | `Admin@2026` | ADMIN |
| `manager` | `Manager@2026` | MANAGER |
| `agent` | `Agent@2026` | AGENT |

## Start / stop

```powershell
cd D:\database-project
docker compose up -d          # start (add --build after code changes)
docker compose down           # stop and remove the two app containers
```

## What was verified (for real)

### On your Oracle 19c (ORCLPDB, 19.3.0.0.0)

1. `db/00_open_pdb.sql ORCLPDB` as SYSDBA: PDB now `READ WRITE`, saved state `OPEN`.
   Existing users `HR`, `PDBADMIN`, `UMER` were not touched.
2. `run_all.ps1 -CreateUser`, then `run_all.ps1 -Reset`: exit code 0 both times, 0 compilation
   errors, **99 objects, all VALID** (9 tables, 7 views, 8 functions, 6 procedures, 14 triggers,
   44 indexes, 11 sequences). Seed counts: 33 cars, 40 customers, 66 rentals, 101 payments,
   20 maintenance jobs, 249 audit rows.
   *Found and fixed on 19c:* the identity re-alignment at the end of the seed left 8 views and
   procedures INVALID (Oracle recompiles them on first use, but the schema should finish clean).
   `05_seed.sql` now ends with `DBMS_UTILITY.COMPILE_SCHEMA`.
3. `06_demo_plsql.sql`: all 11 checks `OK` (double booking ORA-20001, late fee 24,000,
   overpayment ORA-20041, delete blocked ORA-20070, CHECK/UNIQUE violations, audit trail), rolled back.
4. `docker compose up -d --force-recreate rc-backend` (no test override): healthy; `/api/health`
   via 8010 and via the nginx frontend on 8088 shows `ORCLPDB` / `RENTALCAR` / `19.3.0.0.0`.
5. `tests/api_smoke_test.py http://127.0.0.1:8010`: **ALL CHECKS PASSED (46/46)**.
6. Browser: logged in as `admin` / `Admin@2026`; booked Suzuki Wagon R ICT-AB-216 for Zainab
   Abbasi (**RC-2026-001002**, 14-17 Dec, Rs 15,000) and handed it over; returned the overdue
   **RC-2026-000050** (2 days late: base 9,900 + late fee 16,000 = 25,900, balance 20,900).
   No console errors. Checked in SQL*Plus on ORCLPDB:

   ```text
   BOOKING_REF     STATUS    RET        END_MILEAGE BASE  LATE   TOTAL  PLATE_NO   CAR_STATUS  MILEAGE
   RC-2026-000050  RETURNED  14-DEC-26  55640       9900  16000  25900  LEA-1607   AVAILABLE   55640
   RC-2026-001002  ACTIVE                           15000 0      15000  ICT-AB-216 RENTED      104081
   audit_log: admin INSERT Booking RC-2026-001002 ... BOOKED; admin UPDATE ... BOOKED -> ACTIVE;
              admin UPDATE Booking RC-2026-000050 status ACTIVE -> RETURNED total 9900 -> 25900
   ```

The 19c data therefore contains these test rows plus the smoke test's (one customer "Smoke
Tester", one rental, payments, one maintenance job). For a clean seed before the demo:
`powershell -NoProfile -ExecutionPolicy Bypass -File db\run_all.ps1 -Reset`.

### Earlier, on the test Oracle XE 21c container (19c-compatible SQL only)

1. `01_create_user.sql` as SYSDBA, then `00`-`05` as RENTALCAR - all exit code 0; re-run after the
   reset script also clean (scripts are re-runnable). 0 compilation errors.
2. `06_demo_plsql.sql`: booking, double-booking refused (ORA-20001), past date refused, pickup ->
   car RENTED by trigger, maintenance on rented car refused, late return 3 days -> late fee
   24,000 computed, overpayment refused, payment -> balance 0, delete of returned rental
   refused, CHECK and UNIQUE violations, audit rows written - then rolled back.
3. `tests/api_smoke_test.py` against the API: **46/46 checks passed** (all lists/reports, create
   customer, duplicate e-mail 409, validation 422, booking, double booking 409, deposit, pickup,
   return quote, mileage check 400, return, overpayment 400, payment, maintenance start/complete,
   duplicate plate 409, FK-protected deletes 409).
4. Docker: `rc-backend` and `rc-frontend` healthy; backend reaches the host database through
   `host.docker.internal` - **no listener change was needed** (tested with a container first).
5. Browser (built-in browser of the Claude app): login as `admin`, dashboard, all pages load with
   no console errors; booked a car through the wizard (RC-2026-001003), handed it over, returned it;
   returned an overdue rental (2 days late -> late fee Rs 16,000) and collected the balance - all
   changes visible in Oracle.

## Left for me

### 1. Nothing is blocked any more

ORCLPDB is open and saves its state, so it opens automatically after a reboot. If you ever
need to set it up on another machine, the order is: `sqlplus / as sysdba @db\00_open_pdb.sql
ORCLPDB` (only if the PDB is MOUNTED), then `run_all.ps1 -CreateUser`, then `docker compose up -d`.

### 2. Restart your own containers when you need them

`p4-jenkins`, `p4-mlflow` and `p4-fraud` are still stopped (see below):
`docker start p4-fraud p4-mlflow p4-jenkins`.

## Changed outside the project folder (and how to undo)

| Change | Undo / restore |
|---|---|
| Stopped containers `p4-jenkins`, `p4-mlflow`, `p4-fraud` (RAM was ~0.9 GB free). Nothing deleted. | `docker start p4-fraud p4-mlflow p4-jenkins` |
| `mlops-jenkins`, minikube `mlops` were already stopped - not touched | - |
| New containers `rc-backend`, `rc-frontend`; network `rc-net` | `docker compose down` |
| New images `rc-backend:1.0`, `rc-frontend:1.0`; pulled `python:3.12-slim`, `node:20-alpine`, `nginx:1.27-alpine` | `docker rmi rc-backend:1.0 rc-frontend:1.0 node:20-alpine python:3.12-slim nginx:1.27-alpine` |
| Temporary test DB container `rc-oracle-test` and image `gvenzl/oracle-xe:21-slim` | Already removed at your request (container and image deleted, project files untouched) |
| Oracle 19c: PDB `ORCLPDB` opened (was MOUNTED) and its open state saved (`ALTER PLUGGABLE DATABASE ORCLPDB OPEN; ... SAVE STATE;`, done with your approval) | `ALTER PLUGGABLE DATABASE ORCLPDB DISCARD STATE;` (and `ALTER PLUGGABLE DATABASE ORCLPDB CLOSE IMMEDIATE;` to close it now) - as SYSDBA in the CDB |
| Oracle 19c: new user `RENTALCAR` in ORCLPDB with its objects and data (quota 500M on `USERS`). No other user/schema touched. | as SYSDBA: `ALTER SESSION SET CONTAINER=ORCLPDB;` then `DROP USER RENTALCAR CASCADE;` |
| Oracle 19c: `listener.ora`, firewall | **Not changed** - the containers reach the 127.0.0.1 listener via `host.docker.internal` |
| Python venv | only inside the project: `backend\.venv` (git-ignored) |

## Demo walkthrough for the teacher (10 minutes)

1. **Schema** - open `README.md` on GitHub: the Mermaid ER diagram renders automatically.
   Explain 3NF, the price snapshot in RENTAL, named constraints, the two function-based unique
   indexes (one active rental / one open workshop job per car).
2. **SQL*Plus** - `powershell -NoProfile -ExecutionPolicy Bypass -File D:\database-project\db\connect.ps1`
   (logs in as RENTALCAR in ORCLPDB with the password from `.env`; by hand the user name is
   `RENTALCAR@"//127.0.0.1:1521/orclpdb"`, quotes included), then
   `SELECT * FROM v_branch_revenue;` and `@db/06_demo_plsql.sql` - it calls every procedure,
   shows each business error being raised and the trigger-written audit trail, then rolls back.
3. **App** - <http://127.0.0.1:8088>, log in as `admin` / `Admin@2026`.
   * Dashboard: KPIs, revenue chart and overdue list come from the views.
   * Cars: search "toyota", filter by branch; try adding a car with an existing plate -> friendly
     "A car with this plate number already exists." (ORA-00001 behind it).
   * New booking: pick a customer, dates, *Find available cars* (PL/SQL `fn_is_car_available`),
     confirm (`sp_create_booking`), *Hand over car now* (`sp_start_rental`; trigger sets the car to RENTED).
   * Try booking the same car again for overlapping dates -> refused by the procedure.
   * Return car: choose an overdue rental -> the live bill shows the late fee; confirm
     (`sp_return_car`), then *Collect balance* (`sp_record_payment`).
   * Reports -> Audit log: every step above appears with the staff username (CLIENT_IDENTIFIER).
4. **Prove it is in Oracle** - in SQL*Plus:
   ```sql
   SELECT booking_ref, status, total_amount, amount_paid, balance_due
     FROM v_rental_details ORDER BY rental_id DESC FETCH FIRST 3 ROWS ONLY;
   SELECT plate_no, status FROM car WHERE status <> 'AVAILABLE';
   ```
