import math

from backend.tests.support import ApiTest, SAMPLES


class SamBuilderTests(ApiTest):
    def test_prompt_sizing_matches_volumetric_scaling_and_exports_urdf(self):
        body = self.post("/api/v1/build-sam", {"prompt": "Build SAM carrying 35kg for 5 hours"})
        alpha = (35 / 10) ** (1 / 3)
        self.assertEqual(body["input_requirements"]["payload_kg"], 35)
        self.assertEqual(body["input_requirements"]["runtime_hrs"], 5)
        self.assertTrue(math.isclose(body["scaled_dimensions"]["length_m"], 0.5 * alpha, abs_tol=1e-4))
        self.assertTrue(math.isclose(body["scaled_dimensions"]["height_m"], 0.3 * (1 + 0.15 * 3), abs_tol=1e-4))
        self.assertEqual(body["urdf_bounding"]["estimated_total_mass_kg"], 95.0)
        self.assertIn('<link name="base_link">', body["urdf_bounding"]["urdf_xml_snippet"])
        coupled = self.post("/api/v1/build-sam", {"payload_kg": 35, "runtime_hrs": 5, "scale_height_with_payload": True})
        self.assertGreater(coupled["scaled_dimensions"]["height_m"], body["scaled_dimensions"]["height_m"])
        self.assertEqual(self.client.get("/api/v1/baseline").json()["baseline_chassis_mass_kg"], 15.0)

    def test_invalid_sizing_requests_are_rejected(self):
        for body in ({}, {"prompt": "no numbers here"}, {"payload_kg": 0, "runtime_hrs": 2},
                     {"payload_kg": -5, "runtime_hrs": 2}, {"payload_kg": 5000, "runtime_hrs": 2},
                     {"payload_kg": 10, "runtime_hrs": -1}, {"payload_kg": 10, "runtime_hrs": 500},
                     {"payload_kg": 10, "runtime_hrs": 2, "unexpected": 1}):
            self.assertEqual(self.client.post("/api/v1/build-sam", json=body).status_code, 422, body)

    def test_sam_cad_model_imports_as_a_costed_design_hierarchy(self):
        design_id = self.design("SAM v3")
        response = self.client.post(f"/api/designs/{design_id}/upload", files={
            "stepFile": ("SAM_v3.step", (SAMPLES / "SAM_v3.step").read_bytes(), "application/step")
        })
        self.assertEqual(response.status_code, 200, response.text)
        bom = self.client.get(f"/api/designs/{design_id}/bom").json()
        self.assertGreaterEqual(len(bom["items"]), 17)
