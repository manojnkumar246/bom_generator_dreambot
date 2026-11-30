from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from pathlib import Path

from step_parser import parse_step_structure

app = FastAPI(title="STEP CAD Analysis Worker", version="2.0.0")
UPLOAD_ROOT = Path("/app/uploads").resolve()


class AnalyzeRequest(BaseModel):
    file_path: str


def detect_units(text):
    upper = text.upper()
    if "SI_UNIT(.MILLI.,.METRE.)" in upper:
        return "millimetre"
    if "SI_UNIT(.CENTI.,.METRE.)" in upper:
        return "centimetre"
    if "SI_UNIT($,.METRE.)" in upper:
        return "metre"
    if "'INCH'" in upper:
        return "inch"
    return None


@app.get("/")
def index():
    return {"service": "cad-worker", "endpoints": ["GET /health", "POST /analyze", "GET /docs"]}


@app.get("/health")
def health():
    return {"ok": True, "parser": "STEP product structure (NAUO)", "geometry": "CadQuery/Open Cascade"}


@app.post("/analyze")
def analyze(req: AnalyzeRequest):
    path = Path(req.file_path).resolve()
    if UPLOAD_ROOT not in path.parents or not path.exists() or path.suffix.lower() not in (".step", ".stp"):
        raise HTTPException(status_code=400, detail="STEP file path is invalid")
    try:
        text = path.read_text(errors="ignore")
        structure = parse_step_structure(text)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Unable to read STEP file: {exc}")

    has_tree = bool(structure["tree"]) and structure["assembly_links"] > 0
    result = {
        "status": "ok" if has_tree else "partial",
        "source_file": path.name,
        "units_detected": detect_units(text),
        "tree": structure["tree"],
        "unique_products": structure["unique_products"],
        "assembly_links": structure["assembly_links"],
        "node_count": structure["node_count"],
        "truncated": structure["truncated"],
        "dimensions_available": False,
        "message": (f"Assembly structure extracted: {structure['node_count']} BOM nodes, "
                    f"{structure['unique_products']} unique products."
                    if has_tree else
                    "No assembly links found in this STEP file. Export it from CAD with assembly structure preserved."),
    }

    try:
        import cadquery as cq
        bb = cq.importers.importStep(str(path)).val().BoundingBox()
        result["model_bounding_box_mm"] = {"length_mm": round(bb.xlen, 3), "width_mm": round(bb.ylen, 3),
                                           "height_mm": round(bb.zlen, 3)}
        result["dimensions_available"] = True
    except Exception as exc:
        result["geometry_warning"] = str(exc)[:300]
    return result
