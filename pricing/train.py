"""Train the rate predictor on the public car-rental dataset.

    docker compose run --rm -v ./pricing/dataset:/app/dataset:ro -v ./pricing/model:/app/model rc-pricing python train.py

Dataset: data/car-rental-dataset.csv of github.com/yasintpl/car-rental-demand-forecasting
(10,000 Australian rentals 2022-2025; no licence stated, so it is not committed - only the trained model is).

Target: how much the customer paid compared with the car's base rate (DailyRatePaid / BaseRate), on a log
scale, with the yearly price level removed (inflation 2022->2025 is not a date effect we want to learn).
Model: scikit-learn HistGradientBoostingRegressor (gradient-boosted decision trees).
"""
from __future__ import annotations

import json
from datetime import date, datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.inspection import permutation_importance
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.model_selection import train_test_split

from features import CATEGORIES, FEATURES, encode

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "dataset" / "car-rental-dataset.csv"
OUT = ROOT / "model"
SOURCE = "https://github.com/yasintpl/car-rental-demand-forecasting (data/car-rental-dataset.csv)"

# Australian national public holidays in the dataset period (incl. observed days and Easter)
AU_HOLIDAYS = [
    "2022-01-01", "2022-01-03", "2022-01-26", "2022-04-15", "2022-04-18", "2022-04-25", "2022-06-13", "2022-09-22",
    "2022-12-25", "2022-12-26", "2022-12-27",
    "2023-01-01", "2023-01-02", "2023-01-26", "2023-04-07", "2023-04-10", "2023-04-25", "2023-06-12", "2023-12-25",
    "2023-12-26",
    "2024-01-01", "2024-01-26", "2024-03-29", "2024-04-01", "2024-04-25", "2024-06-10", "2024-12-25", "2024-12-26",
    "2025-01-01", "2025-01-27", "2025-04-18", "2025-04-21", "2025-04-25", "2025-06-09", "2025-12-25", "2025-12-26",
]


def load() -> pd.DataFrame:
    df = pd.read_csv(DATA)
    df.columns = [c.strip() for c in df.columns]
    df["Date"] = pd.to_datetime(df["Date"], format="%d/%m/%Y")
    hol = pd.to_datetime(AU_HOLIDAYS).values.astype("datetime64[D]")
    d = df["Date"].values.astype("datetime64[D]")
    nearest = np.abs((d[:, None] - hol[None, :]).astype(int)).min(axis=1)
    out = pd.DataFrame({
        "car_type": df["Type"].str.strip(),
        "fuel": df["Fuel"].str.strip(),
        "customer_type": df["Customer_Type"].str.strip(),
        "channel": df["Booking Channel"].str.strip(),
        "days": df["Days"].astype(int),
        "month": df["Date"].dt.month,
        "dow": df["Date"].dt.dayofweek,
        "holiday": (nearest <= 1).astype(int),     # the holiday itself or the day next to it
        "year": df["Date"].dt.year,
    })
    out = out[out.car_type.isin(CATEGORIES["car_type"]) & out.fuel.isin(CATEGORIES["fuel"])
              & out.customer_type.isin(CATEGORIES["customer_type"]) & out.channel.isin(CATEGORIES["channel"])]
    logm = np.log(df.loc[out.index, "DailyRatePaid"] / df.loc[out.index, "BaseRate"])
    out["target"] = logm - logm.groupby(out["year"]).transform("mean")   # remove the yearly price level
    return out.reset_index(drop=True)


