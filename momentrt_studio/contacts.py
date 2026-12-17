"""Construct disk and fiber contacts for Studio and its standalone Python export."""

from __future__ import annotations
import numpy as np
import MomentRT


def build_contacts(*, project: dict, sample: MomentRT.StructuredMedium) -> tuple[list[MomentRT.SurfaceSource], dict[str, MomentRT.SurfaceDetector]]:
    """Construct top-face contacts, retaining each fiber's acceptance or launch cone.

    Parameters
    ----------
    project : dict
        Positions and radii in mm, powers in mW, wavelength in nm. Fiber
        powers precede coupling. Disk powers already enter the sample.
    sample : MomentRT.StructuredMedium
        Sample whose top surface is at z = 0.

    Returns
    -------
    tuple
        Ordered sources and detectors indexed by D1, D2, and so on.
    """
    units = MomentRT.ureg
    sources = []
    detectors = {}
    for kind in ("sources", "detectors"):
        for index, item in enumerate(project[kind], start=1):
            emitting = kind == "sources"
            name = f"Source {index}" if emitting else f"Detector {index}"
            contact = dict(
                sample=sample,
                face="z_min",
                coordinates=(item["x"], item["y"]) * units.mm,
                name=name,
            )
            fiber = "na" in item
            if fiber:
                if "couplingIndex" not in item or not 0 < item["na"] <= item["couplingIndex"]:
                    raise ValueError(f"{name} requires 0 < NA ≤ coupling index.")
                contact.update(
                    core_diameter=2 * item["radius"] * units.mm,
                    numerical_aperture=item["na"],
                    coupling_index=item["couplingIndex"],
                )
                if item.get("coreIndex"):
                    contact["core_index"] = item["coreIndex"]
                if item.get("tilt"):
                    if not 0 <= item["tilt"] < 90:
                        raise ValueError("Tilt must be between 0 and 90 degrees, excluding 90.")
                    tilt, azimuth = np.deg2rad([item["tilt"], item.get("azimuth", 0)])
                    axis = np.array([np.sin(tilt) * np.cos(azimuth), np.sin(tilt) * np.sin(azimuth), np.cos(tilt)])
                    contact["launch_axis" if emitting else "collection_axis"] = axis if emitting else -axis
                if emitting:
                    if item.get("beam") == 1:
                        contact["gaussian_width"] = item.get("sigma", 5) * units.degree
                    elif item.get("beam") == 2:
                        contact["angular_profile"] = tuple(item.get(key, 1) for key in ("centerWeight", "middleWeight", "edgeWeight"))
                    elif item.get("beam"):
                        raise ValueError("Unknown fiber emission profile.")
            else:
                if "couplingIndex" in item or "efficiency" in item:
                    raise ValueError(f"{name} needs a numerical aperture for fiber optics.")
                contact["radius"] = item["radius"] * units.mm

            if emitting:
                contact["wavelength"] = project["wavelength"] * units.nm
                power = item["power"] * units.mW
                if fiber:
                    if not 0 < item.get("efficiency", 0) <= 1:
                        raise ValueError(f"{name} requires a coupling efficiency above 0% and at most 100%.")
                    source = MomentRT.SurfaceSource.fiber_on_face(**contact, launched_power=power, coupling_efficiency=item["efficiency"])
                else:
                    source = MomentRT.SurfaceSource.on_face(**contact, optical_power=power)
                sources.append(source)
            else:
                if "efficiency" in item:
                    raise ValueError("Coupling efficiency applies only to sources.")
                detector = MomentRT.SurfaceDetector.fiber_on_face if fiber else MomentRT.SurfaceDetector.full_hemisphere_on_face
                detectors[f"D{index}"] = detector(**contact)
    return sources, detectors
