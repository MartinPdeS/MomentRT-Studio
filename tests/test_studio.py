"""Integration checks for the local contact editor."""

from __future__ import annotations
from unittest.mock import patch
import base64
import numpy as np
import MomentRT
from MomentRT.models.skin import ShimojoThreeLayer850nm
import pytest
import momentrt_studio.studio
from MomentRT.transport.p1 import _PreparedDiffusion
from MomentRT.detector import NegativeDetectorPowerError


PROJECT = {
    "sample": "Uniform",
    "solver": "P1",
    "view": "slices",
    "width": 6,
    "depth": 4,
    "step": 0.5,
    "baseAbsorption": 0.02,
    "baseScattering": 1,
    "index": 1.4,
    "anisotropy": 0.8,
    "wavelength": 850,
    "power": 1,
    "sourceX": -1,
    "sourceRadius": 0.8,
    "detectorX": 1,
    "detectorRadius": 0.8,
    "reflectance": 0,
}


def test_contact_workflow() -> None:
    """Check that the reported detector reading scales with incoming power."""
    for action in ("system", "mesh"):
        preview = momentrt_studio.studio.evaluate(project=PROJECT, action=action)
        assert preview["figure"].layout.scene.xaxis.title.text == "x [mm]"

    validation = momentrt_studio.studio.evaluate(project=PROJECT, action="validate")
    assert validation["valid"] and "power" not in validation

    readings = []
    for power in (1, 2):
        result = momentrt_studio.studio.evaluate(
            project={**PROJECT, "power": power},
            action="solve",
        )
        assert "Source sampled area" in result["report"]
        assert np.isfinite(result["solveSeconds"]) and result["solveSeconds"] >= 0
        assert 0 <= result["linearResidual"] < 1e-9
        assert "Fluence" in result["figure"].layout.title.text
        assert result["power"].endswith("µW")
        flux = result["flux"]
        samples = np.asarray(flux["samples"])
        assert samples.shape[1] == 6
        assert np.all((samples[:, 2] > 0) & (samples[:, 2] < PROJECT["depth"]))
        below_source = (np.hypot(samples[:, 0] - PROJECT["sourceX"], samples[:, 1]) < 0.6) & (samples[:, 2] < 0.5)
        assert np.any(below_source)
        assert np.mean(samples[below_source, 5]) > 0
        assert np.max(np.linalg.norm(samples[:, 3:], axis=1)) <= flux["maximum"]
        if power == 1:
            reference_vectors = samples
        else:
            np.testing.assert_allclose(samples[:, :3], reference_vectors[:, :3])
            np.testing.assert_allclose(samples[:, 3:], 2 * reference_vectors[:, 3:], atol=1e-10)
        readings.append(float(result["power"].split()[0]))

    assert readings[0] > 0
    assert readings[1] == pytest.approx(2 * readings[0], rel=1e-4)


def test_studio_mesh_family() -> None:
    """Check that the default mesh has fitted faces and reject Cartesian requests."""
    preview = momentrt_studio.studio.evaluate(project=PROJECT, action="mesh")
    assert preview["surface"]
    with pytest.raises(ValueError, match="tetrahedral"):
        momentrt_studio.studio.evaluate(project=dict(PROJECT, meshType="Cartesian"), action="mesh")


def test_studio_limits() -> None:
    """Reject oversized requests and incorrect preset wavelengths before solving."""
    with pytest.raises(ValueError, match="mesh step"):
        momentrt_studio.studio.evaluate(
            project={**PROJECT, "step": 0.01},
            action="solve",
        )

    with pytest.raises(ValueError, match="850 nm"):
        momentrt_studio.studio.evaluate(
            project={**PROJECT, "sample": "Skin", "wavelength": 600},
            action="solve",
        )


