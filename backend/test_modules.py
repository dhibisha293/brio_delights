from fastapi.testclient import TestClient
from unittest.mock import MagicMock, patch
from main import app

client = TestClient(app)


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


if __name__ == "__main__":
    test_customers_validation_and_crud()
    test_expenses_validation_and_crud()
    test_settings_validation_and_persistence()
    print("ALL_TESTS_PASSED")
