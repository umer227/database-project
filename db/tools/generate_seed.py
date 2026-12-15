"""Generate db/05_seed.sql - realistic, deterministic sample data.

Usage:  python db/tools/generate_seed.py      (writes db/05_seed.sql)

All rental/payment/maintenance dates are written as offsets from
TRUNC(SYSDATE), so the demo data always looks "current" whenever the
seed script is run (some rentals active, a few overdue, some bookings
in the future...).  Passwords of the demo staff logins are stored as
PBKDF2-SHA256 hashes in the same format the API uses (backend/app/security.py).
"""
from __future__ import annotations

import base64
import hashlib
import random
from pathlib import Path

RNG = random.Random(20261214)
OUT = Path(__file__).resolve().parents[1] / "05_seed.sql"
PBKDF2_ITERATIONS = 260_000

# Demo logins (documented in docs/MORNING_SUMMARY.md and README.md)
DEMO_LOGINS = {
    "admin": "Admin@2026",
    "manager": "Manager@2026",
    "agent": "Agent@2026",
}


def hash_password(password: str, salt: bytes) -> str:
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, PBKDF2_ITERATIONS)
    b64 = lambda b: base64.b64encode(b).decode().rstrip("=")
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${b64(salt)}${b64(dk)}"


def q(v) -> str:
    """SQL literal."""
    if v is None:
        return "NULL"
    if isinstance(v, (int, float)):
        return repr(round(v, 2)) if isinstance(v, float) else str(v)
    return "'" + str(v).replace("'", "''") + "'"


def d(offset: int) -> str:
    """Date relative to today."""
    if offset == 0:
        return "TRUNC(SYSDATE)"
    return f"TRUNC(SYSDATE){offset:+d}"


def ts(offset: int, hour: int) -> str:
    return f"TRUNC(SYSDATE){offset:+d}+{hour}/24" if offset else f"TRUNC(SYSDATE)+{hour}/24"


def absdate(s: str) -> str:
    return f"DATE '{s}'"


# --------------------------------------------------------------------------
# Reference data
# --------------------------------------------------------------------------
BRANCHES = [
    # code, name, city, address, phone, email, opened
    ("LHR", "Lahore Gulberg", "Lahore", "45-B Main Boulevard, Gulberg III", "042-35761234", "lahore@rentalcar.example", "2019-03-01"),
    ("KHI", "Karachi Clifton", "Karachi", "Plot 12, Block 5, Clifton", "021-35871234", "karachi@rentalcar.example", "2020-01-15"),
    ("ISB", "Islamabad Blue Area", "Islamabad", "Office 3, Jinnah Avenue, Blue Area", "051-2271234", "islamabad@rentalcar.example", "2020-07-01"),
    ("RWP", "Rawalpindi Saddar", "Rawalpindi", "22 Bank Road, Saddar", "051-5561234", "rawalpindi@rentalcar.example", "2021-05-10"),
    ("FSD", "Faisalabad D-Ground", "Faisalabad", "8 Kohinoor Road, D-Ground", "041-8541234", "faisalabad@rentalcar.example", "2022-02-20"),
]
PLATE_PREFIX = {1: "LEA", 2: "BKZ", 3: "ICT", 4: "RIM", 5: "FDA"}

CATEGORIES = [
    # name, description, rate, late fee/day, deposit, seats
    ("Economy", "Small fuel-efficient hatchbacks for city driving", 5500, 8000, 10000, 4),
    ("Compact Sedan", "Comfortable 4-door sedans for families and business trips", 8500, 12000, 15000, 5),
    ("Executive Sedan", "Premium sedans with automatic transmission", 13000, 18000, 25000, 5),
    ("SUV", "Sport utility vehicles for long routes and northern areas", 18000, 25000, 35000, 5),
    ("Luxury", "Top-end vehicles for weddings, VIP and corporate clients", 35000, 50000, 75000, 5),
    ("Van", "High-roof vans for groups and tours", 15000, 21000, 25000, 12),
]