def test_multi_contact_study() -> None:
    """Compare two simultaneous disks with the sum of separate P1 solves."""
    disks = [{"x": -1, "y": y, "radius": 0.8, "power": 1} for y in (-1, 1)]
    project = {
        **PROJECT,
        "displayStep": 0.5,
        "sources": disks,
        "detectors": [{"x": 1, "y": y, "radius": 0.8} for y in (-1, 1)],
        "spheres": [{"x": 0, "y": 0, "z": 2, "radius": 0.7, "absorption": 0.4, "scattering": 1}],
    }
    combined = momentrt_studio.studio.evaluate(
        project=project,
        action="solve",
    )
    separate = [
        momentrt_studio.studio.evaluate(
            project={**project, "sources": [disk]},
            action="measure",
        )
        for disk in disks
    ]
    assert combined["energy"]["incoming_power"] == pytest.approx(2000)
    assert combined["grid"]["shape"] == (13, 13, 9)
    assert len(combined["grid"]["values"]) == 13 * 13 * 9
    assert "grid" not in separate[0]
    for detector in ("D1", "D2"):
        expected = sum(result["readings"][detector] for result in separate)
        assert combined["readings"][detector] == pytest.approx(expected, rel=1e-8)


def test_fitted_mesh_and_display_independence() -> None:
    """Check a non-grid interface and preserve FEM data across display spacings."""
    project = {
        **PROJECT,
        "sample": "Layered",
        "thickness": 0.73,
        "layerAbsorption": 0.04,
        "layerScattering": 1.5,
        "meshType": "Tetrahedral",
        "step": 0.8,
        "refine": "Both",
        "contactStep": 0.4,
        "contactDistance": 0.3,
        "displayStep": 0.5,
    }
    preview = momentrt_studio.studio.evaluate(
        project=project,
        action="mesh",
    )
    coarse = momentrt_studio.studio.evaluate(
        project={**project, "refine": "None"},
        action="mesh",
    )
    stats = preview["stats"]
    assert stats["nodes"] > coarse["stats"]["nodes"]
    assert stats["volume"] == pytest.approx(144)
    assert 0 < stats["qualityMin"] <= stats["qualityMedian"] <= 1
    columns = {key: np.frombuffer(base64.b64decode(value["bdata"]), dtype="<" + value["dtype"]) for key, value in preview["cellData"].items()}
    assert columns["nodes"].size == 4 * stats["elements"]
    assert columns["nodes"].max() < stats["nodes"]
    assert columns["quality"].min() == pytest.approx(stats["qualityMin"])
    assert np.median(columns["quality"]) == pytest.approx(stats["qualityMedian"])
    assert np.sum(columns["size"].astype(float) ** 3) == pytest.approx(stats["volume"])
    boundary = preview["figure"].data[0]
    (interface,) = preview["figure"].layout.meta["interfaces"]
    assert interface["name"] == "Upper layer" and interface["inclusion"] is None
    ids = np.frombuffer(base64.b64decode(interface["indices"]["bdata"]), dtype="<u4").reshape(-1, 3)
    assert np.unique(ids, axis=0).shape == ids.shape
    assert np.allclose(np.asarray(boundary.z)[ids], project["thickness"])
    xy = np.column_stack((boundary.x, boundary.y))[ids]
    assert np.abs(np.linalg.det(xy[:, 1:] - xy[:, :1])).sum() / 2 == pytest.approx(PROJECT["width"] ** 2)
    assert preview["figure"].data[1].name == "Tetrahedral edges"
    triangles = np.asarray(preview["surface"])
    side_a = triangles[:, 1] - triangles[:, 0]
    side_b = triangles[:, 2] - triangles[:, 0]
    areas = np.abs(side_a[:, 0] * side_b[:, 1] - side_a[:, 1] * side_b[:, 0]) / 2
    assert areas.sum() == pytest.approx(PROJECT["width"] ** 2)

    first = momentrt_studio.studio.evaluate(
        project=project,
        action="solve",
    )
    second = momentrt_studio.studio.evaluate(
        project={**project, "displayStep": 0.25},
        action="solve",
    )
    assert first["mesh"]["stats"] == stats
    nodes = np.asarray(first["nodes"])
    assert nodes.shape == (stats["nodes"], 4)
    assert np.any(np.isclose(nodes[:, 2], 0.73))
    assert first["grid"]["interpolated"]
    assert first["grid"]["shape"] == (13, 13, 9)
    assert second["grid"]["shape"] == (25, 25, 17)
    assert first["readings"] == pytest.approx(second["readings"])
    np.testing.assert_allclose(first["nodes"], second["nodes"])
    np.testing.assert_allclose(first["profiles"], second["profiles"])