def main():
    df = load()
    X, y = encode(df), df["target"].to_numpy()
    X_tr, X_te, y_tr, y_te, df_tr, df_te = train_test_split(X, y, df, test_size=0.2, random_state=42)

    cat_mask = [f in CATEGORIES for f in FEATURES]
    model = HistGradientBoostingRegressor(categorical_features=cat_mask, max_iter=400, learning_rate=0.05,
                                          max_leaf_nodes=15, min_samples_leaf=40, l2_regularization=1.0,
                                          early_stopping=True, validation_fraction=0.15, random_state=42)
    model.fit(X_tr, y_tr)
    pred = model.predict(X_te)

    def pct_mae(p):     # mean absolute error of the predicted multiplier, in % of the true multiplier
        return float(np.mean(np.abs(np.exp(p - y_te) - 1)) * 100)

    metrics = {
        "rows_total": int(len(df)), "rows_train": int(len(X_tr)), "rows_test": int(len(X_te)),
        "r2": round(float(r2_score(y_te, pred)), 3),
        "mae_log": round(float(mean_absolute_error(y_te, pred)), 4),
        "mae_pct": round(pct_mae(pred), 2),
        "baseline_mae_pct": round(pct_mae(np.full_like(y_te, y_tr.mean())), 2),
        "iterations": int(model.n_iter_),
    }
    imp = permutation_importance(model, X_te, y_te, n_repeats=8, random_state=0)
    importance = sorted(({"feature": f, "importance": round(float(m), 4)} for f, m in zip(FEATURES, imp.importances_mean)),
                        key=lambda r: -r["importance"])

    # what the model learned: average effect of one feature, all other features as in the test rows
    def effect(column, values):
        res = {}
        base = np.exp(model.predict(X_te)).mean()
        for v in values:
            d = df_te.copy()
            d[column] = v
            res[str(v)] = round(float(np.exp(model.predict(encode(d))).mean() / base - 1) * 100, 2)
        return res

    learned = {
        "day_of_week_pct": effect("dow", range(7)),
        "holiday_pct": effect("holiday", [0, 1]),
        "month_pct": effect("month", range(1, 13)),
        "car_type_pct": effect("car_type", CATEGORIES["car_type"]),
        "fuel_pct": effect("fuel", CATEGORIES["fuel"]),
        "customer_type_pct": effect("customer_type", CATEGORIES["customer_type"]),
        "channel_pct": effect("channel", CATEGORIES["channel"]),
    }
    raw = df.assign(m=np.exp(df.target))
    observed = {
        "weekend_vs_weekday_pct": round(float(raw[raw.dow >= 5].m.mean() / raw[raw.dow < 5].m.mean() - 1) * 100, 2),
        "holiday_vs_normal_pct": round(float(raw[raw.holiday == 1].m.mean() / raw[raw.holiday == 0].m.mean() - 1) * 100, 2),
    }

    OUT.mkdir(exist_ok=True)
    joblib.dump(model, OUT / "model.joblib", compress=3)
    meta = {
        "name": "rentalcar-rate-predictor",
        "algorithm": "HistGradientBoostingRegressor (gradient-boosted decision trees, scikit-learn)",
        "target": "log(DailyRatePaid / BaseRate) minus the yearly average",
        "features": FEATURES, "categories": CATEGORIES,
        "dataset": {"source": SOURCE, "rows": int(len(df)), "period": "2022-01-01 .. 2025-12-31",
                    "country": "Australia", "licence": "not stated (dataset not redistributed)"},
        "metrics": metrics, "importance": importance, "learned_effects": learned, "observed_in_data": observed,
        "versions": {"scikit-learn": sklearn.__version__, "pandas": pd.__version__, "numpy": np.__version__},
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    (OUT / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")

    lines = ["# Rate predictor - training report", "",
             f"* Dataset: {SOURCE} - {len(df):,} rentals (Australia, 2022-2025).",
             f"* Model: {meta['algorithm']}, {metrics['iterations']} boosting iterations.",
             f"* Test set ({metrics['rows_test']:,} rentals): R2 = {metrics['r2']}, mean error {metrics['mae_pct']}% "
             f"(always guessing the average: {metrics['baseline_mae_pct']}%).", "",
             "## What the data says", "",
             f"* Weekend vs weekday (raw data): {observed['weekend_vs_weekday_pct']:+.2f}%",
             f"* Public holiday +-1 day vs normal day (raw data): {observed['holiday_vs_normal_pct']:+.2f}%",
             f"* Model, holiday effect: {learned['holiday_pct']['1'] - learned['holiday_pct']['0']:+.2f} points", "",
             "## Feature importance (permutation, R2 drop)", "", "| Feature | Importance |", "|---|---|"]
    lines += [f"| {r['feature']} | {r['importance']} |" for r in importance]
    lines += ["", "## Learned effects (% vs average)", ""]
    for k, v in learned.items():
        lines.append(f"* **{k}**: " + ", ".join(f"{a}: {b:+.1f}%" for a, b in v.items()))
    (OUT / "TRAINING_REPORT.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(json.dumps({"metrics": metrics, "observed": observed, "importance": importance[:5]}, indent=2))
    print("saved", OUT)


if __name__ == "__main__":
    main()
