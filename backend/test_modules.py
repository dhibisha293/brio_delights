from fastapi.testclient import TestClient
from unittest.mock import MagicMock, patch
from main import app

# Logged in as the main bakery (dhibi's fixed session key).
client = TestClient(app, headers={"Authorization": "Bearer brio-owner-session"})
anon = TestClient(app)


def _mock_sb():
    sb = MagicMock()
    table = MagicMock()
    sb.table.return_value = table
    for m in ("select", "insert", "update", "delete", "upsert", "eq", "gte", "lte", "order", "maybe_single"):
        getattr(table, m).return_value = table
    return sb, table


def test_customers_validation_and_crud():
    # Invalid phone -> 422
    r = client.post("/customers", json={"name": "Test User", "phone": "abc"})
    assert r.status_code == 422

    sb, table = _mock_sb()
    sample = {
        "id": "cust-1",
        "name": "Test User",
        "phone": "+91 98765 43210",
        "email": "test@example.com",
        "address": "123 Bakery St",
        "notes": "VIP",
        "created_at": "2026-12-01T00:00:00Z",
        "updated_at": "2026-12-01T00:00:00Z",
    }
    table.execute.return_value = MagicMock(data=[sample])

    with patch("main.get_supabase", return_value=sb):
        r_create = client.post("/customers", json={"name": "Test User", "phone": "+91 98765 43210"})
        assert r_create.status_code == 200
        assert r_create.json()["id"] == "cust-1"

        r_list = client.get("/customers?q=Test")
        assert r_list.status_code == 200
        assert len(r_list.json()) == 1

        r_upd = client.put("/customers/cust-1", json={"name": "Test User 2", "phone": "+91 98765 43210"})
        assert r_upd.status_code == 200

        r_del = client.delete("/customers/cust-1")
        assert r_del.status_code == 200
        assert r_del.json() == {"ok": True}


def test_expenses_validation_and_crud():
    # Negative amount -> 422
    r = client.post("/expenses", json={"title": "Sugar", "category": "Ingredients", "amount": -10, "expense_date": "2026-12-01"})
    assert r.status_code == 422

    sb, table = _mock_sb()
    sample = {
        "id": "exp-1",
        "title": "Sugar",
        "category": "Ingredients",
        "amount": 250.0,
        "expense_date": "2026-12-01",
        "notes": None,
        "created_at": "2026-12-01T00:00:00Z",
        "updated_at": "2026-12-01T00:00:00Z",
    }
    table.execute.return_value = MagicMock(data=[sample])

    with patch("main.get_supabase", return_value=sb):
        r_create = client.post("/expenses", json={"title": "Sugar", "category": "Ingredients", "amount": 250, "expense_date": "2026-12-01"})
        assert r_create.status_code == 200
        assert r_create.json()["amount"] == 250.0

        r_list = client.get("/expenses?category=Ingredients")
        assert r_list.status_code == 200
        assert len(r_list.json()) == 1

        r_upd = client.put("/expenses/exp-1", json={"title": "Sugar", "category": "Ingredients", "amount": 300, "expense_date": "2026-12-01"})
        assert r_upd.status_code == 200

        r_del = client.delete("/expenses/exp-1")
        assert r_del.status_code == 200


def test_settings_validation_and_persistence():
    # tax_rate > 100 -> 422
    r = client.put("/settings", json={"display_name": "Baker", "bakery_name": "Brio", "tax_rate": 150})
    assert r.status_code == 422

    sb, table = _mock_sb()
    sample = {
        "id": "u1",
        "display_name": "Dhibisha",
        "bakery_name": "Brio Delights",
        "tax_rate": 5.0,
        "currency": "INR",
        "invoice_prefix": "BRIO-",
        "theme_preference": "system",
        "notifications_enabled": True,
    }
    table.execute.return_value = MagicMock(data=[sample])

    with patch("main.get_supabase", return_value=sb):
        r_get = client.get("/settings")
        assert r_get.status_code == 200

        r_put = client.put("/settings", json=sample)
        assert r_put.status_code == 200
        assert r_put.json()["bakery_name"] == "Brio Delights"