def test_refinement_limits() -> None:
    """Reject invalid local sizing before requesting native meshing."""
    project = {
        **PROJECT,
        "meshType": "Tetrahedral",
        "refine": "Sources",
        "contactStep": 0.7,
        "contactDistance": 0.3,
    }
    with pytest.raises(ValueError, match="contact size"):
        momentrt_studio.studio.evaluate(
            project=project,
            action="mesh",
        )
    with pytest.raises(ValueError, match="display spacing"):
        momentrt_studio.studio.evaluate(
            project={**project, "displayStep": 0.01},
            action="validate",
        )


@pytest.mark.parametrize("mesh_settings", [{}, {"meshType": "Tetrahedral"}], ids=["default", "explicit"])
def test_studio_sensitivity(*, mesh_settings: dict[str, str]) -> None:
    """Compare integrated D2 loss with a centered absorption difference.

    Parameters
    ----------
    mesh_settings : dict
        Default or explicit tetrahedral selection.
    """
    project = dict(
        PROJECT,
        **mesh_settings,
        refine="Both",
        contactStep=0.35,
        contactDistance=0.3,
        detectors=[dict(x=1, y=-1, radius=0.6), dict(x=1, y=1, radius=0.6)],
    )
    data = momentrt_studio.studio.evaluate(project=project, action="sensitivity", detector="D2")
    nodes = np.asarray(data["nodes"])
    assert nodes[nodes[:, 3].argmax(), 1] > 0
    assert data["residual"] < 1e-9
    for key in ("adjoint", "banana"):
        assert len(data[key]["values"]) == np.prod(data[key]["shape"])
        assert np.isfinite(data[key]["values"]).all()
    elements = np.asarray(data["elements"])
    assert elements[:, 3].sum() == pytest.approx(144)
    assert elements[:, 4].min() < 0 < elements[:, 4].max()
    step = 1e-5
    readings = [momentrt_studio.studio.evaluate(project=dict(project, baseAbsorption=0.02 + offset), action="measure")["readings"]["D2"] for offset in (-step, 0, step)]
    assert elements[:, 3] @ elements[:, 4] == pytest.approx((readings[0] - readings[2]) / (2 * step * readings[1]), rel=1e-6)


def test_studio_sensitivity_requires_p1_and_named_detector() -> None:
    """Reject unsupported solvers and absent detectors."""
    with pytest.raises(ValueError, match="require P1"):
        momentrt_studio.studio.evaluate(project=dict(PROJECT, solver="SP3"), action="sensitivity")
    with pytest.raises(ValueError, match="existing detector"):
        momentrt_studio.studio.evaluate(project=PROJECT, action="sensitivity", detector="D2")


