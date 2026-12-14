from fastapi import APIRouter, Depends, HTTPException

from ..db import Db, get_db_anonymous
from ..schemas import LoginIn
from ..security import create_token, current_user, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login")
def login(body: LoginIn, db: Db = Depends(get_db_anonymous)):
    user = db.one(
        """SELECT e.employee_id, e.username, e.password_hash, e.job_role, e.branch_id,
                  e.first_name || ' ' || e.last_name AS name, b.name AS branch_name
             FROM employee e JOIN branch b ON b.branch_id = e.branch_id
            WHERE e.username = LOWER(:u) AND e.is_active = 'Y'""",
        {"u": body.username},
    )
    if not user or not verify_password(body.password, user.pop("password_hash")):
        raise HTTPException(status_code=401, detail="Wrong username or password.")
    return {"access_token": create_token(user), "token_type": "bearer", "user": user}


@router.get("/me")
def me(user: dict = Depends(current_user)):
    return user
