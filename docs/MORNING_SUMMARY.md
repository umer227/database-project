# Morning summary - RentalCar (car rental business on Oracle 19c)

## TL;DR

* The full project is built, committed and pushed to `main` of
  <https://github.com/umer227/database-project>: Oracle SQL/PL-SQL scripts, FastAPI
  backend, React frontend, Docker Compose, README with ER diagram, Postman collection.
* **One thing was blocked:** your pluggable database **ORCLPDB was MOUNTED (closed)**.
  Opening it was refused by Claude Code's permission check, so the `RENTALCAR` schema
  is **not yet created in your Oracle 19c**. See "Left for me" - it is one approval or
  four commands.
* So that nothing was left unverified, every script, every API endpoint and the UI
  flow were tested for real against a **throwaway Oracle XE 21c container**
  (`rc-oracle-test`, 127.0.0.1:1522). The app you can open right now runs against
  that test database.

## What was built

| Area | Content |
|---|---|
| Oracle schema `RENTALCAR` | 9 tables (BRANCH, CAR_CATEGORY, CAR, CUSTOMER, EMPLOYEE, RENTAL, PAYMENT, MAINTENANCE, AUDIT_LOG), 9 PK, 12 FK, 12 UNIQUE, 39 CHECK constraints, 2 business sequences + identity PKs, 44 indexes (incl. 2 function-based unique indexes), 7 views, 8 functions, 6 procedures, 14 triggers |
| Sample data | 5 branches, 6 categories, 33 cars, 40 customers, 15 employees, 66 rentals (47 returned, 7 active of which 2 overdue, 8 future bookings, 4 cancelled), 101 payments, 20 maintenance jobs, ~250 audit rows - dates relative to the day the seed runs |
| SQL scripts | `db/00_reset_schema.sql`, `01_create_user.sql`, `02_tables.sql`, `03_views.sql`, `04_plsql.sql`, `05_seed.sql`, `06_demo_plsql.sql`, `run_all.ps1` |
| Backend | FastAPI + python-oracledb thin mode, ~45 endpoints, JWT login, PBKDF2 hashes, Oracle errors -> friendly messages |
| Frontend | React: login, dashboard (KPIs + charts), cars (search/filter/CRUD), customers, booking wizard, bookings list, return car (live bill preview), payments, maintenance, reports, branches & categories, employees |
| Docker | `docker-compose.yml`, project `rc`: containers `rc-backend`, `rc-frontend`, network `rc-net`, images `rc-backend:1.0`, `rc-frontend:1.0` |
| Docs | `README.md`, `docs/DECISIONS.md`, `docs/RentalCar.postman_collection.json`, this file |
| Tests | `tests/api_smoke_test.py` (46 checks incl. error cases) |

## URLs, ports, logins

| What | Where |
|---|---|
| Web app | <http://127.0.0.1:8088> |
| API / Swagger | <http://127.0.0.1:8010/docs> |
| Health (shows which DB is used) | <http://127.0.0.1:8010/api/health> |
| Oracle (your 19c) | `127.0.0.1:1521`, service `orclpdb`, user `RENTALCAR` - password in `.env` (git-ignored) |
| Test Oracle XE (temporary) | `127.0.0.1:1522`, service `XEPDB1`, container `rc-oracle-test` |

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

On the test Oracle XE 21c container (19c-compatible SQL only):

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

**Not yet verified on your Oracle 19c** - blocked by the closed PDB, see below.

## Left for me

### 1. Open ORCLPDB and create the schema (needed once)

Your PDB `ORCLPDB` was in MOUNTED state. When this session ends, Claude Code shows you the
blocked command and asks whether to run it; if you approve, Claude continues and finishes the
remaining steps by itself. Or run it yourself in PowerShell:

```powershell
cd D:\database-project
$env:ORACLE_SID = 'orcl'
& 'D:\DataBaseSoftware\oracle19cEnterprise\oracle19cEnterprise\bin\sqlplus.exe' -S / as sysdba '@db\00_open_pdb.sql' ORCLPDB
```

(`SAVE STATE` makes the PDB open automatically after a reboot; undo with
`ALTER PLUGGABLE DATABASE ORCLPDB DISCARD STATE;`.)

Then create the user, tables, views, PL/SQL and data (reads `.env`):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File db\run_all.ps1 -CreateUser
```

Then point the app at your 19c and test:

```powershell
docker compose up -d --force-recreate rc-backend
python tests\api_smoke_test.py http://127.0.0.1:8010
```

`http://127.0.0.1:8010/api/health` must then show `"container":"ORCLPDB"` and version 19.x.

### 2. Remove the temporary test database when you no longer need it

```powershell
docker rm -f rc-oracle-test
docker rmi gvenzl/oracle-xe:21-slim      # optional, frees ~3 GB of disk
```

## Changed outside the project folder (and how to undo)

| Change | Undo / restore |
|---|---|
| Stopped containers `p4-jenkins`, `p4-mlflow`, `p4-fraud` (RAM was ~0.9 GB free). Nothing deleted. | `docker start p4-fraud p4-mlflow p4-jenkins` |
| `mlops-jenkins`, minikube `mlops` were already stopped - not touched | - |
| New containers `rc-backend`, `rc-frontend`, `rc-oracle-test`; network `rc-net` | `docker compose down`; `docker rm -f rc-oracle-test` |
| New images `rc-backend:1.0`, `rc-frontend:1.0`; pulled `gvenzl/oracle-xe:21-slim`, `python:3.12-slim`, `node:20-alpine`, `nginx:1.27-alpine` | `docker rmi rc-backend:1.0 rc-frontend:1.0 gvenzl/oracle-xe:21-slim node:20-alpine python:3.12-slim nginx:1.27-alpine` |
| Oracle 19c | **Nothing changed** (PDB still MOUNTED, no user created, listener.ora untouched, no firewall change) |
| Python venv | only inside the project: `backend\.venv` (git-ignored) |

## Demo walkthrough for the teacher (10 minutes)

1. **Schema** - open `README.md` on GitHub: the Mermaid ER diagram renders automatically.
   Explain 3NF, the price snapshot in RENTAL, named constraints, the two function-based unique
   indexes (one active rental / one open workshop job per car).
2. **SQL*Plus** - `sqlplus RENTALCAR/<pwd>@//127.0.0.1:1521/orclpdb`, then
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
