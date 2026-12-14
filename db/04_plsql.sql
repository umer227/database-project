-- =====================================================================
-- 04_plsql.sql  -  functions, procedures and triggers (CREATE OR REPLACE)
-- Run as RENTALCAR after 02_tables.sql and 03_views.sql.
--
-- Error convention: business-rule violations raise ORA-20000..20099 with a
-- human readable message; the REST API returns these messages to the UI.
-- Procedures do NOT commit: the caller (API or SQL*Plus user) controls the
-- transaction, so a failed step never leaves half-done work behind.
-- =====================================================================
SET FEEDBACK ON
WHENEVER SQLERROR EXIT SQL.SQLCODE

-- ---------------------------------------------------------------------
-- FUNCTIONS
-- ---------------------------------------------------------------------
PROMPT == fn_audit_user ==
CREATE OR REPLACE FUNCTION fn_audit_user RETURN VARCHAR2 IS
BEGIN
  -- the API stores the logged-in staff username in CLIENT_IDENTIFIER
  RETURN NVL(SYS_CONTEXT('USERENV', 'CLIENT_IDENTIFIER'),
             SYS_CONTEXT('USERENV', 'SESSION_USER'));
END fn_audit_user;
/

PROMPT == fn_effective_rate ==
CREATE OR REPLACE FUNCTION fn_effective_rate (p_car_id IN car.car_id%TYPE)
  RETURN NUMBER
IS
  v_rate NUMBER;
BEGIN
  SELECT NVL(c.daily_rate, cc.daily_rate)
    INTO v_rate
    FROM car c JOIN car_category cc ON cc.category_id = c.category_id
   WHERE c.car_id = p_car_id;
  RETURN v_rate;
EXCEPTION
  WHEN NO_DATA_FOUND THEN
    RAISE_APPLICATION_ERROR(-20002, 'Car #' || p_car_id || ' does not exist.');
END fn_effective_rate;
/

PROMPT == fn_rental_days ==
CREATE OR REPLACE FUNCTION fn_rental_days (p_start IN DATE, p_end IN DATE)
  RETURN NUMBER DETERMINISTIC
IS
BEGIN
  -- charged per started day, minimum one day
  RETURN GREATEST(1, CEIL(TRUNC(p_end) - TRUNC(p_start)));
END fn_rental_days;
/

PROMPT == fn_calc_base_amount ==
CREATE OR REPLACE FUNCTION fn_calc_base_amount (
  p_daily_rate   IN NUMBER,
  p_start        IN DATE,
  p_end          IN DATE,
  p_discount_pct IN NUMBER DEFAULT 0
) RETURN NUMBER DETERMINISTIC
IS
BEGIN
  RETURN ROUND(p_daily_rate * fn_rental_days(p_start, p_end)
               * (1 - NVL(p_discount_pct, 0) / 100), 2);
END fn_calc_base_amount;
/

PROMPT == fn_is_car_available ==
CREATE OR REPLACE FUNCTION fn_is_car_available (
  p_car_id         IN NUMBER,
  p_start          IN DATE,
  p_end            IN DATE,
  p_exclude_rental IN NUMBER DEFAULT NULL
) RETURN NUMBER          -- 1 = available, 0 = not available (usable from SQL)
IS
  v_status car.status%TYPE;
  v_count  NUMBER;
BEGIN
  SELECT status INTO v_status FROM car WHERE car_id = p_car_id;
  IF v_status IN ('RETIRED', 'MAINTENANCE') THEN
    RETURN 0;
  END IF;

  -- overlapping bookings / rentals: [start, due) intervals intersect.
  -- an ACTIVE rental that is overdue blocks the car at least until tomorrow.
  SELECT COUNT(*) INTO v_count
    FROM rental r
   WHERE r.car_id = p_car_id
     AND r.status IN ('BOOKED', 'ACTIVE')
     AND (p_exclude_rental IS NULL OR r.rental_id <> p_exclude_rental)
     AND r.start_date < TRUNC(p_end)
     AND CASE WHEN r.status = 'ACTIVE'
              THEN GREATEST(r.due_date, TRUNC(SYSDATE) + 1)
              ELSE r.due_date END > TRUNC(p_start);
  IF v_count > 0 THEN
    RETURN 0;
  END IF;

  -- scheduled maintenance inside the requested period
  SELECT COUNT(*) INTO v_count
    FROM maintenance m
   WHERE m.car_id = p_car_id
     AND m.status = 'SCHEDULED'
     AND m.start_date < TRUNC(p_end)
     AND NVL(m.end_date, m.start_date) >= TRUNC(p_start);
  RETURN CASE WHEN v_count > 0 THEN 0 ELSE 1 END;
