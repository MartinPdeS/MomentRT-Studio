"""Construct disk and fiber contacts for Studio and its standalone Python export."""

from __future__ import annotations
import MomentRT


def build_contacts(
    *, project: dict, sample: MomentRT.StructuredMedium
) -> tuple[list[MomentRT.SurfaceSource], dict[str, MomentRT.SurfaceDetector]]:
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
                    if not hasattr(MomentRT.SurfaceSource, "launch_sine_squared"):
                        if project["solver"] != "P1":
                            raise ValueError("This solver needs a MomentRT build with fiber launch cones. Upgrade MomentRT or use P1 for coupled power only.")
                        # Older P1 releases also use only coupled partial current.
                        del contact["numerical_aperture"], contact["coupling_index"]
                    source = MomentRT.SurfaceSource.fiber_on_face(
                        **contact, launched_power=power, coupling_efficiency=item["efficiency"]
                    )
                else:
                    source = MomentRT.SurfaceSource.on_face(**contact, optical_power=power)
                sources.append(source)
            else:
                if "efficiency" in item:
                    raise ValueError("Coupling efficiency applies only to sources.")
                detector = MomentRT.SurfaceDetector.fiber_on_face if fiber else MomentRT.SurfaceDetector.full_hemisphere_on_face
                detectors[f"D{index}"] = detector(**contact)
    return sources, detectors
