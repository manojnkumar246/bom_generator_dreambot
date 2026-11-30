import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend import bom
from backend import main, rfq
from backend.database import Base, get_db
from backend.main import app

ROOT = Path(__file__).resolve().parents[2]
SAMPLES = ROOT / "sample-data"


class ApiTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        factory = sessionmaker(bind=self.engine)

        def session():
            with factory() as db:
                yield db

        app.dependency_overrides[get_db] = session
        self.addCleanup(app.dependency_overrides.clear)
        self.addCleanup(self.engine.dispose)
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.uploads = patch.object(bom, "UPLOAD_ROOT", Path(self.directory.name))
        self.uploads.start()
        self.addCleanup(self.uploads.stop)
        self.product_uploads = patch.object(main, "UPLOAD_DIR", str(Path(self.directory.name) / "product-files"))
        self.product_uploads.start()
        self.addCleanup(self.product_uploads.stop)
        self.rfq_uploads = patch.object(rfq, "UPLOAD_DIR", str(Path(self.directory.name) / "product-files"))
        self.rfq_uploads.start()
        self.addCleanup(self.rfq_uploads.stop)
        self.rfq_files = patch.object(rfq, "RFQ_DIR", str(Path(self.directory.name) / "rfqs"))
        self.rfq_files.start()
        self.addCleanup(self.rfq_files.stop)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def post(self, url, data):
        response = self.client.post(url, json=data)
        self.assertIn(response.status_code, (200, 201), response.text)
        return response.json()

    def design(self, name="Engine"):
        return self.post("/api/designs", {"name": name})["id"]

    def import_prices(self):
        response = self.client.post("/api/vendor-parts/import", files={
            "csvFile": ("prices.csv", (SAMPLES / "engine-vendor-pricelist.csv").read_bytes(), "text/csv")
        })
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def upload(self, design_id):
        response = self.client.post(f"/api/designs/{design_id}/upload", files={
            "stepFile": ("engine.step", (SAMPLES / "engine-i4-1600.step").read_bytes(), "application/step")
        })
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()