EXCEPTION
  WHEN NO_DATA_FOUND THEN
    RETURN 0;
END fn_is_car_available;
/

PROMPT == fn_calc_late_fee ==
CREATE OR REPLACE FUNCTION fn_calc_late_fee (
  p_rental_id   IN NUMBER,
  p_return_date IN DATE
) RETURN NUMBER
IS
  v_due  DATE;
  v_fee  NUMBER;
BEGIN
  SELECT r.due_date, cc.late_fee_per_day
    INTO v_due, v_fee
    FROM rental r
    JOIN car c           ON c.car_id       = r.car_id
    JOIN car_category cc ON cc.category_id = c.category_id
   WHERE r.rental_id = p_rental_id;
  RETURN GREATEST(0, CEIL(TRUNC(p_return_date) - v_due)) * v_fee;
EXCEPTION
  WHEN NO_DATA_FOUND THEN
    RAISE_APPLICATION_ERROR(-20003, 'Rental #' || p_rental_id || ' does not exist.');
END fn_calc_late_fee;
/

PROMPT == fn_rental_paid ==
CREATE OR REPLACE FUNCTION fn_rental_paid (p_rental_id IN NUMBER) RETURN NUMBER IS
  v_paid NUMBER;
BEGIN
  SELECT NVL(SUM(CASE WHEN payment_type = 'REFUND' THEN -amount ELSE amount END), 0)
    INTO v_paid
    FROM payment WHERE rental_id = p_rental_id;
  RETURN v_paid;
END fn_rental_paid;
/

PROMPT == fn_rental_balance ==
CREATE OR REPLACE FUNCTION fn_rental_balance (p_rental_id IN NUMBER) RETURN NUMBER IS
  v_total NUMBER;
BEGIN
  SELECT total_amount INTO v_total FROM rental WHERE rental_id = p_rental_id;
  RETURN v_total - fn_rental_paid(p_rental_id);   -- negative = refund due
EXCEPTION
  WHEN NO_DATA_FOUND THEN
    RAISE_APPLICATION_ERROR(-20003, 'Rental #' || p_rental_id || ' does not exist.');
END fn_rental_balance;
/

-- ---------------------------------------------------------------------
-- PROCEDURES
-- ---------------------------------------------------------------------
PROMPT == sp_create_booking ==
CREATE OR REPLACE PROCEDURE sp_create_booking (
  p_customer_id   IN  NUMBER,
  p_car_id        IN  NUMBER,
  p_employee_id   IN  NUMBER,
  p_start_date    IN  DATE,
  p_due_date      IN  DATE,
  p_discount_pct  IN  NUMBER   DEFAULT 0,
  p_notes         IN  VARCHAR2 DEFAULT NULL,
  o_rental_id     OUT NUMBER,
  o_booking_ref   OUT VARCHAR2,
  o_total         OUT NUMBER
) IS
  v_start      DATE := TRUNC(p_start_date);
  v_due        DATE := TRUNC(p_due_date);
  v_lic_exp    customer.license_expiry%TYPE;
  v_dob        customer.date_of_birth%TYPE;
  v_car_status car.status%TYPE;
  v_branch     car.branch_id%TYPE;
  v_rate       NUMBER;
  v_dummy      NUMBER;
