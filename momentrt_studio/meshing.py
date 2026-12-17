"""Bound and construct physical and reference meshes for Studio."""

from __future__ import annotations
import math
from typing import Any
import MomentRT
from momentrt_studio.models import ProjectSettings


def build_mesh(
    *,
    settings: ProjectSettings,
    project: dict[str, Any],
    disks: list[MomentRT.SurfaceSource],
    detectors: dict[str, MomentRT.SurfaceDetector],
    sample: MomentRT.StructuredMedium,
    reference: bool,
) -> MomentRT.CartesianMesh | MomentRT.TetrahedralMesh:
    """Construct a mesh within the selected solver budget.

    Parameters
    ----------
    settings : ProjectSettings
        Validated dimensions, mesh family and node limit.
    project : dict
        Local resolution and contact distance in mm.
    disks, detectors : list, dict
        Source disks and receiver footprints.
    sample : StructuredMedium
        Physical geometry used for all comparisons.
    reference : bool
        Retain explicit connectivity when materials are replaced.

    Returns
    -------
    CartesianMesh or TetrahedralMesh
        Mesh in sample coordinates.
    """
    mesh: MomentRT.TetrahedralMesh | MomentRT.CartesianMesh
    width, depth, step = settings.width, settings.depth, settings.step
    mesh_type, refinement, limit = settings.mesh_type, settings.refinement, settings.limit
    model = settings.solver
    units = MomentRT.ureg
    if mesh_type == "Tetrahedral":
        contacts: list[MomentRT.SurfaceSource | MomentRT.SurfaceDetector] = []
        if refinement in ("Sources", "Both"):
            contacts.extend(disks)
        if refinement in ("Detectors", "Both"):
            contacts.extend(detectors.values())
        if contacts:
            if "contactStep" not in project or "contactDistance" not in project:
                raise ValueError("Both contact size and distance are required.")
            fine = project["contactStep"]
            distance = project["contactDistance"]
            if not 0.01 <= fine <= step or distance <= 0:
                raise ValueError("Use a positive refinement distance and a contact size from 0.01 mm to the global size.")
            # Bound work before asking the native mesher to refine the contact neighborhoods.
            extent = max(float(contact.radius.to("mm").magnitude) for contact in contacts) + distance
            local_volume = min(width, 2 * extent) ** 2 * min(depth, extent)
            # Bound the union of contact neighborhoods. Repeated contacts
            # share work and disjoint contacts each consume the budget.
            boxes = set()
            for contact in contacts:
                x, y = contact.position.to("mm").magnitude[:2]
                radius = float(contact.radius.to("mm").magnitude) + distance
                boxes.add((max(-width / 2, x - radius), min(width / 2, x + radius), max(-width / 2, y - radius), min(width / 2, y + radius), min(depth, radius)))
            xs = sorted({x for box in boxes for x in box[:2]})
            ys = sorted({y for box in boxes for y in box[2:4]})
            union = sum(
                (right - left) * (top - bottom) * max((h for x0, x1, y0, y1, h in boxes if x0 <= left and right <= x1 and y0 <= bottom and top <= y1), default=0)
                for left, right in zip(xs, xs[1:])
                for bottom, top in zip(ys, ys[1:])
            )
            if max(local_volume, union) / fine**3 > limit:
                raise ValueError("Increase the contact size or reduce the refinement distance.")
        mesh = MomentRT.TetrahedralMesh.from_sample(
            sample=sample,
            resolution=step * units.mm,
        )
        if contacts:
            mesh.refine_near(
                objects=contacts,
                resolution=fine * units.mm,
                distance=distance * units.mm,
            )
    else:
        mesh = MomentRT.CartesianMesh.from_sample(
            sample=sample,
            resolution=step * units.mm,
        )
    if reference and isinstance(mesh, MomentRT.TetrahedralMesh):
        # The reference uses the fitted vertices and elements as an explicit
        # mesh. Its optical regions differ from the original sample snapshot.
        mesh = MomentRT.TetrahedralMesh(points=mesh.points, tetrahedra=mesh.tetrahedra)
    node_count = math.prod(mesh.shape)
    if node_count > limit:
        raise ValueError(f"{node_count:,} nodes exceed the Studio {model} limit of {limit:,}. Increase element sizes or reduce refinement.")
    return mesh
