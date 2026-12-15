"""Bookings / rentals (PL/SQL procedures), payments and maintenance."""
import datetime as dt
from typing import Optional

import json

import oracledb
from fastapi import APIRouter, Depends, HTTPException, Query

from . import not_found
from ..db import Db, get_db
from ..errors import oracle_error_response
from ..schemas import BookingIn, CancelIn, MaintenanceCompleteIn, MaintenanceIn, MultiBookingIn, PaymentIn, ReturnIn
from ..security import current_user, require_roles

router = APIRouter(prefix="/api", tags=["rentals, payments, maintenance"])


# ------------------------------------------------------------------- rentals
@router.get("/rentals")
def list_rentals(
    status: Optional[str] = Query(None, pattern="^(BOOKED|ACTIVE|RETURNED|CANCELLED|OVERDUE)$"),
    q: Optional[str] = Query(None, max_length=60, description="booking ref / customer / plate"),
    customer_id: Optional[int] = None,
    car_id: Optional[int] = None,
    branch_id: Optional[int] = None,
    limit: int = Query(200, ge=1, le=1000),
    db: Db = Depends(get_db),
):
    where, params = [], {"lim": limit}
    if status == "OVERDUE":
        where.append("status = 'ACTIVE' AND days_overdue > 0")
    elif status:
        where.append("status = :status")
        params["status"] = status
    if q:
        where.append("(UPPER(booking_ref) LIKE :q OR UPPER(customer_name) LIKE :q OR UPPER(plate_no) LIKE :q"
                     " OR UPPER(car_name) LIKE :q)")
        params["q"] = f"%{q.upper()}%"
    for col, val in (("customer_id", customer_id), ("car_id", car_id), ("pickup_branch_id", branch_id)):
        if val:
            where.append(f"{col} = :{col}")
            params[col] = val
    sql = ("SELECT * FROM v_rental_details" + (" WHERE " + " AND ".join(where) if where else "")
           + " ORDER BY created_at DESC, rental_id DESC FETCH FIRST :lim ROWS ONLY")
    return db.all(sql, params)


@router.get("/rentals/{rental_id}")
def get_rental(rental_id: int, db: Db = Depends(get_db)):
    row = db.one("SELECT * FROM v_rental_details WHERE rental_id = :id", {"id": rental_id})
    if not row:
        raise not_found("Rental")
    row["payments"] = db.all(
        """SELECT p.payment_id, p.receipt_no, p.amount, p.payment_date, p.method, p.payment_type, p.notes,
                  e.first_name || ' ' || e.last_name AS received_by_name
             FROM payment p LEFT JOIN employee e ON e.employee_id = p.received_by
            WHERE p.rental_id = :id ORDER BY p.payment_date, p.payment_id""",
        {"id": rental_id})
    return row


@router.post("/rentals", status_code=201)
def create_booking(body: BookingIn, db: Db = Depends(get_db), user: dict = Depends(current_user)):
    """Calls PL/SQL sp_create_booking (availability, licence and age checks inside Oracle)."""
    rental_id, ref, total = db.callproc(
        "sp_create_booking",
        [body.customer_id, body.car_id, user["employee_id"], body.start_date, body.due_date,
         body.discount_pct, body.notes],
        [int, str, float],
    )
    db.commit()
    return {"rental_id": rental_id, "booking_ref": ref, "estimated_total": total, "rental": get_rental(rental_id, db)}


@router.post("/rentals/multi", status_code=201)
def create_multi_booking(body: MultiBookingIn, db: Db = Depends(get_db), user: dict = Depends(current_user)):
    """One customer, several cars, same dates: calls sp_create_booking once per car inside ONE transaction.
    If any car fails (e.g. not available) nothing is saved (rollback) and the error names that car."""
    created = []
    for car_id in body.car_ids:
        try:
            rental_id, ref, total = db.callproc(
                "sp_create_booking",
                [body.customer_id, car_id, user["employee_id"], body.start_date, body.due_date,
                 body.discount_pct, body.notes],
                [int, str, float],
            )
        except oracledb.Error as exc:
            db.conn.rollback()
            resp = oracle_error_response(exc)
            detail = json.loads(resp.body)["detail"]
            plate = db.scalar("SELECT plate_no FROM car WHERE car_id = :id", {"id": car_id}) or f"car #{car_id}"
            raise HTTPException(resp.status_code, f"{plate}: {detail} No booking was saved.")
        created.append({"rental_id": rental_id, "booking_ref": ref, "estimated_total": total})
    db.commit()
    rentals = [get_rental(c["rental_id"], db) for c in created]
    return {"bookings": created, "rentals": rentals,
            "grand_total": round(sum(c["estimated_total"] for c in created), 2)}