BEGIN
  IF v_start IS NULL OR v_due IS NULL THEN
    RAISE_APPLICATION_ERROR(-20010, 'Start date and due date are required.');
  ELSIF v_start < TRUNC(SYSDATE) THEN
    RAISE_APPLICATION_ERROR(-20011, 'The start date cannot be in the past.');
  ELSIF v_due <= v_start THEN
    RAISE_APPLICATION_ERROR(-20012, 'The return (due) date must be after the start date.');
  ELSIF v_due - v_start > 90 THEN
    RAISE_APPLICATION_ERROR(-20013, 'A single booking cannot be longer than 90 days.');
  ELSIF NVL(p_discount_pct, 0) NOT BETWEEN 0 AND 50 THEN
    RAISE_APPLICATION_ERROR(-20019, 'Discount must be between 0 and 50 percent.');
  END IF;

  BEGIN
    SELECT license_expiry, date_of_birth INTO v_lic_exp, v_dob
      FROM customer WHERE customer_id = p_customer_id;
  EXCEPTION WHEN NO_DATA_FOUND THEN
    RAISE_APPLICATION_ERROR(-20014, 'Customer #' || p_customer_id || ' does not exist.');
  END;
  IF v_lic_exp < v_due THEN
    RAISE_APPLICATION_ERROR(-20015, 'The customer''s driving licence expires on '
      || TO_CHAR(v_lic_exp, 'DD-Mon-YYYY') || ', before the end of this rental.');
  END IF;
  IF MONTHS_BETWEEN(v_start, v_dob) < 18 * 12 THEN
    RAISE_APPLICATION_ERROR(-20016, 'The customer must be at least 18 years old.');
  END IF;

  IF p_employee_id IS NOT NULL THEN
    BEGIN
      SELECT 1 INTO v_dummy FROM employee WHERE employee_id = p_employee_id AND is_active = 'Y';
    EXCEPTION WHEN NO_DATA_FOUND THEN
      RAISE_APPLICATION_ERROR(-20018, 'Employee #' || p_employee_id || ' does not exist or is inactive.');
    END;
  END IF;

  -- lock the car row so two concurrent bookings of the same car serialize
  BEGIN
    SELECT status, branch_id INTO v_car_status, v_branch
      FROM car WHERE car_id = p_car_id FOR UPDATE;
  EXCEPTION WHEN NO_DATA_FOUND THEN
    RAISE_APPLICATION_ERROR(-20002, 'Car #' || p_car_id || ' does not exist.');
  END;
  IF v_car_status = 'RETIRED' THEN
    RAISE_APPLICATION_ERROR(-20017, 'This car is retired and cannot be booked.');
  END IF;
  IF fn_is_car_available(p_car_id, v_start, v_due) = 0 THEN
    RAISE_APPLICATION_ERROR(-20001, 'The car is not available for '
      || TO_CHAR(v_start, 'DD-Mon-YYYY') || ' - ' || TO_CHAR(v_due, 'DD-Mon-YYYY')
      || ' (already booked, rented or in maintenance).');
  END IF;

  v_rate        := fn_effective_rate(p_car_id);
  o_total       := fn_calc_base_amount(v_rate, v_start, v_due, p_discount_pct);
  o_booking_ref := 'RC-' || TO_CHAR(SYSDATE, 'YYYY') || '-' || LPAD(rental_ref_seq.NEXTVAL, 6, '0');

  INSERT INTO rental (booking_ref, customer_id, car_id, pickup_branch_id, booked_by,
                      start_date, due_date, daily_rate, discount_pct,
                      base_amount, total_amount, status, notes)
  VALUES (o_booking_ref, p_customer_id, p_car_id, v_branch, p_employee_id,
          v_start, v_due, v_rate, NVL(p_discount_pct, 0),
          o_total, o_total, 'BOOKED', p_notes)
  RETURNING rental_id INTO o_rental_id;
END sp_create_booking;
/

PROMPT == sp_start_rental (customer picks the car up) ==
CREATE OR REPLACE PROCEDURE sp_start_rental (
  p_rental_id   IN NUMBER,
  p_employee_id IN NUMBER DEFAULT NULL
) IS
  v_status     rental.status%TYPE;
  v_start      rental.start_date%TYPE;
  v_car_id     rental.car_id%TYPE;
  v_car_status car.status%TYPE;
  v_mileage    car.mileage%TYPE;
