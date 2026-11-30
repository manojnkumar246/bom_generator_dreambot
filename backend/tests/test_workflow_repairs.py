import csv
import io
import json
import struct
import zipfile
from pathlib import Path

from openpyxl import Workbook, load_workbook

from .support import ApiTest


class WorkflowRepairTests(ApiTest):
    @staticmethod
    def glb_bytes():
        chunk = json.dumps({"asset": {"version": "2.0"}}).encode("utf-8")
        chunk += b" " * ((4 - len(chunk) % 4) % 4)
        return (
            b"glTF" + struct.pack("<II", 2, 20 + len(chunk))
            + struct.pack("<I4s", len(chunk), b"JSON") + chunk
        )

    def test_all_attachment_categories_round_trip_and_product_batch_is_recorded(self):
        xlsx = io.BytesIO()
        workbook = Workbook()
        workbook.active.append(["Part", "Quantity"])
        workbook.save(xlsx)
        gerber = io.BytesIO()
        with zipfile.ZipFile(gerber, "w") as archive:
            archive.writestr("board.GTL", "G04 Provided manufacturing layer*\nM02*\n")
        attachments = [
            ("GLB", "real.glb", self.glb_bytes()),
            ("Guide", "real_guide.pdf", b"%PDF-1.4\n%%EOF"),
            ("BOM", "real.xlsx", xlsx.getvalue()),
            ("Gerber", "provided_layers.zip", gerber.getvalue()),
            ("Images", "real.png", b"\x89PNG\r\n\x1a\nactual test bytes"),
        ]
        response = self.client.post("/products/upload", data={
            "name": "All supplied formats", "file_types": [item[0] for item in attachments],
        }, files=[("files", (name, data, "application/octet-stream")) for _, name, data in attachments])
        self.assertEqual(response.status_code, 200, response.text)
        product = response.json()
        for item, (_, name, data) in zip(product["files"], attachments):
            self.assertEqual(item["filename"], name)
            download = self.client.get(f"/products/{product['id']}/files/{item['id']}")
            self.assertEqual(download.content, data)
        self.post("/vendors", {"vendor_id": "FORMATS", "company_name": "Formats vendor"})
        result = self.post("/rfq/send", {
            "vendor_id": "FORMATS", "product_id": product["id"],
            "product_name": "Customer-specified RFQ title", "batch_quantity": 7,
        })
        self.assertEqual(result["missing_files"], [])
        self.assertEqual(result["product_name"], "Customer-specified RFQ title")
        with zipfile.ZipFile(io.BytesIO(self.client.get(result["download_url"]).content)) as archive:
            manifest = json.loads(archive.read("RFQ_MANIFEST.json"))
            self.assertEqual(manifest["batch_quantity"], 7)
            uploaded = [item for item in manifest["included_files"] if item["source"] == "uploaded"]
            self.assertEqual(len(uploaded), 5)
            self.assertEqual(len(archive.namelist()), 7)
        self.assertEqual(self.client.post("/rfq/send", json={
            "vendor_id": "FORMATS", "product_id": product["id"], "batch_quantity": 0
        }).status_code, 422)

    def test_directory_invalid_contacts_and_malformed_csv_leave_existing_data_unchanged(self):
        self.post("/vendors", {"vendor_id": "KEEP", "company_name": "Unchanged"})
        for payload in [
            b"company_name,email\nFirst,valid@example.test\nSecond,not-an-email\n",
            b"company_name,whatsapp_number\nFirst,invalid-number\n",
            b"company_name,company_name\nFirst,Second\n",
            b'company_name,email\n"unterminated\n',
            b"company_name,email\n",
        ]:
            response = self.client.post("/import/vendors", files={"file": ("bad.csv", payload, "text/csv")})
            self.assertEqual(response.status_code, 422, response.text)
            vendors = self.client.get("/vendors").json()
            self.assertEqual([vendor["company_name"] for vendor in vendors], ["Unchanged"])

    def test_parts_bootstrap_is_idempotent_and_rejects_bad_references(self):
        seed = [{
            "part_id": "001", "part_name": "Canonical part", "quantity": 2,
            "products": ["SAM"],
        }]
        first = self.client.post("/parts/bootstrap", json=seed)
        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual(first.json()[0]["part_id"], "001")
        repeated = self.client.post("/parts/bootstrap", json=[{
            **seed[0], "part_name": "Should not replace real data",
        }])
        self.assertEqual(repeated.status_code, 200, repeated.text)
        self.assertEqual(repeated.json()[0]["part_name"], "Canonical part")
        self.assertEqual(len(repeated.json()[0]["usages"]), 1)

        vendor = self.post("/vendors", {
            "vendor_id": "VEN-ASSIGN", "company_name": "Assignment target",
            "api_key": "must-not-be-returned",
        })
        self.assertNotIn("api_key", vendor)
        updated = self.client.put("/parts/001", json={
            "part_id": "001", "vendor_id": "VEN-ASSIGN", "description": "saved edit",
        })
        self.assertEqual(updated.status_code, 200, updated.text)
        self.assertEqual(updated.json()["description"], "saved edit")
        persisted = self.client.get("/parts/001").json()
        self.assertEqual(persisted["vendor"]["vendor_id"], "VEN-ASSIGN")
        self.assertNotIn("api_key", persisted["vendor"])

        invalid = self.client.post("/parts", json={
            "part_id": "P-BAD", "vendor_id": "UNKNOWN",
        })
        self.assertEqual(invalid.status_code, 422)
        mismatch = self.client.put("/parts/001", json={"part_id": "002"})
        self.assertEqual(mismatch.status_code, 409)

        rejected_import = self.client.post("/import/bom", json=[
            {"part_id": "P-ATOMIC"}, {"part_id": "001"},
        ])
        self.assertEqual(rejected_import.status_code, 409)
        self.assertEqual(self.client.get("/parts/P-ATOMIC").status_code, 404)
        imported = self.client.post("/import/bom", json=[{"part_id": "P-IMPORTED"}])
        self.assertEqual(imported.status_code, 200, imported.text)

    def test_vendor_csv_is_atomic_and_name_only_imports_upsert(self):
        invalid = self.client.post("/import/vendors", files={
            "file": ("vendors.csv", b"company_name,email\nFirst,first@example.test\n,missing@example.test\n", "text/csv")
        })
        self.assertEqual(invalid.status_code, 422)
        self.assertEqual(self.client.get("/vendors").json(), [])

        contents = b"\xef\xbb\xbfcompany_name,email,services\nAcme Works,hello@example.test,\"CNC;PCB\"\n"
        for _ in range(2):
            response = self.client.post("/import/vendors", files={
                "file": ("vendors.csv", contents, "text/csv")
            })
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json()["imported"], 1)
        vendors = self.client.get("/vendors").json()
        self.assertEqual(len(vendors), 1)
        self.assertEqual(vendors[0]["company_name"], "Acme Works")
        self.assertEqual({service["service_name"] for service in vendors[0]["services"]}, {"CNC", "PCB"})
        self.assertEqual(len(self.client.get("/services").json()), 2)

    def test_products_upload_validates_atomically_and_downloads_owned_files(self):
        glb = self.glb_bytes()
        files = [
            ("files", ("frame.glb", glb, "model/gltf-binary")),
            ("files", ("guide.pdf", b"%PDF-1.4\n%%EOF", "application/pdf")),
        ]
        response = self.client.post(
            "/products/upload",
            data={"name": "Frame", "file_types": ["GLB", "Guide"]},
            files=files,
        )
        self.assertEqual(response.status_code, 200, response.text)
        product = response.json()
        self.assertEqual({item["filename"] for item in product["files"]}, {"frame.glb", "guide.pdf"})
        guide = next(item for item in product["files"] if item["filename"] == "guide.pdf")
        downloaded = self.client.get(f"/products/{product['id']}/files/{guide['id']}")
        self.assertEqual(downloaded.status_code, 200)
        self.assertEqual(downloaded.content, b"%PDF-1.4\n%%EOF")

        other = self.post("/products", {"id": "OTHER", "name": "Other"})
        wrong_owner = self.client.get(f"/products/{other['id']}/files/{guide['id']}")
        self.assertEqual(wrong_owner.status_code, 404)

        draft = self.client.post("/products/upload", data={"name": "Draft only"})
        self.assertEqual(draft.status_code, 200, draft.text)
        self.assertEqual(draft.json()["files"], [])

        bad = self.client.post(
            "/products/upload",
            data={"name": "Should not exist", "file_types": ["GLB"]},
            files={"files": ("invalid.glb", b"not-glb", "model/gltf-binary")},
        )
        self.assertEqual(bad.status_code, 422)
        names = {item["name"] for item in self.client.get("/products").json()}
        self.assertNotIn("Should not exist", names)

        invalid_update = self.client.post(
            "/products/upload",
            data={"name": "Renamed", "product_id": product["id"], "file_types": ["Guide"]},
            files={"files": ("broken.pdf", b"not-pdf", "application/pdf")},
        )
        self.assertEqual(invalid_update.status_code, 422)
        unchanged = next(item for item in self.client.get("/products").json() if item["id"] == product["id"])
        self.assertEqual(unchanged["name"], "Frame")
        self.assertEqual(len(unchanged["files"]), 2)

        traversal = self.client.post(
            "/products/upload",
            data={"name": "Unsafe name", "file_types": ["Guide"]},
            files={"files": ("..\\guide.pdf", b"%PDF-1.4\n%%EOF", "application/pdf")},
        )
        self.assertEqual(traversal.status_code, 422)

    def test_rfq_uses_only_exact_uploaded_product_files_and_real_parts(self):
        vendor = self.post("/vendors", {
            "vendor_id": "VEN-RFQ", "company_name": "Actual Vendor",
            "email": "rfq@example.test", "whatsapp_number": "+14155552671",
        })
        self.post("/parts", {
            "part_id": "PART-REAL", "part_name": "=Real bracket", "part_number": "BR-1",
            "description": "Actual description", "scalability_type": "Fixed DreamBot Part",
        })
        first = self.client.post(
            "/products/upload",
            data={"name": "Engine", "file_types": ["Guide"]},
            files={"files": ("manual.pdf", b"%PDF-1.7\n%%EOF", "application/pdf")},
        )
        self.assertEqual(first.status_code, 200, first.text)
        second = self.client.post(
            "/products/upload",
            data={"name": "Engine Plus", "file_types": ["Guide"]},
            files={"files": ("other.pdf", b"%PDF-1.7\n%%EOF", "application/pdf")},
        )
        self.assertEqual(second.status_code, 200, second.text)

        request = {
            "vendor_id": vendor["vendor_id"],
            "product_id": first.json()["id"],
            "parts": [{"part_id": "PART-REAL", "quantity": 3}],
            "batch_quantity": 3,
        }
        result = self.post("/rfq/send", request)
        self.assertEqual(result["product_id"], first.json()["id"])
        self.assertEqual(result["status"], "Prepared")
        self.assertEqual(result["delivery_status"], "Not sent")
        self.assertTrue(result["email_url"].startswith("mailto:"))
        self.assertTrue(result["whatsapp_url"].startswith("https://wa.me/"))
        self.assertEqual(result["missing_files"], ["GLB", "Gerber", "Images"])
        self.assertNotIn("api_key", result["vendor"])

        zip_response = self.client.get(result["download_url"])
        with zipfile.ZipFile(io.BytesIO(zip_response.content)) as bundle:
            names = bundle.namelist()
            self.assertIn("Product_Files/Guide/001_manual.pdf", names)
            self.assertTrue(any(name.endswith("_BOM.csv") for name in names))
            self.assertTrue(any(name.endswith("_BOM.xlsx") for name in names))
            self.assertFalse(any(name.lower().endswith((".glb", ".gbr", ".png")) for name in names))
            manifest = json.loads(bundle.read("RFQ_MANIFEST.json"))
            self.assertEqual(manifest["product_id"], first.json()["id"])
            self.assertEqual(manifest["batch_quantity"], 3)
            self.assertNotIn("Product_Files/Guide/002_other.pdf", names)
            self.assertNotIn("other.pdf", bundle.read("RFQ_MANIFEST.json").decode())
            cover = bundle.read("RFQ_COVER_LETTER.txt").decode()
            self.assertIn("No message was sent", cover)
            self.assertIn("attach the downloaded zip", cover.lower())
            bom_csv = next(name for name in names if name.endswith("_BOM.csv"))
            csv_rows = list(csv.reader(io.StringIO(bundle.read(bom_csv).decode("utf-8-sig"))))
            self.assertEqual(csv_rows[1][2], "'=Real bracket")
            bom_xlsx = next(name for name in names if name.endswith("_BOM.xlsx"))
            worksheet = load_workbook(io.BytesIO(bundle.read(bom_xlsx)), data_only=False).active
            self.assertEqual(worksheet["C2"].value, "'=Real bracket")

        record = self.client.get("/rfq/records").json()[0]
        self.assertEqual(record["status"], "Prepared")
        self.assertEqual(record["delivery_status"], "Not sent")
        self.assertIsNotNone(record["created_at"])

        second_result = self.post("/rfq/send", request)
        self.assertNotEqual(result["rfq_id"], second_result["rfq_id"])

    def test_rfq_rejects_missing_selected_data_and_missing_referenced_files(self):
        vendor = self.post("/vendors", {"vendor_id": "VEN-EMPTY", "company_name": "No Contact"})
        self.assertIsNone(vendor.get("email"))
        self.assertEqual(self.client.post("/rfq/send", json={
            "vendor_id": vendor["vendor_id"], "product_name": "No source"
        }).status_code, 422)
        self.assertEqual(self.client.post("/rfq/send", json={
            "vendor_id": vendor["vendor_id"], "product_name": "Unknown part",
            "parts": [{"part_id": "MISSING", "quantity": 1}],
        }).status_code, 404)
        self.post("/parts", {"part_id": "REAL", "part_name": "Real part"})
        prepared = self.post("/rfq/send", {
            "vendor_id": vendor["vendor_id"], "product_name": "Part-only RFQ",
            "parts": [{"part_id": "REAL", "quantity": 1}],
        })
        self.assertIsNone(prepared["email_url"])
        self.assertIsNone(prepared["whatsapp_url"])
        self.assertIsNone(prepared["vendor"]["email"])
        self.assertIsNone(prepared["vendor"]["whatsapp_number"])
        product = self.client.post(
            "/products/upload",
            data={"name": "Broken source", "file_types": ["Guide"]},
            files={"files": ("manual.pdf", b"%PDF-1.4\n%%EOF", "application/pdf")},
        ).json()
        Path(product["files"][0]["file_path"]).unlink()
        response = self.client.post("/rfq/send", json={
            "vendor_id": vendor["vendor_id"], "product_id": product["id"],
        })
        self.assertEqual(response.status_code, 422)

