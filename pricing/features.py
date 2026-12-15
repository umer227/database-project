"""Feature encoding shared by training and the prediction service."""
from __future__ import annotations

import numpy as np

CATEGORIES = {
    "car_type": ["Budget", "Standard", "Premium"],
    "fuel": ["Petrol", "Diesel", "Hybrid", "Electric"],
    "customer_type": ["Personal", "Business"],
    "channel": ["Website", "Mobile App", "Phone", "Walk-in"],
}
FEATURES = ["car_type", "fuel", "customer_type", "channel", "days", "month", "dow", "holiday"]

# RentalCar categories (Oracle CAR_CATEGORY.NAME) -> dataset vehicle class
CATEGORY_TO_TYPE = {"Economy": "Budget", "Compact Sedan": "Standard", "Executive Sedan": "Standard", "Van": "Standard",
                    "SUV": "Premium", "Luxury": "Premium"}
# Oracle CAR.FUEL_TYPE -> dataset fuel
FUEL_MAP = {"PETROL": "Petrol", "DIESEL": "Diesel", "HYBRID": "Hybrid", "ELECTRIC": "Electric", "CNG": "Petrol"}


def encode(rows) -> np.ndarray:
    """rows: pandas DataFrame or list of dicts with the FEATURES keys -> float matrix (categories as codes)."""
    if not hasattr(rows, "columns"):
        import pandas as pd
        rows = pd.DataFrame(rows)
    cols = []
    for f in FEATURES:
        if f in CATEGORIES:
            idx = {v: i for i, v in enumerate(CATEGORIES[f])}
            cols.append(rows[f].map(idx).astype(float).to_numpy())
        else:
            cols.append(rows[f].astype(float).to_numpy())
    return np.column_stack(cols)
