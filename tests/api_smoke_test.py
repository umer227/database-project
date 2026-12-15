"""End-to-end smoke test of the RentalCar REST API (standard library only).

Usage:
    python tests/api_smoke_test.py [BASE_URL] [USERNAME] [PASSWORD]
    default BASE_URL = http://127.0.0.1:8010  (the Docker backend)

It logs in, reads every list/report endpoint, then runs a full business flow
(new customer -> booking -> pickup -> late-fee quote -> return -> payment ->
maintenance job) and checks the friendly error messages for typical mistakes.
It WRITES real rows (one test customer, one rental, payments, one maintenance job, two cancelled future bookings).
"""
from __future__ import annotations

import datetime as dt
import json
import sys
import time
import urllib.error
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8010"
USER = sys.argv[2] if len(sys.argv) > 2 else "admin"
PASSWORD = sys.argv[3] if len(sys.argv) > 3 else "Admin@2026"
TOKEN = None
FAILS = 0


def call(method, path, body=None, expect=(200, 201, 204)):
    global FAILS
    req = urllib.request.Request(BASE + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None)
    req.add_header("Content-Type", "application/json")
    if TOKEN:
        req.add_header("Authorization", f"Bearer {TOKEN}")
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            status, raw = r.status, r.read()
    except urllib.error.HTTPError as e:
        status, raw = e.code, e.read()
    data = json.loads(raw) if raw else None
    ok = status in (expect if isinstance(expect, tuple) else (expect,))
    if not ok:
        FAILS += 1
    detail = data.get("detail") if isinstance(data, dict) and "detail" in data else ""
    size = f"{len(data)} rows" if isinstance(data, list) else ""
    print(f"{'OK  ' if ok else 'FAIL'} {status} {method:6} {path} {size} {detail}")
    return data


def check(cond, text):
    global FAILS
    if not cond:
        FAILS += 1
    print(f"{'OK  ' if cond else 'FAIL'}     {text}")