@router.get("/rentals/{rental_id}/invoice")
def get_invoice(rental_id: int, db: Db = Depends(get_db)):
    """Printable invoice: header, charges and balance from the Oracle view V_INVOICE, plus all payments."""
    inv = db.one("SELECT * FROM v_invoice WHERE rental_id = :id", {"id": rental_id})
    if not inv:
        raise not_found("Rental")
    inv["payments"] = db.all(
        """SELECT p.payment_id, p.receipt_no, p.amount, p.payment_date, p.method, p.payment_type, p.notes,
                  e.first_name || ' ' || e.last_name AS received_by_name
             FROM payment p LEFT JOIN employee e ON e.employee_id = p.received_by
            WHERE p.rental_id = :id ORDER BY p.payment_date, p.payment_id""",
        {"id": rental_id})
    return inv


@router.post("/rentals/{rental_id}/pickup")
def pickup(rental_id: int, db: Db = Depends(get_db), user: dict = Depends(current_user)):
    db.callproc("sp_start_rental", [rental_id, user["employee_id"]], [])
    db.commit()
    return get_rental(rental_id, db)


@router.get("/rentals/{rental_id}/return-quote")
def return_quote(
    rental_id: int,
    return_date: Optional[dt.date] = None,
    damage_fee: float = Query(0, ge=0),
    db: Db = Depends(get_db),
):
    """Preview of the final bill using the same PL/SQL functions sp_return_car uses (no changes saved)."""
    rd = return_date or dt.date.today()
    row = db.one(
        """SELECT r.rental_id, r.booking_ref, r.status, r.start_date, r.due_date, r.daily_rate, r.discount_pct,
                  r.start_mileage, r.pickup_branch_id,
                  fn_calc_base_amount(r.daily_rate, r.start_date, LEAST(TRUNC(:rd), r.due_date), r.discount_pct) AS base_amount,
                  fn_calc_late_fee(r.rental_id, :rd) AS late_fee,
                  GREATEST(0, TRUNC(:rd) - r.due_date) AS late_days,
                  fn_rental_paid(r.rental_id) AS amount_paid
             FROM rental r WHERE r.rental_id = :id""",
        {"id": rental_id, "rd": rd},
    )
    if not row:
        raise not_found("Rental")
    row["return_date"] = rd.isoformat()
    row["damage_fee"] = damage_fee
    row["total_amount"] = round(row["base_amount"] + row["late_fee"] + damage_fee, 2)
    row["balance_due"] = round(row["total_amount"] - row["amount_paid"], 2)
    return row


@router.post("/rentals/{rental_id}/return")
def return_car(rental_id: int, body: ReturnIn, db: Db = Depends(get_db)):
    """Calls PL/SQL sp_return_car (late fee + final bill computed in Oracle)."""
    base, late, total, balance = db.callproc(
        "sp_return_car",
        [rental_id, body.return_date or dt.date.today(), body.end_mileage, body.return_branch_id,
         body.damage_fee, body.notes],
        [float, float, float, float],
    )
    db.commit()
    return {"base_amount": base, "late_fee": late, "total_amount": total, "balance_due": balance,
            "rental": get_rental(rental_id, db)}


@router.post("/rentals/{rental_id}/cancel")
def cancel_booking(rental_id: int, body: CancelIn, db: Db = Depends(get_db)):
    db.callproc("sp_cancel_booking", [rental_id, body.reason], [])
    db.commit()
    return get_rental(rental_id, db)