BEGIN
  BEGIN
    SELECT status, start_date, car_id INTO v_status, v_start, v_car_id
      FROM rental WHERE rental_id = p_rental_id FOR UPDATE;
  EXCEPTION WHEN NO_DATA_FOUND THEN
    RAISE_APPLICATION_ERROR(-20003, 'Rental #' || p_rental_id || ' does not exist.');
  END;
  IF v_status <> 'BOOKED' THEN
    RAISE_APPLICATION_ERROR(-20020, 'Only BOOKED rentals can be picked up (current status: ' || v_status || ').');
  END IF;
  IF v_start > TRUNC(SYSDATE) THEN
    RAISE_APPLICATION_ERROR(-20021, 'This booking starts on ' || TO_CHAR(v_start, 'DD-Mon-YYYY')
      || ' and cannot be picked up earlier.');
  END IF;

  SELECT status, mileage INTO v_car_status, v_mileage FROM car WHERE car_id = v_car_id FOR UPDATE;
  IF v_car_status <> 'AVAILABLE' THEN
    RAISE_APPLICATION_ERROR(-20022, 'The car is currently ' || v_car_status || ' and cannot be handed over.');
  END IF;

  UPDATE rental
     SET status        = 'ACTIVE',
         start_mileage = v_mileage,
         booked_by     = NVL(booked_by, p_employee_id)
   WHERE rental_id = p_rental_id;
  -- trg_rental_car_status marks the car as RENTED
END sp_start_rental;
/

PROMPT == sp_return_car (cost calculation incl. late fee) ==
CREATE OR REPLACE PROCEDURE sp_return_car (
  p_rental_id        IN  NUMBER,
  p_return_date      IN  DATE,
  p_end_mileage      IN  NUMBER,
  p_return_branch_id IN  NUMBER   DEFAULT NULL,
  p_damage_fee       IN  NUMBER   DEFAULT 0,
  p_notes            IN  VARCHAR2 DEFAULT NULL,
  o_base_amount      OUT NUMBER,
  o_late_fee         OUT NUMBER,
  o_total            OUT NUMBER,
  o_balance          OUT NUMBER
) IS
  v_r      rental%ROWTYPE;
  v_return DATE := TRUNC(NVL(p_return_date, SYSDATE));
  v_branch NUMBER;
  v_dummy  NUMBER;
BEGIN
  BEGIN
    SELECT * INTO v_r FROM rental WHERE rental_id = p_rental_id FOR UPDATE;
  EXCEPTION WHEN NO_DATA_FOUND THEN
    RAISE_APPLICATION_ERROR(-20003, 'Rental #' || p_rental_id || ' does not exist.');
  END;
  IF v_r.status <> 'ACTIVE' THEN
    RAISE_APPLICATION_ERROR(-20030, 'Only ACTIVE rentals can be returned (current status: ' || v_r.status || ').');
  END IF;
  IF v_return < v_r.start_date THEN
    RAISE_APPLICATION_ERROR(-20031, 'The return date cannot be before the start date ('
      || TO_CHAR(v_r.start_date, 'DD-Mon-YYYY') || ').');
  END IF;
  IF v_return > TRUNC(SYSDATE) THEN
    RAISE_APPLICATION_ERROR(-20032, 'The return date cannot be in the future.');
  END IF;
  IF p_end_mileage IS NULL OR p_end_mileage < NVL(v_r.start_mileage, 0) THEN
    RAISE_APPLICATION_ERROR(-20033, 'End mileage must be at least the start mileage ('
      || NVL(v_r.start_mileage, 0) || ' km).');
  END IF;
  IF NVL(p_damage_fee, 0) < 0 THEN
    RAISE_APPLICATION_ERROR(-20034, 'The damage fee cannot be negative.');
  END IF;

  v_branch := NVL(p_return_branch_id, v_r.pickup_branch_id);
  BEGIN
    SELECT 1 INTO v_dummy FROM branch WHERE branch_id = v_branch;
  EXCEPTION WHEN NO_DATA_FOUND THEN
    RAISE_APPLICATION_ERROR(-20035, 'Return branch #' || v_branch || ' does not exist.');
  END;

  -- early return: pay only the days used; late return: planned days + late fee
  o_base_amount := fn_calc_base_amount(v_r.daily_rate, v_r.start_date,
                                       LEAST(v_return, v_r.due_date), v_r.discount_pct);
  o_late_fee    := fn_calc_late_fee(p_rental_id, v_return);
  o_total       := o_base_amount + o_late_fee + NVL(p_damage_fee, 0);

  UPDATE rental
     SET status             = 'RETURNED',
         actual_return_date = v_return,
         end_mileage        = p_end_mileage,
         return_branch_id   = v_branch,
         base_amount        = o_base_amount,
         late_fee           = o_late_fee,
         damage_fee         = NVL(p_damage_fee, 0),
         total_amount       = o_total,
         notes              = CASE WHEN p_notes IS NULL THEN notes
                                   ELSE SUBSTR(NVL2(notes, notes || ' | ', '') || p_notes, 1, 500) END
   WHERE rental_id = p_rental_id;

  -- the car is now parked at the return branch with the new odometer value
  UPDATE car
     SET mileage   = GREATEST(mileage, p_end_mileage),
         branch_id = v_branch
   WHERE car_id = v_r.car_id;
  -- trg_rental_car_status marks the car as AVAILABLE again

  o_balance := fn_rental_balance(p_rental_id);
