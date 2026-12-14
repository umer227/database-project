-- =====================================================================
-- 01_create_user.sql  -  Car Rental project: dedicated schema user
-- Run as SYSDBA from the CDB root (OS authentication):
--   sqlplus / as sysdba @db/01_create_user.sql ORCLPDB RENTALCAR <password>
-- Re-runnable: if the user already exists only the password, quota and
-- privileges are (re)applied. No other user/schema is touched.
-- =====================================================================
SET VERIFY OFF
SET FEEDBACK ON
SET SERVEROUTPUT ON
WHENEVER SQLERROR EXIT SQL.SQLCODE

DEFINE pdb_name     = &1
DEFINE app_user     = &2
DEFINE app_password = &3

PROMPT Switching to pluggable database &pdb_name ...
ALTER SESSION SET CONTAINER = &pdb_name;

DECLARE
  v_count NUMBER;
  v_ts    VARCHAR2(128);
BEGIN
  -- use the PDB's default permanent tablespace (normally USERS)
  SELECT property_value INTO v_ts
    FROM database_properties
   WHERE property_name = 'DEFAULT_PERMANENT_TABLESPACE';

  SELECT COUNT(*) INTO v_count FROM dba_users WHERE username = UPPER('&app_user');

  IF v_count = 0 THEN
    EXECUTE IMMEDIATE 'CREATE USER ' || UPPER('&app_user') ||
                      ' IDENTIFIED BY "&app_password"' ||
                      ' DEFAULT TABLESPACE ' || v_ts ||
                      ' TEMPORARY TABLESPACE TEMP' ||
                      ' QUOTA 500M ON ' || v_ts;
    DBMS_OUTPUT.PUT_LINE('User &app_user created (tablespace ' || v_ts || ').');
  ELSE
    EXECUTE IMMEDIATE 'ALTER USER ' || UPPER('&app_user') ||
                      ' IDENTIFIED BY "&app_password" QUOTA 500M ON ' || v_ts;
    DBMS_OUTPUT.PUT_LINE('User &app_user already existed - password/quota refreshed.');
  END IF;
END;
/

-- Least privilege: only what the application schema needs to own its objects.
GRANT CREATE SESSION   TO &app_user;
GRANT CREATE TABLE     TO &app_user;
GRANT CREATE VIEW      TO &app_user;
GRANT CREATE SEQUENCE  TO &app_user;
GRANT CREATE PROCEDURE TO &app_user;
GRANT CREATE TRIGGER   TO &app_user;

SELECT username, account_status, default_tablespace
  FROM dba_users WHERE username = UPPER('&app_user');

UNDEFINE app_password
EXIT
