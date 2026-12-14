"""Oracle connection pool (python-oracledb THIN mode: no Oracle Client needed)."""
from __future__ import annotations

import datetime as dt
import threading
from typing import Any, Iterator

import oracledb
from fastapi import Depends

from .config import settings
from .security import current_user

_pool: oracledb.ConnectionPool | None = None
_lock = threading.Lock()


def get_pool() -> oracledb.ConnectionPool:
    """Create the pool lazily so the API starts even if Oracle is briefly unavailable."""
    global _pool
    if _pool is None:
        with _lock:
            if _pool is None:
                _pool = oracledb.create_pool(
                    user=settings.oracle_user,
                    password=settings.oracle_password,
                    dsn=settings.dsn,
                    min=1,
                    max=8,
                    increment=1,
                    getmode=oracledb.POOL_GETMODE_TIMEDWAIT,
                    wait_timeout=10_000,
                    ping_interval=60,
                )
    return _pool


def close_pool() -> None:
    global _pool
    if _pool is not None:
        _pool.close(force=True)
        _pool = None


def _convert(value: Any, type_code: Any) -> Any:
    # Oracle DATE -> 'YYYY-MM-DD' when it carries no time part, else ISO timestamp
    if isinstance(value, dt.datetime) and type_code is oracledb.DB_TYPE_DATE:
        if value.hour == value.minute == value.second == 0:
            return value.date().isoformat()
    return value


class Db:
    """Thin helper around one pooled connection (one transaction per request)."""

    def __init__(self, conn: oracledb.Connection):
        self.conn = conn

    def all(self, sql: str, params: dict | list | None = None) -> list[dict]:
        with self.conn.cursor() as cur:
            cur.execute(sql, params or {})
            cols = [(d[0].lower(), d[1]) for d in cur.description]
            return [{c: _convert(v, t) for (c, t), v in zip(cols, row)} for row in cur.fetchall()]

    def one(self, sql: str, params: dict | list | None = None) -> dict | None:
        rows = self.all(sql, params)
        return rows[0] if rows else None

    def scalar(self, sql: str, params: dict | list | None = None) -> Any:
        with self.conn.cursor() as cur:
            cur.execute(sql, params or {})
            row = cur.fetchone()
            return row[0] if row else None

    def execute(self, sql: str, params: dict | list | None = None) -> int:
        with self.conn.cursor() as cur:
            cur.execute(sql, params or {})
            return cur.rowcount

    def insert_returning_id(self, sql: str, params: dict) -> int:
        """sql must end with 'RETURNING <pk> INTO :new_id'."""
        with self.conn.cursor() as cur:
            new_id = cur.var(int)
            cur.execute(sql, {**params, "new_id": new_id})
            return new_id.getvalue()[0]

    def callproc(self, name: str, in_args: list, out_types: list[type]) -> list:
        with self.conn.cursor() as cur:
            outs = [cur.var(t) for t in out_types]
            cur.callproc(name, in_args + outs)
            return [o.getvalue() for o in outs]

    def commit(self) -> None:
        self.conn.commit()


def get_db(user: dict = Depends(current_user)) -> Iterator[Db]:
    """Request-scoped connection. Commits are explicit (db.commit()) in write endpoints;
    anything not committed is rolled back when the connection returns to the pool."""
    pool = get_pool()
    conn = pool.acquire()
    try:
        # shows up in AUDIT_LOG.CHANGED_BY via the fn_audit_user() function
        conn.client_identifier = user["username"]
        yield Db(conn)
    finally:
        try:
            conn.rollback()
        finally:
            pool.release(conn)


def get_db_anonymous() -> Iterator[Db]:
    pool = get_pool()
    conn = pool.acquire()
    try:
        yield Db(conn)
    finally:
        try:
            conn.rollback()
        finally:
            pool.release(conn)
