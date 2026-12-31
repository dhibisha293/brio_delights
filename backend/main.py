import logging
import re
import os
import threading
import time
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional

import httpx
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, EmailStr, Field, field_validator
from supabase import Client, ClientOptions, create_client
from services.ai_service import get_ai_response

logger = logging.getLogger("brio")

load_dotenv()

SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")
SUPABASE_SSL_VERIFY = os.getenv("SUPABASE_SSL_VERIFY", "true").lower() not in ("0", "false", "no")

app = FastAPI(title="Brio Delights API")

# Parse comma-separated or single FRONTEND_ORIGIN
raw_origins = [o.strip().rstrip("/") for o in FRONTEND_ORIGIN.split(",") if o.strip()]
default_origins = [
    "http://localhost:5173",
    "http://localhost:5174",
    "http://localhost:5175",
    "http://localhost:3000",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
    "http://127.0.0.1:5175",
    "http://127.0.0.1:3000",
]
allowed_origins = list(dict.fromkeys(raw_origins + default_origins))

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=r"^https:\/\/.*\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


_SUPABASE_CLIENT: Optional[Client] = None
_SUPABASE_LOCK = threading.Lock()


def get_supabase() -> Client:
    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Supabase is not configured. Copy backend/.env.example to backend/.env and add your project keys.",
        )
    global _SUPABASE_CLIENT
    # Reuse one client so its HTTP connection pool (and TLS session) is shared
    # across requests instead of opening a new connection to Supabase every call.
    if _SUPABASE_CLIENT is None:
        with _SUPABASE_LOCK:
            if _SUPABASE_CLIENT is None:
                _SUPABASE_CLIENT = _new_supabase()
    return _SUPABASE_CLIENT


def _new_supabase() -> Client:
    """A fresh client. Use for auth calls that store a user session (sign-in),
    so the shared service-role client never picks up a user's session."""
    return create_client(
        SUPABASE_URL,
        SUPABASE_SERVICE_ROLE_KEY,
        options=ClientOptions(httpx_client=httpx.Client(verify=SUPABASE_SSL_VERIFY)),
    )


_TOKEN_CACHE: Dict[str, tuple] = {}
_TOKEN_TTL = 300  # seconds


def _user_id_for_token(token: str) -> Optional[str]:
    """Validate a Supabase access token, caching the result for a few minutes
    so every API call doesn't make an extra round trip to Supabase Auth."""
    now = time.monotonic()
    hit = _TOKEN_CACHE.get(token)
    if hit and hit[1] > now:
        return hit[0]
    res = get_supabase().auth.get_user(token)
    uid = res.user.id if res and res.user and res.user.id else None
    if uid:
        if len(_TOKEN_CACHE) > 1000:
            _TOKEN_CACHE.clear()
        _TOKEN_CACHE[token] = (uid, now + _TOKEN_TTL)
    return uid


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=1000)


class ChatOut(BaseModel):
    response: str



class PantryIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    quantity: float = Field(gt=0)
    unit: str = Field(min_length=1, max_length=20)
    cost: float = Field(ge=0)
    purchased_at: date


class PantryOut(BaseModel):
    id: str
    name: str
    quantity: float
    unit: str
    cost: float
    purchased_at: date


class IngredientIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    category: str = Field(min_length=1, max_length=80)
    unit: str = Field(min_length=1, max_length=20)
    minimum_stock: float = Field(ge=0)
    notes: Optional[str] = None


class IngredientOut(IngredientIn):
    id: str
    created_at: str
    current_stock: float = 0.0
    has_unknown_stock: bool = False


class PurchaseIn(BaseModel):
    shop_name: Optional[str] = None
    purchase_date: Optional[date] = None
    quantity: Optional[float] = None
    price: Optional[float] = None
    expiry_date: Optional[date] = None
    notes: Optional[str] = None
    is_opening_stock: bool = False


class PurchaseOut(PurchaseIn):
    id: str
    ingredient_id: str
    remaining_quantity: Optional[float] = None
    created_at: str


class ConsumeIn(BaseModel):
    quantity: float = Field(gt=0)


class RecipeStep(BaseModel):
    step_number: int = Field(ge=1)
    instruction: str = Field(min_length=1, max_length=2000)
    image_url: Optional[str] = None


class RecipeIngredientIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    ingredient_id: Optional[str] = None
    quantity: float = Field(gt=0)
    unit: str = Field(min_length=1, max_length=30)


class RecipeIngredientOut(BaseModel):
    id: str
    ingredient_id: Optional[str] = None
    name: str
    quantity: float
    unit: str
    matched_pantry_id: Optional[str] = None
    estimated_cost: Optional[float] = None


class RecipeIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    category: str = Field(min_length=1, max_length=80)
    image_url: Optional[str] = None
    description: Optional[str] = None
    yield_text: Optional[str] = Field(default=None, max_length=120)
    oven_temp_c: Optional[int] = Field(default=None, ge=0, le=500)
    baking_duration_min: Optional[int] = Field(default=None, ge=0, le=2000)
    oven_mode: Optional[str] = Field(default=None, max_length=80)
    selling_price: Optional[float] = Field(default=None, ge=0)
    notes: Optional[str] = None
    ingredients: List[RecipeIngredientIn] = Field(min_length=1)
    steps: List[RecipeStep] = Field(default_factory=list)


class RecipeOut(BaseModel):
    id: str
    name: str
    category: str
    image_url: Optional[str] = None
    description: Optional[str] = None
    yield_text: Optional[str] = None
    oven_temp_c: Optional[int] = None
    baking_duration_min: Optional[int] = None
    oven_mode: Optional[str] = None
    selling_price: Optional[float] = None
    notes: Optional[str] = None
    ingredients: List[RecipeIngredientOut]
    steps: List[RecipeStep] = Field(default_factory=list)
    estimated_cost: Optional[float] = None
    created_at: str
    updated_at: str


def _auth_error(message: str, code: int = status.HTTP_400_BAD_REQUEST) -> HTTPException:
    return HTTPException(status_code=code, detail=message)




DEFAULT_USER_ID = "a05f8c54-de06-45b1-bb9d-3230254c0d3a"

# Fixed session keys for the two built-in logins (see auth_login).
ADMIN_SESSION_TOKEN = "brio-admin-session"   # ajith: admin, may switch bakeries
OWNER_SESSION_TOKEN = "brio-owner-session"   # dhibi: the main bakery only

_LOGIN_REQUIRED = "Please log in to continue."


def _bearer_token(authorization: Optional[str]) -> str:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization.split(" ", 1)[1].strip()
    return ""


def _current_user_id(
    authorization: Optional[str] = Header(default=None),
    x_bakery_id: Optional[str] = Header(default=None),
) -> str:
    token = _bearer_token(authorization)
    if not token:
        # No login: refuse instead of falling back to the main bakery's data.
        raise _auth_error(_LOGIN_REQUIRED, 401)
    if token == ADMIN_SESSION_TOKEN:
        return x_bakery_id.strip() if x_bakery_id and x_bakery_id.strip() else DEFAULT_USER_ID
    if token == OWNER_SESSION_TOKEN:
        return DEFAULT_USER_ID
    try:
        uid = _user_id_for_token(token)
    except Exception:
        uid = None
    if not uid:
        raise _auth_error("Invalid or expired session. Please log in again.", 401)
    if x_bakery_id and x_bakery_id.strip():
        # Only admins may act on another bakery.
        try:
            prof = get_supabase().table("profiles").select("is_admin").eq("id", uid).limit(1).execute().data
            if prof and prof[0].get("is_admin"):
                return x_bakery_id.strip()
        except Exception:
            pass
    return uid


def _missing_table_error(exc: Exception, table: str) -> HTTPException:
    detail = str(exc)
    logger.exception("%s query failed: %s", table, exc)
    if "PGRST205" in detail or "schema cache" in detail.lower() or "could not find the table" in detail.lower():
        return _auth_error("The pantry/recipes tables are missing. Run backend/schema.sql in the Supabase SQL editor.")
    if "row-level security" in detail.lower() or "42501" in detail:
        return _auth_error("Saving was blocked by database permissions. Run the latest backend/schema.sql in the Supabase SQL editor.")
    return _auth_error("Could not save that. Check the details and try again.")


RECIPE_SELECT_COLS = (
    "id, name, category, image_url, description, yield_text, "
    "oven_temp_c, baking_duration_min, oven_mode, selling_price, notes, steps, "
    "created_at, updated_at, recipe_ingredients(id, ingredient_id, name, quantity, unit)"
)


def _normalize_unit(unit: str) -> str:
    u = unit.strip().lower()
    if u in ("l", "litre", "litres", "liter", "liters"):
        return "litre"
    if u in ("pc", "pcs", "piece", "pieces"):
        return "pieces"
    if u in ("cup", "cups"):
        return "cups"
    return u


