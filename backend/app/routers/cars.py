import datetime as dt
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from . import not_found
from ..db import Db, get_db
from ..schemas import CarIn
from ..security import require_roles

router = APIRouter(prefix="/api/cars", tags=["cars"])

CAR_SQL = """
SELECT c.car_id, c.plate_no, c.vin, c.make, c.model, c.model_year, c.color, c.mileage,
       c.fuel_type, c.transmission, c.status, c.daily_rate AS rate_override,
       NVL(c.daily_rate, cc.daily_rate) AS daily_rate,
       c.category_id, cc.name AS category_name, cc.seats,
       c.branch_id, b.name AS branch_name, b.city,
       c.created_at, c.updated_at
  FROM car c
  JOIN car_category cc ON cc.category_id = c.category_id
  JOIN branch b        ON b.branch_id    = c.branch_id
"""

SORTS = {
    "plate": "c.plate_no", "make": "c.make, c.model", "year": "c.model_year DESC",
    "rate": "NVL(c.daily_rate, cc.daily_rate)", "mileage": "c.mileage", "status": "c.status, c.plate_no",
}


@router.get("")
def list_cars(
    q: Optional[str] = Query(None, max_length=50, description="search plate / make / model / color"),
    status: Optional[str] = Query(None, pattern="^(AVAILABLE|RENTED|MAINTENANCE|RETIRED)$"),
    branch_id: Optional[int] = None,
    category_id: Optional[int] = None,
    fuel_type: Optional[str] = Query(None, pattern="^(PETROL|DIESEL|HYBRID|ELECTRIC)$"),
    sort: str = Query("make", pattern="^(plate|make|year|rate|mileage|status)$"),
    db: Db = Depends(get_db),
):
    where, params = [], {}
    if q:
        where.append("(UPPER(c.plate_no) LIKE :q OR UPPER(c.make) LIKE :q OR UPPER(c.model) LIKE :q"
                     " OR UPPER(c.color) LIKE :q OR UPPER(c.make || ' ' || c.model) LIKE :q)")
        params["q"] = f"%{q.upper()}%"
    for col, val in (("c.status", status), ("c.branch_id", branch_id),
                     ("c.category_id", category_id), ("c.fuel_type", fuel_type)):
        if val is not None:
            key = col.split(".")[1]
            where.append(f"{col} = :{key}")
            params[key] = val
    sql = CAR_SQL + (" WHERE " + " AND ".join(where) if where else "") + f" ORDER BY {SORTS[sort]}"
    return db.all(sql, params)


@router.get("/available")
def available_cars(
    start_date: dt.date,
    end_date: dt.date,
    branch_id: Optional[int] = None,
    category_id: Optional[int] = None,
    discount_pct: float = Query(0, ge=0, le=50),
    db: Db = Depends(get_db),
):
    """Cars free for the whole period (uses PL/SQL fn_is_car_available + fn_calc_base_amount)."""
    if end_date <= start_date:
        raise HTTPException(400, "The return date must be after the start date.")
    sql = CAR_SQL.replace(
        "c.created_at, c.updated_at",
        "fn_rental_days(:s, :e) AS days, fn_calc_base_amount(NVL(c.daily_rate, cc.daily_rate), :s, :e, :d) AS estimated_total, "
        "cc.deposit_amount",
    ) + """ WHERE c.status <> 'RETIRED' AND fn_is_car_available(c.car_id, :s, :e) = 1
            AND (:b IS NULL OR c.branch_id = :b) AND (:c IS NULL OR c.category_id = :c)
          ORDER BY NVL(c.daily_rate, cc.daily_rate), c.make"""
    return db.all(sql, {"s": start_date, "e": end_date, "d": discount_pct, "b": branch_id, "c": category_id})


@router.get("/{car_id}")
def get_car(car_id: int, db: Db = Depends(get_db)):
    car = db.one(CAR_SQL + " WHERE c.car_id = :id", {"id": car_id})
    if not car:
        raise not_found("Car")
    car["rentals"] = db.all(
        """SELECT rental_id, booking_ref, status, start_date, due_date, actual_return_date, customer_name, total_amount
             FROM v_rental_details WHERE car_id = :id ORDER BY start_date DESC FETCH FIRST 10 ROWS ONLY""",
        {"id": car_id})
    car["maintenance"] = db.all(
        """SELECT maintenance_id, maint_type, description, start_date, end_date, cost, status
             FROM maintenance WHERE car_id = :id ORDER BY start_date DESC FETCH FIRST 10 ROWS ONLY""",
        {"id": car_id})
    car["stats"] = db.one("SELECT rental_count, days_rented, revenue, maintenance_cost, net_contribution "
                          "FROM v_car_utilization WHERE car_id = :id", {"id": car_id})
    return car


def _params(body: CarIn) -> dict:
    p = body.model_dump()
    p["plate_no"] = p["plate_no"].upper()
    p["vin"] = p["vin"].upper()
    return p


@router.post("", status_code=201, dependencies=[Depends(require_roles("ADMIN", "MANAGER", "AGENT"))])
def create_car(body: CarIn, db: Db = Depends(get_db)):
    new_id = db.insert_returning_id(
        """INSERT INTO car (category_id, branch_id, plate_no, vin, make, model, model_year, color, mileage,
                            fuel_type, transmission, daily_rate, status)
           VALUES (:category_id, :branch_id, :plate_no, :vin, :make, :model, :model_year, :color, :mileage,
                   :fuel_type, :transmission, :daily_rate, :status)
           RETURNING car_id INTO :new_id""",
        _params(body),
    )
    db.commit()
    return get_car(new_id, db)


@router.put("/{car_id}", dependencies=[Depends(require_roles("ADMIN", "MANAGER", "AGENT"))])
def update_car(car_id: int, body: CarIn, db: Db = Depends(get_db)):
    current = db.one("SELECT status, mileage FROM car WHERE car_id = :id FOR UPDATE", {"id": car_id})
    if not current:
        raise not_found("Car")
    if current["status"] in ("RENTED", "MAINTENANCE") and body.status != "AVAILABLE":
        raise HTTPException(409, f"The car is {current['status']}; it can be retired only after it is back.")
    if body.mileage < current["mileage"]:
        raise HTTPException(400, f"Mileage cannot go backwards (current {current['mileage']} km).")
    p = _params(body)
    # keep trigger-managed status (RENTED / MAINTENANCE) unless the user retires/reactivates the car
    p["status"] = current["status"] if current["status"] in ("RENTED", "MAINTENANCE") else body.status
    db.execute(
        """UPDATE car SET category_id = :category_id, branch_id = :branch_id, plate_no = :plate_no, vin = :vin,
                  make = :make, model = :model, model_year = :model_year, color = :color, mileage = :mileage,
                  fuel_type = :fuel_type, transmission = :transmission, daily_rate = :daily_rate, status = :status
            WHERE car_id = :id""",
        {**p, "id": car_id},
    )
    db.commit()
    return get_car(car_id, db)


@router.delete("/{car_id}", status_code=204, dependencies=[Depends(require_roles("ADMIN", "MANAGER"))])
def delete_car(car_id: int, db: Db = Depends(get_db)):
    if not db.execute("DELETE FROM car WHERE car_id = :id", {"id": car_id}):
        raise not_found("Car")
    db.commit()