@router.delete("/rentals/{rental_id}", status_code=204, dependencies=[Depends(require_roles("ADMIN", "MANAGER"))])
def delete_rental(rental_id: int, db: Db = Depends(get_db)):
    # trg_rental_bd blocks ACTIVE/RETURNED rentals, FK_PAYMENT_RENTAL blocks rentals with payments
    if not db.execute("DELETE FROM rental WHERE rental_id = :id", {"id": rental_id}):
        raise not_found("Rental")
    db.commit()


# ------------------------------------------------------------------ payments
@router.get("/payments")
def list_payments(
    rental_id: Optional[int] = None,
    method: Optional[str] = Query(None, pattern="^(CASH|DEBIT_CARD|CREDIT_CARD|BANK_TRANSFER|ONLINE)$"),
    payment_type: Optional[str] = Query(None, pattern="^(DEPOSIT|RENTAL|LATE_FEE|DAMAGE|REFUND)$"),
    date_from: Optional[dt.date] = None,
    date_to: Optional[dt.date] = None,
    q: Optional[str] = Query(None, max_length=60),
    limit: int = Query(300, ge=1, le=2000),
    db: Db = Depends(get_db),
):
    where, params = [], {"lim": limit}
    if rental_id:
        where.append("p.rental_id = :rid"); params["rid"] = rental_id
    if method:
        where.append("p.method = :m"); params["m"] = method
    if payment_type:
        where.append("p.payment_type = :t"); params["t"] = payment_type
    if date_from:
        where.append("p.payment_date >= :df"); params["df"] = date_from
    if date_to:
        where.append("p.payment_date < :dt + 1"); params["dt"] = date_to
    if q:
        where.append("(UPPER(p.receipt_no) LIKE :q OR UPPER(r.booking_ref) LIKE :q"
                     " OR UPPER(cu.first_name || ' ' || cu.last_name) LIKE :q)")
        params["q"] = f"%{q.upper()}%"
    sql = """SELECT p.payment_id, p.receipt_no, p.rental_id, r.booking_ref, p.amount, p.payment_date, p.method,
                    p.payment_type, p.notes, cu.first_name || ' ' || cu.last_name AS customer_name,
                    e.first_name || ' ' || e.last_name AS received_by_name, b.name AS branch_name
               FROM payment p
               JOIN rental r    ON r.rental_id    = p.rental_id
               JOIN customer cu ON cu.customer_id = r.customer_id
               JOIN branch b    ON b.branch_id    = r.pickup_branch_id
               LEFT JOIN employee e ON e.employee_id = p.received_by""" \
          + (" WHERE " + " AND ".join(where) if where else "") \
          + " ORDER BY p.payment_date DESC, p.payment_id DESC FETCH FIRST :lim ROWS ONLY"
    return db.all(sql, params)


@router.post("/payments", status_code=201)
def record_payment(body: PaymentIn, db: Db = Depends(get_db), user: dict = Depends(current_user)):
    """Calls PL/SQL sp_record_payment (cannot overpay / over-refund)."""
    payment_id, receipt = db.callproc(
        "sp_record_payment",
        [body.rental_id, body.amount, body.method, body.payment_type, user["employee_id"], body.notes],
        [int, str],
    )
    db.commit()
    balance = db.scalar("SELECT fn_rental_balance(:id) FROM dual", {"id": body.rental_id})
    return {"payment_id": payment_id, "receipt_no": receipt, "balance_due": balance, "rental_id": body.rental_id}


# --------------------------------------------------------------- maintenance
MAINT_SQL = """
SELECT m.maintenance_id, m.car_id, c.plate_no, c.make || ' ' || c.model AS car_name, b.name AS branch_name,
       m.mechanic_id, e.first_name || ' ' || e.last_name AS mechanic_name, m.maint_type, m.description,
       m.start_date, m.end_date, m.odometer, m.cost, m.status, c.status AS car_status, m.created_at
  FROM maintenance m
  JOIN car c    ON c.car_id    = m.car_id
  JOIN branch b ON b.branch_id = c.branch_id
  LEFT JOIN employee e ON e.employee_id = m.mechanic_id
"""