@pytest.mark.parametrize("mesh_settings", [{}, {"meshType": "Tetrahedral"}], ids=["default", "explicit"])
@pytest.mark.parametrize("dimensions", [{"radius": 0.8}, {"sizeX": 1.4, "sizeY": 1.6, "sizeZ": 1.2}], ids=["sphere", "box"])
def test_inclusion_effect(*, mesh_settings: dict[str, str], dimensions: dict[str, float]) -> None:
    """Check all three fields against a matched reference.

    Parameters
    ----------
    mesh_settings : dict
        Default or explicit tetrahedral selection.
    dimensions : dict
        Sphere radius or full box side lengths in millimeters.
    """
    project = dict(
        PROJECT,
        **mesh_settings,
        sourceX=0,
        detectorX=2,
        spheres=[dict(x=1, y=0, z=1, absorption=0.6, scattering=1, **dimensions)],
    )
    if "sizeX" in dimensions:
        # The offset box changes the fitted surface triangles. Resolve the
        # disk footprint before comparing the two mirrored reference points.
        project.update(refine="Both", contactStep=0.22, contactDistance=0.3)
    for action, keys in [("solve", ("grid",)), ("sensitivity", ("adjoint", "banana"))]:
        actual = momentrt_studio.studio.evaluate(project=project, action=action)
        reference = momentrt_studio.studio.evaluate(project=project, action=action, reference=True)
        for key in keys:
            field = np.array(actual[key]["values"]).reshape(actual[key]["shape"])
            baseline = np.array(reference[key]["values"]).reshape(reference[key]["shape"])
            resolution = (field.shape[0] - 1) // 6
            center = (4 * resolution, 3 * resolution, resolution)
            assert field[center] < 0.9 * baseline[center]
            if key == "grid":
                mirror = (2 * resolution, 3 * resolution, resolution)
                assert field[center] < 0.8 * field[mirror]
                assert baseline[center] == pytest.approx(baseline[mirror], rel=0.05)

    # An optically matched inclusion must leave no contrast, even though its
    # fitted geometry refines the mesh compared with an empty sample.
    matched = dict(project, spheres=[dict(project["spheres"][0], absorption=0.02)])
    actual = momentrt_studio.studio.evaluate(project=matched, action="solve")
    reference = momentrt_studio.studio.evaluate(project=matched, action="solve", reference=True)
    np.testing.assert_allclose(actual["grid"]["values"], reference["grid"]["values"], rtol=1e-10)


def test_isolated_measurements() -> None:
    """Check that isolation preserves additive powers and reports solve stages."""
    project = {
        **PROJECT,
        "sources": [{"x": -1, "y": y, "radius": 0.8, "power": power} for y, power in [(-1, 1), (1, 2)]],
        "detectors": [{"x": 1, "y": y, "radius": 0.8} for y in (-1, 1)],
    }
    stages: list[str] = []
    combined = momentrt_studio.studio.evaluate(project=project, action="measure", progress=stages.append)
    isolated = [momentrt_studio.studio.evaluate(project=project, action="measure", active_source=index) for index in range(2)]
    assert stages == ["Meshing", "Checking mesh and contacts", "Assembling and solving", "Preparing results"]
    for detector, power in combined["readings"].items():
        assert sum(row["readings"][detector] for row in isolated) == pytest.approx(power)
    with pytest.raises(ValueError, match="existing source"):
        momentrt_studio.studio.evaluate(project=project, action="measure", active_source=-1)


@pytest.mark.parametrize("dimensions", [{"sizeX": 1}, {"sizeX": 1, "sizeY": 0, "sizeZ": 1}, {"sizeX": 1, "sizeY": 1, "sizeZ": 1, "radius": 1}])
def test_invalid_box(*, dimensions: dict[str, float]) -> None:
    """Reject incomplete, nonpositive and ambiguous box sizes before meshing.

    Parameters
    ----------
    dimensions : dict
        Invalid inclusion dimensions in millimeters.
    """
    inclusion = dict(x=0, y=0, z=1, absorption=0.4, scattering=1, **dimensions)
    with pytest.raises(ValueError, match="box dimensions"):
        momentrt_studio.studio.evaluate(project=dict(PROJECT, spheres=[inclusion]), action="mesh")


