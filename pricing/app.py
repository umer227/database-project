"""RentalCar rate predictor service (internal, called by rc-backend).

GET  /health    model loaded?
GET  /info      dataset, metrics, what the model learned, default adjustments
GET  /events    Pakistan holidays / Eid in the next N days
POST /predict   per-day rate for a car between two dates
"""
from __future__ import annotations

import json
import math
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Literal

import joblib
import numpy as np
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, model_validator

from calendar_pk import days_between, day_info, upcoming_events
from features import encode

MODEL_DIR = Path(__file__).resolve().parent / "model"
MODEL = joblib.load(MODEL_DIR / "model.joblib")
META = json.loads((MODEL_DIR / "meta.json").read_text(encoding="utf-8"))

EVENTS = ("weekday", "weekend", "holiday", "eid_rush", "eid")
# manager's business rule on top of the AI (editable on the web page); NOT learned from data
DEFAULT_ADJUSTMENTS = {"weekday": 0, "weekend": 10, "holiday": 15, "eid_rush": 25, "eid": 40}
HOLIDAY_FLAG = {"weekday": 0, "weekend": 0, "holiday": 1, "eid_rush": 1, "eid": 1}

CarType = Literal["Budget", "Standard", "Premium"]
Fuel = Literal["Petrol", "Diesel", "Hybrid", "Electric"]
Customer = Literal["Personal", "Business"]
Channel = Literal["Website", "Mobile App", "Phone", "Walk-in"]

app = FastAPI(title="RentalCar rate predictor", version="1.0.0")


class PredictIn(BaseModel):
    car_type: CarType
    fuel: Fuel = "Petrol"
    customer_type: Customer = "Personal"
    channel: Channel = "Website"
    list_rate: float = Field(gt=0, le=1_000_000)
    start_date: date
    end_date: date
    adjustments: dict[str, float] | None = None

    @model_validator(mode="after")
    def check(self):
        days = (self.end_date - self.start_date).days
        if days < 1:
            raise ValueError("end_date must be after start_date")
        if days > 60:
            raise ValueError("at most 60 days can be predicted at once")
        for k, v in (self.adjustments or {}).items():
            if k not in EVENTS or not -50 <= v <= 200:
                raise ValueError(f"adjustment {k} must be one of {EVENTS} and between -50 and 200 %")
        return self


def _rows(car_type, fuel, customer, channel, days, dates_events):
    return [{"car_type": car_type, "fuel": fuel, "customer_type": customer, "channel": channel, "days": days,
             "month": d.month, "dow": d.weekday(), "holiday": HOLIDAY_FLAG[ev]} for d, ev in dates_events]


@lru_cache(maxsize=256)
def typical_multiplier(car_type: str, fuel: str, days: int, year_start: date) -> float:
    """Average predicted multiplier of this car over a whole year (personal customer, website booking).
    The car's list rate is treated as this 'typical day' price."""
    dates = [year_start + timedelta(days=i) for i in range(365)]
    rows = _rows(car_type, fuel, "Personal", "Website", days, [(d, day_info(d)["event"]) for d in dates])
    return float(np.exp(MODEL.predict(encode(rows))).mean())


@app.get("/health")
def health():
    return {"status": "ok", "model": META["name"], "trained_at": META["trained_at"]}


@app.get("/info")
def info():
    return {**META, "default_adjustments": DEFAULT_ADJUSTMENTS}


@app.get("/events")
def events(start: date | None = None, days: int = 365):
    return upcoming_events(start or date.today(), min(max(days, 1), 800))


@app.post("/predict")
def predict(body: PredictIn):
    adj = {**DEFAULT_ADJUSTMENTS, **(body.adjustments or {})}
    days = days_between(body.start_date, body.end_date)
    n = len(days)
    rows = _rows(body.car_type, body.fuel, body.customer_type, body.channel, n,
                 [(date.fromisoformat(d["date"]), d["event"]) for d in days])
    mult = np.exp(MODEL.predict(encode(rows)))
    typical = typical_multiplier(body.car_type, body.fuel, n, date(body.start_date.year, 1, 1))
    if not math.isfinite(typical) or typical <= 0:
        raise HTTPException(500, "model returned an invalid value")

    out, totals = [], {"list": 0.0, "ai": 0.0, "final": 0.0}
    for d, m in zip(days, mult):
        ai_pct = (m / typical - 1) * 100
        ai_rate = round(body.list_rate * m / typical, -1)
        final = round(ai_rate * (1 + adj[d["event"]] / 100), -1)
        out.append({**d, "ai_change_pct": round(ai_pct, 2), "ai_rate": ai_rate,
                    "adjustment_pct": adj[d["event"]], "final_rate": final})
        totals["list"] += body.list_rate
        totals["ai"] += ai_rate
        totals["final"] += final
    counts = {e: sum(1 for d in days if d["event"] == e) for e in EVENTS}
    return {"days": out, "day_count": n, "event_counts": counts, "adjustments": adj,
            "totals": {k: round(v) for k, v in totals.items()},
            "average_final_rate": round(totals["final"] / n), "list_rate": body.list_rate}
