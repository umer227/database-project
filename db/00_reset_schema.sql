-- =====================================================================
-- 00_reset_schema.sql  -  drop every Car Rental object in the CURRENT schema
-- Run as the application user (RENTALCAR) before re-running 02..05:
--   sqlplus RENTALCAR/<pwd>@//127.0.0.1:1521/orclpdb @db/00_reset_schema.sql
-- Only the objects listed below are dropped; missing objects are ignored,
-- so the script is safe to run on an empty schema.
-- =====================================================================
SET SERVEROUTPUT ON
SET FEEDBACK OFF
WHENEVER SQLERROR EXIT SQL.SQLCODE

PROMPT Dropping Car Rental objects ...
DECLARE
  PROCEDURE drop_obj(p_type VARCHAR2, p_name VARCHAR2) IS
  BEGIN
    IF p_type = 'TABLE' THEN
      EXECUTE IMMEDIATE 'DROP TABLE ' || p_name || ' CASCADE CONSTRAINTS PURGE';
    ELSE
      EXECUTE IMMEDIATE 'DROP ' || p_type || ' ' || p_name;
    END IF;
    DBMS_OUTPUT.PUT_LINE('  dropped ' || LOWER(p_type) || ' ' || p_name);
  EXCEPTION
    WHEN OTHERS THEN
      -- ORA-00942 table/view does not exist, ORA-04043 object does not exist,
      -- ORA-02289 sequence does not exist, ORA-04080 trigger does not exist
      IF SQLCODE IN (-942, -4043, -2289, -4080) THEN NULL; ELSE RAISE; END IF;
  END;
BEGIN
  FOR v IN (SELECT column_value n FROM TABLE(sys.odcivarchar2list(
              'V_AVAILABLE_CARS','V_RENTAL_DETAILS','V_BRANCH_REVENUE','V_MONTHLY_REVENUE',
              'V_CAR_UTILIZATION','V_CUSTOMER_SUMMARY','V_OVERDUE_RENTALS','V_INVOICE'))) LOOP
    drop_obj('VIEW', v.n);
  END LOOP;

  FOR p IN (SELECT column_value n FROM TABLE(sys.odcivarchar2list(
              'SP_CREATE_BOOKING','SP_START_RENTAL','SP_RETURN_CAR','SP_CANCEL_BOOKING',
              'SP_RECORD_PAYMENT','SP_COMPLETE_MAINTENANCE'))) LOOP
    drop_obj('PROCEDURE', p.n);
  END LOOP;

  FOR f IN (SELECT column_value n FROM TABLE(sys.odcivarchar2list(
              'FN_EFFECTIVE_RATE','FN_IS_CAR_AVAILABLE','FN_RENTAL_DAYS','FN_CALC_BASE_AMOUNT',
              'FN_CALC_LATE_FEE','FN_RENTAL_PAID','FN_RENTAL_BALANCE','FN_AUDIT_USER'))) LOOP
    drop_obj('FUNCTION', f.n);
  END LOOP;

  -- child tables first (CASCADE CONSTRAINTS also handles any order)
  FOR t IN (SELECT column_value n FROM TABLE(sys.odcivarchar2list(
              'AUDIT_LOG','PAYMENT','MAINTENANCE','RENTAL','EMPLOYEE','CUSTOMER',
              'CAR','CAR_CATEGORY','BRANCH'))) LOOP
    drop_obj('TABLE', t.n);
  END LOOP;

  FOR s IN (SELECT column_value n FROM TABLE(sys.odcivarchar2list('RENTAL_REF_SEQ','RECEIPT_NO_SEQ'))) LOOP
    drop_obj('SEQUENCE', s.n);
  END LOOP;
END;
/
PROMPT Reset complete.
