import math
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator

from .engine.parser import PromptParser
from .engine.sizing import BaselineSizingEngine

router = APIRouter(tags=["SAM sizer"])

MAX_PAYLOAD_KG = 2000.0
MAX_RUNTIME_HRS = 72.0


class BuildSamRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    payload_kg: Optional[float] = None
    runtime_hrs: Optional[float] = None
    scale_height_with_payload: bool = False
    prompt: Optional[str] = Field(default=None, max_length=1000)

    @field_validator("payload_kg", "runtime_hrs")
    @classmethod
    def finite(cls, value):
        if value is not None and not math.isfinite(value):
            raise ValueError("must be a finite number")
        return value


@router.get("/api/v1/baseline")
def baseline_specs():
    engine = BaselineSizingEngine()
    return {
        "platform": "Dreambot SAM (Scalable Autonomous Mobile)",
        "baseline_payload_kg": engine.m0,
        "baseline_runtime_hrs": engine.e0,
        "baseline_chassis": {"length_m": engine.l0, "width_m": engine.w0, "height_m": engine.h0},
        "baseline_chassis_mass_kg": engine.chassis_mass_0,
        "battery_extension_rate_per_hr": engine.coeff,
        "limits": {"max_payload_kg": MAX_PAYLOAD_KG, "max_runtime_hrs": MAX_RUNTIME_HRS},
        "scaling_law": "alpha = (payload / baseline_payload)**(1/3)",
        "height_law": "H = H0 * (1 + 0.15 * max(0, runtime - baseline_runtime))",
    }


@router.post("/api/v1/build-sam")
def build_sam(request: BuildSamRequest):
    payload, runtime, parsed = request.payload_kg, request.runtime_hrs, None
    if (payload is None or runtime is None) and request.prompt and request.prompt.strip():
        parsed = PromptParser.parse(request.prompt).to_dict()
        payload = parsed["payload_kg"] if payload is None else payload
        runtime = parsed["runtime_hrs"] if runtime is None else runtime
    if payload is None or runtime is None:
        raise HTTPException(422, "Provide payload and runtime values, or a prompt containing both (for example '35 kg for 5 hours').")
    if not 0 < payload <= MAX_PAYLOAD_KG:
        raise HTTPException(422, f"Payload must be greater than 0 and at most {MAX_PAYLOAD_KG:g} kg.")
    if not 0 <= runtime <= MAX_RUNTIME_HRS:
        raise HTTPException(422, f"Runtime must be between 0 and {MAX_RUNTIME_HRS:g} hours.")

    sizer = BaselineSizingEngine()
    result = sizer.size_robot(payload, runtime, scale_height_with_payload=request.scale_height_with_payload).to_dict()
    return {
        "status": "success",
        "input_requirements": {
            **result["input_requirements"],
            "baseline_payload_kg": sizer.m0,
            "baseline_runtime_hrs": sizer.e0,
            "scale_height_with_payload": request.scale_height_with_payload,
        },
        "parsed_from_prompt": parsed,
        "scaled_dimensions": result["scaled_dimensions"],
        "scale_factors": {**result["scale_factors"], "alpha_cubed": result["scale_factors"]["volumetric_scale_factor"]},
        "urdf_bounding": result["urdf_bounding"],
    }
