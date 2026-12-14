"""Dashboard and report queries (built on the reporting views)."""
from fastapi import APIRouter, Depends, Query

from ..db import Db, get_db

router = APIRouter(prefix="/api", tags=["dashboard & reports"])


@router.get("/dashboard")
def dashboard(db: Db = Depends(get_db)):
    stats = db.one("""
        SELECT (SELECT COUNT(*) FROM car WHERE status <> 'RETIRED')                    AS fleet_size,
               (SELECT COUNT(*) FROM car WHERE status = 'AVAILABLE')                   AS cars_available,
               (SELECT COUNT(*) FROM car WHERE status = 'RENTED')                      AS cars_rented,
               (SELECT COUNT(*) FROM car WHERE status = 'MAINTENANCE')                 AS cars_maintenance,
               (SELECT COUNT(*) FROM rental WHERE status = 'ACTIVE')                   AS active_rentals,
               (SELECT COUNT(*) FROM v_overdue_rentals)                                AS overdue_rentals,
               (SELECT COUNT(*) FROM rental WHERE status = 'BOOKED')                   AS upcoming_bookings,
               (SELECT COUNT(*) FROM rental WHERE status = 'BOOKED'
                   AND start_date <= TRUNC(SYSDATE) + 7)                              AS pickups_next_7_days,
               (SELECT COUNT(*) FROM customer)                                         AS customers,
               (SELECT COUNT(*) FROM employee WHERE is_active = 'Y')                   AS employees,
               (SELECT NVL(SUM(net_amount), 0) FROM v_monthly_revenue
                 WHERE month_start = TRUNC(SYSDATE, 'MM'))                             AS revenue_this_month,
               (SELECT NVL(SUM(net_amount), 0) FROM v_monthly_revenue
                 WHERE month_start = ADD_MONTHS(TRUNC(SYSDATE, 'MM'), -1))             AS revenue_last_month,
               (SELECT NVL(SUM(net_amount), 0) FROM v_monthly_revenue
                 WHERE month_start >= TRUNC(SYSDATE, 'YYYY'))                          AS revenue_ytd,
               (SELECT NVL(SUM(balance_due), 0) FROM v_rental_details
                 WHERE status = 'RETURNED' AND balance_due > 0)                        AS outstanding_balance
          FROM dual""")
    stats["utilization_pct"] = round(100 * stats["cars_rented"] / stats["fleet_size"], 1) if stats["fleet_size"] else 0
    return {
        "stats": stats,
        "monthly_revenue": db.all("""
            SELECT month_label, net_amount, payment_count FROM v_monthly_revenue
             WHERE month_start >= ADD_MONTHS(TRUNC(SYSDATE, 'MM'), -11) ORDER BY month_start"""),
        "fleet_by_category": db.all("""
            SELECT cc.name AS category, COUNT(c.car_id) AS cars,
                   SUM(CASE WHEN c.status = 'RENTED' THEN 1 ELSE 0 END) AS rented,
                   SUM(CASE WHEN c.status = 'AVAILABLE' THEN 1 ELSE 0 END) AS available
              FROM car_category cc LEFT JOIN car c ON c.category_id = cc.category_id AND c.status <> 'RETIRED'
             GROUP BY cc.name, cc.daily_rate ORDER BY cc.daily_rate"""),
        "branches": db.all("SELECT * FROM v_branch_revenue ORDER BY collected_amount DESC"),
        "recent_rentals": db.all("""
            SELECT rental_id, booking_ref, status, customer_name, car_name, plate_no, start_date, due_date,
                   total_amount, days_overdue
              FROM v_rental_details ORDER BY created_at DESC, rental_id DESC FETCH FIRST 8 ROWS ONLY"""),
        "overdue": db.all("SELECT * FROM v_overdue_rentals ORDER BY days_overdue DESC"),
        "upcoming": db.all("""
            SELECT rental_id, booking_ref, customer_name, car_name, plate_no, start_date, due_date, pickup_branch
              FROM v_rental_details WHERE status = 'BOOKED' ORDER BY start_date FETCH FIRST 6 ROWS ONLY"""),
    }


@router.get("/reports/branch-revenue")
def branch_revenue(db: Db = Depends(get_db)):
    return db.all("SELECT * FROM v_branch_revenue ORDER BY collected_amount DESC")


@router.get("/reports/monthly-revenue")
def monthly_revenue(months: int = Query(12, ge=1, le=60), db: Db = Depends(get_db)):
    return db.all("""SELECT month_label, payment_count, gross_amount, refunds, net_amount FROM v_monthly_revenue
                      WHERE month_start >= ADD_MONTHS(TRUNC(SYSDATE, 'MM'), -:m + 1) ORDER BY month_start""",
                  {"m": months})


@router.get("/reports/car-utilization")
def car_utilization(db: Db = Depends(get_db)):
    return db.all("SELECT * FROM v_car_utilization ORDER BY revenue DESC")


@router.get("/reports/category-performance")
def category_performance(db: Db = Depends(get_db)):
    return db.all("""
        SELECT cc.name AS category, cc.daily_rate, COUNT(DISTINCT c.car_id) AS cars,
               COUNT(r.rental_id) AS rentals,
               NVL(SUM(CASE WHEN r.status = 'RETURNED' THEN r.total_amount END), 0) AS revenue,
               ROUND(AVG(CASE WHEN r.status = 'RETURNED' THEN r.actual_return_date - r.start_date END), 1) AS avg_days,
               NVL(SUM(r.late_fee), 0) AS late_fees
          FROM car_category cc
          LEFT JOIN car c    ON c.category_id = cc.category_id
          LEFT JOIN rental r ON r.car_id = c.car_id AND r.status IN ('ACTIVE', 'RETURNED')
         GROUP BY cc.name, cc.daily_rate
         ORDER BY revenue DESC""")


@router.get("/reports/top-customers")
def top_customers(limit: int = Query(10, ge=1, le=100), db: Db = Depends(get_db)):
    return db.all("""SELECT * FROM v_customer_summary WHERE rental_count > 0
                      ORDER BY total_spent DESC FETCH FIRST :lim ROWS ONLY""", {"lim": limit})


@router.get("/reports/outstanding")
def outstanding(db: Db = Depends(get_db)):
    return db.all("""SELECT rental_id, booking_ref, customer_name, customer_phone, car_name, actual_return_date,
                            total_amount, amount_paid, balance_due
                       FROM v_rental_details WHERE status = 'RETURNED' AND balance_due > 0
                      ORDER BY balance_due DESC""")


@router.get("/reports/overdue")
def overdue(db: Db = Depends(get_db)):
    return db.all("SELECT * FROM v_overdue_rentals ORDER BY days_overdue DESC")


@router.get("/reports/audit-log")
def audit_log(limit: int = Query(100, ge=1, le=1000), table: str | None = None, db: Db = Depends(get_db)):
    return db.all("""SELECT audit_id, table_name, record_id, action, changed_by, changed_at, details
                       FROM audit_log WHERE (:t IS NULL OR table_name = UPPER(:t))
                      ORDER BY audit_id DESC FETCH FIRST :lim ROWS ONLY""", {"t": table, "lim": limit})
