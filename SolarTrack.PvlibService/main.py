from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import pvlib

from sizing_engine import INDIAN_LOCATIONS, MODULE_PRESETS, SizingRequest, run_pvlib_sizing

app = FastAPI(
    title="SolarTrack pvlib-python Sizing Service",
    version="1.0.0",
    description="PV system design & engineering sizing microservice (1 kW - 1 MW) using pvlib-python.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "pvlib_version": pvlib.__version__,
    }


@app.get("/presets")
def get_presets():
    return {
        "locations": [
            {"key": k, **v} for k, v in INDIAN_LOCATIONS.items()
        ],
        "modules": [
            {"key": k, **v} for k, v in MODULE_PRESETS.items()
        ],
    }


@app.post("/calculate")
def calculate_sizing(request: SizingRequest):
    try:
        return run_pvlib_sizing(request)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
