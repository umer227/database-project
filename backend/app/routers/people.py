"""Customers and employees."""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from . import not_found
from ..db import Db, get_db
from ..schemas import CustomerIn, EmployeeIn
from ..security import hash_password, require_roles

router = APIRouter(prefix="/api", tags=["customers & employees"])

# ----------------------------------------------------------------- customers
CUSTOMER_SQL = """
SELECT c.customer_id, c.first_name, c.last_name, c.first_name || ' ' || c.last_name AS full_name,
       c.email, c.phone, c.cnic, c.license_no, c.license_expiry, c.date_of_birth, c.address, c.city,
       s.rental_count, s.total_spent, s.outstanding_balance, s.last_rental_date,
       CASE WHEN c.license_expiry < TRUNC(SYSDATE) + 30 THEN 'Y' ELSE 'N' END AS license_expiring,
       c.created_at
  FROM customer c JOIN v_customer_summary s ON s.customer_id = c.customer_id
"""


@router.get("/customers")
def list_customers(
    q: Optional[str] = Query(None, max_length=60, description="name / email / phone / CNIC / licence"),
    city: Optional[str] = Query(None, max_length=60),
    db: Db = Depends(get_db),
):
    where, params = [], {}
    if q:
        where.append("(UPPER(c.first_name || ' ' || c.last_name) LIKE :q OR UPPER(c.email) LIKE :q"
                     " OR c.phone LIKE :q OR c.cnic LIKE :q OR UPPER(c.license_no) LIKE :q)")
        params["q"] = f"%{q.upper()}%"
    if city:
        where.append("c.city = :city")
        params["city"] = city
    sql = CUSTOMER_SQL + (" WHERE " + " AND ".join(where) if where else "") + " ORDER BY c.last_name, c.first_name"
    return db.all(sql, params)


@router.get("/customers/{customer_id}")
def get_customer(customer_id: int, db: Db = Depends(get_db)):
    row = db.one(CUSTOMER_SQL + " WHERE c.customer_id = :id", {"id": customer_id})
    if not row:
        raise not_found("Customer")
    row["rentals"] = db.all(
        """SELECT rental_id, booking_ref, status, car_name, plate_no, start_date, due_date, actual_return_date,
                  total_amount, amount_paid, balance_due
             FROM v_rental_details WHERE customer_id = :id ORDER BY start_date DESC""",
        {"id": customer_id})
    return row


@router.post("/customers", status_code=201)
def create_customer(body: CustomerIn, db: Db = Depends(get_db)):
    new_id = db.insert_returning_id(
        """INSERT INTO customer (first_name, last_name, email, phone, cnic, license_no, license_expiry,
                                 date_of_birth, address, city)
           VALUES (:first_name, :last_name, :email, :phone, :cnic, :license_no, :license_expiry,
                   :date_of_birth, :address, :city)
           RETURNING customer_id INTO :new_id""",
        body.model_dump(),
    )
    db.commit()
    return get_customer(new_id, db)


@router.put("/customers/{customer_id}")
def update_customer(customer_id: int, body: CustomerIn, db: Db = Depends(get_db)):
    n = db.execute(
        """UPDATE customer SET first_name = :first_name, last_name = :last_name, email = :email, phone = :phone,
                  cnic = :cnic, license_no = :license_no, license_expiry = :license_expiry,
                  date_of_birth = :date_of_birth, address = :address, city = :city
            WHERE customer_id = :id""",
        {**body.model_dump(), "id": customer_id},
    )
    if not n:
        raise not_found("Customer")
    db.commit()
    return get_customer(customer_id, db)


@router.delete("/customers/{customer_id}", status_code=204,
               dependencies=[Depends(require_roles("ADMIN", "MANAGER"))])
def delete_customer(customer_id: int, db: Db = Depends(get_db)):
    if not db.execute("DELETE FROM customer WHERE customer_id = :id", {"id": customer_id}):
        raise not_found("Customer")
    db.commit()


