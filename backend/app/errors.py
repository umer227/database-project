"""Translate Oracle errors into friendly JSON error responses."""
from __future__ import annotations

import logging
import re

import oracledb
from fastapi import Request
from fastapi.responses import JSONResponse

log = logging.getLogger("rentalcar.errors")

# Friendly messages for named constraints (see db/02_tables.sql)
CONSTRAINT_MESSAGES = {
    "UQ_BRANCH_CODE": "A branch with this code already exists.",
    "UQ_BRANCH_NAME": "A branch with this name already exists.",
    "CK_BRANCH_EMAIL": "The branch email address is not valid.",
    "UQ_CATEGORY_NAME": "A category with this name already exists.",
    "CK_CATEGORY_RATE": "The daily rate must be greater than zero.",
    "CK_CATEGORY_SEATS": "Seats must be between 2 and 20.",
    "UQ_CAR_PLATE": "A car with this plate number already exists.",
    "UQ_CAR_VIN": "A car with this VIN (chassis number) already exists.",
    "CK_CAR_YEAR": "Model year must be between 1990 and 2100.",
    "CK_CAR_MILEAGE": "Mileage cannot be negative.",
    "CK_CAR_FUEL": "Fuel type must be PETROL, DIESEL, HYBRID or ELECTRIC.",
    "CK_CAR_TRANSMISSION": "Transmission must be MANUAL or AUTOMATIC.",
    "CK_CAR_RATE": "The daily rate override must be greater than zero.",
    "CK_CAR_STATUS": "Invalid car status.",
    "CK_CAR_VIN_LEN": "The VIN must be exactly 17 characters.",
    "UQ_CUSTOMER_EMAIL": "A customer with this email already exists.",
    "UQ_CUSTOMER_CNIC": "A customer with this CNIC already exists.",
    "UQ_CUSTOMER_LICENSE": "A customer with this driving licence number already exists.",
    "CK_CUSTOMER_EMAIL": "The email address is not valid.",
    "CK_CUSTOMER_CNIC": "CNIC must look like 35202-1234567-1.",
    "CK_CUSTOMER_PHONE": "The phone number is not valid.",
    "CK_CUSTOMER_LICENSE": "Licence expiry must be after the date of birth.",
    "UQ_EMPLOYEE_EMAIL": "An employee with this email already exists.",
    "UQ_EMPLOYEE_USERNAME": "This username is already taken.",
    "CK_EMPLOYEE_ROLE": "Role must be ADMIN, MANAGER, AGENT or MECHANIC.",
    "CK_EMPLOYEE_SALARY": "Salary must be greater than zero.",
    "CK_EMPLOYEE_LOGIN": "Staff with a username must also have a password.",
    "UQ_RENTAL_REF": "Duplicate booking reference.",
    "CK_RENTAL_DATES": "The due date must be after the start date.",
    "CK_RENTAL_DISCOUNT": "Discount must be between 0 and 50 percent.",
    "UX_RENTAL_ONE_ACTIVE_PER_CAR": "This car already has an active rental.",
    "UQ_PAYMENT_RECEIPT": "Duplicate receipt number.",
    "CK_PAYMENT_AMOUNT": "The payment amount must be greater than zero.",
    "CK_PAYMENT_METHOD": "Invalid payment method.",
    "CK_PAYMENT_TYPE": "Invalid payment type.",
    "CK_MAINTENANCE_TYPE": "Invalid maintenance type.",
    "CK_MAINTENANCE_STATUS": "Invalid maintenance status.",
    "CK_MAINTENANCE_COST": "Maintenance cost cannot be negative.",
    "CK_MAINTENANCE_DATES": "The end date cannot be before the start date.",
    "CK_MAINTENANCE_DONE": "A completed job needs an end date.",
    "UX_MAINTENANCE_ONE_OPEN_PER_CAR": "This car already has a maintenance job in progress.",
}

