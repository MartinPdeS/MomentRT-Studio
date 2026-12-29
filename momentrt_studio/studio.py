"""Local web editor for finite MomentRT contact experiments."""

from __future__ import annotations
from collections.abc import Callable
from typing import Any, Literal
import base64
import copy
import math
import time
import numpy as np
import MomentRT
from momentrt_studio.lab import readout, recover, spectrum
from momentrt_studio.contacts import build_contacts
from momentrt_studio.models import ProjectSettings
from momentrt_studio.meshing import build_mesh
from momentrt_studio.visualization import field_payload
from MomentRT.models.skin import ShimojoThreeLayer850nm


def evaluate(
    *,
    project: dict[str, Any],
    action: str,
    detector: str = "D1",
    reference: bool | Literal["layers", "inclusions"] = False,
    active_source: int | None = None,
    apertures: list[float] | None = None,
    progress: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    """Build and inspect or solve one finite contact experiment.

    Parameters
    ----------
    project : dict
        Studio settings in mm, inverse mm, nm and mW. All disks
        lie on the top face at z = 0. Mesh targets, contact distance
        and display spacing are in mm. Studio fits tetrahedra to the sample.
    action : str
        Requested system, mesh, validation, measurement, source matrix, solve, sensitivity or regional design operation.
    detector : str
        Detector name for P1 sensitivity, starting at D1.
    reference : bool or {"layers", "inclusions"}
        Use "layers" to replace layers with the sample background while
        retaining inclusions. Use "inclusions" or True to omit inclusions
        while retaining layers. Both use the complete geometry for meshing.
        False returns the original model.

    active_source : int or None
        Zero-based emitting disk for an isolated measurement. All contacts
        still participate in refinement. None activates the full source group.
    apertures : list of float or None
        Collection NAs for remeasuring the selected fiber on a shared field.
    progress : callable or None
        Receive stage names during interactive runs.

    Returns
    -------
    dict
        Figures, nodal fluence in W/m², powers in µW and diagnostics for the requested operation.
        Sensitivity returns a dimensionless adjoint and, for positive power, signed fractional
        absorption loss density in inverse square mm. A single resolution cannot establish convergence.
    """
    if action == "spectrum":
        return spectrum(settings=project)
    lab = project.get("lab") if isinstance(project, dict) else None
    if lab is not None:
        project = {k: v for k, v in project.items() if k != "lab"}
        if not isinstance(lab, dict):
            raise ValueError("Invalid laboratory settings.")
    units = MomentRT.ureg
    solvers = {"P1": MomentRT.P1, "SP3": MomentRT.SP3, "P3": MomentRT.P3}
    settings = ProjectSettings.parse(project=project, action=action)
    model = settings.solver
    width, depth, display_step = settings.width, settings.depth, settings.display_step
    limit = settings.limit
    if apertures is not None and (action != "measure" or not isinstance(apertures, list) or not 1 <= len(apertures) <= 256 or any(type(value) not in (int, float) or not math.isfinite(value) or value <= 0 for value in apertures)):
        raise ValueError("Provide 1–256 positive collection apertures for a measurement.")
    origin = (-width / 2, -width / 2, 0) * units.mm
    size = (width, width, depth) * units.mm
    if project["sample"] == "Skin":
        if project["wavelength"] != 850:
            raise ValueError("The Shimojo preset requires 850 nm.")
        sample = ShimojoThreeLayer850nm(origin=origin, size=size)
    else:
        sample = MomentRT.StructuredMedium(origin=origin, size=size)
        for region in ("base", "layer"):
            material = MomentRT.Material(
                phase_function=MomentRT.HenyeyGreenstein(),
                absorption=project[region + "Absorption"] / units.mm,
                reduced_scattering=project[region + "Scattering"] / units.mm,
                anisotropy=project["anisotropy"],
                refractive_index=project["index"],
            )
            if region == "base":
                sample.add_background(material=material)
                if project["sample"] == "Uniform":
                    break
            elif project["sample"] == "Layered":
                sample.add_layer(name="Upper layer", thickness=project["thickness"] * units.mm, material=material)
            else:
                raise ValueError("Unknown sample.")

    if reference is True:
        reference = "inclusions"
    if reference is not False and reference not in ("layers", "inclusions"):
        raise ValueError("Unknown reference model.")
    if reference and action not in ("solve", "sensitivity"):
        raise ValueError("Reference fields require a solve, sensitivity or regional design operation.")
    # Mesh the full geometry in every case. The shallow copy retains the
    # immutable layer tuple before add_structures appends the inclusions.
    optical_medium = copy.copy(sample) if reference == "inclusions" else sample
    layer_count = len(sample.structures)
    # "spheres" is the ordered inclusion list in existing Studio projects.
    for index, inclusion in enumerate(project.get("spheres", []), start=1):
        center = np.array([inclusion[axis] for axis in "xyz"]) * units.mm
        material = MomentRT.Material(
            phase_function=MomentRT.HenyeyGreenstein(),
            absorption=inclusion["absorption"] / units.mm,
            reduced_scattering=inclusion["scattering"] / units.mm,
            anisotropy=project["anisotropy"],
            refractive_index=1.4 if project["sample"] == "Skin" else project["index"],
        )
        name = f"Inclusion {index}"
        dimensions = ("sizeX", "sizeY", "sizeZ")
        if any(key in inclusion for key in dimensions):
            if "radius" in inclusion or not all(inclusion.get(key, 0) > 0 for key in dimensions):
                raise ValueError(f"{name} needs three positive box dimensions and no radius.")
            extent = np.array([inclusion[key] for key in dimensions]) * units.mm
            sample.add_structures(MomentRT.Box(origin=center - extent / 2, size=extent, name=name, material=material))
        else:
            sample.add_structures(MomentRT.Sphere(center=center, radius=inclusion["radius"] * units.mm, name=name, material=material))

    if reference == "layers":
        if not layer_count or sample.background is None:
            raise ValueError("Layer effect requires a layered sample or the skin preset.")
        optical_medium = MomentRT.StructuredMedium(origin=origin, size=size)
        optical_medium.add_background(material=sample.background)
        optical_medium.add_structures(*sample.structures[layer_count:])

    # Version 1 placed one source and one detector on the x axis.
    sources = project["sources"] if "sources" in project else [dict(x=project["sourceX"], y=0, radius=project["sourceRadius"], power=project["power"])]
    receivers = project["detectors"] if "detectors" in project else [dict(x=project["detectorX"], y=0, radius=project["detectorRadius"])]
    if not sources or not receivers:
        raise ValueError("Add at least one source and one detector.")

    disks, detectors = build_contacts(
        project={**project, "sources": sources, "detectors": receivers},
        sample=sample,
    )
    source = disks[0] if len(disks) == 1 else MomentRT.SurfaceSourceGroup(sources=disks)
    if active_source is not None:
        if action != "measure" or type(active_source) is not int or not 0 <= active_source < len(disks):
            raise ValueError("Select an existing source for measurement.")
        source = disks[active_source]
    if progress:
        progress("Meshing")
    mesh = build_mesh(settings=settings, project=project, disks=disks, detectors=detectors, sample=sample, reference=bool(reference))
    node_count = math.prod(mesh.shape)
    boundaries = MomentRT.Boundaries.uniform(condition=MomentRT.RobinBoundary(effective_reflectance=project["reflectance"]))
    if action in ("sensitivity", "design"):
        if model != "P1":
            raise ValueError("Detector sensitivities require P1.")
        if detector not in detectors:
            raise ValueError("Select an existing detector.")
    if model == "P1":
        compute = project.get("compute", "cpu")
        linear_options = {} if compute == "direct" else dict(linear_solver="cg", backend=compute, precision="mixed" if compute == "metal" else "float64")
        transport = MomentRT.P1(boundaries=boundaries, retain_adjoint=action in ("sensitivity", "design"), workers=project.get("workers", 6), **linear_options)
    elif project.get("angular", "3") != "3" or project.get("basis") == "Quadratic" or project.get("momentSolver", "LU") != "LU":
        family = MomentRT.PN if model == "P3" else MomentRT.SPN
        method = project.get("momentSolver", "LU").lower()
        transport = family(order=int(project.get("angular", "3")), boundaries=boundaries, spatial_order=2 if project.get("basis") == "Quadratic" else 1, linear_solver=method, progress=(lambda residual: progress(f"{method.upper()} · relative residual {residual:.2e}")) if progress else None)
    else:
        transport = solvers[model](boundaries=boundaries)
    simulation = MomentRT.Simulation(
        medium=optical_medium,
        mesh=mesh,
        source=source,
        detectors=detectors,
        solver=transport,
    )
    scan = None
    started = time.perf_counter()
    if project.get("adapt") == "Detector" and action in ("solve", "measure", "matrix", "sensitivity", "design"):
        target = project.get("targetError", 1)
        steps = project.get("maxPasses", 5)
        monitor = project.get("monitor", 1)
        if not 0 < target < 100 or type(steps) is not int or not 3 <= steps <= 10 or type(monitor) is not int or not 0 <= monitor <= len(detectors):
            raise ValueError("Choose an existing detector, a target between 0 and 100% and 3–10 passes.")
        monitor_label = f"D{monitor}" if monitor else "All detectors"
        if progress:
            progress(f"Refining for {monitor_label} · target {target:g}%")
        # Always mark on the physical sample, including when displaying a
        # material-free reference. This keeps both nodal arrays aligned.
        physical = copy.copy(simulation)
        physical.medium = sample
        physical.source = disks[0] if len(disks) == 1 else MomentRT.SurfaceSourceGroup(sources=disks)
        scan = physical.run_adaptive(detector=f"D{monitor or 1}", tolerance=target / 100, max_iterations=steps, max_nodes=limit, refine_interfaces=True, all_detectors=monitor == 0, per_source=True)
        mesh = scan.result.fluence.mesh
        node_count = math.prod(mesh.shape)
        simulation.mesh = mesh
    if action == "system":
        return {"figure": simulation.plot_system(show=False)}
    preview: dict[str, Any] = {}
    if action in ("mesh", "solve", "sensitivity"):
        points = mesh.points.to("mm").magnitude.reshape(-1, 3)
        cells = mesh.tetrahedra
    if action in ("mesh", "solve") and not reference:
        vertices = points[cells]
        volumes = np.abs(np.linalg.det(vertices[:, 1:] - vertices[:, :1])) / 6
        first, second = np.triu_indices(4, k=1)
        edges = np.linalg.norm(vertices[:, first] - vertices[:, second], axis=2)
        # The tetrahedral mean ratio equals one for an equilateral tetrahedron.
        quality = 12 * (3 * volumes) ** (2 / 3) / np.sum(edges**2, axis=1)
        preview = {
            "figure": mesh.plot(max_edges=25000, show=False),
            # Keep cell connectivity separate from the sampled wireframe. The
            # boundary trace contains all nodes in the solver's original order.
            "cellData": {key: {"dtype": dtype, "bdata": base64.b64encode(values.astype("<" + dtype).tobytes()).decode("ascii")} for key, dtype, values in (("nodes", "u4", cells), ("quality", "f4", quality), ("size", "f4", np.cbrt(volumes)))},
            "stats": {
                "nodes": node_count,
                "elements": len(cells),
                "edgeMin": float(edges.min()),
                "edgeMax": float(edges.max()),
                "volume": float(volumes.sum()),
                "qualityMin": float(quality.min()),
                "qualityMedian": float(np.median(quality)),
            },
        }
        # Each internal face has exactly two owners. Keep it once only where
        # their material labels differ, using the same centroid rule as P1.
        interfaces = []
        if sample.structures:
            labels = sample.material_labels(points=vertices.mean(axis=1) * units.mm)
            faces = np.sort(cells[:, ((0, 1, 2), (0, 1, 3), (0, 2, 3), (1, 2, 3))].reshape(-1, 3), axis=1)
            keys = (faces[:, 0].astype(np.int64) * node_count + faces[:, 1]) * node_count + faces[:, 2]
            order = np.argsort(keys)
            first_face, second_face = order[:-1], order[1:]
            paired = keys[first_face] == keys[second_face]
            first_face, second_face = first_face[paired], second_face[paired]
            left, right = labels[first_face // 4], labels[second_face // 4]
            changed = left != right
            owners = np.maximum(left[changed], right[changed])
            triangles = faces[first_face[changed]]
            for label in np.unique(owners):
                indices = triangles[owners == label].astype("<u4")
                interfaces.append(
                    {
                        "name": sample.structures[label - 1].name,
                        "inclusion": int(label - layer_count - 1) if label > layer_count else None,
                        "indices": {"dtype": "u4", "bdata": base64.b64encode(indices.tobytes()).decode("ascii")},
                    }
                )
        preview["figure"].update_layout(meta={"interfaces": interfaces})
        preview["surface"] = points[mesh.faces["z_min"], :2].tolist()
        if action == "mesh":
            return preview

    if progress:
        progress("Checking mesh and contacts")
    report = simulation.validate()
    response: dict[str, Any] = {"report": report.summary(), "valid": report.valid}
    if scan is not None:
        powers = scan.powers.to("uW").magnitude
        response["convergence"] = dict(
            detector=monitor_label,
            target=target,
            cells=scan.cells,
            powers=powers.tolist(),
            changes=[None if value is None else 100 * value for value in scan.changes],
            channels={name: [power * 1e6 for power in history] for name, history in scan.channel_powers.items()},
            estimatedError=None if scan.estimated_error is None else 100 * scan.estimated_error,
            areaErrors=(100 * np.array(scan.area_errors)).tolist(),
            stop="Target reached" if scan.converged else "Node limit reached" if scan.budget_reached else "Stagnated" if scan.stagnated else "Pass limit reached",
        )
    if action == "matrix" and report.valid:
        independent = simulation.iter_sources(sources={f"S{i}": disk for i, disk in enumerate(disks, 1)}, batch_size=len(disks))
        response["matrix"] = [
            dict(
                source=name,
                report=report.summary(),
                readings={key: item.collected_power.to("uW").magnitude for key, item in row.detectors.items()},
                energy={key: value.to("uW").magnitude for key, value in row.energy_balance.items()},
                linearResidual=row.linear_relative_residual,
            )
            for name, row in independent
        ]
        response["solveSeconds"] = time.perf_counter() - started
        return response
    if action in ("measure", "solve", "sensitivity", "design") and report.valid:
        if progress:
            progress("Assembling and solving")
        if scan is None:
            started = time.perf_counter()
        result = scan.result if scan is not None and not reference and active_source is None else simulation.run()
        if progress:
            progress("Preparing results")
        response["solveSeconds"] = time.perf_counter() - started
        if not isinstance(result, MomentRT.SimulationResult):
            raise TypeError("Studio requires a steady-state monochromatic result.")
        if model == "P1":
            response["performance"] = {key: result.diagnostics[key] for key in ("assembly_seconds", "setup_seconds", "linear_solve_seconds", "matrix_bytes", "iterations") if key in result.diagnostics}
            response["compute"] = f"{result.diagnostics.get('backend', 'cpu').upper()} · {result.diagnostics.get('precision', 'float64')} · {result.diagnostics['method'].upper()}"
        response["residualHistory"] = list(result.diagnostics.get("residual_history", []))
        response["unknowns"] = result.diagnostics.get("unknowns")
        if "solver_method" in result.diagnostics:
            response["compute"] = f"{'SP' if model == 'SP3' else 'P'}{project.get('angular', '3')} · {project.get('basis', 'Linear')} · {project.get('momentSolver', 'LU')}"
        response["readings"] = {key: item.collected_power.to("uW").magnitude for key, item in result.detectors.items()}
        if action in ("solve", "measure", "design"):
            response["footprintErrors"] = {name: float(abs((item.sampled_area / item.geometric_area).to("").magnitude - 1)) for name, item in result.detectors.items()}
            if hasattr(result, "verify"):
                response["verification"] = result.verify()
        if action == "measure" and apertures is not None:
            if detector not in detectors:
                raise ValueError("Choose one fiber and up to 256 apertures.")
            receiver = receivers[list(detectors).index(detector)]
            if "na" not in receiver:
                raise ValueError("Select an optical fiber.")
            response["collection"] = []
            for aperture in apertures:
                variant = dict(project, sources=[], detectors=[dict(receiver, na=aperture)])
                _, contacts = build_contacts(project=variant, sample=sample)
                response["collection"].append(contacts["D1"].measure(result=result).collected_power.to("uW").magnitude)
        if action == "sensitivity":
            sensitivity = result.sensitivity(detector=detector)
            if sensitivity.adjoint is None:
                raise ValueError("P1 did not retain an adjoint field.")
            response["residual"] = sensitivity.linear_relative_residual
            fields = {"adjoint": sensitivity.adjoint}
            if not reference:
                response["nodes"] = np.column_stack((points, sensitivity.adjoint.values.magnitude.ravel())).tolist()
            if sensitivity.collected_power is not None and sensitivity.collected_power.magnitude > 0:
                contributions = sensitivity.relative_absorption.to("mm").magnitude
                element_volumes = sensitivity.volumes.to("mm**3").magnitude
                density = contributions / element_volumes
                if not reference:
                    response["elements"] = np.column_stack((sensitivity.positions.to("mm").magnitude, element_volumes, density)).tolist()
                # Lump the element integrals and volumes equally to the four vertices.
                # The common factor of 1/4 cancels in the nodal density.
                weights = np.bincount(cells.ravel(), weights=np.repeat(element_volumes, 4))
                integrated = np.bincount(cells.ravel(), weights=np.repeat(contributions, 4))
                fields["banana"] = MomentRT.ScalarField(
                    mesh=mesh,
                    values=(integrated / weights).reshape(mesh.shape) / units.mm**2,
                    name="Relative absorption loss density",
                )
            for key, field in fields.items():
                sampled = field.resample(resolution=display_step * units.mm)
                minimum = float(field.values.magnitude.min())
                if key == "banana":
                    minimum = min(minimum, float(density.min()))
                response[key] = {
                    "shape": sampled.mesh.shape,
                    "values": sampled.values.to(field.values.units).magnitude.ravel().tolist(),
                    "interpolated": True,
                    "nodalMinimum": minimum,
                    "unit": "mm⁻²" if key == "banana" else "dimensionless",
                    "signed": key == "banana" and minimum < 0,
                }
                response[key]["nodal"] = field.values.magnitude.ravel().tolist()
            return response
        response.update(
            report=result.summary() + "\n\n" + report.summary(),
            linearResidual=result.linear_relative_residual,
            power=f"{result.detectors['D1'].collected_power.to('uW'):~.5gP}",
            energy={key: value.to("uW").magnitude for key, value in result.energy_balance.items()},
        )
        if lab is not None and action == "measure":
            response["instrument"] = readout(result=result, settings=lab)
        if lab is not None and action == "design":
            response["recovery"] = recover(result=result, settings=lab)
        elif action == "design":
            study = result.sensitivities()
            index = list(study.sensitivities).index(detector)
            coefficients = study.region_sensitivities().to("mm").magnitude[index]
            response["lossLengths"] = dict(zip(study.region_names, coefficients.tolist(), strict=True))
            response["adjointResidual"] = study.sensitivities[detector].linear_relative_residual
        if action in ("measure", "design"):
            response["negativeFluence"] = bool(np.min(result.fluence.values.magnitude) < 0)
            return response

        response.update(field_payload(result=result, settings=settings, view=project.get("view", "volume"), disks=disks, detectors=detectors, preview=preview, reference=bool(reference)))
    return response