def main():
    global TOKEN
    print(f"API: {BASE}")
    call("GET", "/api/health")
    call("POST", "/api/auth/login", {"username": USER, "password": "wrong"}, expect=401)
    TOKEN = call("POST", "/api/auth/login", {"username": USER, "password": PASSWORD})["access_token"]
    call("GET", "/api/auth/me")

    for path in ["/api/dashboard", "/api/branches", "/api/categories", "/api/cars", "/api/cars?status=AVAILABLE&q=toyota",
                 "/api/customers", "/api/customers?q=khan", "/api/employees", "/api/rentals", "/api/rentals?status=OVERDUE",
                 "/api/payments", "/api/maintenance", "/api/reports/branch-revenue", "/api/reports/monthly-revenue",
                 "/api/reports/car-utilization", "/api/reports/category-performance", "/api/reports/top-customers",
                 "/api/reports/outstanding", "/api/reports/overdue", "/api/reports/audit-log?limit=20"]:
        call("GET", path)

    today = dt.date.today()
    stamp = int(time.time()) % 10_000_000
    cust = call("POST", "/api/customers", {
        "first_name": "Smoke", "last_name": "Tester", "email": f"smoke.{stamp}@example.com", "phone": "0300-1234567",
        "cnic": f"35202-{stamp:07d}-1", "license_no": f"TST-{stamp}", "license_expiry": str(today.replace(year=today.year + 3)),
        "date_of_birth": "1995-05-05", "city": "Lahore", "address": "Test street"}, expect=201)
    call("POST", "/api/customers", {**{k: cust[k] for k in ("first_name", "last_name", "email", "phone", "cnic", "license_no", "city")},
                                    "license_expiry": str(today.replace(year=today.year + 3)), "date_of_birth": "1995-05-05"},
         expect=409)  # duplicate email -> friendly message
    call("POST", "/api/customers", {**{k: cust[k] for k in ("first_name", "last_name", "phone", "license_no", "city")},
                                    "email": "x@example.com", "cnic": "bad", "license_expiry": "2030-01-01", "date_of_birth": "2015-01-01"},
         expect=422)  # validation errors

    avail = call("GET", f"/api/cars/available?start_date={today}&end_date={today + dt.timedelta(days=2)}")
    car = avail[0]
    booking = call("POST", "/api/rentals", {"customer_id": cust["customer_id"], "car_id": car["car_id"],
                                            "start_date": str(today), "due_date": str(today + dt.timedelta(days=2)),
                                            "discount_pct": 5, "notes": "smoke test"}, expect=201)
    rid = booking["rental_id"]
    call("POST", "/api/rentals", {"customer_id": cust["customer_id"], "car_id": car["car_id"],
                                  "start_date": str(today + dt.timedelta(days=1)), "due_date": str(today + dt.timedelta(days=3))},
         expect=409)  # double booking -> ORA-20001
    call("POST", "/api/payments", {"rental_id": rid, "amount": 1000, "method": "CASH", "payment_type": "DEPOSIT"}, expect=201)
    call("POST", f"/api/rentals/{rid}/pickup")
    rental = call("GET", f"/api/rentals/{rid}")
    call("POST", "/api/maintenance", {"car_id": car["car_id"], "maint_type": "REPAIR", "description": "should fail",
                                      "start_date": str(today), "status": "IN_PROGRESS"}, expect=409)  # car is rented
    quote = call("GET", f"/api/rentals/{rid}/return-quote?return_date={today}&damage_fee=0")
    print(f"     quote: base {quote['base_amount']} late {quote['late_fee']} total {quote['total_amount']}")
    call("POST", f"/api/rentals/{rid}/return", {"end_mileage": (rental["start_mileage"] or 0) - 1}, expect=400)  # mileage check
    ret = call("POST", f"/api/rentals/{rid}/return", {"return_date": str(today), "end_mileage": (rental["start_mileage"] or 0) + 180,
                                                     "damage_fee": 2000, "notes": "smoke return"})
    print(f"     returned: total {ret['total_amount']} balance {ret['balance_due']}")
    call("POST", "/api/payments", {"rental_id": rid, "amount": ret["balance_due"] + 500, "method": "DEBIT_CARD", "payment_type": "RENTAL"}, expect=400)
    call("POST", "/api/payments", {"rental_id": rid, "amount": 100, "method": "CARD", "payment_type": "RENTAL"}, expect=422)  # old method name
    pay = call("POST", "/api/payments", {"rental_id": rid, "amount": ret["balance_due"], "method": "CREDIT_CARD", "payment_type": "RENTAL"}, expect=201)
    print(f"     payment {pay['receipt_no']} balance now {pay['balance_due']}")

    # invoice (Oracle view V_INVOICE + payments)
    inv = call("GET", f"/api/rentals/{rid}/invoice")
    check(inv["invoice_no"].startswith("INV-") and float(inv["balance_due"]) == 0 and len(inv["payments"]) == 2
          and {p["method"] for p in inv["payments"]} == {"CASH", "CREDIT_CARD"},
          f"invoice {inv['invoice_no']}: total {inv['total_amount']} paid {inv['amount_paid']} balance {inv['balance_due']}")
    call("GET", "/api/rentals/999999/invoice", expect=404)

    # one customer, two cars at the same time (one transaction)
    d1, d2 = str(today + dt.timedelta(days=20)), str(today + dt.timedelta(days=22))
    free = call("GET", f"/api/cars/available?start_date={d1}&end_date={d2}")
    multi = call("POST", "/api/rentals/multi", {"customer_id": cust["customer_id"], "car_ids": [free[0]["car_id"], free[1]["car_id"]],
                                                "start_date": d1, "due_date": d2}, expect=201)
    check(len(multi["bookings"]) == 2 and {r["customer_id"] for r in multi["rentals"]} == {cust["customer_id"]},
          f"multi booking: {[b['booking_ref'] for b in multi['bookings']]} grand total {multi['grand_total']}")
    before = len(call("GET", f"/api/rentals?customer_id={cust['customer_id']}"))
    call("POST", "/api/rentals/multi", {"customer_id": cust["customer_id"], "car_ids": [free[2]["car_id"], free[0]["car_id"]],
                                        "start_date": d1, "due_date": d2}, expect=409)  # 2nd car taken -> nothing saved
    after = len(call("GET", f"/api/rentals?customer_id={cust['customer_id']}"))
    check(after == before, f"all-or-nothing: rentals before {before}, after failed multi booking {after}")
    call("POST", "/api/rentals/multi", {"customer_id": cust["customer_id"], "car_ids": [free[3]["car_id"], free[3]["car_id"]],
                                        "start_date": d1, "due_date": d2}, expect=422)  # same car twice
    for b in multi["bookings"]:  # clean up: do not leave future bookings blocking cars
        call("POST", f"/api/rentals/{b['rental_id']}/cancel", {"reason": "smoke test clean-up"})

    # AI rate prediction (rc-pricing model service behind the backend)
    pinfo = call("GET", "/api/pricing/info")
    check(pinfo.get("metrics", {}).get("rows_total", 0) > 1000 and len(pinfo.get("events", [])) > 0,
          f"pricing model: {pinfo.get('algorithm', '?')[:40]}, error {pinfo.get('metrics', {}).get('mae_pct')}%")
    eid = next(e for e in pinfo["events"] if e["event"] == "eid")
    s0 = dt.date.fromisoformat(eid["date"])
    pred = call("POST", "/api/pricing/predict", {"car_id": car["car_id"], "start_date": str(s0 - dt.timedelta(days=4)),
                                                  "end_date": str(s0 + dt.timedelta(days=3))})
    kinds = {d["event"] for d in pred["days"]}
    check(pred["day_count"] == 7 and "eid" in kinds and pred["totals"]["final"] > pred["totals"]["ai"] > 0,
          f"prediction around {eid['name']}: days {sorted(kinds)}, standard {pred['totals']['list']}, "
          f"AI {pred['totals']['ai']}, final {pred['totals']['final']}")
    call("POST", "/api/pricing/predict", {"car_id": car["car_id"], "start_date": str(today), "end_date": str(today)}, expect=422)
    call("POST", "/api/pricing/predict", {"car_id": 999999, "start_date": str(today), "end_date": str(today + dt.timedelta(days=1))}, expect=404)

    job = call("POST", "/api/maintenance", {"car_id": car["car_id"], "maint_type": "CLEANING", "description": "Smoke test clean",
                                            "start_date": str(today), "status": "IN_PROGRESS", "cost": 3000}, expect=201)
    call("POST", f"/api/maintenance/{job['maintenance_id']}/complete", {"end_date": str(today), "cost": 3500})

    car_body = {"category_id": 1, "branch_id": 1, "plate_no": car["plate_no"], "vin": "1HGCM82633A004352", "make": "Test",
                "model": "Dup", "model_year": 2024, "color": "White", "mileage": 10}
    call("POST", "/api/cars", car_body, expect=409)  # duplicate plate -> friendly
    call("DELETE", f"/api/customers/{cust['customer_id']}", expect=409)  # has rental history
    call("DELETE", "/api/branches/1", expect=409)  # FK child records
    print(f"\n{'ALL CHECKS PASSED' if FAILS == 0 else f'{FAILS} CHECK(S) FAILED'}")
    sys.exit(1 if FAILS else 0)


if __name__ == "__main__":
    main()