# category_id, make, model, year, color, fuel, transmission, branch_id, rate override
CARS = [
    (1, "Suzuki", "Alto VXL", 2023, "White", "PETROL", "AUTOMATIC", 1, None),
    (1, "Suzuki", "Alto VXR", 2022, "Silver", "PETROL", "MANUAL", 2, None),
    (1, "Suzuki", "Alto VXL", 2024, "Red", "PETROL", "AUTOMATIC", 4, None),
    (1, "Suzuki", "Cultus VXL", 2022, "Grey", "PETROL", "MANUAL", 1, None),
    (1, "Suzuki", "Cultus AGS", 2023, "White", "PETROL", "AUTOMATIC", 5, None),
    (1, "Suzuki", "Wagon R VXL", 2021, "Blue", "PETROL", "MANUAL", 3, 5000),
    (1, "Suzuki", "Wagon R AGS", 2022, "White", "PETROL", "AUTOMATIC", 2, None),
    (2, "Honda", "City 1.5 Aspire", 2023, "White", "PETROL", "AUTOMATIC", 1, None),
    (2, "Honda", "City 1.2", 2022, "Black", "PETROL", "MANUAL", 3, None),
    (2, "Honda", "City 1.5", 2024, "Silver", "PETROL", "AUTOMATIC", 2, 9000),
    (2, "Toyota", "Yaris ATIV X", 2023, "Grey", "PETROL", "AUTOMATIC", 1, None),
    (2, "Toyota", "Yaris GLI", 2022, "White", "PETROL", "MANUAL", 4, None),
    (2, "Toyota", "Yaris ATIV", 2024, "Red", "PETROL", "AUTOMATIC", 5, None),
    (2, "Changan", "Alsvin Lumiere", 2023, "Blue", "PETROL", "AUTOMATIC", 2, 8000),
    (3, "Honda", "Civic Oriel", 2023, "Black", "PETROL", "AUTOMATIC", 1, None),
    (3, "Honda", "Civic RS Turbo", 2024, "White", "PETROL", "AUTOMATIC", 3, 15000),
    (3, "Honda", "Civic Oriel", 2022, "Grey", "PETROL", "AUTOMATIC", 2, None),
    (3, "Toyota", "Corolla Altis Grande", 2023, "White", "PETROL", "AUTOMATIC", 1, None),
    (3, "Toyota", "Corolla Altis 1.6", 2022, "Silver", "PETROL", "AUTOMATIC", 4, None),
    (3, "Toyota", "Corolla Cross HEV", 2024, "Black", "HYBRID", "AUTOMATIC", 3, 14500),
    (3, "Hyundai", "Elantra GLS", 2023, "Blue", "PETROL", "AUTOMATIC", 5, None),
    (4, "Kia", "Sportage AWD", 2023, "White", "PETROL", "AUTOMATIC", 1, None),
    (4, "Kia", "Sportage FWD", 2022, "Grey", "PETROL", "AUTOMATIC", 2, None),
    (4, "Hyundai", "Tucson Ultimate", 2023, "Black", "PETROL", "AUTOMATIC", 3, None),
    (4, "Toyota", "Fortuner Legender", 2024, "White", "DIESEL", "AUTOMATIC", 3, 24000),
    (4, "Toyota", "Fortuner 2.7", 2021, "Silver", "PETROL", "AUTOMATIC", 4, None),
    (4, "MG", "HS Essence", 2023, "Red", "PETROL", "AUTOMATIC", 1, None),
    (4, "Honda", "BR-V i-VTEC S", 2022, "Grey", "PETROL", "AUTOMATIC", 5, 15000),
    (5, "Toyota", "Land Cruiser ZX", 2023, "Black", "DIESEL", "AUTOMATIC", 3, 45000),
    (5, "Toyota", "Prado TX", 2022, "White", "DIESEL", "AUTOMATIC", 1, None),
    (5, "Mercedes-Benz", "C200", 2021, "Silver", "PETROL", "AUTOMATIC", 2, None),
    (6, "Toyota", "Hiace Grand Cabin", 2022, "White", "DIESEL", "MANUAL", 1, None),
    (6, "Toyota", "Hiace Commuter", 2020, "White", "DIESEL", "MANUAL", 4, None),
]
RETIRED_CAR = 33  # old Hiace, kept for history

FIRST_M = ["Ahmed", "Ali", "Hassan", "Usman", "Hamza", "Bilal", "Fahad", "Zain", "Saad", "Imran",
           "Kashif", "Faisal", "Omer", "Danish", "Waqas", "Tariq", "Junaid", "Haris", "Asad", "Shahzaib"]
