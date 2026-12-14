-- Run by db/connect.ps1 when an interactive SQL*Plus session starts:
-- readable output settings, then shows where you are connected.
SET LINESIZE 200
SET PAGESIZE 50
SET SERVEROUTPUT ON
SET FEEDBACK ON
COLUMN con_name FORMAT a12
COLUMN schema_user FORMAT a12
SELECT SYS_CONTEXT('USERENV', 'CON_NAME') AS con_name, USER AS schema_user FROM dual;
PROMPT Connected. Try:  SELECT * FROM v_branch_revenue;   or   @db\06_demo_plsql.sql   (EXIT to leave)
