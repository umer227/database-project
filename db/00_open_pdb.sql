-- =====================================================================
-- 00_open_pdb.sql  -  open the pluggable database (only needed if it is MOUNTED)
-- Run as SYSDBA from the CDB root:
--   set ORACLE_SID=orcl
--   sqlplus / as sysdba @db/00_open_pdb.sql ORCLPDB
-- SAVE STATE makes the PDB open automatically after a database restart.
-- Undo: ALTER PLUGGABLE DATABASE ORCLPDB DISCARD STATE;  (and ... CLOSE IMMEDIATE;)
-- =====================================================================
WHENEVER SQLERROR EXIT SQL.SQLCODE
DEFINE pdb_name = &1
SET VERIFY OFF

DECLARE
  v_mode v$pdbs.open_mode%TYPE;
BEGIN
  SELECT open_mode INTO v_mode FROM v$pdbs WHERE name = UPPER('&pdb_name');
  IF v_mode = 'MOUNTED' THEN
    EXECUTE IMMEDIATE 'ALTER PLUGGABLE DATABASE &pdb_name OPEN';
  END IF;
END;
/
ALTER PLUGGABLE DATABASE &pdb_name SAVE STATE;
SELECT name, open_mode FROM v$pdbs;
EXIT
