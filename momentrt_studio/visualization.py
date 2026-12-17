"""Sample solved fields and bounded flux vectors for the Studio viewport."""

from __future__ import annotations
from typing import Any
import numpy as np
import MomentRT
from momentrt_studio.models import ProjectSettings


def field_payload(
    *,
    result: MomentRT.SimulationResult,
    settings: ProjectSettings,
    view: str,
    disks: list[MomentRT.SurfaceSource],
    detectors: dict[str, MomentRT.SurfaceDetector],
    preview: dict[str, Any],
    reference: bool,
) -> dict[str, Any]:
    """Prepare viewport data and nodal values for section plots.

    Parameters
    ----------
    result : SimulationResult
        Monochromatic field solution.
    settings : ProjectSettings
        Dimensions and display spacing in mm.
    view : str
        Requested plot representation.
    disks, detectors : list, dict
        Physical overlays.
    preview : dict
        Mesh preview and quality statistics.
    reference : bool
        Return scalar data alone for field comparisons.

    Returns
    -------
    dict
        Display grid and optional profiles, flux and figure.
    """
    units = MomentRT.ureg
    width, depth, display_step = settings.width, settings.depth, settings.display_step
    origin = (-width / 2, -width / 2, 0) * units.mm
    size = (width, width, depth) * units.mm
    mesh = result.fluence.mesh
    response: dict[str, Any] = {}
    display = result.fluence
    nodal_values = result.fluence.values.to("W/m**2").magnitude
    if isinstance(mesh, MomentRT.TetrahedralMesh):
        display = result.fluence.resample(resolution=display_step * units.mm)
    response["grid"] = {
        "shape": display.mesh.shape,
        "values": display.values.to("W/m**2").magnitude.ravel().tolist(),
        "interpolated": isinstance(mesh, MomentRT.TetrahedralMesh),
        "nodalMinimum": float(nodal_values.min()),
    }
    if isinstance(mesh, MomentRT.TetrahedralMesh):
        response["grid"]["nodal"] = nodal_values.ravel().tolist()
    if reference:
        return response
    if isinstance(mesh, MomentRT.TetrahedralMesh):
        response["tetrahedra"] = mesh.tetrahedra.ravel().tolist()
        # Sample each depth profile on the FEM field independently of the volume texture.
        positions = np.empty((len(disks), 101, 3))
        for index, disk in enumerate(disks):
            positions[index, :, :2] = disk.position.to("mm").magnitude[:2]
        positions[:, :, 2] = np.linspace(0, depth, 101)
        response["profiles"] = mesh._interpolate(
            points=positions * units.mm,
            values=nodal_values,
        ).tolist()
        response["nodes"] = np.column_stack((mesh.points.to("mm").magnitude.reshape(-1, 3), nodal_values)).tolist()

    # Select real element centers near regular bin centers, without
    # averaging vectors across material boundaries or biasing fine regions.
    flux = None
    if result.flux is not None:
        centers = result.flux.positions.to("mm").magnitude
        vectors = result.flux.values.to("W/m**2").magnitude
        scaled = (centers - origin.to("mm").magnitude) * 18 / size.to("mm").magnitude
        bins = np.floor(scaled).astype(int)
        distance_squared = np.sum((scaled - bins - 0.5) ** 2, axis=1)
        order = np.argsort(distance_squared, kind="stable")
        _, first_indices = np.unique(bins[order], axis=0, return_index=True)
        selected = order[first_indices]
        flux = {
            "samples": np.column_stack((centers[selected], vectors[selected])).tolist(),
            "maximum": float(np.linalg.norm(vectors, axis=1).max()),
        }

    response.update(
        mesh=preview,
        flux=flux,
        figure=display.plot(
            view=view,
            scale="linear",
            overlays=[*disks, *detectors.values()],
            show=False,
        ),
    )
    return response