FIRST_F = ["Ayesha", "Fatima", "Zainab", "Maryam", "Hira", "Sana", "Mahnoor", "Iqra", "Sadia", "Amna",
           "Rabia", "Nida", "Saba", "Kiran", "Areeba", "Mehwish", "Laiba", "Sara", "Huma", "Noor"]
LAST = ["Khan", "Ahmed", "Malik", "Qureshi", "Sheikh", "Chaudhry", "Butt", "Raza", "Siddiqui", "Hussain",
        "Mirza", "Abbasi", "Javed", "Iqbal", "Aslam", "Rehman", "Shah", "Baig", "Nawaz", "Zafar"]
CITY_CNIC = {"Lahore": "35202", "Karachi": "42101", "Islamabad": "61101", "Rawalpindi": "37405", "Faisalabad": "33100"}
STREETS = ["Model Town", "DHA Phase 5", "Johar Town", "Bahria Town", "G-11/3", "F-8/2", "Satellite Town",
           "PECHS Block 2", "Gulshan-e-Iqbal", "Peoples Colony", "Cantt", "Wapda Town", "I-8/4", "Nazimabad"]

EMPLOYEES = [
    # branch, first, last, role, hire, salary, username
    (1, "Ayesha", "Khan", "ADMIN", "2019-03-01", 250000, "admin"),
    (1, "Bilal", "Ahmed", "MANAGER", "2019-04-15", 180000, "manager"),
    (1, "Sana", "Iqbal", "AGENT", "2021-08-01", 85000, "agent"),
    (1, "Rashid", "Mehmood", "MECHANIC", "2020-02-10", 70000, None),
    (2, "Kamran", "Siddiqui", "MANAGER", "2020-01-15", 175000, None),
    (2, "Mehwish", "Ali", "AGENT", "2022-03-01", 80000, None),
    (2, "Nadeem", "Akhtar", "MECHANIC", "2020-06-01", 72000, None),
    (3, "Farah", "Naz", "MANAGER", "2020-07-01", 175000, None),
    (3, "Usman", "Tariq", "AGENT", "2023-01-09", 78000, None),
    (3, "Shahid", "Pervaiz", "MECHANIC", "2021-01-20", 70000, None),
    (4, "Adeel", "Raza", "MANAGER", "2021-05-10", 160000, None),
    (4, "Hina", "Shah", "AGENT", "2022-09-12", 76000, None),
    (5, "Waseem", "Butt", "MANAGER", "2022-02-20", 155000, None),
    (5, "Rabia", "Anwar", "AGENT", "2023-04-03", 75000, None),
    (5, "Zubair", "Ali", "MECHANIC", "2022-03-01", 68000, None),
]

MAINT_TEXT = {
    "SERVICE": ["10,000 km periodic service - oil and filters", "Engine oil, oil filter and air filter change",
                "Major service with spark plugs"],
    "REPAIR": ["AC compressor repair", "Brake pads and discs replaced", "Suspension bush replacement",
               "Clutch plate replacement"],
    "INSPECTION": ["Annual safety inspection", "Pre-winter inspection for northern routes"],
    "TYRES": ["Four new tyres and wheel alignment", "Tyre rotation and balancing"],
    "BODYWORK": ["Rear bumper dent repair and paint", "Windscreen replacement"],
    "CLEANING": ["Interior deep cleaning and detailing"],
}
MAINT_COST = {"SERVICE": (9000, 22000), "REPAIR": (15000, 85000), "INSPECTION": (3000, 7000),
              "TYRES": (28000, 95000), "BODYWORK": (12000, 60000), "CLEANING": (4000, 9000)}


