"""Import assistant: maps columns and names only, checks every answer, needs no caller key."""
import json

import pytest

pytest.importorskip("fastapi")
pytest.importorskip("httpx")

from fastapi.testclient import TestClient  # noqa: E402

import service.app as app_module  # noqa: E402
from service.estimator import EstimatorUnavailable  # noqa: E402
from service.import_assist import (FIELDS, AssistRequest, ImportAssistant, _ask_gemini,  # noqa: E402
                                   output_schema, validate_answer)
from service.models import PROFILES, TokenUsage  # noqa: E402

GEMINI = next(p for p in PROFILES.values() if p.provider == "gemini")

ROWS = [
    ["Plant log FY26", "", "", ""],
    ["Dt", "Loc", "Item", "Qty issued", "UoM"],
    ["01-04-2025", "Unit 2", "DG HSD", "120", "ltr"],
    ["02-04-2025", "Unit 2", "Nitrogen refill", "3", "cyl"],
]


def request(**over):
    body = {
        "sheets": [{"id": "s1", "rows": ROWS, "labels": ["DG HSD", "Nitrogen refill"]}],
        "candidates": [{"key": "fuel.diesel.dg", "name": "Diesel - generator"},
                       {"key": "elec.grid", "name": "Grid electricity"}],
    }
    body.update(over)
    return AssistRequest.model_validate(body)


def answer(**sheet):
    base = {"id": "s1", "header_row": 1,
            "columns": {f: -1 for f in FIELDS} | {"date": 0, "facility": 1, "source": 2,
                                                  "quantity": 3, "unit": 4},
            "labels": [{"label": "DG HSD", "key": "fuel.diesel.dg"},
                       {"label": "Nitrogen refill", "key": "none"}]}
    base.update(sheet)
    return {"sheets": [base]}


class FakeAsker:
    def __init__(self, raw=None, fail=False):
        self.calls, self.raw, self.fail = 0, raw if raw is not None else answer(), fail

    def __call__(self, profile, system, user, schema):
        self.calls += 1
        if self.fail:
            raise EstimatorUnavailable("down")
        return self.raw, TokenUsage(input_tokens=10, output_tokens=5)


# --- validation -------------------------------------------------------------------------

def test_valid_answer_keeps_columns_header_and_known_key():
    out = validate_answer(answer(), request()).sheets[0]
    assert out.header_row == 1
    assert out.columns == {"date": 0, "facility": 1, "source": 2, "quantity": 3, "unit": 4}
    assert out.labels == {"DG HSD": "fuel.diesel.dg"}            # "none" is not a match


def test_invented_key_and_unasked_label_are_dropped():
    raw = answer(labels=[{"label": "DG HSD", "key": "fuel.made.up"},
                         {"label": "Something never sent", "key": "elec.grid"}])
    assert validate_answer(raw, request()).sheets[0].labels == {}


def test_out_of_range_columns_and_header_are_dropped():
    raw = answer(header_row=99, columns={f: -1 for f in FIELDS} | {"quantity": 40, "date": -3})
    out = validate_answer(raw, request()).sheets[0]
    assert out.header_row is None and out.columns == {}


def test_one_column_cannot_be_two_fields_except_quantity_and_unit():
    raw = answer(columns={f: -1 for f in FIELDS} | {"date": 3, "quantity": 3, "unit": 3, "cost": 3})
    out = validate_answer(raw, request()).sheets[0]
    assert out.columns == {"date": 3}
    raw = answer(columns={f: -1 for f in FIELDS} | {"quantity": 3, "unit": 3})
    assert validate_answer(raw, request()).sheets[0].columns == {"quantity": 3, "unit": 3}


def test_unknown_sheet_and_garbage_are_ignored():
    assert validate_answer({"sheets": [{"id": "other"}]}, request()).sheets == []
    assert validate_answer("not json", request()).sheets == []
    assert validate_answer({"sheets": [answer()["sheets"][0], answer()["sheets"][0]]},
                           request()).sheets[0].id == "s1"


def test_request_is_trimmed_to_its_limits():
    big = [[f"cell {r}-{c} " + "x" * 200 for c in range(50)] for r in range(80)]
    req = request(sheets=[{"id": "s1", "rows": big, "labels": ["a"] * 5 + [f"l{i}" for i in range(100)]}])
    sheet = req.sheets[0]
    assert len(sheet.rows) == 25 and len(sheet.rows[0]) == 30 and len(sheet.rows[0][0]) == 80
    assert len(sheet.labels) == 60 and sheet.labels.count("a") == 1