@pytest.mark.parametrize("mesh_settings", [{}, {"meshType": "Tetrahedral"}], ids=["default", "explicit"])
def test_layer_effect(*, mesh_settings: dict[str, str]) -> None:
    """Compare the layer reference with an optically matched upper layer.

    Parameters
    ----------
    mesh_settings : dict
        Default or explicit tetrahedral selection.
    """
    project = dict(
        PROJECT,
        **mesh_settings,
        sample="Layered",
        thickness=0.8,
        layerAbsorption=0.2,
        layerScattering=1,
        spheres=[dict(x=0.4, y=0, z=1.6, sizeX=1.6, sizeY=1.2, sizeZ=1, absorption=0.5, scattering=1)],
    )
    matched = dict(project, layerAbsorption=project["baseAbsorption"])
    for action, fields in [("solve", ("grid",)), ("sensitivity", ("adjoint", "banana"))]:
        reference = momentrt_studio.studio.evaluate(project=project, action=action, reference="layers")
        expected = momentrt_studio.studio.evaluate(project=matched, action=action)
        actual = momentrt_studio.studio.evaluate(project=project, action=action)
        assert reference["readings"] == pytest.approx(expected["readings"], rel=1e-10)
        assert actual["readings"]["D1"] < reference["readings"]["D1"]
        for field in fields:
            np.testing.assert_allclose(reference[field]["values"], expected[field]["values"], rtol=1e-10)
            assert not np.allclose(reference[field]["values"], actual[field]["values"])


def test_skin_layer_reference() -> None:
    """Verify that the skin reference uses hypodermis throughout the sample."""
    skin = dict(PROJECT, sample="Skin", anisotropy=0.9)
    uniform = dict(skin, sample="Uniform", baseAbsorption=0.04, baseScattering=1.33)
    reference = momentrt_studio.studio.evaluate(project=skin, action="solve", reference="layers")
    # Fit the same interfaces as the reference so the only change is the optical medium.
    width = skin["width"]
    units = MomentRT.ureg
    sample = ShimojoThreeLayer850nm(origin=(-width / 2, -width / 2, 0) * units.mm, size=(width, width, skin["depth"]) * units.mm)
    fitted = MomentRT.TetrahedralMesh.from_sample(sample=sample, resolution=skin["step"] * units.mm)
    mesh = MomentRT.TetrahedralMesh(points=fitted.points, tetrahedra=fitted.tetrahedra)
    with patch("momentrt_studio.studio.build_mesh", return_value=mesh):
        expected = momentrt_studio.studio.evaluate(project=uniform, action="solve")
    np.testing.assert_allclose(reference["grid"]["values"], expected["grid"]["values"], rtol=1e-10)
    with pytest.raises(ValueError, match="layered sample"):
        momentrt_studio.studio.evaluate(project=uniform, action="solve", reference="layers")


@pytest.mark.parametrize("numerical_aperture", [0.22, 0.44, 1.4])
def test_fiber_power(*, numerical_aperture: float) -> None:
    """Compare coupling and collection with full-hemisphere disk power.

    Parameters
    ----------
    numerical_aperture : float
        Dimensionless aperture of the receiving fiber.
    """
    contact = dict(radius=0.8, y=0, couplingIndex=1.4)
    model = dict(
        PROJECT,
        sources=[dict(contact, x=-1, power=2, na=0.22, efficiency=0.4)],
        detectors=[dict(contact, x=1, na=numerical_aperture)],
    )
    disk = momentrt_studio.studio.evaluate(project=PROJECT, action="measure")
    fiber = momentrt_studio.studio.evaluate(project=model, action="measure")
    assert fiber["energy"]["incoming_power"] == pytest.approx(800)
    assert fiber["readings"]["D1"] == pytest.approx(disk["readings"]["D1"] * 0.8 * (numerical_aperture / 1.4) ** 2)


