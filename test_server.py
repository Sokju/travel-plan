import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import server

API = "/api/plan"
HEADERS = {"X-Travel-Edit": "1"}


class PlanTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.db = Path(folder.name) / "plan.db"
        db_patch = patch.object(server, "DB", self.db)
        db_patch.start()
        self.addCleanup(db_patch.stop)

    def test_update_conflict_restart(self):
        with TestClient(server.app) as client:
            plan = client.get(API).json()
            self.assertEqual(len(plan["days"]), 6)
            item = plan["days"][0]["items"][0]
            item.update(done=True, url="https://maps.app.goo.gl/example")
            self.assertEqual(client.put(API, json=plan, headers=HEADERS).status_code, 200)
            self.assertEqual(client.put(API, json=plan, headers=HEADERS).status_code, 409)
        with TestClient(server.app) as client:
            self.assertEqual(client.get(API).json()["days"], plan["days"])

    def test_reject_invalid(self):
        with TestClient(server.app) as client:
            plan = client.get(API).json()
            self.assertEqual(client.get("/server.py").status_code, 404)
            self.assertEqual(client.put(API, json=plan).status_code, 422)
            plan["days"][0]["items"][0]["url"] = "https://example.com/maps"
            self.assertEqual(client.put(API, json=plan, headers=HEADERS).status_code, 422)
            plan = client.get(API).json()
            plan["days"].reverse()
            self.assertEqual(client.put(API, json=plan, headers=HEADERS).status_code, 422)
