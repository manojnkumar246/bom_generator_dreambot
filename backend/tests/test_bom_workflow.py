from pathlib import Path

from .support import ApiTest


class BomWorkflowTests(ApiTest):
    def test_new_design_opens_with_an_empty_bom_and_rejects_duplicate_version(self):
        design_id = self.design()
        response = self.client.get(f"/api/designs/{design_id}/bom")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["items"], [])
        self.assertEqual(response.json()["summary"]["total_cost"], 0)
        self.assertEqual(response.json()["summary"]["bom_lines"], 0)
        self.assertEqual(self.client.post("/api/designs", json={"name": "Engine"}).status_code, 409)

    def test_engine_import_costing_vendor_switch_and_shared_directory(self):
        prices = self.import_prices()
        self.assertEqual((prices["quotes"], prices["vendors"]), (80, 11))
        design_id = self.design()
        result = self.upload(design_id)
        self.assertEqual(result["bom_nodes_created"], 78)
        summary = result["summary"]
        self.assertEqual((summary["purchased_lines"], summary["priced_lines"], summary["assemblies"]), (65, 65, 13))
        self.assertEqual(summary["total_cost"], 180884)
        items = self.client.get(f"/api/designs/{design_id}/bom").json()["items"]
        cylinder = next(i for i in items if i["part_number"] == "ENG-101")
        detail = self.client.get(f"/api/bom-items/{cylinder['id']}").json()
        self.assertEqual(len(detail["path"]), 2)
        self.assertEqual(float(detail["quotes"][0]["unit_price"]), 17200)
        alternative = next(q for q in detail["quotes"] if float(q["unit_price"]) == 18500)
        response = self.client.put(f"/api/bom-items/{cylinder['id']}/vendor", json={"vendor_id": alternative["vendor_id"]})
        self.assertEqual(response.status_code, 200, response.text)
        updated = self.client.get(f"/api/designs/{design_id}/bom").json()
        self.assertEqual(updated["summary"]["total_cost"], summary["total_cost"] + 1300)
        self.assertEqual(len(self.client.get("/vendors").json()), 11)
        vendor_parts = self.client.get(f"/api/vendors/{alternative['vendor_id']}/parts").json()
        self.assertTrue(any(p["part_number"] == "ENG-101" for p in vendor_parts))

    def test_bad_revision_preserves_bom_and_valid_revision_retains_manual_items(self):
        design_id = self.design()
        self.upload(design_id)
        root = self.client.get(f"/api/designs/{design_id}/bom").json()["items"][0]
        manual = self.post(f"/api/designs/{design_id}/bom", {
            "name": "Engine oil", "quantity": 4, "parent_id": root["id"], "part_number": "OIL"
        })
        response = self.client.post(f"/api/designs/{design_id}/upload",
                                    files={"stepFile": ("broken.step", b"not STEP")})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(len(self.client.get(f"/api/designs/{design_id}/bom").json()["items"]), 79)
        self.upload(design_id)
        items = self.client.get(f"/api/designs/{design_id}/bom").json()["items"]
        self.assertEqual(len(items), 79)
        oil = next(i for i in items if i["id"] == manual["id"])
        self.assertEqual(oil["name"], "Engine oil")
        self.assertIsNone(oil["parent_id"])
        self.assertEqual(len(list(Path(self.directory.name).iterdir())), 1)

    def test_csv_validation_is_atomic_and_quotes_reject_invalid_values(self):
        csv = b"vendor_name,part_number,unit_price\nValid,P1,10\nInvalid,P2,-5\n"
        response = self.client.post("/api/vendor-parts/import", files={"csvFile": ("prices.csv", csv)})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.client.get("/api/vendors").json(), [])
        design_id = self.design()
        for quantity in (0, -1, "NaN"):
            response = self.client.post(f"/api/designs/{design_id}/bom", json={"name": "Invalid", "quantity": quantity})
            self.assertEqual(response.status_code, 422)
        other = self.design("Other")
        item = self.post(f"/api/designs/{other}/bom", {"name": "Other item"})
        response = self.client.post(f"/api/designs/{design_id}/bom", json={"name": "Wrong parent", "parent_id": item["id"]})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.client.get("/api/designs/9999/bom").status_code, 404)

    def test_inactive_vendors_and_foreign_currency_are_not_used_for_costs(self):
        inactive = self.post("/api/vendors", {"name": "Inactive", "is_active": False})["id"]
        active = self.post("/api/vendors", {"name": "Active"})["id"]
        for vendor_id, price, currency in ((inactive, 1, "INR"), (active, 20, "INR")):
            self.post("/api/vendor-parts", {"vendor_id": vendor_id, "part_number": "P1", "unit_price": price, "currency": currency})
        design_id = self.design()
        item = self.post(f"/api/designs/{design_id}/bom", {"name": "Part", "part_number": "P1", "quantity": 2})
        data = self.client.get(f"/api/designs/{design_id}/bom").json()
        self.assertEqual(data["summary"]["total_cost"], 40)
        self.assertEqual(data["items"][0]["selected_vendor_id"], active)
        response = self.client.put(f"/api/bom-items/{item['id']}/vendor", json={"vendor_id": inactive})
        self.assertEqual(response.status_code, 400)
        self.post("/api/vendor-parts", {"vendor_id": active, "part_number": "P1", "unit_price": 5, "currency": "USD"})
        data = self.client.get(f"/api/designs/{design_id}/bom").json()
        self.assertEqual(data["summary"]["unpriced_lines"], 1)
        response = self.client.put(f"/api/bom-items/{item['id']}/vendor", json={"vendor_id": active})
        self.assertEqual(response.status_code, 400)