END sp_return_car;
/

PROMPT == sp_cancel_booking ==
CREATE OR REPLACE PROCEDURE sp_cancel_booking (
  p_rental_id IN NUMBER,
  p_reason    IN VARCHAR2 DEFAULT NULL
) IS
  v_status rental.status%TYPE;
BEGIN
  BEGIN
    SELECT status INTO v_status FROM rental WHERE rental_id = p_rental_id FOR UPDATE;
  EXCEPTION WHEN NO_DATA_FOUND THEN
    RAISE_APPLICATION_ERROR(-20003, 'Rental #' || p_rental_id || ' does not exist.');
  END;
  IF v_status <> 'BOOKED' THEN
    RAISE_APPLICATION_ERROR(-20036, 'Only BOOKED rentals can be cancelled (current status: ' || v_status || ').');
  END IF;
  UPDATE rental
     SET status = 'CANCELLED', base_amount = 0, total_amount = 0,
         notes  = SUBSTR(NVL2(notes, notes || ' | ', '') || 'Cancelled: ' || NVL(p_reason, 'no reason given'), 1, 500)
   WHERE rental_id = p_rental_id;
END sp_cancel_booking;
/

PROMPT == sp_record_payment ==
CREATE OR REPLACE PROCEDURE sp_record_payment (
  p_rental_id    IN  NUMBER,
  p_amount       IN  NUMBER,
  p_method       IN  VARCHAR2,
  p_payment_type IN  VARCHAR2,
  p_employee_id  IN  NUMBER   DEFAULT NULL,
  p_notes        IN  VARCHAR2 DEFAULT NULL,
  o_payment_id   OUT NUMBER,
  o_receipt_no   OUT VARCHAR2
) IS
  v_status  rental.status%TYPE;
  v_balance NUMBER;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE_APPLICATION_ERROR(-20040, 'The payment amount must be greater than zero.');
  END IF;
  BEGIN
    SELECT status INTO v_status FROM rental WHERE rental_id = p_rental_id FOR UPDATE;
  EXCEPTION WHEN NO_DATA_FOUND THEN
    RAISE_APPLICATION_ERROR(-20003, 'Rental #' || p_rental_id || ' does not exist.');
  END;

  v_balance := fn_rental_balance(p_rental_id);
  IF p_payment_type = 'REFUND' THEN
    IF p_amount > -v_balance + 0.005 THEN
      RAISE_APPLICATION_ERROR(-20042, 'Refund exceeds the amount overpaid ('
        || TO_CHAR(GREATEST(-v_balance, 0), 'FM999G999G990D00') || ').');
    END IF;
  ELSE
    IF v_status = 'CANCELLED' THEN
      RAISE_APPLICATION_ERROR(-20043, 'Payments cannot be taken for a cancelled booking.');
    END IF;
    IF p_amount > v_balance + 0.005 THEN
      RAISE_APPLICATION_ERROR(-20041, 'Payment exceeds the outstanding balance ('
        || TO_CHAR(GREATEST(v_balance, 0), 'FM999G999G990D00') || ').');
    END IF;
  END IF;

  o_receipt_no := 'RCP-' || LPAD(receipt_no_seq.NEXTVAL, 6, '0');
  INSERT INTO payment (receipt_no, rental_id, amount, payment_date, method, payment_type, received_by, notes)
  VALUES (o_receipt_no, p_rental_id, ROUND(p_amount, 2), SYSDATE, p_method, p_payment_type, p_employee_id, p_notes)
  RETURNING payment_id INTO o_payment_id;
