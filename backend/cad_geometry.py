import importlib
import logging
from pathlib import Path

logger = logging.getLogger(__name__)


def geometry_details(path: Path) -> dict:
    try:
        cq = importlib.import_module("cadquery")
    except ModuleNotFoundError as exc:
        if exc.name != "cadquery":
            raise
        return {
            "dimensions_available": False,
            "geometry_warning": "Solid dimensions are unavailable without optional CadQuery support; BOM quantities and costs are unaffected.",
        }
    try:
        bounds = cq.importers.importStep(str(path)).val().BoundingBox()
    except (ValueError, RuntimeError) as exc:
        logger.warning("STEP solid geometry could not be measured: %s", exc)
        return {"dimensions_available": False, "geometry_warning": f"Solid dimensions could not be measured: {exc}"[:300]}
    return {
        "dimensions_available": True,
        "model_bounding_box_mm": {
            "length_mm": round(bounds.xlen, 3), "width_mm": round(bounds.ylen, 3), "height_mm": round(bounds.zlen, 3),
        },
    }