# Foreign keys: (message when the parent is missing, message when children block a delete)
FK_MESSAGES = {
    "FK_CAR_CATEGORY": ("The selected car category does not exist.", "the category is still used by cars"),
    "FK_CAR_BRANCH": ("The selected branch does not exist.", "the branch still has cars"),
    "FK_EMPLOYEE_BRANCH": ("The selected branch does not exist.", "the branch still has employees"),
    "FK_RENTAL_CUSTOMER": ("The customer does not exist.", "the customer has rental history"),
    "FK_RENTAL_CAR": ("The car does not exist.", "the car has rental history"),
    "FK_RENTAL_PICKUP_BRANCH": ("The pickup branch does not exist.", "the branch is used by rentals"),
    "FK_RENTAL_RETURN_BRANCH": ("The return branch does not exist.", "the branch is used by rentals"),
    "FK_RENTAL_EMPLOYEE": ("The employee does not exist.", "the employee has taken bookings"),
    "FK_PAYMENT_RENTAL": ("The rental does not exist.", "the rental has payments"),
    "FK_PAYMENT_EMPLOYEE": ("The employee does not exist.", "the employee has received payments"),
    "FK_MAINTENANCE_CAR": ("The car does not exist.", "the car has maintenance history"),
    "FK_MAINTENANCE_EMPLOYEE": ("The mechanic does not exist.", "the employee has maintenance jobs"),
}

_CONSTRAINT_RE = re.compile(r"\(([A-Z0-9_$#]+)\.([A-Z0-9_$#]+)\)")
_NULL_RE = re.compile(r'cannot insert NULL into \("[^"]+"\."([^"]+)"\."([^"]+)"\)')
_UNAVAILABLE = {"DPY-6005", "DPY-4011", "DPY-6000", "DPY-4005", "ORA-12541", "ORA-12514", "ORA-01017",
                "ORA-12170", "ORA-03113", "ORA-03114", "ORA-01033", "ORA-01109", "DPY-6001", "DPY-3001"}


def _constraint(message: str) -> str | None:
    m = _CONSTRAINT_RE.search(message)
    return m.group(2) if m else None


def oracle_error_response(exc: oracledb.Error) -> JSONResponse:
    err = exc.args[0] if exc.args else None
    full = getattr(err, "message", str(exc)) or str(exc)
    code = getattr(err, "full_code", "") or ""
    first_line = full.splitlines()[0]

    # business rules raised by our PL/SQL (ORA-20000 .. ORA-20999)
    m = re.match(r"ORA-(20\d{3}): (.*)", first_line)
    if m:
        status = 409 if m.group(1) in {"20001", "20017", "20022", "20053"} else 400
        return JSONResponse(status_code=status, content={"detail": m.group(2).strip(), "code": f"ORA-{m.group(1)}"})

    if code == "ORA-00001":
        name = _constraint(full)
        return JSONResponse(status_code=409, content={
            "detail": CONSTRAINT_MESSAGES.get(name, f"Duplicate value (constraint {name})."), "code": code})
    if code == "ORA-02290":
        name = _constraint(full)
        return JSONResponse(status_code=400, content={
            "detail": CONSTRAINT_MESSAGES.get(name, f"A value is not allowed (check {name})."), "code": code})
    if code == "ORA-02291":
        name = _constraint(full)
        msg = FK_MESSAGES.get(name, ("A referenced record does not exist.", ""))[0]
        return JSONResponse(status_code=400, content={"detail": msg, "code": code})
    if code == "ORA-02292":
        name = _constraint(full)
        why = FK_MESSAGES.get(name, ("", "it is referenced by other records"))[1]
        return JSONResponse(status_code=409, content={"detail": f"This record cannot be deleted because {why}.", "code": code})
    if code == "ORA-01400":
        m2 = _NULL_RE.search(full)
        col = m2.group(2).lower() if m2 else "a required field"
        return JSONResponse(status_code=400, content={"detail": f"The field '{col}' is required.", "code": code})
    if code == "ORA-12899":
        return JSONResponse(status_code=400, content={"detail": "A value is too long for its field.", "code": code})
    if code in {"ORA-01841", "ORA-01843", "ORA-01847", "ORA-01839", "ORA-01861"}:
        return JSONResponse(status_code=400, content={"detail": "Invalid date.", "code": code})
    if code == "ORA-00054" or code == "ORA-30006":
        return JSONResponse(status_code=409, content={"detail": "The record is being changed by someone else, try again.", "code": code})
    if code in _UNAVAILABLE or code.startswith("DPY-6") or code.startswith("DPY-4"):
        log.error("database unavailable: %s", first_line)
        return JSONResponse(status_code=503, content={"detail": "The database is not reachable right now.", "code": code})

    log.exception("unexpected Oracle error", exc_info=exc)
    return JSONResponse(status_code=500, content={"detail": f"Database error: {first_line}", "code": code})


async def oracle_exception_handler(request: Request, exc: oracledb.Error) -> JSONResponse:
    return oracle_error_response(exc)