def test_fiber_adjoint() -> None:
    """Check adjoint scaling and cancellation in normalized absorption sensitivity."""
    project = dict(PROJECT, detectors=[dict(x=1, y=0, radius=0.8, na=0.7, couplingIndex=1.4)])
    disk = momentrt_studio.studio.evaluate(project=PROJECT, action="sensitivity")
    fiber = momentrt_studio.studio.evaluate(project=project, action="sensitivity")
    np.testing.assert_allclose(fiber["adjoint"]["values"], np.array(disk["adjoint"]["values"]) / 4, atol=1e-14)
    np.testing.assert_allclose(fiber["banana"]["values"], disk["banana"]["values"], atol=1e-14)


@pytest.mark.parametrize("invalid", [{"na": 1.5}, {"na": 0}, {"efficiency": 0}, {"efficiency": 1.01}, {"couplingIndex": -1}])
def test_invalid_launch(*, invalid: dict[str, float]) -> None:
    """Reject invalid dimensionless launch settings before meshing.

    Parameters
    ----------
    invalid : dict
        Invalid source field and its value.
    """
    source = dict(x=-1, y=0, radius=0.8, power=1, na=0.22, couplingIndex=1.4, efficiency=0.8)
    with pytest.raises(ValueError, match="Source 1"):
        momentrt_studio.studio.evaluate(project=dict(PROJECT, sources=[source | invalid]), action="validate")


def test_solver_device() -> None:
    """Compare the multicore default with an explicit direct measurement."""
    direct = momentrt_studio.studio.evaluate(project={**PROJECT, "compute": "direct", "workers": 1}, action="measure")
    assert direct["compute"].endswith("LU")
    result = momentrt_studio.studio.evaluate(project=PROJECT, action="measure")
    assert result["compute"] == "CPU · float64 · CG"
    assert result["performance"]["iterations"] > 0
    assert result["performance"]["linear_solve_seconds"] > 0
    assert result["readings"] == pytest.approx(direct["readings"], rel=1e-9)


def test_matrix_prepares_once(monkeypatch):
    """Compare every column with independent solves and count solver setups."""
    project = dict(PROJECT, detectorX=2, detectorRadius=0.55, compute="direct", sources=[dict(x=x, y=0, radius=0.65, power=1 + x / 2) for x in (-1, 0, 1)])
    expected = [momentrt_studio.studio.evaluate(project=project, action="measure", active_source=i)["readings"]["D1"] for i in range(3)]
    setups = []
    solver = _PreparedDiffusion._solver

    def counted(self, *, matrix):
        """Record each setup of the common P1 operator."""
        setups.append(matrix)
        return solver(self, matrix=matrix)

    monkeypatch.setattr(_PreparedDiffusion, "_solver", counted)
    result = momentrt_studio.studio.evaluate(project=project, action="matrix")
    assert len(setups) == 1
    np.testing.assert_allclose([row["readings"]["D1"] for row in result["matrix"]], expected, rtol=1e-10)


def test_refinement_stop():
    """Require two stable steps before declaring the detector converged."""
    project = dict(PROJECT, meshType="Tetrahedral", adapt="Detector", monitor=1, targetError=10, maxPasses=5, displayStep=0.5)
    result = momentrt_studio.studio.evaluate(project=project, action="measure")
    history = result["convergence"]
    assert history["stop"] == "Target reached"
    assert 3 <= len(history["cells"]) < 5
    assert history["powers"][-1] == result["readings"]["D1"]
    assert max(history["areaErrors"][-2:]) <= 5
    project.update(targetError=1e-10, maxPasses=3)
    assert momentrt_studio.studio.evaluate(project=project, action="measure")["convergence"]["stop"] == "Pass limit reached"


def test_remeasure_angular_collection():
    """Check the same outgoing trace at two NAs with tilt and Fresnel losses."""
    settings = dict(y=0, radius=0.8, na=0.39, couplingIndex=1.4, coreIndex=1.46, tilt=10, azimuth=30)
    project = dict(PROJECT, solver="SP3", sources=[dict(settings, x=-1, power=1, efficiency=1, beam=1, sigma=4)], detectors=[dict(settings, x=1)])
    result = momentrt_studio.studio.evaluate(project=project, action="measure", apertures=[0.39, 0.8])
    project["detectors"][0]["na"] = 0.8
    second = momentrt_studio.studio.evaluate(project=project, action="measure")
    np.testing.assert_allclose(result["collection"], [result["readings"]["D1"], second["readings"]["D1"]], rtol=1e-10)


