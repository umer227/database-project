-- =====================================================================
-- 03_views.sql  -  reporting / convenience views (CREATE OR REPLACE)
-- Run as RENTALCAR after 02_tables.sql.
-- =====================================================================
SET FEEDBACK ON
WHENEVER SQLERROR EXIT SQL.SQLCODE

PROMPT == V_AVAILABLE_CARS: cars that can be rented right now ==
CREATE OR REPLACE VIEW v_available_cars AS
SELECT c.car_id, c.plate_no, c.make, c.model, c.model_year, c.color,
       c.fuel_type, c.transmission, c.mileage,
       cc.category_id, cc.name AS category_name, cc.seats,
       NVL(c.daily_rate, cc.daily_rate) AS daily_rate,
       cc.late_fee_per_day, cc.deposit_amount,
       b.branch_id, b.name AS branch_name, b.city
  FROM car c
  JOIN car_category cc ON cc.category_id = c.category_id
  JOIN branch b        ON b.branch_id    = c.branch_id
 WHERE c.status = 'AVAILABLE';

PROMPT == V_RENTAL_DETAILS: rental + customer + car + money ==
CREATE OR REPLACE VIEW v_rental_details AS
SELECT r.rental_id, r.booking_ref, r.status,
       r.start_date, r.due_date, r.actual_return_date,
       (r.due_date - r.start_date) AS planned_days,
       CASE WHEN r.status = 'ACTIVE' AND r.due_date < TRUNC(SYSDATE)
            THEN TRUNC(SYSDATE) - r.due_date ELSE 0 END AS days_overdue,
       r.customer_id, cu.first_name || ' ' || cu.last_name AS customer_name,
       cu.phone AS customer_phone, cu.email AS customer_email,
       r.car_id, ca.plate_no, ca.make || ' ' || ca.model AS car_name, cc.name AS category_name,
       r.pickup_branch_id, pb.name AS pickup_branch,
       r.return_branch_id, rb.name AS return_branch,
       r.booked_by, e.first_name || ' ' || e.last_name AS booked_by_name,
       r.start_mileage, r.end_mileage,
       r.daily_rate, r.discount_pct, r.base_amount, r.late_fee, r.damage_fee, r.total_amount,
       NVL(p.paid, 0) AS amount_paid,
       r.total_amount - NVL(p.paid, 0) AS balance_due,
       r.notes, r.created_at, r.updated_at
  FROM rental r
  JOIN customer cu     ON cu.customer_id = r.customer_id
  JOIN car ca          ON ca.car_id      = r.car_id
  JOIN car_category cc ON cc.category_id = ca.category_id
  JOIN branch pb       ON pb.branch_id   = r.pickup_branch_id
  LEFT JOIN branch rb  ON rb.branch_id   = r.return_branch_id
  LEFT JOIN employee e ON e.employee_id  = r.booked_by
  LEFT JOIN (SELECT rental_id,
                    SUM(CASE WHEN payment_type = 'REFUND' THEN -amount ELSE amount END) AS paid
               FROM payment GROUP BY rental_id) p
         ON p.rental_id = r.rental_id;

PROMPT == V_BRANCH_REVENUE: fleet, rentals and revenue per branch ==
CREATE OR REPLACE VIEW v_branch_revenue AS
SELECT b.branch_id, b.branch_code, b.name AS branch_name, b.city,
       NVL(f.total_cars, 0)                           AS total_cars,
       NVL(f.available_cars, 0)                       AS available_cars,
       NVL(r.total_rentals, 0)                        AS total_rentals,
       NVL(r.active_rentals, 0)                       AS active_rentals,
       NVL(r.completed_rentals, 0)                    AS completed_rentals,
       NVL(r.billed_amount, 0)                        AS billed_amount,
       NVL(p.collected_amount, 0)                     AS collected_amount,
       NVL(r.billed_amount, 0) - NVL(p.collected_amount, 0) AS outstanding_amount
  FROM branch b
  LEFT JOIN (SELECT branch_id, COUNT(*) total_cars,
                    SUM(CASE WHEN status = 'AVAILABLE' THEN 1 ELSE 0 END) available_cars
               FROM car WHERE status <> 'RETIRED' GROUP BY branch_id) f
         ON f.branch_id = b.branch_id
  LEFT JOIN (SELECT pickup_branch_id branch_id,
                    SUM(CASE WHEN status <> 'CANCELLED' THEN 1 ELSE 0 END) total_rentals,
                    SUM(CASE WHEN status = 'ACTIVE'   THEN 1 ELSE 0 END) active_rentals,
                    SUM(CASE WHEN status = 'RETURNED' THEN 1 ELSE 0 END) completed_rentals,
                    SUM(CASE WHEN status = 'RETURNED' THEN total_amount ELSE 0 END) billed_amount
               FROM rental GROUP BY pickup_branch_id) r
         ON r.branch_id = b.branch_id
  LEFT JOIN (SELECT r2.pickup_branch_id branch_id,
                    SUM(CASE WHEN p2.payment_type = 'REFUND' THEN -p2.amount ELSE p2.amount END) collected_amount
               FROM payment p2 JOIN rental r2 ON r2.rental_id = p2.rental_id
              WHERE r2.status = 'RETURNED'
              GROUP BY r2.pickup_branch_id) p
         ON p.branch_id = b.branch_id;