def test_recipes_manual_ingredients_and_steps():
    # Empty ingredients -> 422
    r_empty = client.post("/recipes", json={
        "name": "Chocolate Cake",
        "category": "Cake",
        "ingredients": [],
    })
    assert r_empty.status_code == 422

    # Non-positive quantity -> 422
    r_bad_qty = client.post("/recipes", json={
        "name": "Chocolate Cake",
        "category": "Cake",
        "ingredients": [{"name": "Maida", "quantity": 0, "unit": "g"}],
    })
    assert r_bad_qty.status_code == 422

    sb = MagicMock()

    def make_table(data):
        t = MagicMock()
        for m in ("select", "insert", "update", "delete", "upsert", "eq", "gte", "lte", "order", "maybe_single"):
            getattr(t, m).return_value = t
        t.execute.return_value = MagicMock(data=data)
        return t

    recipe_row = {
        "id": "rec-1",
        "name": "Classic Truffle Cake",
        "category": "Cake",
        "image_url": None,
        "description": "Rich dark chocolate cake",
        "yield_text": "1 kg cake",
        "oven_temp_c": 180,
        "baking_duration_min": 35,
        "oven_mode": "Convection",
        "selling_price": None,
        "notes": "Cool completely before frosting",
        "steps": [
            {"step_number": 1, "instruction": "Sift dry ingredients.", "image_url": None},
            {"step_number": 2, "instruction": "Bake at 180C for 35 mins.", "image_url": None},
        ],
        "created_at": "2026-12-03T00:00:00Z",
        "updated_at": "2026-12-03T00:00:00Z",
        "recipe_ingredients": [
            {"id": "ri-1", "ingredient_id": "p-1", "name": "Maida", "quantity": 500, "unit": "g"},
            {"id": "ri-2", "ingredient_id": None, "name": "Vanilla Extract", "quantity": 2, "unit": "tsp"},
        ],
    }

    pantry_ings = [{"id": "p-1", "name": "Maida", "unit": "kg"}]
    pantry_purchases = [{"ingredient_id": "p-1", "quantity": 1, "price": 60, "purchase_date": "2026-12-01", "created_at": "2026-12-01T00:00:00Z"}]

    def table_router(name):
        if name == "recipes":
            return make_table([recipe_row])
        if name == "recipe_ingredients":
            return make_table(recipe_row["recipe_ingredients"])
        if name == "ingredients":
            return make_table(pantry_ings)
        if name == "ingredient_purchases":
            return make_table(pantry_purchases)
        return make_table([])

    sb.table.side_effect = table_router

    payload = {
        "name": "Classic Truffle Cake",
        "category": "Cake",
        "image_url": None,
        "description": "Rich dark chocolate cake",
        "yield_text": "1 kg cake",
        "oven_temp_c": 180,
        "baking_duration_min": 35,
        "oven_mode": "Convection",
        "selling_price": None,
        "notes": "Cool completely before frosting",
        "ingredients": [
            {"name": "Maida", "quantity": 500, "unit": "g"},
            {"name": "Vanilla Extract", "quantity": 2, "unit": "tsp"},
        ],
        "steps": [
            {"step_number": 1, "instruction": "Sift dry ingredients.", "image_url": None},
            {"step_number": 2, "instruction": "Bake at 180C for 35 mins.", "image_url": None},
        ],
    }

    with patch("main.get_supabase", return_value=sb):
        r_create = client.post("/recipes", json=payload)
        assert r_create.status_code == 200
        data = r_create.json()
        assert data["name"] == "Classic Truffle Cake"
        assert data["yield_text"] == "1 kg cake"
        assert data["oven_temp_c"] == 180
        assert data["baking_duration_min"] == 35
        assert data["oven_mode"] == "Convection"
        assert len(data["steps"]) == 2
        assert len(data["ingredients"]) == 2
        assert data["ingredients"][0]["name"] == "Maida"
        assert data["ingredients"][0]["estimated_cost"] == 30.0
        assert data["ingredients"][1]["name"] == "Vanilla Extract"
        assert data["ingredients"][1]["estimated_cost"] is None
        assert data["estimated_cost"] == 30.0

        r_list = client.get("/recipes")
        assert r_list.status_code == 200
        assert len(r_list.json()) == 1

        r_upd = client.put("/recipes/rec-1", json=payload)
        assert r_upd.status_code == 200

        r_del = client.delete("/recipes/rec-1")
        assert r_del.status_code == 200
        assert r_del.json() == {"ok": True}


def test_customers_fetched_from_orders():
    sb = MagicMock()

    def make_table(data):
        t = MagicMock()
        for m in ("select", "insert", "update", "delete", "upsert", "eq", "gte", "lte", "order", "maybe_single"):
            getattr(t, m).return_value = t
        t.execute.return_value = MagicMock(data=data)
        return t

    orders_rows = [
        {
            "id": "ord-1",
            "customer_name": "Ananya",
            "customer_phone": "+91 99887 76655",
            "product_type": "Cake",
            "product_name": "Truffle Cake",
            "flavour": "Chocolate",
            "quantity": "1 kg",
            "price": 1200.0,
            "order_date": "2026-12-02",
            "delivery_date": None,
            "status": "Completed",
            "payment_status": "Paid",
            "advance_amount": None,
            "notes": None,
            "created_at": "2026-12-02T00:00:00Z",
            "updated_at": "2026-12-02T00:00:00Z",
        },
        {
            "id": "ord-2",
            "customer_name": "Ananya",
            "customer_phone": "+91 99887 76655",
            "product_type": "Brownies",
            "product_name": "Fudge Brownie",
            "flavour": "Dark",
            "quantity": "500 g",
            "price": 600.0,
            "order_date": "2026-12-03",
            "delivery_date": None,
            "status": "Completed",
            "payment_status": "Paid",
            "advance_amount": None,
            "notes": None,
            "created_at": "2026-12-03T00:00:00Z",
            "updated_at": "2026-12-03T00:00:00Z",
        },
    ]

    def table_router(name):
        if name == "customers":
            return make_table([])
        if name == "orders":
            return make_table(orders_rows)
        return make_table([])

    sb.table.side_effect = table_router

    with patch("main.get_supabase", return_value=sb):
        r_list = client.get("/customers")
        assert r_list.status_code == 200
        items = r_list.json()
        assert len(items) == 1
        assert items[0]["name"] == "Ananya"
        assert items[0]["source"] == "order"
        assert items[0]["order_count"] == 2
        assert items[0]["total_spent"] == 1800.0

        cid = items[0]["id"]
        r_orders = client.get(f"/customers/{cid}/orders")
        assert r_orders.status_code == 200
        assert len(r_orders.json()) == 2


