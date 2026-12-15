"""AI rate prediction: the car comes from Oracle, the prediction from the rc-pricing model service."""
from __future__ import annotations

import datetime as dt
import json
import urllib.error
import urllib.request
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from . import not_found
from ..config import settings
from ..db import Db, get_db

router = APIRouter(prefix="/api/pricing", tags=["AI rate prediction"])

# Oracle CAR_CATEGORY.NAME / CAR.FUEL_TYPE -> classes the model was trained on
CATEGORY_TO_TYPE = {"Economy": "Budget", "Compact Sedan": "Standard", "Executive Sedan": "Standard", "Van": "Standard",
                    "SUV": "Premium", "Luxury": "Premium"}
FUEL_MAP = {"PETROL": "Petrol", "DIESEL": "Diesel", "HYBRID": "Hybrid", "ELECTRIC": "Electric"}


class PredictIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    car_id: int = Field(gt=0)
    start_date: dt.date
    end_date: dt.date
    customer_type: Literal["Personal", "Business"] = "Personal"
    channel: Literal["Website", "Mobile App", "Phone", "Walk-in"] = "Website"
    adjustments: Optional[dict[str, float]] = None


def _call(path: str, body: dict | None = None):
    req = urllib.request.Request(settings.pricing_url + path, method="POST" if body is not None else "GET",
                                 data=json.dumps(body, default=str).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        try:
            detail = json.loads(e.read()).get("detail")
        except ValueError:
            detail = None
        if isinstance(detail, list):   # pydantic errors of the model service
            detail = "; ".join(d.get("msg", "").replace("Value error, ", "") for d in detail)
        raise HTTPException(e.code if e.code < 500 else 502, detail or "Prediction service error.")
    except (urllib.error.URLError, TimeoutError):
        raise HTTPException(503, "The AI prediction service (rc-pricing) is not reachable.")


@router.get("/info")
def info(_: Db = Depends(get_db)):
    return {**_call("/info"), "events": _call(f"/events?start={dt.date.today()}&days=400")}


@router.post("/predict")
def predict(body: PredictIn, db: Db = Depends(get_db)):
    car = db.one("""
        SELECT c.car_id, c.plate_no, c.make || ' ' || c.model AS car_name, c.model_year, c.fuel_type, c.status,
               cc.name AS category_name, fn_effective_rate(c.car_id) AS list_rate, b.name AS branch_name
          FROM car c JOIN car_category cc ON cc.category_id = c.category_id
                     JOIN branch b ON b.branch_id = c.branch_id
         WHERE c.car_id = :id""", {"id": body.car_id})
    if not car:
        raise not_found("Car")
    result = _call("/predict", {
        "car_type": CATEGORY_TO_TYPE.get(car["category_name"], "Standard"),
        "fuel": FUEL_MAP.get(car["fuel_type"], "Petrol"),
        "customer_type": body.customer_type, "channel": body.channel,
        "list_rate": float(car["list_rate"]),
        "start_date": body.start_date.isoformat(), "end_date": body.end_date.isoformat(),
        "adjustments": body.adjustments,
    })
    return {"car": {**car, "model_class": CATEGORY_TO_TYPE.get(car["category_name"], "Standard")}, **result}