# ----------------------------------------------------------------- employees
EMPLOYEE_SQL = """
SELECT e.employee_id, e.branch_id, b.name AS branch_name, e.first_name, e.last_name,
       e.first_name || ' ' || e.last_name AS full_name, e.email, e.phone, e.job_role, e.hire_date,
       e.salary, e.username, e.is_active,
       (SELECT COUNT(*) FROM rental r WHERE r.booked_by = e.employee_id) AS bookings_taken
  FROM employee e JOIN branch b ON b.branch_id = e.branch_id
"""


@router.get("/employees")
def list_employees(branch_id: Optional[int] = None, role: Optional[str] = None, db: Db = Depends(get_db)):
    where, params = [], {}
    if branch_id:
        where.append("e.branch_id = :b")
        params["b"] = branch_id
    if role:
        where.append("e.job_role = :r")
        params["r"] = role
    return db.all(EMPLOYEE_SQL + (" WHERE " + " AND ".join(where) if where else "")
                  + " ORDER BY b.name, e.job_role, e.last_name", params)


@router.get("/employees/{employee_id}")
def get_employee(employee_id: int, db: Db = Depends(get_db)):
    row = db.one(EMPLOYEE_SQL + " WHERE e.employee_id = :id", {"id": employee_id})
    if not row:
        raise not_found("Employee")
    return row


def _emp_params(body: EmployeeIn) -> dict:
    p = body.model_dump(exclude={"password"})
    if body.username and not body.password:
        p["password_hash"] = None  # filled from the existing row on update
    else:
        p["password_hash"] = hash_password(body.password) if body.password else None
    return p


@router.post("/employees", status_code=201, dependencies=[Depends(require_roles("ADMIN", "MANAGER"))])
def create_employee(body: EmployeeIn, db: Db = Depends(get_db)):
    if body.username and not body.password:
        raise HTTPException(400, "A password (min. 8 characters) is required when a username is given.")
    if body.password and not body.username:
        raise HTTPException(400, "A username is required when a password is given.")
    new_id = db.insert_returning_id(
        """INSERT INTO employee (branch_id, first_name, last_name, email, phone, job_role, hire_date, salary,
                                 username, password_hash, is_active)
           VALUES (:branch_id, :first_name, :last_name, :email, :phone, :job_role, NVL(:hire_date, TRUNC(SYSDATE)),
                   :salary, :username, :password_hash, :is_active)
           RETURNING employee_id INTO :new_id""",
        _emp_params(body),
    )
    db.commit()
    return get_employee(new_id, db)


@router.put("/employees/{employee_id}", dependencies=[Depends(require_roles("ADMIN", "MANAGER"))])
def update_employee(employee_id: int, body: EmployeeIn, db: Db = Depends(get_db)):
    current = db.one("SELECT username, password_hash FROM employee WHERE employee_id = :id", {"id": employee_id})
    if not current:
        raise not_found("Employee")
    p = _emp_params(body)
    if body.username and not body.password:
        if not current["password_hash"]:
            raise HTTPException(400, "Set a password (min. 8 characters) to give this employee a login.")
        p["password_hash"] = current["password_hash"]
    if not body.username:
        p["password_hash"] = None
    db.execute(
        """UPDATE employee SET branch_id = :branch_id, first_name = :first_name, last_name = :last_name,
                  email = :email, phone = :phone, job_role = :job_role, hire_date = NVL(:hire_date, hire_date),
                  salary = :salary, username = :username, password_hash = :password_hash, is_active = :is_active
            WHERE employee_id = :id""",
        {**p, "id": employee_id},
    )
    db.commit()
    return get_employee(employee_id, db)


@router.delete("/employees/{employee_id}", status_code=204, dependencies=[Depends(require_roles("ADMIN"))])
def delete_employee(employee_id: int, db: Db = Depends(get_db)):
    if not db.execute("DELETE FROM employee WHERE employee_id = :id", {"id": employee_id}):
        raise not_found("Employee")
    db.commit()
