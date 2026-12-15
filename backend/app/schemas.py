"""Request bodies with input validation (Pydantic v2)."""
from __future__ import annotations

import datetime as dt
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

EMAIL = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
PHONE = r"^[0-9+() -]{7,20}$"


class _In(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")


class LoginIn(_In):
    username: str = Field(min_length=1, max_length=30)
    password: str = Field(min_length=1, max_length=100)


class BranchIn(_In):
    branch_code: str = Field(min_length=2, max_length=10, pattern=r"^[A-Za-z0-9]+$")
    name: str = Field(min_length=2, max_length=100)
    city: str = Field(min_length=2, max_length=60)
    address: str = Field(min_length=3, max_length=200)
    phone: str = Field(pattern=PHONE)
    email: Optional[str] = Field(default=None, max_length=120, pattern=EMAIL)
    opened_on: Optional[dt.date] = None


class CategoryIn(_In):
    name: str = Field(min_length=2, max_length=50)
    description: Optional[str] = Field(default=None, max_length=300)
    daily_rate: float = Field(gt=0, le=1_000_000)
    late_fee_per_day: float = Field(ge=0, le=1_000_000)
    deposit_amount: float = Field(default=0, ge=0, le=10_000_000)
    seats: int = Field(ge=2, le=20)


class CarIn(_In):
    category_id: int = Field(gt=0)
    branch_id: int = Field(gt=0)
    plate_no: str = Field(min_length=3, max_length=15, pattern=r"^[A-Za-z0-9 -]+$")
    vin: str = Field(min_length=17, max_length=17, pattern=r"^[A-HJ-NPR-Za-hj-npr-z0-9]{17}$")
    make: str = Field(min_length=1, max_length=40)
    model: str = Field(min_length=1, max_length=40)
    model_year: int = Field(ge=1990, le=2100)
    color: str = Field(min_length=2, max_length=30)
    mileage: int = Field(default=0, ge=0, le=5_000_000)
    fuel_type: Literal["PETROL", "DIESEL", "HYBRID", "ELECTRIC"] = "PETROL"
    transmission: Literal["MANUAL", "AUTOMATIC"] = "MANUAL"
    daily_rate: Optional[float] = Field(default=None, gt=0, le=1_000_000)
    # RENTED / MAINTENANCE are set only by database triggers
    status: Literal["AVAILABLE", "RETIRED"] = "AVAILABLE"


class CustomerIn(_In):
    first_name: str = Field(min_length=1, max_length=50)
    last_name: str = Field(min_length=1, max_length=50)
    email: str = Field(max_length=120, pattern=EMAIL)
    phone: str = Field(pattern=PHONE)
    cnic: str = Field(pattern=r"^[0-9]{5}-[0-9]{7}-[0-9]$")
    license_no: str = Field(min_length=4, max_length=20)
    license_expiry: dt.date
    date_of_birth: dt.date
    address: Optional[str] = Field(default=None, max_length=200)
    city: str = Field(min_length=2, max_length=60)

    @field_validator("date_of_birth")
    @classmethod
    def adult(cls, v: dt.date) -> dt.date:
        today = dt.date.today()
        age = today.year - v.year - ((today.month, today.day) < (v.month, v.day))
        if age < 18:
            raise ValueError("customer must be at least 18 years old")
        if age > 100:
            raise ValueError("date of birth looks wrong")
        return v


class EmployeeIn(_In):
    branch_id: int = Field(gt=0)
    first_name: str = Field(min_length=1, max_length=50)
    last_name: str = Field(min_length=1, max_length=50)
    email: str = Field(max_length=120, pattern=EMAIL)
    phone: str = Field(pattern=PHONE)
    job_role: Literal["ADMIN", "MANAGER", "AGENT", "MECHANIC"]
    hire_date: Optional[dt.date] = None
    salary: float = Field(gt=0, le=10_000_000)
    username: Optional[str] = Field(default=None, min_length=3, max_length=30, pattern=r"^[A-Za-z0-9._-]+$")
    password: Optional[str] = Field(default=None, min_length=8, max_length=100)
    is_active: Literal["Y", "N"] = "Y"


class BookingIn(_In):
    customer_id: int = Field(gt=0)
    car_id: int = Field(gt=0)
    start_date: dt.date
    due_date: dt.date
    discount_pct: float = Field(default=0, ge=0, le=50)
    notes: Optional[str] = Field(default=None, max_length=500)


class MultiBookingIn(_In):
    """Several cars for one customer over the same period, booked in one transaction (all or nothing)."""
    customer_id: int = Field(gt=0)
    car_ids: list[int] = Field(min_length=1, max_length=5)
    start_date: dt.date
    due_date: dt.date
    discount_pct: float = Field(default=0, ge=0, le=50)
    notes: Optional[str] = Field(default=None, max_length=500)

    @field_validator("car_ids")
    @classmethod
    def _distinct_cars(cls, v: list[int]) -> list[int]:
        if any(c <= 0 for c in v):
            raise ValueError("car ids must be positive")
        if len(set(v)) != len(v):
            raise ValueError("the same car is selected twice")
        return v


class ReturnIn(_In):
    return_date: Optional[dt.date] = None
    end_mileage: int = Field(ge=0, le=5_000_000)
    return_branch_id: Optional[int] = Field(default=None, gt=0)
    damage_fee: float = Field(default=0, ge=0, le=10_000_000)
    notes: Optional[str] = Field(default=None, max_length=200)


class CancelIn(_In):
    reason: Optional[str] = Field(default=None, max_length=200)


class PaymentIn(_In):
    rental_id: int = Field(gt=0)
    amount: float = Field(gt=0, le=100_000_000)
    method: Literal["CASH", "DEBIT_CARD", "CREDIT_CARD", "BANK_TRANSFER", "ONLINE"]
    payment_type: Literal["DEPOSIT", "RENTAL", "LATE_FEE", "DAMAGE", "REFUND"]
    notes: Optional[str] = Field(default=None, max_length=300)


class MaintenanceIn(_In):
    car_id: int = Field(gt=0)
    mechanic_id: Optional[int] = Field(default=None, gt=0)
    maint_type: Literal["SERVICE", "REPAIR", "INSPECTION", "TYRES", "BODYWORK", "CLEANING"]
    description: str = Field(min_length=3, max_length=400)
    start_date: dt.date
    end_date: Optional[dt.date] = None
    odometer: Optional[int] = Field(default=None, ge=0)
    cost: float = Field(default=0, ge=0, le=100_000_000)
    status: Literal["SCHEDULED", "IN_PROGRESS"] = "SCHEDULED"


class MaintenanceCompleteIn(_In):
    end_date: Optional[dt.date] = None
    cost: Optional[float] = Field(default=None, ge=0, le=100_000_000)