@pytest.mark.parametrize("invalid", [{"workers": 0}, {"workers": 1.5}, {"adapt": "Unknown"}, {"compute": "Unknown"}, {"width": float("inf")}, {"detectors": [{"radius": 1, "x": 1, "y": 0, "beam": 1}]}])
def test_preflight_guards(invalid):
    """Reject invalid projects before any native mesh construction."""
    with pytest.raises(ValueError):
        momentrt_studio.studio.evaluate(project=dict(PROJECT, **invalid), action="mesh")


def test_multi_contact_budget(monkeypatch):
    """Reject cumulative disjoint regions before entering the native mesher."""
    sources = [dict(x=x, y=y, radius=0.4, power=1) for x in (-2, 0, 2) for y in (-2, 0, 2)]
    project = dict(PROJECT, meshType="Tetrahedral", refine="Sources", sources=sources, contactDistance=0.2, contactStep=0.05)
    monkeypatch.setattr(momentrt_studio.studio.MomentRT.TetrahedralMesh, "from_sample", lambda **kwargs: pytest.fail("Allocated a mesh beyond preflight budget"))
    with pytest.raises(ValueError, match="contact size"):
        momentrt_studio.studio.evaluate(project=project, action="mesh")


def test_overlapping_negative_radiance():
    """Reject all negative narrow-angle readings without clipping or aliasing."""
    contact = dict(x=0, y=0, radius=0.8, couplingIndex=1.4)
    project = dict(PROJECT, solver="SP3", baseScattering=4, sources=[dict(contact, power=1, na=0.8, efficiency=1)])
    signed = []
    for aperture in (0.01, 0.04, 0.07, 0.12):
        project["detectors"] = [dict(contact, na=aperture)]
        with pytest.raises(NegativeDetectorPowerError, match="angular moments") as caught:
            momentrt_studio.studio.evaluate(project=project, action="measure")
        signed.append(caught.value.power.to("uW").magnitude)
    assert np.all(np.diff(signed) < 0)


def test_design_gradient_and_skin_selectivity() -> None:
    """Check the signed absorption derivative of measured power on a fixed mesh."""
    result = momentrt_studio.studio.evaluate(project=PROJECT, action="design")
    assert result["adjointResidual"] < 1e-7
    derivative = -result["readings"]["D1"] * result["lossLengths"]["Background"]
    for step in (1e-4, 5e-5, 2.5e-5):
        powers = [momentrt_studio.studio.evaluate(project={**PROJECT, "baseAbsorption": PROJECT["baseAbsorption"] + sign * step}, action="measure")["readings"]["D1"] for sign in (-1, 1)]
        assert derivative == pytest.approx((powers[1] - powers[0]) / (2 * step), rel=5e-5)
    skin = momentrt_studio.studio.evaluate(project={**PROJECT, "sample": "Skin"}, action="design")
    assert skin["lossLengths"]["Dermis"] > 0
    assert skin["lossLengths"]["Epidermis"] > 0
    assert "grid" not in skin


def test_detector_electronics_and_saturation() -> None:
    """Compare electrical readings with independent shot and read noise estimates."""
    settings = dict(response=0.5, dark=1, density=2, bandwidth=100, transmission=0.9, saturation=50)
    for saturation in (50, 1):
        output = momentrt_studio.studio.evaluate(project={**PROJECT, "lab": dict(settings, saturation=saturation)}, action="measure")
        name, power, signal, shot, rms, snr, saturated = output["instrument"][0]
        assert name == "D1" and signal == pytest.approx(power * 0.45)
        assert shot == pytest.approx(1e12 * np.sqrt(2 * 1.602176634e-19 * (signal * 1e-6 + 1e-9) * 100))
        assert rms == pytest.approx(np.hypot(shot, 20))
        assert saturated is (saturation == 1)
        if saturated:
            assert snr is None
        else:
            assert snr == pytest.approx(1e6 * signal / rms)
        assert all(output["verification"].values())