END sp_record_payment;
/

PROMPT == sp_complete_maintenance ==
CREATE OR REPLACE PROCEDURE sp_complete_maintenance (
  p_maintenance_id IN NUMBER,
  p_end_date       IN DATE   DEFAULT NULL,
  p_cost           IN NUMBER DEFAULT NULL
) IS
  v_status maintenance.status%TYPE;
  v_start  maintenance.start_date%TYPE;
BEGIN
  BEGIN
    SELECT status, start_date INTO v_status, v_start
      FROM maintenance WHERE maintenance_id = p_maintenance_id FOR UPDATE;
  EXCEPTION WHEN NO_DATA_FOUND THEN
    RAISE_APPLICATION_ERROR(-20050, 'Maintenance job #' || p_maintenance_id || ' does not exist.');
  END;
  IF v_status = 'COMPLETED' THEN
    RAISE_APPLICATION_ERROR(-20051, 'This maintenance job is already completed.');
  END IF;
  IF NVL(p_cost, 0) < 0 THEN
    RAISE_APPLICATION_ERROR(-20052, 'Maintenance cost cannot be negative.');
  END IF;
  UPDATE maintenance
     SET status   = 'COMPLETED',
         end_date = GREATEST(TRUNC(NVL(p_end_date, SYSDATE)), v_start),
         cost     = NVL(p_cost, cost)
   WHERE maintenance_id = p_maintenance_id;
  -- trg_maintenance_car_status puts the car back to AVAILABLE
END sp_complete_maintenance;
/

-- ---------------------------------------------------------------------
-- TRIGGERS
-- ---------------------------------------------------------------------
PROMPT == timestamp / normalisation triggers ==
CREATE OR REPLACE TRIGGER trg_branch_biu
BEFORE INSERT OR UPDATE ON branch FOR EACH ROW
BEGIN
  :NEW.branch_code := UPPER(TRIM(:NEW.branch_code));
  :NEW.email       := LOWER(TRIM(:NEW.email));
  IF UPDATING THEN :NEW.updated_at := SYSTIMESTAMP; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_car_category_bu
BEFORE UPDATE ON car_category FOR EACH ROW
BEGIN
  :NEW.updated_at := SYSTIMESTAMP;
END;
/

CREATE OR REPLACE TRIGGER trg_car_biu
BEFORE INSERT OR UPDATE ON car FOR EACH ROW
BEGIN
  :NEW.plate_no := UPPER(TRIM(:NEW.plate_no));
  :NEW.vin      := UPPER(TRIM(:NEW.vin));
  IF UPDATING THEN :NEW.updated_at := SYSTIMESTAMP; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_customer_biu
BEFORE INSERT OR UPDATE ON customer FOR EACH ROW
BEGIN
  :NEW.email      := LOWER(TRIM(:NEW.email));
  :NEW.first_name := TRIM(:NEW.first_name);
  :NEW.last_name  := TRIM(:NEW.last_name);
  :NEW.license_no := UPPER(TRIM(:NEW.license_no));
  -- SYSDATE is not allowed in CHECK constraints, so the age rule lives here
  IF MONTHS_BETWEEN(SYSDATE, :NEW.date_of_birth) < 18 * 12 THEN
    RAISE_APPLICATION_ERROR(-20060, 'Customers must be at least 18 years old.');
  END IF;
  IF UPDATING THEN :NEW.updated_at := SYSTIMESTAMP; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_employee_biu
BEFORE INSERT OR UPDATE ON employee FOR EACH ROW
BEGIN
  :NEW.email    := LOWER(TRIM(:NEW.email));
  :NEW.username := LOWER(TRIM(:NEW.username));
  IF UPDATING THEN :NEW.updated_at := SYSTIMESTAMP; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_rental_bu