def main() -> None:
    out: list[str] = []
    w = out.append
    w("-- =====================================================================")
    w("-- 05_seed.sql  -  sample data (GENERATED by db/tools/generate_seed.py)")
    w("-- Run as RENTALCAR after 02-04. Dates are relative to TRUNC(SYSDATE).")
    w("-- Demo logins: admin / manager / agent  (passwords in README/MORNING_SUMMARY)")
    w("-- =====================================================================")
    w("SET DEFINE OFF")
    w("SET FEEDBACK OFF")
    w("WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK")
    w("EXEC DBMS_SESSION.SET_IDENTIFIER('seed-script')")
    w("")

    # ---- branches -------------------------------------------------------
    w("PROMPT Branches ...")
    for i, (code, name, city, addr, phone, email, opened) in enumerate(BRANCHES, 1):
        w(f"INSERT INTO branch (branch_id, branch_code, name, city, address, phone, email, opened_on) VALUES "
          f"({i}, {q(code)}, {q(name)}, {q(city)}, {q(addr)}, {q(phone)}, {q(email)}, {absdate(opened)});")

    # ---- categories -----------------------------------------------------
    w("PROMPT Car categories ...")
    for i, (name, desc, rate, late, dep, seats) in enumerate(CATEGORIES, 1):
        w(f"INSERT INTO car_category (category_id, name, description, daily_rate, late_fee_per_day, deposit_amount, seats) "
          f"VALUES ({i}, {q(name)}, {q(desc)}, {rate}, {late}, {dep}, {seats});")

    # ---- cars -----------------------------------------------------------
    vin_chars = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789"
    plates: set[str] = set()
    car_rate: dict[int, int] = {}
    car_branch: dict[int, int] = {}
    car_cat: dict[int, int] = {}
    car_odo: dict[int, int] = {}
    car_plate: dict[int, str] = {}
    for i, (cat, make, model, year, color, fuel, trans, br, rate) in enumerate(CARS, 1):
        while True:
            p = PLATE_PREFIX[br]
            plate = f"{p}-{RNG.randint(100, 9999)}" if br != 3 else f"ICT-{RNG.choice('ABCDEFGH')}{RNG.choice('ABCDEFGH')}-{RNG.randint(100, 999)}"
            if plate not in plates:
                plates.add(plate)
                car_plate[i] = plate
                break
        car_rate[i] = rate or CATEGORIES[cat - 1][2]
        car_branch[i] = br
        car_cat[i] = cat
        car_odo[i] = (2026 - year) * RNG.randint(14000, 22000) + RNG.randint(1500, 9000)
    car_rows = []
    for i, (cat, make, model, year, color, fuel, trans, br, rate) in enumerate(CARS, 1):
        vin = "".join(RNG.choice(vin_chars) for _ in range(17))
        car_rows.append((i, cat, br, car_plate[i], vin, make, model, year, color, fuel, trans, rate))

    # ---- customers ------------------------------------------------------
    customers = []
    used_names = set()
    for i in range(1, 41):
        female = i % 2 == 0
        while True:
            fn = RNG.choice(FIRST_F if female else FIRST_M)
            ln = RNG.choice(LAST)
            if (fn, ln) not in used_names:
                used_names.add((fn, ln))
                break
        city = RNG.choice([b[2] for b in BRANCHES])
        cnic = f"{CITY_CNIC[city]}-{RNG.randint(1000000, 9999999)}-{RNG.choice('2468' if female else '13579')}"
        dob = f"{RNG.randint(1968, 2004)}-{RNG.randint(1, 12):02d}-{RNG.randint(1, 28):02d}"
        lic = f"{city[:3].upper()}-{RNG.randint(10, 99)}-{RNG.randint(100000, 999999)}"
        # two customers have licences that expire soon (to demo the licence check)
        lic_exp = 20 if i in (7, 23) else RNG.randint(220, 1800)
        phone = f"03{RNG.randint(0, 4)}{RNG.randint(0, 9)}-{RNG.randint(1000000, 9999999)}"
        email = f"{fn.lower()}.{ln.lower()}{RNG.randint(1, 99)}@example.com"
        addr = f"House {RNG.randint(1, 450)}, {RNG.choice(STREETS)}"
        joined = RNG.randint(-420, -200)
        customers.append((i, fn, ln, email, phone, cnic, lic, lic_exp, dob, addr, city, joined))

    # ---- employees ------------------------------------------------------
    emp_by_branch: dict[int, list[int]] = {}
    mech_by_branch: dict[int, list[int]] = {}
    for i, e in enumerate(EMPLOYEES, 1):
        (mech_by_branch if e[3] == "MECHANIC" else emp_by_branch).setdefault(e[0], []).append(i)

    # ---- schedule: maintenance + rentals ---------------------------------
    blocked: dict[int, list[tuple[int, int]]] = {c: [] for c in range(1, len(CARS) + 1)}

    def free(car: int, a: int, b: int) -> bool:  # [a, b) half-open
        return all(b <= x or a >= y for x, y in blocked[car])

    maintenance = []  # car, mech, type, desc, start, end, cost, status
    # completed history
    while len(maintenance) < 16:
        car = RNG.randint(1, len(CARS))
        start = RNG.randint(-330, -6)
        dur = RNG.randint(1, 4)
        if not free(car, start, start + dur + 1):
            continue
        mt = RNG.choice(list(MAINT_TEXT))
        cost = round(RNG.randint(*MAINT_COST[mt]), -2)
        blocked[car].append((start, start + dur + 1))
        maintenance.append([car, RNG.choice(mech_by_branch.get(car_branch[car], [4])), mt,
                            RNG.choice(MAINT_TEXT[mt]), start, start + dur, cost, "COMPLETED"])

    rentals = []  # dicts

    def pick_customer(start_offset: int, end_offset: int) -> int:
        while True:
            # some loyal customers rent more often
            c = RNG.choice(list(range(1, 41)) + [3, 5, 8, 12, 12, 17, 21, 21, 30, 34])
            cu = customers[c - 1]
            if cu[7] > end_offset and cu[11] < start_offset:  # licence valid, customer existed
                return c

    # IN_PROGRESS maintenance on two cars (not rented)
    in_progress_cars = [11, 26]
    for car in in_progress_cars:
        blocked[car].append((-2, 3))
    # ACTIVE rentals (7, two of them overdue)
    active_cars = [1, 8, 15, 22, 24, 29, 17]
    for n, car in enumerate(active_cars):
        start = RNG.randint(-9, -2) if n < 2 else RNG.randint(-5, -1)
        due = RNG.randint(-3, -1) if n < 2 else RNG.randint(1, 7)
        if due <= start:
            due = start + 2
        blocked[car].append((start, 10_000))  # nothing after an active rental
        rentals.append(dict(car=car, start=start, due=due, status="ACTIVE"))
    # BOOKED future bookings
    booked = 0
    while booked < 8:
        car = RNG.randint(1, len(CARS) - 1)
        if car in active_cars or car in in_progress_cars:
            continue
        start = RNG.randint(1, 25)
        due = start + RNG.randint(2, 7)
        if not free(car, start, due):
            continue
        blocked[car].append((start, due))
        rentals.append(dict(car=car, start=start, due=due, status="BOOKED"))
        booked += 1
    # SCHEDULED maintenance (future)
    sched = 0
    while sched < 2:
        car = RNG.randint(1, len(CARS) - 1)
        start = RNG.randint(5, 18)
        if car in active_cars or not free(car, start, start + 3):
            continue
        blocked[car].append((start, start + 3))
        mt = RNG.choice(["SERVICE", "INSPECTION", "TYRES"])
        maintenance.append([car, RNG.choice(mech_by_branch.get(car_branch[car], [4])), mt,
                            RNG.choice(MAINT_TEXT[mt]), start, start + 2, round(RNG.randint(*MAINT_COST[mt]), -2), "SCHEDULED"])
        sched += 1
    # CANCELLED bookings (do not block the car)
    for _ in range(4):
        car = RNG.randint(1, len(CARS) - 1)
        start = RNG.randint(-200, 20)
        rentals.append(dict(car=car, start=start, due=start + RNG.randint(2, 5), status="CANCELLED"))
    # RETURNED history
    while len(rentals) < 66:
        car = RNG.randint(1, len(CARS))
        start = RNG.randint(-345, -4)
        planned = RNG.choice([1, 2, 2, 3, 3, 3, 4, 5, 5, 7, 7, 10, 14])
        due = start + planned
        r = RNG.random()
        if r < 0.15:
            actual = due + RNG.randint(1, 3)
        elif r < 0.22 and planned > 2:
            actual = due - 1
        else:
            actual = due
        if actual > -1 or not free(car, start, actual + 1):
            continue
        if car == RETIRED_CAR and start > -120:
            continue
        blocked[car].append((start, actual + 1))
        rentals.append(dict(car=car, start=start, due=due, actual=actual, status="RETURNED"))

    rentals.sort(key=lambda x: (x["start"], x["car"]))

    # mileage, amounts, people
    rental_odo = {c: car_odo[c] for c in car_odo}
    for idx, r in enumerate(rentals, 1):
        r["id"] = idx
        car = r["car"]
        cat = CATEGORIES[car_cat[car] - 1]
        r["rate"] = car_rate[car]
        r["discount"] = RNG.choice([0, 0, 0, 0, 0, 0, 5, 10])
        r["branch"] = car_branch[car]
        r["emp"] = RNG.choice(emp_by_branch[car_branch[car]])
        lead = RNG.randint(0, 14)
        r["created"] = min(r["start"] - lead, 0) if r["status"] != "BOOKED" else RNG.randint(-12, 0)
        end_for_customer = r.get("actual", r["due"])
        r["customer"] = pick_customer(r["created"], end_for_customer)
        days = lambda a, b: max(1, b - a)
        if r["status"] == "RETURNED":
            used = days(r["start"], min(r["actual"], r["due"]))
            r["base"] = round(r["rate"] * used * (1 - r["discount"] / 100), 2)
            r["late"] = max(0, r["actual"] - r["due"]) * cat[3]
            r["damage"] = RNG.choice([5000, 8000, 12000, 20000]) if RNG.random() < 0.06 else 0
            r["total"] = r["base"] + r["late"] + r["damage"]
            r["start_km"] = rental_odo[car]
            r["end_km"] = rental_odo[car] + (r["actual"] - r["start"] or 1) * RNG.randint(70, 260)
            rental_odo[car] = r["end_km"]
        elif r["status"] in ("ACTIVE", "BOOKED"):
            r["base"] = r["total"] = round(r["rate"] * days(r["start"], r["due"]) * (1 - r["discount"] / 100), 2)
            r["late"] = r["damage"] = 0
            if r["status"] == "ACTIVE":
                r["start_km"] = rental_odo[car]
        else:
            r["base"] = r["total"] = r["late"] = r["damage"] = 0
    final_odo = dict(rental_odo)  # active rentals: odometer = start mileage (car is on the road)

    # ---- payments ------------------------------------------------------
    payments = []  # rental, amount, date_off, method, type, emp, notes

    def method():
        return RNG.choice(["CASH", "CASH", "DEBIT_CARD", "CREDIT_CARD", "BANK_TRANSFER", "ONLINE"])

    for r in rentals:
        cat = CATEGORIES[car_cat[r["car"]] - 1]
        deposit = min(cat[4], round(r["base"] * 0.5, -2)) if r["base"] else 0
        if r["status"] == "RETURNED":
            pattern = RNG.random()
            if pattern < 0.55 and deposit > 0:
                payments.append((r, deposit, r["created"], method(), "DEPOSIT", None))
                payments.append((r, round(r["base"] - deposit, 2), r["actual"], method(), "RENTAL", None))
            elif pattern < 0.9:
                payments.append((r, r["base"], r["actual"], method(), "RENTAL", None))
            else:  # outstanding balance (customer still owes money)
                if deposit > 0:
                    payments.append((r, deposit, r["created"], method(), "DEPOSIT", "Balance pending - invoice sent"))
                continue
            if r["late"]:
                payments.append((r, r["late"], r["actual"], method(), "LATE_FEE", f"{r['actual'] - r['due']} day(s) late"))
            if r["damage"]:
                payments.append((r, r["damage"], r["actual"], method(), "DAMAGE", "Minor body damage"))
        elif r["status"] == "ACTIVE" and deposit > 0:
            payments.append((r, deposit, r["start"], method(), "DEPOSIT", None))
        elif r["status"] == "BOOKED" and RNG.random() < 0.6 and deposit > 0:
            payments.append((r, deposit, r["created"], method(), "DEPOSIT", "Advance to confirm booking"))
        elif r["status"] == "CANCELLED":
            dep = min(cat[4], round(r["rate"] * 0.5, -2))
            payments.append((r, dep, r["created"], method(), "DEPOSIT", None))
            payments.append((r, dep, min(r["created"] + 1, 0), method(), "REFUND", "Booking cancelled - deposit refunded"))
    payments.sort(key=lambda p: (p[2], p[0]["id"]))

    # ---- emit cars / customers / employees -------------------------------
    w("PROMPT Cars ...")
    for (i, cat, br, plate, vin, make, model, year, color, fuel, trans, rate) in car_rows:
        status = "RETIRED" if i == RETIRED_CAR else "AVAILABLE"
        w(f"INSERT INTO car (car_id, category_id, branch_id, plate_no, vin, make, model, model_year, color, mileage, "
          f"fuel_type, transmission, daily_rate, status) VALUES ({i}, {cat}, {br}, {q(plate)}, "
          f"{q(vin)}, {q(make)}, {q(model)}, {year}, {q(color)}, {final_odo[i]}, {q(fuel)}, {q(trans)}, {q(rate)}, {q(status)});")

    w("PROMPT Customers ...")
    for (i, fn, ln, email, phone, cnic, lic, lic_exp, dob, addr, city, joined) in customers:
        w(f"INSERT INTO customer (customer_id, first_name, last_name, email, phone, cnic, license_no, license_expiry, "
          f"date_of_birth, address, city, created_at) VALUES ({i}, {q(fn)}, {q(ln)}, {q(email)}, {q(phone)}, {q(cnic)}, "
          f"{q(lic)}, {d(lic_exp)}, {absdate(dob)}, {q(addr)}, {q(city)}, {ts(joined, 11)});")

    w("PROMPT Employees ...")
    for i, (br, fn, ln, role, hire, sal, user) in enumerate(EMPLOYEES, 1):
        email = f"{fn.lower()}.{ln.lower()}@rentalcar.example"
        phone = f"03{RNG.randint(0, 4)}{RNG.randint(0, 9)}-{RNG.randint(1000000, 9999999)}"
        pwd_hash = hash_password(DEMO_LOGINS[user], RNG.randbytes(16)) if user else None
        w(f"INSERT INTO employee (employee_id, branch_id, first_name, last_name, email, phone, job_role, hire_date, salary, "
          f"username, password_hash) VALUES ({i}, {br}, {q(fn)}, {q(ln)}, {q(email)}, {q(phone)}, {q(role)}, "
          f"{absdate(hire)}, {sal}, {q(user)}, {q(pwd_hash)});")

    w("PROMPT Maintenance history ...")
    m_id = 0
    for m in sorted([m for m in maintenance if m[7] == "COMPLETED"], key=lambda m: m[4]):
        m_id += 1
        car, mech, mt, desc, start, end, cost, status = m
        w(f"INSERT INTO maintenance (maintenance_id, car_id, mechanic_id, maint_type, description, start_date, end_date, "
          f"odometer, cost, status, created_at) VALUES ({m_id}, {car}, {mech}, {q(mt)}, {q(desc)}, {d(start)}, {d(end)}, "
          f"{max(0, final_odo[car] - RNG.randint(2000, 9000))}, {cost}, {q(status)}, {ts(start, 9)});")

    w("PROMPT Rentals ...")
    for r in rentals:
        ref = f"'RC-' || TO_CHAR({d(r['created'])}, 'YYYY') || '-' || LPAD({r['id']}, 6, '0')"
        notes = None
        if r["status"] == "CANCELLED":
            notes = "Cancelled: customer changed travel plans"
        elif r["status"] == "RETURNED" and r["damage"]:
            notes = "Returned with minor body damage"
        elif r["status"] == "RETURNED" and r["actual"] > r["due"]:
            notes = "Returned late"
        actual = d(r["actual"]) if r["status"] == "RETURNED" else "NULL"
        ret_branch = r["branch"] if r["status"] == "RETURNED" else None
        w(f"INSERT INTO rental (rental_id, booking_ref, customer_id, car_id, pickup_branch_id, return_branch_id, booked_by, "
          f"start_date, due_date, actual_return_date, start_mileage, end_mileage, daily_rate, discount_pct, base_amount, "
          f"late_fee, damage_fee, total_amount, status, notes, created_at) VALUES ({r['id']}, {ref}, {r['customer']}, "
          f"{r['car']}, {r['branch']}, {q(ret_branch)}, {r['emp']}, {d(r['start'])}, {d(r['due'])}, {actual}, "
          f"{q(r.get('start_km'))}, {q(r.get('end_km'))}, {r['rate']}, {r['discount']}, {q(float(r['base']))}, "
          f"{r['late']}, {r['damage']}, {q(float(r['total']))}, {q(r['status'])}, {q(notes)}, {ts(r['created'], 10)});")

    w("PROMPT Payments ...")
    for n, (r, amount, off, meth, ptype, note) in enumerate(payments, 1):
        w(f"INSERT INTO payment (payment_id, receipt_no, rental_id, amount, payment_date, method, payment_type, "
          f"received_by, notes, created_at) VALUES ({n}, {q(f'RCP-{n:06d}')}, {r['id']}, {q(float(amount))}, "
          f"{ts(off, 12)}, {q(meth)}, {q(ptype)}, {r['emp']}, {q(note)}, {ts(off, 12)});")

    w("PROMPT Current and scheduled maintenance ...")
    for car in in_progress_cars:
        m_id += 1
        mt = RNG.choice(["REPAIR", "SERVICE"])
        w(f"INSERT INTO maintenance (maintenance_id, car_id, mechanic_id, maint_type, description, start_date, end_date, "
          f"odometer, cost, status, created_at) VALUES ({m_id}, {car}, {RNG.choice(mech_by_branch.get(car_branch[car], [4]))}, "
          f"{q(mt)}, {q(RNG.choice(MAINT_TEXT[mt]))}, {d(-2)}, NULL, {final_odo[car]}, "
          f"{round(RNG.randint(*MAINT_COST[mt]), -2)}, 'IN_PROGRESS', {ts(-2, 9)});")
    for m in [m for m in maintenance if m[7] == "SCHEDULED"]:
        m_id += 1
        car, mech, mt, desc, start, end, cost, status = m
        w(f"INSERT INTO maintenance (maintenance_id, car_id, mechanic_id, maint_type, description, start_date, end_date, "
          f"odometer, cost, status) VALUES ({m_id}, {car}, {mech}, {q(mt)}, {q(desc)}, {d(start)}, {d(end)}, NULL, "
          f"{cost}, 'SCHEDULED');")

    w("")
    w("PROMPT Re-aligning identity columns after explicit ids ...")
    for table, col in [("branch", "branch_id"), ("car_category", "category_id"), ("car", "car_id"),
                       ("customer", "customer_id"), ("employee", "employee_id"), ("rental", "rental_id"),
                       ("payment", "payment_id"), ("maintenance", "maintenance_id")]:
        w(f"ALTER TABLE {table} MODIFY {col} GENERATED BY DEFAULT ON NULL AS IDENTITY (START WITH LIMIT VALUE);")
    w("")
    w("COMMIT;")
    w("")
    w("PROMPT Recompiling views and PL/SQL invalidated by the identity ALTERs ...")
    w("EXEC DBMS_UTILITY.COMPILE_SCHEMA(schema => USER, compile_all => FALSE)")
    w("EXEC DBMS_SESSION.CLEAR_IDENTIFIER")
    w("SET FEEDBACK ON")
    w("SELECT 'BRANCH' t, COUNT(*) n FROM branch UNION ALL SELECT 'CAR_CATEGORY', COUNT(*) FROM car_category")
    w("UNION ALL SELECT 'CAR', COUNT(*) FROM car UNION ALL SELECT 'CUSTOMER', COUNT(*) FROM customer")
    w("UNION ALL SELECT 'EMPLOYEE', COUNT(*) FROM employee UNION ALL SELECT 'RENTAL', COUNT(*) FROM rental")
    w("UNION ALL SELECT 'PAYMENT', COUNT(*) FROM payment UNION ALL SELECT 'MAINTENANCE', COUNT(*) FROM maintenance")
    w("UNION ALL SELECT 'AUDIT_LOG', COUNT(*) FROM audit_log;")
    w("PROMPT Seed data loaded.")

    OUT.write_text("\n".join(out) + "\n", encoding="utf-8", newline="\n")
    print(f"wrote {OUT} : {len(rentals)} rentals, {len(payments)} payments, {len(maintenance) + 2} maintenance rows")


if __name__ == "__main__":
    main()