def test_recover_perturbed_absorption() -> None:
    """Generate an independent forward measurement, then estimate its small perturbation."""
    solve = momentrt_studio.studio.evaluate
    measured = solve(project={**PROJECT, "baseAbsorption": 0.0201}, action="measure")["readings"]["D1"]
    settings = dict(scale=0.01, strength=0.01, positive=False, measurements=[[measured, 0.001]])
    fit = solve(project={**PROJECT, "lab": settings}, action="design")["recovery"]
    assert fit["rank"] == 1 and fit["converged"]
    assert fit["changes"] == pytest.approx([0.0001], rel=0.002)
    assert fit["history"][-1] < fit["history"][0]
    layered = solve(project={**PROJECT, "sample": "Layered", "layerAbsorption": 0.021, "layerScattering": 1, "thickness": 1, "lab": settings}, action="design")["recovery"]
    assert layered["regions"] == ["Background", "Upper layer"]
    assert layered["rank"] == 1
    image = solve(project={**PROJECT, "lab": dict(settings, shape=[3, 2], tv=0.01)}, action="design")["recovery"]
    assert image["shape"] == [3, 2] and len(image["changes"]) == 6 and image["rank"] == 1
    assert np.allclose(image["bounds"], [[-3, 0], [3, 4]])
    assert image["history"][-1] < image["history"][0]
    with pytest.raises(ValueError):
        solve(project={**PROJECT, "lab": dict(settings, measurements=[[measured, 0]])}, action="design")


def test_material_spectra_and_interpolation() -> None:
    """Check spectral support, interpolation, independent water absorption and units."""
    solve = momentrt_studio.studio.evaluate
    settings = dict(nm=850, index=1.4, g=0.9, blood=0.03, oxygen=0.8, water=0.65, hb=150, mu500=2, exponent=1.2, melanin=0.03, concentration=1)
    for kind in ("Blood", "Perfused dermis", "Dermis", "Epidermis", "Intralipid", "Water absorption"):
        response = solve(project=dict(settings, material=kind), action="spectrum")
        assert response["selected"][0] == 850
        assert np.isfinite(response["rows"]).all()
    assert response["selected"][1] == pytest.approx(0.0043)
    measured = dict(settings, material="Measured", table=[[800, 0.1, 1, 0.7], [900, 0.2, 0.5, 0.9]], source="Test phantom")
    assert solve(project=measured, action="spectrum")["selected"] == pytest.approx([850, 0.15, 0.75, 0.8])
    for invalid in (dict(nm=750), dict(table=measured["table"][::-1]), dict(source="")):
        with pytest.raises(ValueError):
            solve(project={**measured, **invalid}, action="spectrum")


def test_moment_verification() -> None:
    """Check exact residual updates and separate spatial stopping evidence."""
    project = dict(PROJECT, solver="P3", step=1.5, basis="Quadratic", angular="3", momentSolver="Schwarz")
    log = []
    result = momentrt_studio.studio.evaluate(project=project, action="measure", progress=log.append)
    assert result["valid"] and result["unknowns"] > 0
    assert result["residualHistory"][-1] < 1e-9
    assert sum("relative residual" in line for line in log) == len(result["residualHistory"])
    assert "convergence" not in result
    refined = momentrt_studio.studio.evaluate(project=dict(project, basis="Linear", adapt="Detector", maxPasses=3), action="measure")
    assert len(refined["convergence"]["cells"]) == 3
    with pytest.raises(ValueError):
        momentrt_studio.studio.evaluate(project=dict(project, angular="8"), action="measure")