PROMPT == V_MONTHLY_REVENUE: cash received per month ==
CREATE OR REPLACE VIEW v_monthly_revenue AS
SELECT TRUNC(payment_date, 'MM')                         AS month_start,
       TO_CHAR(TRUNC(payment_date, 'MM'), 'YYYY-MM')     AS month_label,
       COUNT(*)                                          AS payment_count,
       SUM(CASE WHEN payment_type <> 'REFUND' THEN amount ELSE 0 END) AS gross_amount,
       SUM(CASE WHEN payment_type =  'REFUND' THEN amount ELSE 0 END) AS refunds,
       SUM(CASE WHEN payment_type =  'REFUND' THEN -amount ELSE amount END) AS net_amount
  FROM payment
 GROUP BY TRUNC(payment_date, 'MM');

PROMPT == V_CAR_UTILIZATION: usage and profitability per car ==
CREATE OR REPLACE VIEW v_car_utilization AS
SELECT c.car_id, c.plate_no, c.make || ' ' || c.model AS car_name, cc.name AS category_name,
       b.name AS branch_name, c.status, c.mileage,
       NVL(r.rental_count, 0)     AS rental_count,
       NVL(r.days_rented, 0)      AS days_rented,
       NVL(r.revenue, 0)          AS revenue,
       NVL(m.maintenance_cost, 0) AS maintenance_cost,
       NVL(r.revenue, 0) - NVL(m.maintenance_cost, 0) AS net_contribution
  FROM car c
  JOIN car_category cc ON cc.category_id = c.category_id
  JOIN branch b        ON b.branch_id    = c.branch_id
  LEFT JOIN (SELECT car_id, COUNT(*) rental_count,
                    SUM(NVL(actual_return_date, LEAST(due_date, TRUNC(SYSDATE))) - start_date) days_rented,
                    SUM(total_amount) revenue
               FROM rental WHERE status IN ('ACTIVE','RETURNED') GROUP BY car_id) r
         ON r.car_id = c.car_id
  LEFT JOIN (SELECT car_id, SUM(cost) maintenance_cost FROM maintenance GROUP BY car_id) m
         ON m.car_id = c.car_id;

PROMPT == V_CUSTOMER_SUMMARY: lifetime value per customer ==
CREATE OR REPLACE VIEW v_customer_summary AS
SELECT cu.customer_id, cu.first_name || ' ' || cu.last_name AS customer_name,
       cu.email, cu.phone, cu.city,
       COUNT(d.rental_id)                                        AS rental_count,
       NVL(SUM(CASE WHEN d.status = 'RETURNED' THEN d.total_amount END), 0) AS total_spent,
       NVL(SUM(CASE WHEN d.status <> 'CANCELLED' THEN d.balance_due END), 0) AS outstanding_balance,
       MAX(d.start_date)                                         AS last_rental_date
  FROM customer cu
  LEFT JOIN v_rental_details d ON d.customer_id = cu.customer_id
 GROUP BY cu.customer_id, cu.first_name, cu.last_name, cu.email, cu.phone, cu.city;

PROMPT == V_OVERDUE_RENTALS: active rentals past their due date ==
CREATE OR REPLACE VIEW v_overdue_rentals AS
SELECT r.rental_id, r.booking_ref, r.customer_id,
       cu.first_name || ' ' || cu.last_name AS customer_name, cu.phone AS customer_phone,
       r.car_id, c.plate_no, c.make || ' ' || c.model AS car_name,
       b.name AS branch_name, r.start_date, r.due_date,
       TRUNC(SYSDATE) - r.due_date AS days_overdue,
       (TRUNC(SYSDATE) - r.due_date) * cc.late_fee_per_day AS estimated_late_fee
  FROM rental r
  JOIN customer cu     ON cu.customer_id = r.customer_id
  JOIN car c           ON c.car_id       = r.car_id
  JOIN car_category cc ON cc.category_id = c.category_id
  JOIN branch b        ON b.branch_id    = r.pickup_branch_id
 WHERE r.status = 'ACTIVE'
   AND r.due_date < TRUNC(SYSDATE);

PROMPT == V_INVOICE: printable invoice per rental (header, charges, paid, balance) ==
CREATE OR REPLACE VIEW v_invoice AS
SELECT d.rental_id,
       'INV-' || SUBSTR(d.booking_ref, 4) AS invoice_no,
       d.booking_ref, d.status, d.created_at AS booking_date,
       d.customer_id, d.customer_name, cu.cnic AS customer_cnic, d.customer_phone, d.customer_email,
       cu.address AS customer_address, cu.city AS customer_city, cu.license_no,
       d.car_id, d.plate_no, d.car_name, ca.model_year, ca.color, d.category_name,
       d.pickup_branch, pb.address AS branch_address, pb.city AS branch_city,
       pb.phone AS branch_phone, pb.email AS branch_email,
       d.return_branch, d.booked_by_name,
       d.start_date, d.due_date, d.actual_return_date, d.planned_days,
       CASE WHEN d.actual_return_date > d.due_date
            THEN TRUNC(d.actual_return_date) - d.due_date ELSE 0 END AS late_days,
       d.start_mileage, d.end_mileage,
       d.daily_rate, d.discount_pct, d.base_amount, d.late_fee, d.damage_fee, d.total_amount,
       d.amount_paid, d.balance_due
  FROM v_rental_details d
  JOIN customer cu ON cu.customer_id = d.customer_id
  JOIN car ca      ON ca.car_id      = d.car_id
  JOIN branch pb   ON pb.branch_id   = d.pickup_branch_id;

PROMPT Views created.