def _convert_qty(qty: float, from_unit: str, to_unit: str) -> Optional[float]:
    fu = _normalize_unit(from_unit)
    tu = _normalize_unit(to_unit)
    if fu == tu:
        return qty
    if fu == "g" and tu == "kg":
        return qty / 1000.0
    if fu == "kg" and tu == "g":
        return qty * 1000.0
    if fu == "ml" and tu == "litre":
        return qty / 1000.0
    if fu == "litre" and tu == "ml":
        return qty * 1000.0
    return None


def _pantry_lookup(sb: Client, user_id: str) -> tuple[Dict[str, dict], Dict[str, dict]]:
    """Build optional Pantry lookup maps by id and lowercase name for cost estimation."""
    by_id: Dict[str, dict] = {}
    by_name: Dict[str, dict] = {}

    try:
        ing_res = sb.table("ingredients").select("id, name, unit").eq("user_id", user_id).execute()
        purchases_res = (
            sb.table("ingredient_purchases")
            .select("ingredient_id, quantity, price, purchase_date, created_at")
            .eq("user_id", user_id)
            .order("purchase_date", desc=True)
            .order("created_at", desc=True)
            .execute()
        )
        latest_unit_cost: Dict[str, float] = {}
        for p in purchases_res.data or []:
            iid = p["ingredient_id"]
            if iid in latest_unit_cost:
                continue
            qty = p.get("quantity")
            price = p.get("price")
            if qty is not None and price is not None and float(qty) > 0:
                latest_unit_cost[iid] = float(price) / float(qty)

        for row in ing_res.data or []:
            entry = {
                "id": row["id"],
                "name": row["name"],
                "unit": row["unit"],
                "unit_cost": latest_unit_cost.get(row["id"]),
            }
            by_id[row["id"]] = entry
            by_name[str(row["name"]).strip().lower()] = entry
    except Exception:
        pass

    try:
        legacy_res = (
            sb.table("pantry_items")
            .select("id, name, quantity, unit, cost, purchased_at")
            .eq("user_id", user_id)
            .order("purchased_at", desc=True)
            .execute()
        )
        for row in legacy_res.data or []:
            lname = str(row["name"]).strip().lower()
            qty = float(row["quantity"])
            unit_cost = float(row["cost"]) / qty if qty > 0 else None
            if lname not in by_name:
                by_name[lname] = {
                    "id": None,
                    "name": row["name"],
                    "unit": row["unit"],
                    "unit_cost": unit_cost,
                }
            if row["id"] not in by_id:
                by_id[row["id"]] = by_name[lname]
    except Exception:
        pass

    return by_id, by_name


def _recipe_ingredient_out(
    item: dict, by_id: Dict[str, dict], by_name: Dict[str, dict]
) -> RecipeIngredientOut:
    raw_name = (item.get("name") or "").strip()
    iid = item.get("ingredient_id")
    pantry_entry = None
    if raw_name:
        pantry_entry = by_name.get(raw_name.lower())
    if not pantry_entry and iid:
        pantry_entry = by_id.get(iid)

    display_name = raw_name or (pantry_entry["name"] if pantry_entry else "Unknown")
    qty = float(item["quantity"])
    unit = item["unit"]

    est_cost: Optional[float] = None
    if pantry_entry and pantry_entry.get("unit_cost") is not None:
        converted = _convert_qty(qty, unit, pantry_entry["unit"])
        if converted is not None:
            est_cost = round(converted * pantry_entry["unit_cost"], 2)

    return RecipeIngredientOut(
        id=item["id"],
        ingredient_id=iid,
        name=display_name,
        quantity=qty,
        unit=unit,
        matched_pantry_id=pantry_entry["id"] if pantry_entry else None,
        estimated_cost=est_cost,
    )


def _pantry_out(row: dict) -> PantryOut:
    return PantryOut(
        id=row["id"],
        name=row["name"],
        quantity=float(row["quantity"]),
        unit=row["unit"],
        cost=float(row["cost"]),
        purchased_at=row["purchased_at"],
    )


def _recipe_out(row: dict, by_id: Dict[str, dict], by_name: Dict[str, dict]) -> RecipeOut:
    raw_ingredients = row.get("recipe_ingredients") or []
    ingredients = [_recipe_ingredient_out(item, by_id, by_name) for item in raw_ingredients]
    matched_costs = [i.estimated_cost for i in ingredients if i.estimated_cost is not None]
    total_cost = round(sum(matched_costs), 2) if matched_costs else None

    raw_steps = row.get("steps") or []
    steps: List[RecipeStep] = []
    if isinstance(raw_steps, list):
        for idx, st in enumerate(raw_steps, start=1):
            if isinstance(st, dict) and str(st.get("instruction", "")).strip():
                steps.append(
                    RecipeStep(
                        step_number=int(st.get("step_number") or idx),
                        instruction=str(st["instruction"]).strip(),
                        image_url=st.get("image_url") or None,
                    )
                )

    return RecipeOut(
        id=row["id"],
        name=row["name"],
        category=row.get("category", "Other"),
        image_url=row.get("image_url"),
        description=row.get("description"),
        yield_text=row.get("yield_text"),
        oven_temp_c=row.get("oven_temp_c"),
        baking_duration_min=row.get("baking_duration_min"),
        oven_mode=row.get("oven_mode"),
        selling_price=None if row.get("selling_price") is None else float(row["selling_price"]),
        notes=row.get("notes"),
        ingredients=ingredients,
        steps=steps,
        estimated_cost=total_cost,
        created_at=row.get("created_at", ""),
        updated_at=row.get("updated_at", ""),
    )


@app.api_route("/", methods=["GET", "HEAD"])
def root():
    return {
        "status": "online",
        "service": "Brio Delights API",
        "health": "/health",
        "docs": "/docs",
    }


@app.api_route("/health", methods=["GET", "HEAD"])
def health():
    return {"ok": True, "status": "healthy"}





