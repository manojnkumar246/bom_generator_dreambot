from io import BytesIO

from openpyxl import load_workbook

from .support import ApiTest


class BomExportTests(ApiTest):
    def test_six_sheet_workbook_costs_grouping_and_selected_vendor(self):
        self.import_prices()
        design_id = self.design()
        self.upload(design_id)
        response = self.client.get(f"/api/designs/{design_id}/export.xlsx")
        self.assertEqual(response.status_code, 200, response.text[:100])
        wb = load_workbook(BytesIO(response.content))
        self.assertEqual(wb.sheetnames, [
            "Summary", "Multi-Level BOM", "Purchase List", "POs by Vendor", "Sourcing Options", "Vendor Directory"
        ])
        self.assertEqual(wb["Multi-Level BOM"].max_row, 79)
        self.assertEqual(wb["Multi-Level BOM"].row_dimensions[5].outlineLevel > 0, True)
        sheet = wb["Purchase List"]
        self.assertEqual(sheet.cell(sheet.max_row, 8).value, 180884)
        self.assertAlmostEqual(sum(sheet.cell(row, 8).value or 0 for row in range(2, sheet.max_row)), 180884)
        self.assertEqual(wb["Vendor Directory"].max_row, 12)

    def test_missing_prices_and_formula_like_names_are_exported_honestly(self):
        design_id = self.design("=1+1")
        self.post(f"/api/designs/{design_id}/bom", {"name": "=HYPERLINK(\"bad\")", "quantity": 3})
        response = self.client.get(f"/api/designs/{design_id}/export.xlsx")
        self.assertEqual(response.status_code, 200)
        wb = load_workbook(BytesIO(response.content))
        cell = wb["Multi-Level BOM"]["D2"]
        self.assertEqual(cell.data_type, "s")
        self.assertEqual(cell.value, '=HYPERLINK("bad")')
        self.assertEqual(wb["Purchase List"]["L2"].value, "NO PRICE")
        self.assertTrue(any(row[0] == "Action needed" for row in wb["Summary"].values))
