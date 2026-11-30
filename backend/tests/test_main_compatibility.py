import io
import zipfile
from pathlib import Path
from unittest.mock import patch

from backend import rfq
from .support import ApiTest


class MainCompatibilityTests(ApiTest):
    def test_original_vendor_product_parts_and_rfq_endpoints_remain_usable(self):
        vendor = self.post("/vendors", {"vendor_id": "VEN-TEST", "company_name": "Shared vendor", "email": "vendor@example.test"})
        supplier = self.client.get("/api/vendors").json()[0]
        self.assertEqual(supplier["id"], vendor["vendor_id"])
        self.assertEqual(supplier["name"], "Shared vendor")
        self.post("/api/vendor-parts", {"vendor_id": supplier["id"], "part_number": "P1", "unit_price": 12})
        self.post("/parts", {"part_id": "P1", "part_name": "Bracket", "vendor_id": vendor["vendor_id"], "products": ["SAM"]})
        self.assertEqual(self.client.get("/parts/P1").json()["vendor"]["company_name"], "Shared vendor")
        self.post("/products", {"id": "PROD1", "name": "Test product"})
        self.assertEqual(self.client.get("/products").json()[0]["name"], "Test product")
        with patch.object(rfq, "RFQ_DIR", self.directory.name):
            result = self.post("/rfq/send", {
                "vendor_id": vendor["vendor_id"], "product_name": "Engine",
                "parts": [{"part_id": "P1", "part_name": "Bracket", "quantity": 2}],
            })
            response = self.client.get(f"/rfq/download/{result['rfq_id']}")
            self.assertEqual(response.status_code, 200)
            with zipfile.ZipFile(io.BytesIO(response.content)) as bundle:
                self.assertTrue(any(name.endswith("_BOM.xlsx") for name in bundle.namelist()))
            self.assertTrue(any(Path(self.directory.name).iterdir()))
        self.assertEqual(len(self.client.get("/rfq/records").json()), 1)