@app.get("/pantry", response_model=List[PantryOut])
def list_pantry(user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        result = (
            sb.table("pantry_items")
            .select("id, name, quantity, unit, cost, purchased_at")
            .eq("user_id", user_id)
            .order("purchased_at", desc=True)
            .execute()
        )
    except Exception as exc:
        raise _missing_table_error(exc, "pantry_items")
    return [_pantry_out(row) for row in (result.data or [])]


@app.post("/pantry", response_model=PantryOut)
def add_pantry(body: PantryIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        result = (
            sb.table("pantry_items")
            .insert(
                {
                    "user_id": user_id,
                    "name": body.name.strip(),
                    "quantity": body.quantity,
                    "unit": body.unit.strip(),
                    "cost": body.cost,
                    "purchased_at": body.purchased_at.isoformat(),
                }
            )
            .execute()
        )
    except Exception as exc:
        raise _missing_table_error(exc, "pantry_items")
    rows = result.data or []
    if not rows:
        raise _auth_error("Could not save that pantry item.")
    return _pantry_out(rows[0])


@app.delete("/pantry/{item_id}")
def delete_pantry(item_id: str, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        sb.table("pantry_items").delete().eq("id", item_id).eq("user_id", user_id).execute()
    except Exception as exc:
        raise _missing_table_error(exc, "pantry_items")
    return {"ok": True}


def _build_recipe_payload(body: RecipeIn) -> dict:
    steps_payload = [
        {
            "step_number": idx,
            "instruction": step.instruction.strip(),
            "image_url": step.image_url or None,
        }
        for idx, step in enumerate(body.steps, start=1)
        if step.instruction.strip()
    ]
    return {
        "name": body.name.strip(),
        "category": body.category.strip(),
        "image_url": body.image_url or None,
        "description": body.description.strip() if body.description else None,
        "yield_text": body.yield_text.strip() if body.yield_text else None,
        "oven_temp_c": body.oven_temp_c,
        "baking_duration_min": body.baking_duration_min,
        "oven_mode": body.oven_mode.strip() if body.oven_mode else None,
        "selling_price": body.selling_price,
        "notes": body.notes.strip() if body.notes else None,
        "steps": steps_payload,
    }


def _build_ingredient_rows(recipe_id: str, items: List[RecipeIngredientIn], by_name: Dict[str, dict]) -> List[dict]:
    rows = []
    for item in items:
        clean_name = item.name.strip()
        matched = by_name.get(clean_name.lower())
        linked_id = item.ingredient_id or (matched["id"] if matched else None)
        rows.append(
            {
                "recipe_id": recipe_id,
                "ingredient_id": linked_id,
                "name": clean_name,
                "quantity": item.quantity,
                "unit": item.unit.strip(),
            }
        )
    return rows


@app.get("/pantry-prices")
def get_pantry_prices(user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    _, by_name = _pantry_lookup(sb, user_id)
    return [
        {
            "id": entry["id"],
            "name": entry["name"],
            "unit": entry["unit"],
            "unit_cost": entry["unit_cost"],
        }
        for entry in by_name.values()
        if entry.get("unit_cost") is not None
    ]


@app.get("/recipes", response_model=List[RecipeOut])
def list_recipes(user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        result = (
            sb.table("recipes")
            .select(RECIPE_SELECT_COLS)
            .eq("user_id", user_id)
            .order("updated_at", desc=True)
            .execute()
        )
        by_id, by_name = _pantry_lookup(sb, user_id)
    except Exception as exc:
        raise _missing_table_error(exc, "recipes")
    return [_recipe_out(row, by_id, by_name) for row in (result.data or [])]


@app.get("/recipes/{recipe_id}", response_model=RecipeOut)
def get_recipe(recipe_id: str, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        result = (
            sb.table("recipes")
            .select(RECIPE_SELECT_COLS)
            .eq("id", recipe_id)
            .eq("user_id", user_id)
            .maybe_single()
            .execute()
        )
        if not result.data:
            raise _auth_error("Recipe not found", 404)
        by_id, by_name = _pantry_lookup(sb, user_id)
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "recipes")
    return _recipe_out(result.data, by_id, by_name)


@app.post("/recipes", response_model=RecipeOut)
def add_recipe(body: RecipeIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        payload = _build_recipe_payload(body)
        payload["user_id"] = user_id
        created = sb.table("recipes").insert(payload).execute()
        rows = created.data or []
        if not rows:
            raise _auth_error("Could not save that recipe.")
        recipe_id = rows[0]["id"]

        by_id, by_name = _pantry_lookup(sb, user_id)
        ing_rows = _build_ingredient_rows(recipe_id, body.ingredients, by_name)
        sb.table("recipe_ingredients").insert(ing_rows).execute()

        result = (
            sb.table("recipes")
            .select(RECIPE_SELECT_COLS)
            .eq("id", recipe_id)
            .execute()
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "recipes")
    return _recipe_out(result.data[0], by_id, by_name)


@app.put("/recipes/{recipe_id}", response_model=RecipeOut)
def update_recipe(recipe_id: str, body: RecipeIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        payload = _build_recipe_payload(body)
        payload["updated_at"] = datetime.now(timezone.utc).isoformat()
        updated = (
            sb.table("recipes")
            .update(payload)
            .eq("id", recipe_id)
            .eq("user_id", user_id)
            .execute()
        )

        if not updated.data:
            raise _auth_error("Could not find recipe.", 404)

        by_id, by_name = _pantry_lookup(sb, user_id)
        sb.table("recipe_ingredients").delete().eq("recipe_id", recipe_id).execute()
        ing_rows = _build_ingredient_rows(recipe_id, body.ingredients, by_name)
        sb.table("recipe_ingredients").insert(ing_rows).execute()

        result = (
            sb.table("recipes")
            .select(RECIPE_SELECT_COLS)
            .eq("id", recipe_id)
            .execute()
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "recipes")
    return _recipe_out(result.data[0], by_id, by_name)


@app.delete("/recipes/{recipe_id}")
def delete_recipe(recipe_id: str, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        sb.table("recipes").delete().eq("id", recipe_id).eq("user_id", user_id).execute()
    except Exception as exc:
        raise _missing_table_error(exc, "recipes")
    return {"ok": True}


@app.get("/recipes/{recipe_id}/ingredients", response_model=List[RecipeIngredientOut])
def list_recipe_ingredients(recipe_id: str, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        recipe_res = sb.table("recipes").select("id").eq("id", recipe_id).eq("user_id", user_id).maybe_single().execute()
        if not recipe_res.data:
            raise _auth_error("Recipe not found.", 404)

        result = (
            sb.table("recipe_ingredients")
            .select("id, ingredient_id, name, quantity, unit")
            .eq("recipe_id", recipe_id)
            .execute()
        )
        by_id, by_name = _pantry_lookup(sb, user_id)
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "recipe_ingredients")

    return [_recipe_ingredient_out(item, by_id, by_name) for item in (result.data or [])]


@app.post("/recipes/{recipe_id}/ingredients", response_model=RecipeIngredientOut)
def add_recipe_ingredient(recipe_id: str, body: RecipeIngredientIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        recipe_res = sb.table("recipes").select("id").eq("id", recipe_id).eq("user_id", user_id).maybe_single().execute()
        if not recipe_res.data:
            raise _auth_error("Recipe not found.", 404)

        by_id, by_name = _pantry_lookup(sb, user_id)
        row_payload = _build_ingredient_rows(recipe_id, [body], by_name)[0]
        inserted = sb.table("recipe_ingredients").insert(row_payload).execute()

        rows = inserted.data or []
        if not rows:
            raise _auth_error("Could not save recipe ingredient.")

        result = (
            sb.table("recipe_ingredients")
            .select("id, ingredient_id, name, quantity, unit")
            .eq("id", rows[0]["id"])
            .execute()
        )
        item = result.data[0]
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "recipe_ingredients")

    return _recipe_ingredient_out(item, by_id, by_name)


@app.put("/recipes/{recipe_id}/ingredients/{recipe_ingredient_id}", response_model=RecipeIngredientOut)
def update_recipe_ingredient(recipe_id: str, recipe_ingredient_id: str, body: RecipeIngredientIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        recipe_res = sb.table("recipes").select("id").eq("id", recipe_id).eq("user_id", user_id).maybe_single().execute()
        if not recipe_res.data:
            raise _auth_error("Recipe not found.", 404)

        by_id, by_name = _pantry_lookup(sb, user_id)
        clean_name = body.name.strip()
        matched = by_name.get(clean_name.lower())
        linked_id = body.ingredient_id or (matched["id"] if matched else None)

        updated = sb.table("recipe_ingredients").update({
            "ingredient_id": linked_id,
            "name": clean_name,
            "quantity": body.quantity,
            "unit": body.unit.strip(),
        }).eq("id", recipe_ingredient_id).eq("recipe_id", recipe_id).execute()

        rows = updated.data or []
        if not rows:
            raise _auth_error("Could not find recipe ingredient.", 404)

        result = (
            sb.table("recipe_ingredients")
            .select("id, ingredient_id, name, quantity, unit")
            .eq("id", recipe_ingredient_id)
            .execute()
        )
        item = result.data[0]
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "recipe_ingredients")

    return _recipe_ingredient_out(item, by_id, by_name)


@app.delete("/recipes/{recipe_id}/ingredients/{recipe_ingredient_id}")
def delete_recipe_ingredient(recipe_id: str, recipe_ingredient_id: str, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        recipe_res = sb.table("recipes").select("id").eq("id", recipe_id).eq("user_id", user_id).maybe_single().execute()
        if not recipe_res.data:
            raise _auth_error("Recipe not found.", 404)
            
        sb.table("recipe_ingredients").delete().eq("id", recipe_ingredient_id).eq("recipe_id", recipe_id).execute()
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "recipe_ingredients")
        
    return {"ok": True}


# -----------------------------------------------------------------------------

def _ingredient_out(row: dict, current_stock: float = 0.0, has_unknown_stock: bool = False) -> IngredientOut:
    return IngredientOut(
        id=row["id"],
        name=row["name"],
        category=row["category"],
        unit=row["unit"],
        minimum_stock=float(row["minimum_stock"]),
        notes=row.get("notes"),
        created_at=row["created_at"],
        current_stock=current_stock,
        has_unknown_stock=has_unknown_stock,
    )


def _purchase_out(row: dict) -> PurchaseOut:
    return PurchaseOut(
        id=row["id"],
        ingredient_id=row["ingredient_id"],
        shop_name=row.get("shop_name"),
        purchase_date=row.get("purchase_date"),
        quantity=float(row["quantity"]) if row.get("quantity") is not None else None,
        remaining_quantity=float(row["remaining_quantity"]) if row.get("remaining_quantity") is not None else None,
        price=float(row["price"]) if row.get("price") is not None else None,
        expiry_date=row.get("expiry_date"),
        notes=row.get("notes"),
        created_at=row["created_at"],
        is_opening_stock=row.get("is_opening_stock", False),
    )


@app.get("/ingredients", response_model=List[IngredientOut])
def list_ingredients(user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        # Fetch ingredients
        # Fetch ingredients and purchases in parallel (they don't depend on each other)
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(max_workers=2) as pool:
            f_ing = pool.submit(lambda: sb.table("ingredients").select("*").eq("user_id", user_id).order("name").execute())
            f_pur = pool.submit(lambda: sb.table("ingredient_purchases").select("ingredient_id, remaining_quantity").eq("user_id", user_id).execute())
        ingredients = f_ing.result().data or []
        purchases = f_pur.result().data or []

        # Aggregate stock
        stock_map = {}
        unknown_map = {}
        for p in purchases:
            i_id = p["ingredient_id"]
            if p.get("remaining_quantity") is None:
                unknown_map[i_id] = True
            else:
                stock_map[i_id] = stock_map.get(i_id, 0.0) + float(p["remaining_quantity"])

        return [_ingredient_out(row, stock_map.get(row["id"], 0.0), unknown_map.get(row["id"], False)) for row in ingredients]
    except Exception as exc:
        raise _missing_table_error(exc, "ingredients")


@app.post("/ingredients", response_model=IngredientOut)
def add_ingredient(body: IngredientIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        result = sb.table("ingredients").insert({
            "user_id": user_id,
            "name": body.name.strip(),
            "category": body.category.strip(),
            "unit": body.unit.strip(),
            "minimum_stock": body.minimum_stock,
            "notes": body.notes.strip() if body.notes else None
        }).execute()
        rows = result.data or []
        if not rows:
            raise _auth_error("Could not save that ingredient.")
        return _ingredient_out(rows[0])
    except Exception as exc:
        raise _missing_table_error(exc, "ingredients")


@app.put("/ingredients/{item_id}", response_model=IngredientOut)
def update_ingredient(item_id: str, body: IngredientIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        result = sb.table("ingredients").update({
            "name": body.name.strip(),
            "category": body.category.strip(),
            "unit": body.unit.strip(),
            "minimum_stock": body.minimum_stock,
            "notes": body.notes.strip() if body.notes else None
        }).eq("id", item_id).eq("user_id", user_id).execute()
        rows = result.data or []
        if not rows:
            raise _auth_error("Ingredient not found.")
        
        # Recalculate stock for the single item
        purchases_res = sb.table("ingredient_purchases").select("remaining_quantity").eq("ingredient_id", item_id).execute()
        batches = purchases_res.data or []
        stock = sum(float(p["remaining_quantity"]) for p in batches if p.get("remaining_quantity") is not None)
        has_unknown = any(p.get("remaining_quantity") is None for p in batches)
        
        return _ingredient_out(rows[0], stock, has_unknown)
    except Exception as exc:
        raise _missing_table_error(exc, "ingredients")


@app.delete("/ingredients/{item_id}")
def delete_ingredient(item_id: str, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        sb.table("ingredients").delete().eq("id", item_id).eq("user_id", user_id).execute()
    except Exception as exc:
        raise _missing_table_error(exc, "ingredients")
    return {"ok": True}


@app.get("/ingredients/{item_id}/purchases", response_model=List[PurchaseOut])
def list_purchases(item_id: str, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        result = (
            sb.table("ingredient_purchases")
            .select("*")
            .eq("ingredient_id", item_id)
            .eq("user_id", user_id)
            .order("purchase_date", desc=True)
            .order("created_at", desc=True)
            .execute()
        )
        return [_purchase_out(row) for row in (result.data or [])]
    except Exception as exc:
        raise _missing_table_error(exc, "ingredient_purchases")


@app.post("/ingredients/{item_id}/purchases", response_model=PurchaseOut)
def add_purchase(item_id: str, body: PurchaseIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        result = sb.table("ingredient_purchases").insert({
            "ingredient_id": item_id,
            "user_id": user_id,
            "shop_name": body.shop_name.strip() if body.shop_name else None,
            "purchase_date": body.purchase_date.isoformat() if body.purchase_date else date.today().isoformat(),
            "quantity": body.quantity,
            "remaining_quantity": body.quantity,
            "price": body.price,
            "expiry_date": body.expiry_date.isoformat() if body.expiry_date else None,
            "notes": body.notes.strip() if body.notes else None,
            "is_opening_stock": body.is_opening_stock
        }).execute()
        rows = result.data or []
        if not rows:
            raise _auth_error("Could not save that purchase.")
        return _purchase_out(rows[0])
    except Exception as exc:
        raise _missing_table_error(exc, "ingredient_purchases")


@app.put("/ingredients/{item_id}/purchases/{purchase_id}", response_model=PurchaseOut)
def update_purchase(item_id: str, purchase_id: str, body: PurchaseIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        result = sb.table("ingredient_purchases").update({
            "shop_name": body.shop_name.strip() if body.shop_name else None,
            "purchase_date": body.purchase_date.isoformat() if body.purchase_date else date.today().isoformat(),
            "quantity": body.quantity,
            "remaining_quantity": body.quantity, # when updating an opening stock, remaining should be set to the initial quantity
            "price": body.price,
            "expiry_date": body.expiry_date.isoformat() if body.expiry_date else None,
            "notes": body.notes.strip() if body.notes else None,
        }).eq("id", purchase_id).eq("ingredient_id", item_id).eq("user_id", user_id).execute()
        rows = result.data or []
        if not rows:
            raise _auth_error("Purchase not found or could not update.")
        return _purchase_out(rows[0])
    except Exception as exc:
        raise _missing_table_error(exc, "ingredient_purchases")


@app.post("/ingredients/{item_id}/consume")
def consume_ingredient(item_id: str, body: ConsumeIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        # FIFO Logic: fetch purchases with remaining_quantity > 0 ordered by oldest date first
        result = (
            sb.table("ingredient_purchases")
            .select("id, remaining_quantity")
            .eq("ingredient_id", item_id)
            .eq("user_id", user_id)
            .gt("remaining_quantity", 0)
            .order("purchase_date")
            .order("created_at")
            .execute()
        )
        
        batches = result.data or []
        remaining_to_consume = body.quantity
        
        # Calculate if we have enough total stock
        total_available = sum(float(b["remaining_quantity"]) for b in batches)
        if total_available < remaining_to_consume:
            raise _auth_error(f"Not enough stock. Available: {total_available}, Requested: {remaining_to_consume}")

        for batch in batches:
            if remaining_to_consume <= 0:
                break
                
            batch_qty = float(batch["remaining_quantity"])
            if batch_qty <= remaining_to_consume:
                # Consume entire batch
                sb.table("ingredient_purchases").update({"remaining_quantity": 0}).eq("id", batch["id"]).execute()
                remaining_to_consume -= batch_qty
            else:
                # Consume partial batch
                new_qty = batch_qty - remaining_to_consume
                sb.table("ingredient_purchases").update({"remaining_quantity": new_qty}).eq("id", batch["id"]).execute()
                remaining_to_consume = 0

        return {"ok": True}
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "ingredient_purchases")


# -----------------------------------------------------------------------------
# ORDERS MODULE
# -----------------------------------------------------------------------------

class OrderIn(BaseModel):
    customer_name: str = Field(min_length=1, max_length=100)
    customer_phone: Optional[str] = None
    product_type: str = Field(min_length=1, max_length=50)
    product_name: str = Field(min_length=1, max_length=100)
    flavour: Optional[str] = None
    quantity: str = Field(min_length=1, max_length=50)
    price: float = Field(ge=0)
    order_date: date
    delivery_date: Optional[date] = None
    delivery_time: Optional[str] = Field(default=None, max_length=10)  # "HH:MM", optional
    status: str = Field(default="Completed")
    payment_status: str = Field(default="Paid")
    advance_amount: Optional[float] = Field(default=None, ge=0)
    shop_name: Optional[str] = None
    offer_id: Optional[str] = None
    offer_name: Optional[str] = None
    notes: Optional[str] = None

class OrderOut(OrderIn):
    id: str
    created_at: str
    updated_at: str

def _order_out(row: dict) -> OrderOut:
    return OrderOut(
        id=row["id"],
        customer_name=row["customer_name"],
        customer_phone=row.get("customer_phone"),
        product_type=row["product_type"],
        product_name=row["product_name"],
        flavour=row.get("flavour"),
        quantity=row["quantity"],
        price=float(row["price"]),
        order_date=row["order_date"],
        delivery_date=row.get("delivery_date"),
        delivery_time=row.get("delivery_time") or None,
        status=row["status"],
        payment_status=row["payment_status"],
        advance_amount=float(row["advance_amount"]) if row.get("advance_amount") is not None else None,
        shop_name=row.get("shop_name"),
        offer_id=row.get("offer_id"),
        offer_name=row.get("offer_name"),
        notes=row.get("notes"),
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )

def _write_order(build, row: dict):
    """Run an orders insert/update. If the delivery_time column hasn't been added
    to the database yet, save the order without it instead of failing."""
    try:
        return build(row).execute()
    except Exception as exc:
        if "delivery_time" in str(exc) and "delivery_time" in row:
            logger.warning("orders.delivery_time column missing; run backend/schema.sql. Saving without it.")
            row = {k: v for k, v in row.items() if k != "delivery_time"}
            return build(row).execute()
        raise


@app.get("/orders", response_model=List[OrderOut])
def list_orders(user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        result = sb.table("orders").select("*").eq("user_id", user_id).order("order_date", desc=True).order("created_at", desc=True).execute()
        return [_order_out(row) for row in (result.data or [])]
    except Exception as exc:
        raise _missing_table_error(exc, "orders")

@app.post("/orders", response_model=OrderOut)
def add_order(body: OrderIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        if body.advance_amount is not None and body.advance_amount > body.price:
            raise _auth_error("Advance amount cannot be greater than the total price.")
        result = _write_order(lambda row: sb.table("orders").insert(row), {
            "user_id": user_id,
            "customer_name": body.customer_name.strip(),
            "customer_phone": body.customer_phone.strip() if body.customer_phone else None,
            "product_type": body.product_type.strip(),
            "product_name": body.product_name.strip(),
            "flavour": body.flavour.strip() if body.flavour else None,
            "quantity": body.quantity.strip(),
            "price": body.price,
            "order_date": body.order_date.isoformat(),
            "delivery_date": body.delivery_date.isoformat() if body.delivery_date else None,
            "delivery_time": (body.delivery_time or "").strip() or None,
            "status": body.status,
            "payment_status": body.payment_status,
            "advance_amount": body.advance_amount,
            "shop_name": body.shop_name.strip() if body.shop_name else None,
            "offer_id": body.offer_id,
            "offer_name": body.offer_name.strip() if body.offer_name else None,
            "notes": body.notes.strip() if body.notes else None
        })
        rows = result.data or []
        if not rows:
            raise _auth_error("Could not save that order.")
        return _order_out(rows[0])
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "orders")

@app.get("/orders/{order_id}", response_model=OrderOut)
def get_order(order_id: str, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        result = sb.table("orders").select("*").eq("id", order_id).eq("user_id", user_id).maybe_single().execute()
        if not result.data:
            raise _auth_error("Order not found.", 404)
        return _order_out(result.data)
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "orders")

@app.put("/orders/{order_id}", response_model=OrderOut)
def update_order(order_id: str, body: OrderIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        if body.advance_amount is not None and body.advance_amount > body.price:
            raise _auth_error("Advance amount cannot be greater than the total price.")
        result = _write_order(lambda row: sb.table("orders").update(row).eq("id", order_id).eq("user_id", user_id), {
            "customer_name": body.customer_name.strip(),
            "customer_phone": body.customer_phone.strip() if body.customer_phone else None,
            "product_type": body.product_type.strip(),
            "product_name": body.product_name.strip(),
            "flavour": body.flavour.strip() if body.flavour else None,
            "quantity": body.quantity.strip(),
            "price": body.price,
            "order_date": body.order_date.isoformat(),
            "delivery_date": body.delivery_date.isoformat() if body.delivery_date else None,
            "delivery_time": (body.delivery_time or "").strip() or None,
            "status": body.status,
            "payment_status": body.payment_status,
            "advance_amount": body.advance_amount,
            "shop_name": body.shop_name.strip() if body.shop_name else None,
            "offer_id": body.offer_id,
            "offer_name": body.offer_name.strip() if body.offer_name else None,
            "notes": body.notes.strip() if body.notes else None,
            "updated_at": "now()"
        })
        rows = result.data or []
        if not rows:
            raise _auth_error("Order not found or could not update.")
        return _order_out(rows[0])
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "orders")

@app.delete("/orders/{order_id}")
def delete_order(order_id: str, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        sb.table("orders").delete().eq("id", order_id).eq("user_id", user_id).execute()
    except Exception as exc:
        raise _missing_table_error(exc, "orders")
    return {"ok": True}

# -----------------------------------------------------------------------------
# AI CHAT MODULE
# -----------------------------------------------------------------------------

@app.post("/ai/chat", response_model=ChatOut)
async def chat_with_ai(body: ChatIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        # Fetch basic context for the user
        user_result = sb.table("profiles").select("display_name, bakery_name").eq("id", user_id).maybe_single().execute()
        user_data = user_result.data or {}
        bakery_name = user_data.get("bakery_name", "your bakery")
        display_name = user_data.get("display_name", "user")

        context = f"User Name: {display_name}. Bakery Name: {bakery_name}."

        response_text = await get_ai_response(body.message, context)
        return ChatOut(response=response_text)
    except HTTPException:
        raise
    except Exception as exc:
        raise _auth_error(f"Failed to get AI response: {exc}")


# -----------------------------------------------------------------------------
# CUSTOMERS MODULE
# -----------------------------------------------------------------------------

import base64
import json as _json
import re as _re

class CustomerIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    phone: str = Field(min_length=7, max_length=20)
    email: Optional[str] = Field(default=None, max_length=120)
    address: Optional[str] = Field(default=None, max_length=300)
    notes: Optional[str] = Field(default=None, max_length=500)

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: str) -> str:
        cleaned = v.strip()
        digits = _re.sub(r"\D", "", cleaned)
        if len(digits) < 7 or len(digits) > 15 or not _re.match(r"^[+\d\s\-()]+$", cleaned):
            raise ValueError("Enter a valid phone number (7–15 digits).")
        return cleaned


class CustomerOut(BaseModel):
    id: str
    name: str
    phone: str = ""
    email: Optional[str] = None
    address: Optional[str] = None
    notes: Optional[str] = None
    created_at: str
    updated_at: str
    source: str = "saved"
    order_count: int = 0
    total_spent: float = 0.0
    last_order_date: Optional[str] = None


def _encode_order_customer_id(name: str, phone: str) -> str:
    payload = _json.dumps({"n": name, "p": phone}, separators=(",", ":")).encode("utf-8")
    token = base64.urlsafe_b64encode(payload).decode("ascii").rstrip("=")
    return f"order-{token}"


def _decode_order_customer_id(customer_id: str) -> Optional[tuple[str, str]]:
    if not customer_id.startswith("order-"):
        return None
    token = customer_id[len("order-"):]
    padding = "=" * (-len(token) % 4)
    try:
        data = _json.loads(base64.urlsafe_b64decode(token + padding).decode("utf-8"))
        return str(data.get("n", "")), str(data.get("p", ""))
    except Exception:
        return None


def _customer_out(
    row: dict,
    source: str = "saved",
    order_count: int = 0,
    total_spent: float = 0.0,
    last_order_date: Optional[str] = None,
) -> CustomerOut:
    return CustomerOut(
        id=row["id"],
        name=row["name"],
        phone=row.get("phone") or "",
        email=row.get("email"),
        address=row.get("address"),
        notes=row.get("notes"),
        created_at=row["created_at"],
        updated_at=row["updated_at"],
        source=source,
        order_count=order_count,
        total_spent=round(total_spent, 2),
        last_order_date=last_order_date,
    )

@app.get("/customers", response_model=List[CustomerOut])
def list_customers(q: Optional[str] = None, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        result = sb.table("customers").select("*").eq("user_id", user_id).order("created_at", desc=True).execute()
        saved_rows = result.data or []

        orders_rows = []
        try:
            orders_res = (
                sb.table("orders")
                .select("id, customer_name, customer_phone, price, order_date, created_at")
                .eq("user_id", user_id)
                .order("order_date", desc=True)
                .execute()
            )
            orders_rows = orders_res.data or []
        except Exception:
            orders_rows = []

        matched_order_ids: set[str] = set()
        rows: List[CustomerOut] = []

        for r in saved_rows:
            c_name = (r.get("name") or "").strip().lower()
            c_phone = _re.sub(r"\D", "", r.get("phone") or "")
            c_orders = []
            for o in orders_rows:
                o_phone = _re.sub(r"\D", "", o.get("customer_phone") or "")
                o_name = (o.get("customer_name") or "").strip().lower()
                if (c_phone and o_phone and c_phone == o_phone) or (c_name and o_name == c_name):
                    c_orders.append(o)
                    if o.get("id"):
                        matched_order_ids.add(o["id"])

            total_spent = sum(float(o.get("price") or 0) for o in c_orders)
            last_date = max((str(o.get("order_date") or "") for o in c_orders), default=None) or None
            rows.append(
                _customer_out(
                    r,
                    source="saved",
                    order_count=len(c_orders),
                    total_spent=total_spent,
                    last_order_date=last_date,
                )
            )

        # Group remaining orders not linked to a saved customer
        order_groups: Dict[str, dict] = {}
        for o in orders_rows:
            if o.get("id") and o["id"] in matched_order_ids:
                continue
            raw_name = (o.get("customer_name") or "").strip()
            raw_phone = (o.get("customer_phone") or "").strip()
            if not raw_name and not raw_phone:
                continue
            digits = _re.sub(r"\D", "", raw_phone)
            key = f"p:{digits}" if len(digits) >= 7 else f"n:{raw_name.lower()}"
            grp = order_groups.get(key)
            o_date = str(o.get("order_date") or "")
            o_created = str(o.get("created_at") or o_date)
            if not grp:
                order_groups[key] = {
                    "name": raw_name or raw_phone,
                    "phone": raw_phone,
                    "order_count": 1,
                    "total_spent": float(o.get("price") or 0),
                    "last_order_date": o_date or None,
                    "created_at": o_created,
                }
            else:
                grp["order_count"] += 1
                grp["total_spent"] += float(o.get("price") or 0)
                if o_date and (not grp["last_order_date"] or o_date > grp["last_order_date"]):
                    grp["last_order_date"] = o_date
                if raw_phone and not grp["phone"]:
                    grp["phone"] = raw_phone

        for grp in order_groups.values():
            rows.append(
                CustomerOut(
                    id=_encode_order_customer_id(grp["name"], grp["phone"]),
                    name=grp["name"],
                    phone=grp["phone"],
                    created_at=grp["created_at"],
                    updated_at=grp["created_at"],
                    source="order",
                    order_count=grp["order_count"],
                    total_spent=round(grp["total_spent"], 2),
                    last_order_date=grp["last_order_date"],
                )
            )

        if q and q.strip():
            term = q.strip().lower()
            rows = [
                r for r in rows
                if term in r.name.lower() or term in r.phone.lower() or (r.email and term in r.email.lower())
            ]
        return rows
    except Exception as exc:
        raise _missing_table_error(exc, "customers")

@app.post("/customers", response_model=CustomerOut)
def add_customer(body: CustomerIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        result = sb.table("customers").insert({
            "user_id": user_id,
            "name": body.name.strip(),
            "phone": body.phone.strip(),
            "email": body.email.strip() if body.email else None,
            "address": body.address.strip() if body.address else None,
            "notes": body.notes.strip() if body.notes else None,
        }).execute()
        rows = result.data or []
        if not rows:
            raise _auth_error("Could not save customer.")
        return _customer_out(rows[0])
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "customers")

@app.put("/customers/{customer_id}", response_model=CustomerOut)
def update_customer(customer_id: str, body: CustomerIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        result = sb.table("customers").update({
            "name": body.name.strip(),
            "phone": body.phone.strip(),
            "email": body.email.strip() if body.email else None,
            "address": body.address.strip() if body.address else None,
            "notes": body.notes.strip() if body.notes else None,
            "updated_at": "now()",
        }).eq("id", customer_id).eq("user_id", user_id).execute()
        rows = result.data or []
        if not rows:
            raise _auth_error("Customer not found.", 404)
        return _customer_out(rows[0])
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "customers")

@app.delete("/customers/{customer_id}")
def delete_customer(customer_id: str, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        sb.table("customers").delete().eq("id", customer_id).eq("user_id", user_id).execute()
    except Exception as exc:
        raise _missing_table_error(exc, "customers")
    return {"ok": True}

@app.get("/customers/{customer_id}/orders", response_model=List[OrderOut])
def get_customer_orders(customer_id: str, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        decoded = _decode_order_customer_id(customer_id)
        if decoded is not None:
            raw_name, raw_phone = decoded
            c_name = raw_name.strip().lower()
            c_phone = _re.sub(r"\D", "", raw_phone or "")
        else:
            cust = sb.table("customers").select("*").eq("id", customer_id).eq("user_id", user_id).maybe_single().execute()
            if not cust.data:
                raise _auth_error("Customer not found.", 404)
            c_name = (cust.data["name"] or "").strip().lower()
            c_phone = _re.sub(r"\D", "", cust.data["phone"] or "")

        orders_res = sb.table("orders").select("*").eq("user_id", user_id).order("order_date", desc=True).execute()
        matched = []
        for row in (orders_res.data or []):
            o_phone = _re.sub(r"\D", "", row.get("customer_phone") or "")
            o_name = (row.get("customer_name") or "").strip().lower()
            if (c_phone and o_phone and c_phone == o_phone) or (c_name and o_name == c_name):
                matched.append(_order_out(row))
        return matched
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "customers")


# -----------------------------------------------------------------------------
# EXPENSES MODULE
# -----------------------------------------------------------------------------

class ExpenseIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    category: str = Field(min_length=1, max_length=60)
    amount: float = Field(ge=0)
    expense_date: date
    notes: Optional[str] = Field(default=None, max_length=500)

class ExpenseOut(ExpenseIn):
    id: str
    created_at: str
    updated_at: str

def _expense_out(row: dict) -> ExpenseOut:
    return ExpenseOut(
        id=row["id"],
        title=row["title"],
        category=row["category"],
        amount=float(row["amount"]),
        expense_date=row["expense_date"],
        notes=row.get("notes"),
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )

@app.get("/expenses", response_model=List[ExpenseOut])
def list_expenses(
    category: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    user_id: str = Depends(_current_user_id),
):
    sb = get_supabase()
    try:
        query = sb.table("expenses").select("*").eq("user_id", user_id)
        if category and category.strip() and category.strip().lower() != "all":
            query = query.eq("category", category.strip())
        if start_date:
            query = query.gte("expense_date", start_date.isoformat())
        if end_date:
            query = query.lte("expense_date", end_date.isoformat())
        result = query.order("expense_date", desc=True).order("created_at", desc=True).execute()
        return [_expense_out(r) for r in (result.data or [])]
    except Exception as exc:
        raise _missing_table_error(exc, "expenses")

@app.post("/expenses", response_model=ExpenseOut)
def add_expense(body: ExpenseIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        result = sb.table("expenses").insert({
            "user_id": user_id,
            "title": body.title.strip(),
            "category": body.category.strip(),
            "amount": body.amount,
            "expense_date": body.expense_date.isoformat(),
            "notes": body.notes.strip() if body.notes else None,
        }).execute()
        rows = result.data or []
        if not rows:
            raise _auth_error("Could not save expense.")
        return _expense_out(rows[0])
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "expenses")

@app.put("/expenses/{expense_id}", response_model=ExpenseOut)
def update_expense(expense_id: str, body: ExpenseIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        result = sb.table("expenses").update({
            "title": body.title.strip(),
            "category": body.category.strip(),
            "amount": body.amount,
            "expense_date": body.expense_date.isoformat(),
            "notes": body.notes.strip() if body.notes else None,
            "updated_at": "now()",
        }).eq("id", expense_id).eq("user_id", user_id).execute()
        rows = result.data or []
        if not rows:
            raise _auth_error("Expense not found.", 404)
        return _expense_out(rows[0])
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "expenses")

@app.delete("/expenses/{expense_id}")
def delete_expense(expense_id: str, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        sb.table("expenses").delete().eq("id", expense_id).eq("user_id", user_id).execute()
    except Exception as exc:
        raise _missing_table_error(exc, "expenses")
    return {"ok": True}


# -----------------------------------------------------------------------------
# SETTINGS MODULE
# -----------------------------------------------------------------------------

class SettingsIn(BaseModel):
    display_name: str = Field(min_length=1, max_length=100)
    bakery_name: str = Field(min_length=1, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=25)
    email: Optional[str] = Field(default=None, max_length=120)
    address: Optional[str] = Field(default=None, max_length=300)
    gst_number: Optional[str] = Field(default=None, max_length=30)
    tax_rate: float = Field(default=0, ge=0, le=100)
    currency: str = Field(default="INR", min_length=1, max_length=10)
    invoice_prefix: str = Field(default="BRIO-", min_length=1, max_length=20)
    theme_preference: str = Field(default="system")
    notifications_enabled: bool = Field(default=True)

class SettingsOut(SettingsIn):
    id: str

@app.get("/settings", response_model=SettingsOut)
def get_settings(user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        res = sb.table("profiles").select("*").eq("id", user_id).maybe_single().execute()
        raw = res.data[0] if isinstance(res.data, list) and res.data else res.data
        row = raw if isinstance(raw, dict) else {}
        return SettingsOut(
            id=user_id,
            display_name=row.get("display_name") or "Baker",
            bakery_name=row.get("bakery_name") or "Brio Delights",
            phone=row.get("phone"),
            email=row.get("email"),
            address=row.get("address"),
            gst_number=row.get("gst_number"),
            tax_rate=float(row.get("tax_rate") or 0),
            currency=row.get("currency") or "INR",
            invoice_prefix=row.get("invoice_prefix") or "BRIO-",
            theme_preference=row.get("theme_preference") or "system",
            notifications_enabled=bool(row.get("notifications_enabled", True)),
        )
    except Exception as exc:
        raise _missing_table_error(exc, "profiles")

@app.put("/settings", response_model=SettingsOut)
def update_settings(body: SettingsIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    payload = {
        "id": user_id,
        "display_name": body.display_name.strip(),
        "bakery_name": body.bakery_name.strip(),
        "phone": body.phone.strip() if body.phone else None,
        "email": body.email.strip() if body.email else None,
        "address": body.address.strip() if body.address else None,
        "gst_number": body.gst_number.strip() if body.gst_number else None,
        "tax_rate": body.tax_rate,
        "currency": body.currency.strip().upper(),
        "invoice_prefix": body.invoice_prefix.strip(),
        "theme_preference": body.theme_preference,
        "notifications_enabled": body.notifications_enabled,
        "updated_at": "now()",
    }
    try:
        res = sb.table("profiles").upsert(payload).execute()
        row = (res.data or [payload])[0]
        return SettingsOut(
            id=user_id,
            display_name=row.get("display_name", body.display_name),
            bakery_name=row.get("bakery_name", body.bakery_name),
            phone=row.get("phone"),
            email=row.get("email"),
            address=row.get("address"),
            gst_number=row.get("gst_number"),
            tax_rate=float(row.get("tax_rate") or 0),
            currency=row.get("currency") or "INR",
            invoice_prefix=row.get("invoice_prefix") or "BRIO-",
            theme_preference=row.get("theme_preference") or "system",
            notifications_enabled=bool(row.get("notifications_enabled", True)),
        )
    except Exception as exc:
        raise _missing_table_error(exc, "profiles")


# -----------------------------------------------------------------------------
# OFFERS MODULE
# -----------------------------------------------------------------------------

class OfferIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    offer_type: str = Field(default="percent")  # percent | flat | combo
    discount_value: float = Field(default=0, ge=0)
    combo_price: float = Field(default=0, ge=0)
    combo_cost: float = Field(default=0, ge=0)
    applies_to: str = Field(default="all")
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    is_active: bool = Field(default=True)

class OfferOut(OfferIn):
    id: str
    created_at: str
    updated_at: str

def _offer_out(row: dict) -> OfferOut:
    return OfferOut(
        id=row["id"],
        name=row["name"],
        offer_type=row.get("offer_type") or "percent",
        discount_value=float(row.get("discount_value") or 0),
        combo_price=float(row.get("combo_price") or 0),
        combo_cost=float(row.get("combo_cost") or 0),
        applies_to=row.get("applies_to") or "all",
        start_date=row.get("start_date"),
        end_date=row.get("end_date"),
        is_active=bool(row.get("is_active", True)),
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )

@app.get("/offers", response_model=List[OfferOut])
def list_offers(user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        res = sb.table("offers").select("*").eq("user_id", user_id).order("created_at", desc=True).execute()
        return [_offer_out(r) for r in (res.data or [])]
    except Exception as exc:
        raise _missing_table_error(exc, "offers")

@app.post("/offers", response_model=OfferOut)
def add_offer(body: OfferIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        res = sb.table("offers").insert({
            "user_id": user_id,
            "name": body.name.strip(),
            "offer_type": body.offer_type,
            "discount_value": body.discount_value,
            "combo_price": body.combo_price,
            "combo_cost": body.combo_cost,
            "applies_to": body.applies_to,
            "start_date": body.start_date.isoformat() if body.start_date else None,
            "end_date": body.end_date.isoformat() if body.end_date else None,
            "is_active": body.is_active,
        }).execute()
        rows = res.data or []
        if not rows:
            raise _auth_error("Could not save offer.")
        return _offer_out(rows[0])
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "offers")

@app.put("/offers/{offer_id}", response_model=OfferOut)
def update_offer(offer_id: str, body: OfferIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        res = sb.table("offers").update({
            "name": body.name.strip(),
            "offer_type": body.offer_type,
            "discount_value": body.discount_value,
            "combo_price": body.combo_price,
            "combo_cost": body.combo_cost,
            "applies_to": body.applies_to,
            "start_date": body.start_date.isoformat() if body.start_date else None,
            "end_date": body.end_date.isoformat() if body.end_date else None,
            "is_active": body.is_active,
            "updated_at": "now()",
        }).eq("id", offer_id).eq("user_id", user_id).execute()
        rows = res.data or []
        if not rows:
            raise _auth_error("Offer not found.", 404)
        return _offer_out(rows[0])
    except HTTPException:
        raise
    except Exception as exc:
        raise _missing_table_error(exc, "offers")

@app.delete("/offers/{offer_id}")
def delete_offer(offer_id: str, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        sb.table("offers").delete().eq("id", offer_id).eq("user_id", user_id).execute()
    except Exception as exc:
        raise _missing_table_error(exc, "offers")
    return {"ok": True}


@app.get("/dashboard-summary")
def get_dashboard_summary(user_id: str = Depends(_current_user_id)):
    from concurrent.futures import ThreadPoolExecutor

    def safe_call(fn):
        try:
            return fn(user_id=user_id)
        except Exception:
            return []

    with ThreadPoolExecutor(max_workers=5) as pool:
        f_orders = pool.submit(safe_call, list_orders)
        f_pantry = pool.submit(safe_call, list_pantry)
        f_expenses = pool.submit(safe_call, list_expenses)
        f_offers = pool.submit(safe_call, list_offers)
        f_ingredients = pool.submit(safe_call, list_ingredients)

    # Send only what the dashboard uses, to keep the payload small.
    slim_orders = [
        o.model_dump(exclude={"notes", "customer_phone", "advance_amount", "updated_at"}, mode="json")
        if hasattr(o, "model_dump") else o
        for o in f_orders.result()
    ]
    low_stock = []
    for ing in f_ingredients.result():
        d = ing.model_dump(mode="json") if hasattr(ing, "model_dump") else ing
        if (d.get("current_stock") or 0) <= (d.get("minimum_stock") or 0):
            low_stock.append(d)

    return {
        "orders": slim_orders,
        "pantry": f_pantry.result(),
        "expenses": f_expenses.result(),
        "offers": f_offers.result(),
        "ingredients": low_stock,
    }


class LoginIn(BaseModel):
    email: str = Field(min_length=1)
    password: str = Field(min_length=4)

class BakeryCreateIn(BaseModel):
    email: str = Field(min_length=1)
    password: str = Field(min_length=4)
    display_name: str = Field(min_length=1, max_length=100)
    bakery_name: str = Field(min_length=1, max_length=120)
    logo_url: Optional[str] = None
    is_admin: bool = False
    menu_overrides: Dict[str, Any] = Field(default_factory=dict)

class BakeryUpdateIn(BaseModel):
    display_name: str = Field(min_length=1, max_length=100)
    bakery_name: str = Field(min_length=1, max_length=120)
    logo_url: Optional[str] = None
    is_admin: bool = False
    menu_overrides: Dict[str, Any] = Field(default_factory=dict)

@app.post("/auth/login")
def auth_login(body: LoginIn):
    sb = get_supabase()
    uname = body.email.strip().lower()
    if uname == "ajith" and body.password == "1234":
        return {
            "access_token": ADMIN_SESSION_TOKEN,
            "user_id": DEFAULT_USER_ID,
            "email": "ajith",
            "display_name": "Ajith (Admin)",
            "bakery_name": "Brio Delights Admin",
            "logo_url": "/logo.jpg",
            "is_admin": True,
            "menu_overrides": {},
        }
    if uname == "dhibi" and body.password == "1234":
        prof_res = sb.table("profiles").select("*").eq("id", DEFAULT_USER_ID).maybe_single().execute()
        prof = prof_res.data if isinstance(prof_res.data, dict) else {}
        return {
            "access_token": OWNER_SESSION_TOKEN,
            "user_id": DEFAULT_USER_ID,
            "email": "dhibi",
            "display_name": prof.get("display_name") or "Dhibisha",
            "bakery_name": prof.get("bakery_name") or "Brio Delights",
            "logo_url": prof.get("logo_url") or "/logo.jpg",
            "is_admin": False,
            "menu_overrides": prof.get("menu_overrides") or {},
        }
    try:
        login_email = uname if "@" in uname else f"{uname}@brio.local"
        login_pw = body.password if len(body.password) >= 6 else f"{body.password}__"
        res = _new_supabase().auth.sign_in_with_password({"email": login_email, "password": login_pw})
        if not res or not res.session or not res.user:
            raise _auth_error("Invalid email or password.", 401)
        uid = res.user.id
        prof_res = sb.table("profiles").select("*").eq("id", uid).maybe_single().execute()
        prof = prof_res.data if isinstance(prof_res.data, dict) else {}
        return {
            "access_token": res.session.access_token,
            "user_id": uid,
            "email": res.user.email,
            "display_name": prof.get("display_name") or "Baker",
            "bakery_name": prof.get("bakery_name") or "My Bakery",
            "logo_url": prof.get("logo_url"),
            "is_admin": bool(prof.get("is_admin", False)),
            "menu_overrides": prof.get("menu_overrides") or {},
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise _auth_error(f"Login failed: {exc}", 401)

def _require_admin(authorization: Optional[str] = Header(default=None)) -> str:
    token = _bearer_token(authorization)
    if not token:
        raise _auth_error(_LOGIN_REQUIRED, 401)
    if token == ADMIN_SESSION_TOKEN:
        return DEFAULT_USER_ID
    if token == OWNER_SESSION_TOKEN:
        raise _auth_error("Admin access required.", 403)
    try:
        uid = _user_id_for_token(token)
    except Exception:
        uid = None
    if not uid:
        raise _auth_error("Invalid or expired session. Please log in again.", 401)
    prof = get_supabase().table("profiles").select("is_admin").eq("id", uid).maybe_single().execute()
    if prof and prof.data and prof.data.get("is_admin"):
        return uid
    raise _auth_error("Admin access required.", 403)

@app.get("/admin/bakeries")
def list_bakeries(_admin_id: str = Depends(_require_admin)):
    from concurrent.futures import ThreadPoolExecutor
    sb = get_supabase()
    with ThreadPoolExecutor(max_workers=3) as pool:
        f_prof = pool.submit(lambda: sb.table("profiles").select("*").order("created_at", desc=True).execute().data or [])
        f_ord = pool.submit(lambda: sb.table("orders").select("user_id,price,status,payment_status").execute().data or [])
        f_exp = pool.submit(lambda: sb.table("expenses").select("user_id,amount").execute().data or [])
    bakeries = f_prof.result()
    orders_all = f_ord.result()
    expenses_all = f_exp.result()

    for b in bakeries:
        uid = b.get("id")
        b_orders = [o for o in orders_all if o.get("user_id") == uid]
        b_exps = [e for e in expenses_all if e.get("user_id") == uid]
        sales = sum(
            float(o.get("price") or 0)
            for o in b_orders
            if not (o.get("status") == "Pending" and o.get("payment_status") == "Not Paid")
        )
        exps = sum(float(e.get("amount") or 0) for e in b_exps)
        b["orders_count"] = len(b_orders)
        b["total_sales"] = sales
        b["total_expenses"] = exps
        b["profit"] = max(0.0, sales - exps)
    return bakeries

@app.post("/admin/bakeries")
def create_bakery(body: BakeryCreateIn, _admin_id: str = Depends(_require_admin)):
    sb = get_supabase()
    try:
        raw_email = body.email.strip().lower()
        auth_email = raw_email if "@" in raw_email else f"{raw_email}@brio.local"
        auth_pw = body.password if len(body.password) >= 6 else f"{body.password}__"
        created = sb.auth.admin.create_user({
            "email": auth_email,
            "password": auth_pw,
            "email_confirm": True,
        })
        if not created or not created.user:
            raise _auth_error("Could not create user account.")
        uid = created.user.id
        profile_row = {
            "id": uid,
            "display_name": body.display_name.strip(),
            "bakery_name": body.bakery_name.strip(),
            "logo_url": body.logo_url,
            "is_admin": body.is_admin,
            "menu_overrides": body.menu_overrides,
        }
        sb.table("profiles").upsert(profile_row).execute()
        return profile_row
    except HTTPException:
        raise
    except Exception as exc:
        raise _auth_error(f"Failed to create bakery: {exc}")

@app.put("/admin/bakeries/{target_user_id}")
def update_bakery(target_user_id: str, body: BakeryUpdateIn, _admin_id: str = Depends(_require_admin)):
    sb = get_supabase()
    try:
        payload = {
            "display_name": body.display_name.strip(),
            "bakery_name": body.bakery_name.strip(),
            "logo_url": body.logo_url,
            "is_admin": body.is_admin,
            "menu_overrides": body.menu_overrides,
            "updated_at": "now()",
        }
        res = sb.table("profiles").update(payload).eq("id", target_user_id).execute()
        return (res.data or [payload])[0]
    except Exception as exc:
        raise _auth_error(f"Failed to update bakery: {exc}")

@app.delete("/admin/bakeries/{target_user_id}")
def delete_bakery(target_user_id: str, _admin_id: str = Depends(_require_admin)):
    if target_user_id == "a05f8c54-de06-45b1-bb9d-3230254c0d3a":
        raise _auth_error("Cannot delete the primary Brio Delights account.", 400)
    sb = get_supabase()
    try:
        sb.table("profiles").delete().eq("id", target_user_id).execute()
        sb.auth.admin.delete_user(target_user_id)
        return {"ok": True}
    except Exception as exc:
        raise _auth_error(f"Failed to delete bakery: {exc}")


class PushSubIn(BaseModel):
    endpoint: str
    p256dh: str
    auth: str

@app.post("/push/subscribe")
def subscribe_push(body: PushSubIn, user_id: str = Depends(_current_user_id)):
    sb = get_supabase()
    try:
        sb.table("push_subscriptions").upsert({
            "user_id": user_id,
            "endpoint": body.endpoint,
            "p256dh": body.p256dh,
            "auth": body.auth,
        }, on_conflict="endpoint").execute()
        return {"ok": True}
    except Exception as exc:
        raise _missing_table_error(exc, "push_subscriptions")

@app.get("/push/vapid-public-key")
def get_vapid_public_key():
    return {"public_key": os.getenv("VAPID_PUBLIC_KEY", "")}

REMINDER_MAX_LINES = 5
REMINDER_OVERDUE_DAYS = 14


def _reminder_message(orders: List[dict], today: date) -> Optional[Dict[str, str]]:
    """Build a reminder naming each open order: who it is for, what, and when it is due.

    Covers overdue orders, today and tomorrow. Returns None when nothing is due.
    """
    from datetime import timedelta

    tomorrow = today + timedelta(days=1)
    groups: Dict[str, List[tuple]] = {"overdue": [], "today": [], "tomorrow": []}
    for o in orders:
        raw = (o.get("delivery_date") or "")[:10]
        try:
            d = date.fromisoformat(raw)
        except ValueError:
            continue
        if d < today:
            # Ignore long-forgotten orders so they don't repeat in every reminder.
            if (today - d).days <= REMINDER_OVERDUE_DAYS:
                groups["overdue"].append((d, o))
        elif d == today:
            groups["today"].append((d, o))
        elif d == tomorrow:
            groups["tomorrow"].append((d, o))

    total = sum(len(v) for v in groups.values())
    if total == 0:
        return None

    def describe(o: dict) -> str:
        who = (o.get("customer_name") or "Customer").strip()
        item = (o.get("product_name") or "Order").strip()
        extra = ", ".join(x for x in [(o.get("flavour") or "").strip(), (o.get("quantity") or "").strip()] if x)
        return f"{who} — {item}" + (f" ({extra})" if extra else "")

    def at(o: dict) -> str:
        m = re.match(r"^(\d{1,2}):(\d{2})", (o.get("delivery_time") or "").strip())
        if not m:
            return ""
        h = int(m.group(1))
        return f" {h % 12 or 12}:{m.group(2)} {'AM' if h < 12 else 'PM'}"

    lines: List[str] = []
    for d, o in sorted(groups["overdue"], key=lambda t: t[0]):
        lines.append(f"⚠ Overdue since {d.strftime('%d-%m')}: {describe(o)}")
    for _, o in sorted(groups["today"], key=lambda t: t[1].get("delivery_time") or "99"):
        lines.append(f"Today{at(o)}: {describe(o)}")
    for _, o in groups["tomorrow"]:
        lines.append(f"Tomorrow ({tomorrow.strftime('%d-%m')}){at(o)}: {describe(o)}")
    if len(lines) > REMINDER_MAX_LINES:
        more = len(lines) - (REMINDER_MAX_LINES - 1)
        lines = lines[: REMINDER_MAX_LINES - 1] + [f"+{more} more — open the app to see all"]

    counts = []
    if groups["overdue"]:
        counts.append(f"{len(groups['overdue'])} overdue")
    if groups["today"]:
        counts.append(f"{len(groups['today'])} due today")
    if groups["tomorrow"]:
        counts.append(f"{len(groups['tomorrow'])} due tomorrow")
    title = "Pending orders: " + ", ".join(counts)
    return {"title": title, "body": "\n".join(lines)}

@app.api_route("/push/send-reminders", methods=["GET", "POST"])
def send_push_reminders(
    key: Optional[str] = None,
    x_cron_key: Optional[str] = Header(default=None),
):
    # Set CRON_SECRET on the server and call /push/send-reminders?key=<secret>.
    secret = os.getenv("CRON_SECRET", "")
    if secret:
        import hmac
        given = key or x_cron_key or ""
        if not hmac.compare_digest(given, secret):
            raise _auth_error("Invalid or missing reminder key.", 403)
    else:
        logger.warning("CRON_SECRET is not set: /push/send-reminders is open to anyone.")
    import json
    from datetime import timedelta
    from pywebpush import webpush

    priv_key = os.getenv("VAPID_PRIVATE_KEY", "")
    if not priv_key:
        return {"ok": False, "error": "VAPID_PRIVATE_KEY not configured"}

    from pywebpush import WebPushException

    sb = get_supabase()
    # Use the bakery's local date, not the server's (Render runs in UTC).
    try:
        from zoneinfo import ZoneInfo
        today = datetime.now(ZoneInfo(os.getenv("APP_TIMEZONE", "Asia/Kolkata"))).date()
    except Exception:
        today = date.today()
    subs = sb.table("push_subscriptions").select("*").execute().data or []
    orders = sb.table("orders").select("*").in_("status", ["Order Confirmed", "Pending"]).execute().data or []
    try:
        profiles = sb.table("profiles").select("id,notifications_enabled").execute().data or []
        disabled = {p["id"] for p in profiles if p.get("notifications_enabled") is False}
    except Exception:
        disabled = set()

    sent = 0
    failed = 0
    removed = 0
    for s in subs:
        uid = s.get("user_id")
        if uid in disabled:
            continue
        u_orders = [o for o in orders if o.get("user_id") == uid]
        msg = _reminder_message(u_orders, today)
        if not msg:
            continue
        try:
            webpush(
                subscription_info={
                    "endpoint": s["endpoint"],
                    "keys": {"p256dh": s["p256dh"], "auth": s["auth"]},
                },
                data=json.dumps({
                    "title": msg["title"],
                    "body": msg["body"],
                    "url": "/orders",
                    "tag": "brio-order-reminder",
                }),
                vapid_private_key=priv_key,
                vapid_claims={"sub": "mailto:admin@briodelights.app"},
            )
            sent += 1
        except WebPushException as exc:
            code = getattr(getattr(exc, "response", None), "status_code", None)
            if code in (404, 410):
                # The browser unsubscribed or the subscription expired.
                try:
                    sb.table("push_subscriptions").delete().eq("endpoint", s["endpoint"]).execute()
                    removed += 1
                except Exception:
                    pass
            else:
                failed += 1
                logger.warning("Web push failed (%s): %s", code, exc)
        except Exception as exc:
            failed += 1
            logger.warning("Web push failed: %s", exc)
    return {"ok": True, "sent": sent, "failed": failed, "removed": removed}


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=False)