BEFORE UPDATE ON rental FOR EACH ROW
BEGIN
  :NEW.updated_at := SYSTIMESTAMP;
END;
/

CREATE OR REPLACE TRIGGER trg_maintenance_bu
BEFORE UPDATE ON maintenance FOR EACH ROW
BEGIN
  :NEW.updated_at := SYSTIMESTAMP;
END;
/

PROMPT == trg_rental_bd: protect rental history ==
CREATE OR REPLACE TRIGGER trg_rental_bd
BEFORE DELETE ON rental FOR EACH ROW
BEGIN
  IF :OLD.status IN ('ACTIVE', 'RETURNED') THEN
    RAISE_APPLICATION_ERROR(-20070, 'Active or completed rentals cannot be deleted (booking '
      || :OLD.booking_ref || '). Cancel bookings instead.');
  END IF;
END;
/

PROMPT == trg_rental_car_status: keep CAR.STATUS in sync with rentals ==
CREATE OR REPLACE TRIGGER trg_rental_car_status
AFTER INSERT OR UPDATE OF status ON rental FOR EACH ROW
BEGIN
  IF :NEW.status = 'ACTIVE' AND (INSERTING OR :OLD.status <> 'ACTIVE') THEN
    UPDATE car SET status = 'RENTED' WHERE car_id = :NEW.car_id;
  ELSIF UPDATING AND :OLD.status = 'ACTIVE' AND :NEW.status IN ('RETURNED', 'CANCELLED') THEN
    UPDATE car SET status = 'AVAILABLE' WHERE car_id = :NEW.car_id AND status = 'RENTED';
  END IF;
END;
/

PROMPT == trg_maintenance_car_status: keep CAR.STATUS in sync with workshop jobs ==
CREATE OR REPLACE TRIGGER trg_maintenance_car_status
AFTER INSERT OR UPDATE OF status ON maintenance FOR EACH ROW
DECLARE
  v_car_status car.status%TYPE;
BEGIN
  IF :NEW.status = 'IN_PROGRESS' AND (INSERTING OR :OLD.status <> 'IN_PROGRESS') THEN
    SELECT status INTO v_car_status FROM car WHERE car_id = :NEW.car_id;
    IF v_car_status = 'RENTED' THEN
      RAISE_APPLICATION_ERROR(-20053, 'The car is currently rented out; maintenance can start after it is returned.');
    ELSIF v_car_status = 'RETIRED' THEN
      RAISE_APPLICATION_ERROR(-20054, 'The car is retired.');
    END IF;
    UPDATE car SET status = 'MAINTENANCE' WHERE car_id = :NEW.car_id;
  ELSIF UPDATING AND :OLD.status = 'IN_PROGRESS' AND :NEW.status <> 'IN_PROGRESS' THEN
    UPDATE car SET status = 'AVAILABLE' WHERE car_id = :NEW.car_id AND status = 'MAINTENANCE';
  END IF;
END;
/

PROMPT == audit triggers ==
CREATE OR REPLACE TRIGGER trg_rental_audit
AFTER INSERT OR UPDATE OR DELETE ON rental FOR EACH ROW
DECLARE
  v_action VARCHAR2(6);
  v_details VARCHAR2(1000);
BEGIN
  IF INSERTING THEN
    v_action  := 'INSERT';
    v_details := 'Booking ' || :NEW.booking_ref || ' car #' || :NEW.car_id || ' customer #'
                 || :NEW.customer_id || ' ' || TO_CHAR(:NEW.start_date, 'YYYY-MM-DD') || ' -> '
                 || TO_CHAR(:NEW.due_date, 'YYYY-MM-DD') || ' status ' || :NEW.status;
  ELSIF UPDATING THEN
    v_action  := 'UPDATE';
    v_details := 'Booking ' || :NEW.booking_ref
                 || CASE WHEN :OLD.status <> :NEW.status
                         THEN ' status ' || :OLD.status || ' -> ' || :NEW.status END
                 || CASE WHEN NVL(:OLD.total_amount, -1) <> NVL(:NEW.total_amount, -1)
                         THEN ' total ' || :OLD.total_amount || ' -> ' || :NEW.total_amount END;
  ELSE
    v_action  := 'DELETE';
    v_details := 'Booking ' || :OLD.booking_ref || ' deleted (status ' || :OLD.status || ')';
  END IF;
  INSERT INTO audit_log (table_name, record_id, action, changed_by, details)
  VALUES ('RENTAL', NVL(:NEW.rental_id, :OLD.rental_id), v_action, fn_audit_user, v_details);
