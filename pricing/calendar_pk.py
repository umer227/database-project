"""Pakistan public-holiday calendar used by the rate predictor.

Islamic holidays follow the moon, so their Gregorian dates are the EXPECTED dates (they can move by a day
after moon sighting). Fixed national holidays are exact.
"""
from __future__ import annotations

from datetime import date, timedelta

# expected first day of each Islamic holiday (Pakistan)
ISLAMIC = {
    2025: {"eid_ul_fitr": date(2025, 3, 31), "eid_ul_adha": date(2025, 6, 7), "ashura": date(2025, 7, 5),
           "eid_milad_un_nabi": date(2025, 9, 6)},
    2026: {"eid_ul_fitr": date(2026, 3, 21), "eid_ul_adha": date(2026, 5, 27), "ashura": date(2026, 6, 25),
           "eid_milad_un_nabi": date(2026, 8, 26)},
    2027: {"eid_ul_fitr": date(2027, 3, 10), "eid_ul_adha": date(2027, 5, 17), "ashura": date(2027, 6, 15),
           "eid_milad_un_nabi": date(2027, 8, 15)},
    2028: {"eid_ul_fitr": date(2028, 2, 27), "eid_ul_adha": date(2028, 5, 5), "ashura": date(2028, 6, 3),
           "eid_milad_un_nabi": date(2028, 8, 3)},
}
HOLIDAY_DAYS = {"eid_ul_fitr": 3, "eid_ul_adha": 3, "ashura": 2, "eid_milad_un_nabi": 1}
FIXED = {(2, 5): "Kashmir Day", (3, 23): "Pakistan Day", (5, 1): "Labour Day", (5, 28): "Youm-e-Takbeer",
         (8, 14): "Independence Day", (11, 9): "Iqbal Day", (12, 25): "Quaid-e-Azam Day / Christmas"}
NAMES = {"eid_ul_fitr": "Eid ul Fitr", "eid_ul_adha": "Eid ul Adha", "ashura": "Ashura (9-10 Muharram)",
         "eid_milad_un_nabi": "Eid Milad un Nabi"}
EID_RUSH_DAYS = 3   # days before Eid when people travel home (chand raat rush)


def day_info(d: date) -> dict:
    """Classify one day: event = eid | eid_rush | holiday | weekend | weekday."""
    for key, start in ISLAMIC.get(d.year, {}).items():
        offset = (d - start).days
        if 0 <= offset < HOLIDAY_DAYS[key]:
            is_eid = key.startswith("eid_ul")
            return {"date": d.isoformat(), "event": "eid" if is_eid else "holiday",
                    "name": f"{NAMES[key]} (day {offset + 1}, expected date)", "approximate": True}
        if key.startswith("eid_ul") and -EID_RUSH_DAYS <= offset < 0:
            return {"date": d.isoformat(), "event": "eid_rush", "name": f"Before {NAMES[key]} (travel rush)",
                    "approximate": True}
    if (d.month, d.day) in FIXED:
        return {"date": d.isoformat(), "event": "holiday", "name": FIXED[(d.month, d.day)], "approximate": False}
    if d.weekday() >= 5:
        return {"date": d.isoformat(), "event": "weekend", "name": "Saturday" if d.weekday() == 5 else "Sunday",
                "approximate": False}
    return {"date": d.isoformat(), "event": "weekday", "name": d.strftime("%A"), "approximate": False}


def days_between(start: date, end: date) -> list[dict]:
    """Charged days of a rental: start .. end-1 (at least one day)."""
    n = max(1, (end - start).days)
    return [day_info(start + timedelta(days=i)) for i in range(n)]


def upcoming_events(start: date, days: int = 120) -> list[dict]:
    seen, out = set(), []
    for i in range(days):
        info = day_info(start + timedelta(days=i))
        if info["event"] in ("eid", "holiday") and info["name"].split(" (")[0] not in seen:
            seen.add(info["name"].split(" (")[0])
            out.append(info)
    return out
