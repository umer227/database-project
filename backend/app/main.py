"""FastAPI application entry point:  uvicorn app.main:app --port 8000"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

import oracledb
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import settings
from .db import close_pool, get_pool
from .errors import oracle_error_response, oracle_exception_handler
from .routers import auth, branches, cars, people, pricing, rentals, reports

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("rentalcar")


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        get_pool()
        log.info("Oracle pool created for %s@%s", settings.oracle_user, settings.dsn)
    except oracledb.Error as exc:  # start anyway; requests will retry
        log.error("Oracle not reachable at startup: %s", exc)
    yield
    close_pool()


app = FastAPI(
    title="RentalCar API",
    version="1.0.0",
    description="Car rental business REST API backed by Oracle 19c (schema RENTALCAR).",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_exception_handler(oracledb.Error, oracle_exception_handler)


@app.exception_handler(RequestValidationError)
async def validation_handler(request, exc: RequestValidationError):
    problems = []
    for err in exc.errors():
        field = ".".join(str(p) for p in err["loc"] if p not in ("body", "query", "path"))
        msg = err["msg"].replace("Value error, ", "")
        if err["type"] == "string_pattern_mismatch":
            msg = "has an invalid format"
        problems.append(f"{field}: {msg}" if field else msg)
    return JSONResponse(status_code=422, content={"detail": "; ".join(problems)})


@app.get("/api/health", tags=["health"])
def health():
    try:
        pool = get_pool()
        with pool.acquire() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT SYS_CONTEXT('USERENV','CON_NAME'), USER, "
                            "(SELECT version_full FROM product_component_version WHERE ROWNUM = 1) FROM dual")
                con_name, user, version = cur.fetchone()
        return {"status": "ok", "database": "up", "container": con_name, "schema": user, "oracle_version": version}
    except oracledb.Error as exc:
        resp = oracle_error_response(exc)
        return JSONResponse(status_code=503, content={"status": "degraded", "database": "down",
                                                      "detail": resp.body.decode()})


for module in (auth, branches, cars, people, pricing, rentals, reports):
    app.include_router(module.router)
