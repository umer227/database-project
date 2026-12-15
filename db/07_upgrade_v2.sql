-- =====================================================================
-- 07_upgrade_v2.sql  -  upgrades an existing RENTALCAR schema IN PLACE
-- (keeps all rows). Only needed for a schema created before v2; a fresh
-- install with 02-05 already contains these changes.
--   * payment methods: CARD is split into DEBIT_CARD and CREDIT_CARD
--     (old CARD payments become DEBIT_CARD)
--   * new view V_INVOICE (printable invoice per rental)
-- Re-runnable. Run as RENTALCAR from the repo root:
--   powershell -NoProfile -ExecutionPolicy Bypass -File db\run_all.ps1 -Upgrade
-- =====================================================================
SET FEEDBACK ON
SET SERVEROUTPUT ON
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

PROMPT == payment methods: CASH, DEBIT_CARD, CREDIT_CARD, BANK_TRANSFER, ONLINE ==
BEGIN
  EXECUTE IMMEDIATE 'ALTER TABLE payment DROP CONSTRAINT ck_payment_method';
EXCEPTION
  WHEN OTHERS THEN
    IF SQLCODE != -2443 THEN RAISE; END IF;   -- ORA-02443: constraint does not exist
END;
/
EXEC DBMS_SESSION.SET_IDENTIFIER('upgrade-v2')
UPDATE payment SET method = 'DEBIT_CARD' WHERE method = 'CARD';
ALTER TABLE payment ADD CONSTRAINT ck_payment_method
  CHECK (method IN ('CASH','DEBIT_CARD','CREDIT_CARD','BANK_TRANSFER','ONLINE'));
COMMIT;
EXEC DBMS_SESSION.CLEAR_IDENTIFIER

PROMPT == views (CREATE OR REPLACE, adds V_INVOICE) ==
@@03_views.sql

PROMPT == recompile anything the changes invalidated ==
EXEC DBMS_UTILITY.COMPILE_SCHEMA(schema => USER, compile_all => FALSE)

DECLARE
  v_invalid NUMBER;
BEGIN
  SELECT COUNT(*) INTO v_invalid FROM user_objects WHERE status <> 'VALID';
  IF v_invalid > 0 THEN
    RAISE_APPLICATION_ERROR(-20099, v_invalid || ' object(s) are INVALID after the upgrade.');
  END IF;
  DBMS_OUTPUT.PUT_LINE('Upgrade v2 complete - all objects VALID.');
END;
/