END;
/

CREATE OR REPLACE TRIGGER trg_payment_audit
AFTER INSERT OR UPDATE OR DELETE ON payment FOR EACH ROW
DECLARE
  v_action VARCHAR2(6);
BEGIN
  IF INSERTING THEN v_action := 'INSERT';
  ELSIF UPDATING THEN v_action := 'UPDATE';
  ELSE v_action := 'DELETE';
  END IF;
  INSERT INTO audit_log (table_name, record_id, action, changed_by, details)
  VALUES ('PAYMENT', NVL(:NEW.payment_id, :OLD.payment_id), v_action, fn_audit_user,
          NVL(:NEW.receipt_no, :OLD.receipt_no) || ' ' || NVL(:NEW.payment_type, :OLD.payment_type)
          || ' ' || NVL(:NEW.amount, :OLD.amount) || ' for rental #' || NVL(:NEW.rental_id, :OLD.rental_id));
END;
/

CREATE OR REPLACE TRIGGER trg_car_audit
AFTER INSERT OR DELETE OR UPDATE OF status, daily_rate, branch_id, category_id ON car FOR EACH ROW
DECLARE
  v_action  VARCHAR2(6);
  v_details VARCHAR2(1000);
BEGIN
  IF INSERTING THEN
    v_action := 'INSERT';
    v_details := 'Car ' || :NEW.plate_no || ' added (' || :NEW.make || ' ' || :NEW.model || ')';
  ELSIF DELETING THEN
    v_action := 'DELETE';
    v_details := 'Car ' || :OLD.plate_no || ' removed';
  ELSE
    v_action := 'UPDATE';
    v_details := 'Car ' || :NEW.plate_no
      || CASE WHEN :OLD.status <> :NEW.status THEN ' status ' || :OLD.status || ' -> ' || :NEW.status END
      || CASE WHEN :OLD.branch_id <> :NEW.branch_id THEN ' branch #' || :OLD.branch_id || ' -> #' || :NEW.branch_id END
      || CASE WHEN NVL(:OLD.daily_rate, -1) <> NVL(:NEW.daily_rate, -1) THEN ' rate changed' END
      || CASE WHEN :OLD.category_id <> :NEW.category_id THEN ' category changed' END;
  END IF;
  INSERT INTO audit_log (table_name, record_id, action, changed_by, details)
  VALUES ('CAR', NVL(:NEW.car_id, :OLD.car_id), v_action, fn_audit_user, v_details);
END;
/

CREATE OR REPLACE TRIGGER trg_customer_audit
AFTER INSERT OR DELETE ON customer FOR EACH ROW
DECLARE
  v_action VARCHAR2(6) := 'DELETE';
BEGIN
  IF INSERTING THEN v_action := 'INSERT'; END IF;
  INSERT INTO audit_log (table_name, record_id, action, changed_by, details)
  VALUES ('CUSTOMER', NVL(:NEW.customer_id, :OLD.customer_id), v_action, fn_audit_user,
          'Customer ' || NVL(:NEW.first_name, :OLD.first_name) || ' ' || NVL(:NEW.last_name, :OLD.last_name));
END;
/

-- ---------------------------------------------------------------------
-- Fail loudly if anything compiled with errors
-- ---------------------------------------------------------------------
DECLARE
  v_count NUMBER;
BEGIN
  SELECT COUNT(*) INTO v_count FROM user_errors;
  IF v_count > 0 THEN
    RAISE_APPLICATION_ERROR(-20099, v_count || ' PL/SQL compilation error(s) - run SHOW ERRORS / SELECT * FROM user_errors');
  END IF;
END;
/
SELECT object_type, object_name, status FROM user_objects
 WHERE object_type IN ('FUNCTION','PROCEDURE','TRIGGER','VIEW') ORDER BY object_type, object_name;
PROMPT PL/SQL objects created.
