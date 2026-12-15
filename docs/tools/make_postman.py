"""Generates docs/RentalCar.postman_collection.json (Postman collection v2.1)."""
import json
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "RentalCar.postman_collection.json"


def req(name, method, path, body=None, desc="", tests=None):
    url_path, _, query = path.partition("?")
    url = {"raw": "{{baseUrl}}" + path, "host": ["{{baseUrl}}"], "path": [p for p in url_path.split("/") if p]}
    if query:
        url["query"] = [{"key": k, "value": v} for k, v in (kv.split("=", 1) for kv in query.split("&"))]
    item = {"name": name, "request": {"method": method, "header": [], "url": url, "description": desc}}
    if body is not None:
        item["request"]["header"].append({"key": "Content-Type", "value": "application/json"})
        item["request"]["body"] = {"mode": "raw", "raw": json.dumps(body, indent=2)}
    if tests:
        item["event"] = [{"listen": "test", "script": {"type": "text/javascript", "exec": tests}}]
    return item


folders = {
    "Auth & health": [
        req("Health (DB check)", "GET", "/api/health", desc="No login needed. Shows PDB name, schema and Oracle version."),
        req("Login (stores token)", "POST", "/api/auth/login", {"username": "{{username}}", "password": "{{password}}"},
            tests=["const j = pm.response.json();", "pm.test('logged in', () => pm.expect(j.access_token).to.be.a('string'));",
                   "pm.collectionVariables.set('token', j.access_token);"]),
        req("Current user", "GET", "/api/auth/me"),
    ],
    "Dashboard & reports": [
        req("Dashboard", "GET", "/api/dashboard"),
        req("Branch revenue (V_BRANCH_REVENUE)", "GET", "/api/reports/branch-revenue"),
        req("Monthly revenue (V_MONTHLY_REVENUE)", "GET", "/api/reports/monthly-revenue?months=12"),
        req("Car utilization (V_CAR_UTILIZATION)", "GET", "/api/reports/car-utilization"),
        req("Category performance", "GET", "/api/reports/category-performance"),
        req("Top customers (V_CUSTOMER_SUMMARY)", "GET", "/api/reports/top-customers?limit=10"),
        req("Outstanding balances", "GET", "/api/reports/outstanding"),
        req("Overdue rentals (V_OVERDUE_RENTALS)", "GET", "/api/reports/overdue"),
        req("Audit log", "GET", "/api/reports/audit-log?limit=50"),
    ],
    "AI rate prediction": [
        req("Model info + upcoming holidays/Eid", "GET", "/api/pricing/info"),
        req("Predict rates (weekday/weekend/Eid)", "POST", "/api/pricing/predict",
            {"car_id": 3, "start_date": "{{startDate}}", "end_date": "{{endDate}}", "customer_type": "Personal",
             "channel": "Website", "adjustments": {"weekend": 10, "holiday": 15, "eid_rush": 25, "eid": 40}},
            desc="AI rate = list rate x model multiplier; final rate adds the manager's % per day type."),
    ],
    "Branches & categories": [
        req("List branches", "GET", "/api/branches"),
        req("Get branch", "GET", "/api/branches/1"),
        req("Create branch", "POST", "/api/branches", {"branch_code": "MUL", "name": "Multan Cantt", "city": "Multan",
                                                       "address": "12 Abdali Road", "phone": "061-4501234", "email": "multan@rentalcar.example"}),
        req("Update branch", "PUT", "/api/branches/6", {"branch_code": "MUL", "name": "Multan Cantt", "city": "Multan",
                                                        "address": "14 Abdali Road", "phone": "061-4501234", "email": "multan@rentalcar.example"}),
        req("Delete branch", "DELETE", "/api/branches/6", desc="ADMIN only. Fails with 409 if cars/staff/rentals reference it."),
        req("List categories", "GET", "/api/categories"),
        req("Create category", "POST", "/api/categories", {"name": "Electric", "description": "Battery electric cars",
                                                           "daily_rate": 16000, "late_fee_per_day": 22000, "deposit_amount": 30000, "seats": 5}),
    ],
    "Cars": [
        req("List / search cars", "GET", "/api/cars?q=toyota&status=AVAILABLE&sort=rate"),
        req("Available cars for dates (fn_is_car_available)", "GET", "/api/cars/available?start_date={{startDate}}&end_date={{endDate}}&branch_id=1"),
        req("Get car (+history)", "GET", "/api/cars/1"),
        req("Create car", "POST", "/api/cars", {"category_id": 2, "branch_id": 1, "plate_no": "LEA-9999", "vin": "JTDBT923771234567",
                                               "make": "Toyota", "model": "Yaris ATIV", "model_year": 2025, "color": "White",
                                               "mileage": 120, "fuel_type": "PETROL", "transmission": "AUTOMATIC", "daily_rate": None,
                                               "status": "AVAILABLE"}),
        req("Create car - duplicate plate (409)", "POST", "/api/cars", {"category_id": 2, "branch_id": 1, "plate_no": "LEA-9999",
                                                                       "vin": "JTDBT923771234568", "make": "Toyota", "model": "Yaris",
                                                                       "model_year": 2025, "color": "Red"}),
        req("Update car", "PUT", "/api/cars/34", {"category_id": 2, "branch_id": 1, "plate_no": "LEA-9999", "vin": "JTDBT923771234567",
                                                 "make": "Toyota", "model": "Yaris ATIV X", "model_year": 2025, "color": "White",
                                                 "mileage": 150, "fuel_type": "PETROL", "transmission": "AUTOMATIC", "status": "AVAILABLE"}),
        req("Delete car", "DELETE", "/api/cars/34"),
    ],
    "Customers & employees": [
        req("List / search customers", "GET", "/api/customers?q=khan"),
        req("Get customer (+rentals)", "GET", "/api/customers/1"),
        req("Create customer", "POST", "/api/customers", {"first_name": "Ali", "last_name": "Hamid", "email": "ali.hamid@example.com",
                                                         "phone": "0300-7654321", "cnic": "35202-7654321-1", "license_no": "LHR-11-223344",
                                                         "license_expiry": "2029-06-30", "date_of_birth": "1998-04-12",
                                                         "address": "House 9, Model Town", "city": "Lahore"}),
        req("Create customer - under 18 (422)", "POST", "/api/customers", {"first_name": "Kid", "last_name": "Test", "email": "kid@example.com",
                                                                          "phone": "0300-1111111", "cnic": "35202-1111111-1", "license_no": "X-1",
                                                                          "license_expiry": "2030-01-01", "date_of_birth": "2015-01-01", "city": "Lahore"}),
        req("Delete customer", "DELETE", "/api/customers/1", desc="409 when the customer has rental history."),
        req("List employees", "GET", "/api/employees"),
        req("Create employee with login", "POST", "/api/employees", {"branch_id": 2, "first_name": "Zara", "last_name": "Imtiaz",
                                                                    "email": "zara.imtiaz@rentalcar.example", "phone": "0333-1234567",
                                                                    "job_role": "AGENT", "salary": 80000, "username": "zara",
                                                                    "password": "Welcome@2026", "is_active": "Y"}),
    ],
    "Bookings & returns (PL/SQL)": [
        req("List rentals", "GET", "/api/rentals?status=ACTIVE"),
        req("Overdue rentals", "GET", "/api/rentals?status=OVERDUE"),
        req("Create booking (sp_create_booking)", "POST", "/api/rentals",
            {"customer_id": 3, "car_id": 2, "start_date": "{{startDate}}", "due_date": "{{endDate}}", "discount_pct": 5, "notes": "Postman"},
            tests=["const j = pm.response.json();", "if (j.rental_id) pm.collectionVariables.set('rentalId', j.rental_id);"]),
        req("Book several cars for one customer (one transaction)", "POST", "/api/rentals/multi",
            {"customer_id": 3, "car_ids": [4, 5], "start_date": "{{startDate}}", "due_date": "{{endDate}}", "discount_pct": 0},
            desc="sp_create_booking per car, one COMMIT. If any car is not free, nothing is saved (409 names the car)."),
        req("Get rental (+payments)", "GET", "/api/rentals/{{rentalId}}"),
        req("Invoice (V_INVOICE + payments)", "GET", "/api/rentals/{{rentalId}}/invoice"),
        req("Pick up (sp_start_rental)", "POST", "/api/rentals/{{rentalId}}/pickup"),
        req("Return quote (functions, no change)", "GET", "/api/rentals/{{rentalId}}/return-quote?return_date={{startDate}}&damage_fee=0"),
        req("Return car (sp_return_car)", "POST", "/api/rentals/{{rentalId}}/return",
            {"return_date": "{{startDate}}", "end_mileage": 999999, "damage_fee": 0, "notes": "Returned via Postman"},
            desc="end_mileage must be >= the rental's start_mileage."),
        req("Cancel booking (sp_cancel_booking)", "POST", "/api/rentals/{{rentalId}}/cancel", {"reason": "Customer changed plans"}),
    ],
    "Payments & maintenance": [
        req("List payments", "GET", "/api/payments?payment_type=RENTAL"),
        req("Record payment (sp_record_payment)", "POST", "/api/payments",
            {"rental_id": "{{rentalId}}", "amount": 1000, "method": "CREDIT_CARD", "payment_type": "DEPOSIT", "notes": "Postman"},
            desc="method: CASH, DEBIT_CARD, CREDIT_CARD, BANK_TRANSFER or ONLINE."),
        req("List maintenance", "GET", "/api/maintenance?status=IN_PROGRESS"),
        req("Create maintenance job", "POST", "/api/maintenance", {"car_id": 3, "mechanic_id": 4, "maint_type": "SERVICE",
                                                                  "description": "Oil change", "start_date": "{{startDate}}",
                                                                  "cost": 9000, "status": "SCHEDULED"}),
        req("Complete job (sp_complete_maintenance)", "POST", "/api/maintenance/1/complete", {"end_date": "{{startDate}}", "cost": 9500}),
    ],
}

collection = {
    "info": {
        "name": "RentalCar API (Oracle 19c)",
        "description": "Car rental REST API. Run 'Login' first: it stores the bearer token in the collection variable 'token'.\n"
                       "baseUrl: http://127.0.0.1:8010 (Docker API) or http://127.0.0.1:8088 (through nginx).\n"
                       "Set startDate/endDate to today / a few days later (YYYY-MM-DD).",
        "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    "auth": {"type": "bearer", "bearer": [{"key": "token", "value": "{{token}}", "type": "string"}]},
    "variable": [
        {"key": "baseUrl", "value": "http://127.0.0.1:8010"},
        {"key": "username", "value": "admin"},
        {"key": "password", "value": "Admin@2026"},
        {"key": "token", "value": ""},
        {"key": "rentalId", "value": "1"},
        {"key": "startDate", "value": "2026-12-15"},
        {"key": "endDate", "value": "2026-12-18"},
    ],
    "item": [{"name": k, "item": v} for k, v in folders.items()],
}
OUT.write_text(json.dumps(collection, indent=2) + "\n", encoding="utf-8")
print(f"wrote {OUT} with {sum(len(v) for v in folders.values())} requests")
