-- =====================================================================
-- 06_demo_plsql.sql  -  demonstrates/tests the PL/SQL objects, then ROLLBACK
-- Run as RENTALCAR:  @db/06_demo_plsql.sql      (changes nothing permanently)
-- =====================================================================
SET SERVEROUTPUT ON
SET FEEDBACK OFF
SET LINESIZE 200
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

DECLARE
  v_car       NUMBER;
  v_cust      NUMBER;
  v_rental    NUMBER;
  v_ref       VARCHAR2(20);
  v_total     NUMBER;
  v_base      NUMBER;
  v_late      NUMBER;
  v_balance   NUMBER;
  v_pay_id    NUMBER;
  v_receipt   VARCHAR2(20);
  v_status    VARCHAR2(20);
  v_mileage   NUMBER;
  PROCEDURE expect_error(p_label VARCHAR2, p_code NUMBER, p_block VARCHAR2) IS
  BEGIN
    EXECUTE IMMEDIATE p_block;
    DBMS_OUTPUT.PUT_LINE('FAIL  ' || p_label || ': no error raised');
  EXCEPTION WHEN OTHERS THEN
    IF SQLCODE = p_code THEN
      DBMS_OUTPUT.PUT_LINE('OK    ' || p_label || ' -> ' || SUBSTR(SQLERRM, 1, 110));
    ELSE
      DBMS_OUTPUT.PUT_LINE('FAIL  ' || p_label || ' -> unexpected ' || SQLERRM);
    END IF;
  END;
BEGIN
  DBMS_SESSION.SET_IDENTIFIER('demo-script');
  SELECT MIN(car_id) INTO v_car FROM v_available_cars;
  SELECT MIN(customer_id) INTO v_cust FROM customer WHERE license_expiry > SYSDATE + 60;
  DBMS_OUTPUT.PUT_LINE('Using car #' || v_car || ', customer #' || v_cust);

  -- 1. functions
  DBMS_OUTPUT.PUT_LINE('fn_effective_rate      = ' || fn_effective_rate(v_car));
  DBMS_OUTPUT.PUT_LINE('fn_rental_days(3 days) = ' || fn_rental_days(SYSDATE, SYSDATE + 3));
  DBMS_OUTPUT.PUT_LINE('fn_calc_base_amount    = ' || fn_calc_base_amount(10000, SYSDATE, SYSDATE + 3, 10));
  DBMS_OUTPUT.PUT_LINE('fn_is_car_available    = ' || fn_is_car_available(v_car, SYSDATE, SYSDATE + 2));

  -- 2. booking -> pickup -> late return -> payment
  sp_create_booking(v_cust, v_car, 1, TRUNC(SYSDATE), TRUNC(SYSDATE) + 2, 0, 'demo booking',
                    v_rental, v_ref, v_total);
  DBMS_OUTPUT.PUT_LINE('OK    sp_create_booking -> ' || v_ref || ' estimated ' || v_total);

  expect_error('double booking blocked', -20001,
    'DECLARE a NUMBER; b VARCHAR2(20); c NUMBER; BEGIN sp_create_booking(' || v_cust || ', ' || v_car
    || ', 1, TRUNC(SYSDATE)+1, TRUNC(SYSDATE)+3, 0, NULL, a, b, c); END;');
  expect_error('past start date rejected', -20011,
    'DECLARE a NUMBER; b VARCHAR2(20); c NUMBER; BEGIN sp_create_booking(' || v_cust || ', ' || v_car
    || ', 1, TRUNC(SYSDATE)-5, TRUNC(SYSDATE)+3, 0, NULL, a, b, c); END;');

  sp_start_rental(v_rental, 1);
  SELECT status, mileage INTO v_status, v_mileage FROM car WHERE car_id = v_car;
  DBMS_OUTPUT.PUT_LINE('OK    sp_start_rental -> trigger set car status to ' || v_status);

  expect_error('maintenance on rented car blocked', -20053,
    'BEGIN INSERT INTO maintenance (car_id, maint_type, description, start_date, status) VALUES ('
    || v_car || ', ''REPAIR'', ''test'', TRUNC(SYSDATE), ''IN_PROGRESS''); END;');

  -- pretend the car was picked up 5 days ago and is 3 days late
  UPDATE rental SET start_date = TRUNC(SYSDATE) - 5, due_date = TRUNC(SYSDATE) - 3 WHERE rental_id = v_rental;
  sp_return_car(v_rental, TRUNC(SYSDATE), v_mileage + 640, NULL, 5000, 'demo return',
                v_base, v_late, v_total, v_balance);
  SELECT status INTO v_status FROM car WHERE car_id = v_car;
  DBMS_OUTPUT.PUT_LINE('OK    sp_return_car -> base ' || v_base || ', late fee ' || v_late
                       || ', total ' || v_total || ', balance ' || v_balance || ', car now ' || v_status);

  expect_error('overpayment rejected', -20041,
    'DECLARE a NUMBER; b VARCHAR2(20); BEGIN sp_record_payment(' || v_rental || ', ' || (v_balance + 1000)
    || ', ''CASH'', ''RENTAL'', 1, NULL, a, b); END;');
  sp_record_payment(v_rental, v_balance, 'DEBIT_CARD', 'RENTAL', 1, 'demo payment', v_pay_id, v_receipt);
  DBMS_OUTPUT.PUT_LINE('OK    sp_record_payment -> ' || v_receipt || ', balance now ' || fn_rental_balance(v_rental));

  expect_error('delete of returned rental blocked', -20070,
    'BEGIN DELETE FROM rental WHERE rental_id = ' || v_rental || '; END;');
  expect_error('check constraint (negative mileage)', -2290,
    'BEGIN UPDATE car SET mileage = -1 WHERE car_id = ' || v_car || '; END;');
  expect_error('unique constraint (duplicate plate)', -1,
    'BEGIN UPDATE car SET plate_no = (SELECT MAX(plate_no) FROM car WHERE car_id <> ' || v_car || ') WHERE car_id = ' || v_car || '; END;');

  DBMS_OUTPUT.PUT_LINE('Audit rows written by the triggers during this demo:');
  FOR a IN (SELECT table_name, action, details FROM audit_log WHERE changed_by = 'demo-script' ORDER BY audit_id) LOOP
    DBMS_OUTPUT.PUT_LINE('  audit: ' || a.table_name || ' ' || a.action || ' ' || SUBSTR(a.details, 1, 90));
  END LOOP;
  DBMS_SESSION.CLEAR_IDENTIFIER;
END;
/
ROLLBACK;
PROMPT Demo finished - all changes rolled back.