def test_schema_limits_keys_to_the_sent_list():
    schema = output_schema(request())
    item = schema["properties"]["sheets"]["items"]
    assert item["properties"]["labels"]["items"]["properties"]["key"]["enum"] == [
        "elec.grid", "fuel.diesel.dg", "none"]
    assert set(item["properties"]["columns"]["required"]) == set(FIELDS)


# --- provider ---------------------------------------------------------------------------

def test_gemini_call_sends_key_in_header_only_and_reads_json(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key-not-real")
    seen = {}

    def transport(url, headers, body, timeout):
        seen.update(url=url, headers=headers, body=json.loads(body))
        reply = {"candidates": [{"content": {"parts": [{"text": json.dumps(answer())}]}}],
                 "usageMetadata": {"promptTokenCount": 7, "candidatesTokenCount": 3}}
        return 200, json.dumps(reply).encode()

    raw, usage = _ask_gemini(GEMINI, "sys", "user", {"type": "object"}, transport=transport)
    assert raw == answer() and usage.output_tokens == 3
    assert "test-key-not-real" not in seen["url"]
    assert seen["headers"]["x-goog-api-key"] == "test-key-not-real"
    assert seen["body"]["generationConfig"]["responseMimeType"] == "application/json"


def test_provider_errors_never_echo_the_key(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key-not-real")
    bad = json.dumps({"error": {"message": "API key not valid", "status": "INVALID_ARGUMENT"}})
    with pytest.raises(Exception) as err:
        _ask_gemini(GEMINI, "s", "u", {}, transport=lambda *a: (400, bad.encode()))
    assert "test-key-not-real" not in str(err.value)


def test_assistant_caches_identical_requests_and_falls_through_providers():
    first, second = FakeAsker(fail=True), FakeAsker()
    calls = []

    def asker(profile, *rest):
        calls.append(profile.model)
        return (first if len(calls) == 1 else second)(profile, *rest)

    assistant = ImportAssistant((GEMINI, GEMINI), asker=asker, configured=lambda p: True)
    out1 = assistant.assist(request(), user_id="u1")
    out2 = assistant.assist(request(), user_id="u1")
    assert out1 == out2 and len(calls) == 2           # one failure, one answer, then the cache


def test_assistant_with_no_configured_provider_is_unavailable():
    assistant = ImportAssistant((GEMINI,), asker=FakeAsker(), configured=lambda p: False)
    assert not assistant.available()
    with pytest.raises(EstimatorUnavailable):
        assistant.assist(request(), user_id="u1")


# --- endpoint ---------------------------------------------------------------------------

@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(app_module, "user_for_token",
                        lambda token: "user-1" if token == "good" else (_ for _ in ()).throw(
                            app_module.NotSignedIn("Sign in.")))
    fake = FakeAsker()
    monkeypatch.setattr(app_module, "import_assistant",
                        ImportAssistant((GEMINI,), asker=fake, configured=lambda p: True))
    monkeypatch.setattr(app_module, "import_limiter", app_module.SlidingWindowLimiter(2, 3600))
    return TestClient(app_module.app), fake


BODY = request().model_dump()


def test_endpoint_needs_a_signed_in_session_not_a_key(client):
    http, fake = client
    r = http.post("/v1/import/assist", json=BODY)
    assert r.status_code == 401 and r.json()["detail"]["code"] == "not_signed_in"
    assert fake.calls == 0


def test_endpoint_returns_only_mapping(client):
    http, _ = client
    r = http.post("/v1/import/assist", json=BODY, headers={"Authorization": "Bearer good"})
    assert r.status_code == 200
    sheet = r.json()["sheets"][0]
    assert set(sheet) == {"id", "header_row", "columns", "labels"}
    assert sheet["labels"] == {"DG HSD": "fuel.diesel.dg"}


def test_endpoint_rate_limits_per_person(client):
    http, _ = client
    headers = {"Authorization": "Bearer good"}
    bodies = [request(sheets=[{"id": f"s{i}", "rows": ROWS, "labels": []}]).model_dump()
              for i in range(3)]
    codes = [http.post("/v1/import/assist", json=b, headers=headers).status_code for b in bodies]
    assert codes == [200, 200, 429]


def test_endpoint_without_provider_says_unavailable(client, monkeypatch):
    http, _ = client
    monkeypatch.setattr(app_module, "import_assistant",
                        ImportAssistant((GEMINI,), asker=FakeAsker(), configured=lambda p: False))
    r = http.post("/v1/import/assist", json=BODY, headers={"Authorization": "Bearer good"})
    assert r.status_code == 503 and r.json()["detail"]["code"] == "assist_unavailable"


def test_endpoint_rejects_unexpected_fields(client):
    http, _ = client
    r = http.post("/v1/import/assist", json=BODY | {"api_key": "x"},
                  headers={"Authorization": "Bearer good"})
    assert r.status_code == 422