if __name__ == "__main__":
    test_customers_validation_and_crud()
    test_expenses_validation_and_crud()
    test_settings_validation_and_persistence()
    test_recipes_manual_ingredients_and_steps()
    test_customers_fetched_from_orders()
    print("ALL_TESTS_PASSED")


def test_requests_without_login_are_refused():
    for path in ("/orders", "/customers", "/expenses", "/dashboard-summary", "/settings"):
        assert anon.get(path).status_code == 401, path
    assert anon.get("/admin/bakeries").status_code == 401
    assert anon.delete("/admin/bakeries/some-id").status_code == 401


def test_owner_login_cannot_use_admin_pages_or_switch_bakery():
    r = client.get("/admin/bakeries")
    assert r.status_code == 403
    sb, table = _mock_sb()
    table.execute.return_value = MagicMock(data=[])
    with patch("main.get_supabase", return_value=sb):
        client.get("/orders", headers={"X-Bakery-Id": "other-bakery"})
    # Queried the main bakery, not the one in the header.
    table.eq.assert_any_call("user_id", "a05f8c54-de06-45b1-bb9d-3230254c0d3a")
    assert ("user_id", "other-bakery") not in [c.args for c in table.eq.call_args_list]


def test_admin_login_can_switch_bakery():
    sb, table = _mock_sb()
    table.execute.return_value = MagicMock(data=[])
    with patch("main.get_supabase", return_value=sb):
        r = anon.get("/orders", headers={"Authorization": "Bearer brio-admin-session", "X-Bakery-Id": "other-bakery"})
    assert r.status_code == 200
    table.eq.assert_any_call("user_id", "other-bakery")


def test_reminders_require_key_when_secret_set(monkeypatch):
    monkeypatch.setenv("CRON_SECRET", "s3cret")
    monkeypatch.setenv("VAPID_PRIVATE_KEY", "x")
    assert anon.get("/push/send-reminders").status_code == 403
    assert anon.get("/push/send-reminders?key=wrong").status_code == 403


def test_reminder_names_customer_item_and_due_day():
    from datetime import date
    from main import _reminder_message

    today = date(2026, 12, 31)
    orders = [
        {"customer_name": "Priya", "product_name": "Chocolate Truffle Cake", "flavour": "Chocolate", "quantity": "1 kg", "delivery_date": "2026-12-31"},
        {"customer_name": "Ravi", "product_name": "Brownie Box", "flavour": "", "quantity": "6 pcs", "delivery_date": "2027-01-01"},
        {"customer_name": "Anu", "product_name": "Plum Cake", "flavour": None, "quantity": "500 g", "delivery_date": "2026-12-29"},
        {"customer_name": "Old", "product_name": "Cupcakes", "quantity": "12", "delivery_date": "2026-10-01"},
        {"customer_name": "Later", "product_name": "Cake", "quantity": "1 kg", "delivery_date": "2027-01-05"},
    ]
    msg = _reminder_message(orders, today)
    assert msg["title"] == "Pending orders: 1 overdue, 1 due today, 1 due tomorrow"
    assert msg["body"].splitlines() == [
        "⚠ Overdue since 29-12: Anu — Plum Cake (500 g)",
        "Today: Priya — Chocolate Truffle Cake (Chocolate, 1 kg)",
        "Tomorrow (01-01): Ravi — Brownie Box (6 pcs)",
    ]
    assert _reminder_message([orders[4]], today) is None


def test_order_saves_without_delivery_time_column():
    from main import _write_order

    calls = []

    class Q:
        def __init__(self, row):
            self.row = row

        def execute(self):
            calls.append(dict(self.row))
            if "delivery_time" in self.row:
                raise Exception("Could not find the 'delivery_time' column of 'orders' in the schema cache")
            return MagicMock(data=[self.row])

    res = _write_order(lambda row: Q(row), {"customer_name": "Priya", "delivery_time": "16:30"})
    assert res.data == [{"customer_name": "Priya"}]
    assert len(calls) == 2
