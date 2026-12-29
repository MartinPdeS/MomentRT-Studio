"""Validate Studio wire projects before allocating transport or display data."""

from __future__ import annotations
from dataclasses import dataclass
import math
from typing import Any, Literal


@dataclass(frozen=True, kw_only=True)
class ProjectSettings:
    """Validated mesh controls in mm and a solver-specific node budget."""

    solver: Literal["P1", "SP3", "P3"]
    width: float
    depth: float
    step: float
    display_step: float
    refinement: str
    limit: int

    @classmethod
    def parse(cls, *, project: dict[str, Any], action: str) -> ProjectSettings:
        """Validate a saved or interactive project.

        Parameters
        ----------
        project : dict
            Studio payload in mm, inverse mm, mW and nm.
        action : str
            Operation determining the display allocation.

        Returns
        -------
        ProjectSettings
            Validated numerical controls with legacy defaults.
        """
        if not isinstance(project, dict):
            raise ValueError("A project must be a JSON object.")
        required = {"sample", "solver", "width", "depth", "step", "reflectance", "wavelength"}
        if project.get("sample") != "Skin":
            required.update(("baseAbsorption", "baseScattering", "index", "anisotropy"))
        if project.get("sample") == "Layered":
            required.update(("layerAbsorption", "layerScattering", "thickness"))
        if "sources" not in project:
            required.update(("power", "sourceX", "sourceRadius"))
        if "detectors" not in project:
            required.update(("detectorX", "detectorRadius"))
        if required.difference(project):
            raise ValueError("Missing project fields: " + ", ".join(sorted(required.difference(project))))
        if project.get("adapt", "Manual") not in ("Manual", "Detector"):
            raise ValueError("Unknown adaptive mode.")
        if type(project.get("workers", 6)) is not int or not 1 <= project.get("workers", 6) <= 64:
            raise ValueError("Choose 1–64 CPU workers.")
        if project.get("compute", "cpu") not in ("direct", "cpu", "auto", "cuda", "metal"):
            raise ValueError("Unknown compute backend.")
        if project.get("basis", "Linear") not in ("Linear", "Quadratic") or project.get("momentSolver", "LU") not in ("LU", "Schwarz", "GMRES") or project.get("angular", "3") not in ("3", "5", "7"):
            raise ValueError("Check spatial basis, angular order and moment solver.")
        model = project["solver"]
        if model not in ("P1", "SP3", "P3") or action not in (
            "system",
            "mesh",
            "validate",
            "measure",
            "design",
            "matrix",
            "solve",
            "sensitivity",
        ):
            raise ValueError("Unknown solver or operation.")

        for collection in ("sources", "detectors", "spheres"):
            objects = project.get(collection, [])
            if not isinstance(objects, list) or len(objects) > 16:
                raise ValueError("Studio supports up to 16 objects of each type.")
            for item in objects:
                if not isinstance(item, dict) or any(type(value) not in (int, float) or not math.isfinite(value) for value in item.values()):
                    raise ValueError(f"Invalid numerical settings in {collection}.")

                required_item = {"x", "y"}
                if collection == "spheres":
                    required_item.update(("z", "absorption", "scattering"))
                else:
                    required_item.add("radius")
                    if collection == "sources":
                        required_item.add("power")
                    if "na" not in item and set(item).intersection({"beam", "tilt", "azimuth", "sigma", "coreIndex", "middleWeight", "centerWeight", "edgeWeight"}):
                        raise ValueError("Fiber settings require a numerical aperture.")
                    if collection == "detectors" and set(item).intersection({"beam", "sigma", "centerWeight", "middleWeight", "edgeWeight"}):
                        raise ValueError("Emission settings require a source.")
                if required_item.difference(item):
                    raise ValueError(f"Missing settings in {collection}.")
        for key, value in project.items():
            if key in ("sources", "detectors", "spheres"):
                continue
            if key not in ("name", "sample", "solver", "basis", "angular", "momentSolver", "compute", "adapt", "view", "meshType", "refine") and (type(value) not in (int, float) or not math.isfinite(value)):
                raise ValueError(f"Enter a finite number for {key}.")

        width = project["width"]
        depth = project["depth"]
        step = project["step"]
        if not (0.1 <= width <= 100 and 0.1 <= depth <= 100 and 0.01 <= step <= 100):
            raise ValueError("Use dimensions of 0.1–100 mm and a mesh step of 0.01–100 mm.")
        nodes = (math.ceil(width / step) + 1) ** 2 * (math.ceil(depth / step) + 1)
        limit = {"P1": 25000, "SP3": 9000, "P3": 3500}[model]
        if model != "P1":
            # Bound dense harmonic block assembly and edge enrichment before meshing.
            if model == "P3":
                limit = {"3": 3500, "5": 1200, "7": 500}[project.get("angular", "3")]
            if project.get("basis") == "Quadratic":
                limit //= 6
        if nodes > limit:
            raise ValueError(f"Increase the mesh step. Studio limits {model} to {limit:,} grid nodes.")

        if project.get("meshType", "Tetrahedral") != "Tetrahedral":
            raise ValueError("Studio supports only fitted tetrahedral meshes.")
        refinement = project.get("refine", "None")
        if refinement not in ("None", "Sources", "Detectors", "Both"):
            raise ValueError("Unknown contact refinement.")
        display_step = project.get("displayStep", 0.25)
        if action in ("validate", "solve", "sensitivity"):
            if not 0.01 <= display_step <= 100:
                raise ValueError("Use display spacing of 0.01–100 mm.")
            display_shape = (math.ceil(width / display_step) + 1, math.ceil(depth / display_step) + 1)
            if display_shape[0] ** 2 * display_shape[1] > 100000 or max(display_shape) > 256:
                raise ValueError("Increase display spacing. Limit the volume to 100,000 samples and 256 per axis.")

        return cls(solver=model, width=width, depth=depth, step=step, display_step=display_step, refinement=refinement, limit=limit)
