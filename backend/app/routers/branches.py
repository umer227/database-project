from fastapi import APIRouter, Depends

from . import not_found
from ..db import Db, get_db
from ..schemas import BranchIn, CategoryIn
from ..security import require_roles

router = APIRouter(prefix="/api", tags=["branches & categories"])
MANAGERS = ("ADMIN", "MANAGER")

# ------------------------------------------------------------------ branches
BRANCH_SQL = """
SELECT b.branch_id, b.branch_code, b.name, b.city, b.address, b.phone, b.email, b.opened_on,
       v.total_cars, v.available_cars, v.active_rentals, v.total_rentals,
       (SELECT COUNT(*) FROM employee e WHERE e.branch_id = b.branch_id AND e.is_active = 'Y') AS employees
  FROM branch b JOIN v_branch_revenue v ON v.branch_id = b.branch_id
"""


@router.get("/branches")
def list_branches(db: Db = Depends(get_db)):
    return db.all(BRANCH_SQL + " ORDER BY b.name")


@router.get("/branches/{branch_id}")
def get_branch(branch_id: int, db: Db = Depends(get_db)):
    row = db.one(BRANCH_SQL + " WHERE b.branch_id = :id", {"id": branch_id})
    if not row:
        raise not_found("Branch")
    return row


@router.post("/branches", status_code=201, dependencies=[Depends(require_roles(*MANAGERS))])
def create_branch(body: BranchIn, db: Db = Depends(get_db)):
    new_id = db.insert_returning_id(
        """INSERT INTO branch (branch_code, name, city, address, phone, email, opened_on)
           VALUES (:branch_code, :name, :city, :address, :phone, :email, NVL(:opened_on, TRUNC(SYSDATE)))
           RETURNING branch_id INTO :new_id""",
        body.model_dump(),
    )
    db.commit()
    return get_branch(new_id, db)


@router.put("/branches/{branch_id}", dependencies=[Depends(require_roles(*MANAGERS))])
def update_branch(branch_id: int, body: BranchIn, db: Db = Depends(get_db)):
    n = db.execute(
        """UPDATE branch SET branch_code = :branch_code, name = :name, city = :city, address = :address,
                  phone = :phone, email = :email, opened_on = NVL(:opened_on, opened_on)
            WHERE branch_id = :id""",
        {**body.model_dump(), "id": branch_id},
    )
    if not n:
        raise not_found("Branch")
    db.commit()
    return get_branch(branch_id, db)


@router.delete("/branches/{branch_id}", status_code=204, dependencies=[Depends(require_roles("ADMIN"))])
def delete_branch(branch_id: int, db: Db = Depends(get_db)):
    if not db.execute("DELETE FROM branch WHERE branch_id = :id", {"id": branch_id}):
        raise not_found("Branch")
    db.commit()


# ---------------------------------------------------------------- categories
CATEGORY_SQL = """
SELECT cc.category_id, cc.name, cc.description, cc.daily_rate, cc.late_fee_per_day, cc.deposit_amount, cc.seats,
       (SELECT COUNT(*) FROM car c WHERE c.category_id = cc.category_id AND c.status <> 'RETIRED') AS car_count
  FROM car_category cc
"""


@router.get("/categories")
def list_categories(db: Db = Depends(get_db)):
    return db.all(CATEGORY_SQL + " ORDER BY cc.daily_rate")


@router.get("/categories/{category_id}")
def get_category(category_id: int, db: Db = Depends(get_db)):
    row = db.one(CATEGORY_SQL + " WHERE cc.category_id = :id", {"id": category_id})
    if not row:
        raise not_found("Category")
    return row


@router.post("/categories", status_code=201, dependencies=[Depends(require_roles(*MANAGERS))])
def create_category(body: CategoryIn, db: Db = Depends(get_db)):
    new_id = db.insert_returning_id(
        """INSERT INTO car_category (name, description, daily_rate, late_fee_per_day, deposit_amount, seats)
           VALUES (:name, :description, :daily_rate, :late_fee_per_day, :deposit_amount, :seats)
           RETURNING category_id INTO :new_id""",
        body.model_dump(),
    )
    db.commit()
    return get_category(new_id, db)


@router.put("/categories/{category_id}", dependencies=[Depends(require_roles(*MANAGERS))])
def update_category(category_id: int, body: CategoryIn, db: Db = Depends(get_db)):
    n = db.execute(
        """UPDATE car_category SET name = :name, description = :description, daily_rate = :daily_rate,
                  late_fee_per_day = :late_fee_per_day, deposit_amount = :deposit_amount, seats = :seats
            WHERE category_id = :id""",
        {**body.model_dump(), "id": category_id},
    )
    if not n:
        raise not_found("Category")
    db.commit()
    return get_category(category_id, db)


@router.delete("/categories/{category_id}", status_code=204, dependencies=[Depends(require_roles(*MANAGERS))])
def delete_category(category_id: int, db: Db = Depends(get_db)):
    if not db.execute("DELETE FROM car_category WHERE category_id = :id", {"id": category_id}):
        raise not_found("Category")
    db.commit()