@router.get("/maintenance")
def list_maintenance(
    status: Optional[str] = Query(None, pattern="^(SCHEDULED|IN_PROGRESS|COMPLETED)$"),
    car_id: Optional[int] = None,
    db: Db = Depends(get_db),
):
    where, params = [], {}
    if status:
        where.append("m.status = :s"); params["s"] = status
    if car_id:
        where.append("m.car_id = :c"); params["c"] = car_id
    return db.all(MAINT_SQL + (" WHERE " + " AND ".join(where) if where else "")
                  + " ORDER BY DECODE(m.status, 'IN_PROGRESS', 1, 'SCHEDULED', 2, 3), m.start_date DESC", params)


@router.get("/maintenance/{maintenance_id}")
def get_maintenance(maintenance_id: int, db: Db = Depends(get_db)):
    row = db.one(MAINT_SQL + " WHERE m.maintenance_id = :id", {"id": maintenance_id})
    if not row:
        raise not_found("Maintenance job")
    return row


@router.post("/maintenance", status_code=201)
def create_maintenance(body: MaintenanceIn, db: Db = Depends(get_db)):
    if body.end_date and body.end_date < body.start_date:
        raise HTTPException(400, "The end date cannot be before the start date.")
    if body.status == "IN_PROGRESS" and body.start_date > dt.date.today():
        raise HTTPException(400, "A job that starts in the future must be SCHEDULED.")
    # trg_maintenance_car_status sets the car to MAINTENANCE for IN_PROGRESS jobs
    new_id = db.insert_returning_id(
        """INSERT INTO maintenance (car_id, mechanic_id, maint_type, description, start_date, end_date,
                                    odometer, cost, status)
           VALUES (:car_id, :mechanic_id, :maint_type, :description, :start_date, :end_date,
                   NVL(:odometer, (SELECT mileage FROM car WHERE car_id = :car_id)), :cost, :status)
           RETURNING maintenance_id INTO :new_id""",
        body.model_dump(),
    )
    db.commit()
    return get_maintenance(new_id, db)


@router.put("/maintenance/{maintenance_id}")
def update_maintenance(maintenance_id: int, body: MaintenanceIn, db: Db = Depends(get_db)):
    current = db.one("SELECT status, car_id FROM maintenance WHERE maintenance_id = :id FOR UPDATE",
                     {"id": maintenance_id})
    if not current:
        raise not_found("Maintenance job")
    if current["status"] == "COMPLETED":
        raise HTTPException(409, "Completed jobs cannot be edited.")
    if current["status"] == "IN_PROGRESS" and body.status == "SCHEDULED":
        raise HTTPException(409, "A job in progress cannot go back to SCHEDULED; complete it instead.")
    if body.car_id != current["car_id"]:
        raise HTTPException(400, "The car of an existing job cannot be changed.")
    db.execute(
        """UPDATE maintenance SET mechanic_id = :mechanic_id, maint_type = :maint_type, description = :description,
                  start_date = :start_date, end_date = :end_date, odometer = NVL(:odometer, odometer),
                  cost = :cost, status = :status
            WHERE maintenance_id = :id""",
        {**body.model_dump(exclude={"car_id"}), "id": maintenance_id},
    )
    db.commit()
    return get_maintenance(maintenance_id, db)


@router.post("/maintenance/{maintenance_id}/complete")
def complete_maintenance(maintenance_id: int, body: MaintenanceCompleteIn, db: Db = Depends(get_db)):
    """Calls PL/SQL sp_complete_maintenance; the trigger releases the car."""
    db.callproc("sp_complete_maintenance", [maintenance_id, body.end_date, body.cost], [])
    db.commit()
    return get_maintenance(maintenance_id, db)


@router.delete("/maintenance/{maintenance_id}", status_code=204)
def delete_maintenance(maintenance_id: int, db: Db = Depends(get_db)):
    status = db.scalar("SELECT status FROM maintenance WHERE maintenance_id = :id", {"id": maintenance_id})
    if status is None:
        raise not_found("Maintenance job")
    if status != "SCHEDULED":
        raise HTTPException(409, "Only SCHEDULED jobs can be deleted.")
    db.execute("DELETE FROM maintenance WHERE maintenance_id = :id", {"id": maintenance_id})
    db.commit()
