"""Optical laboratory adapters. Studio uses mm, nm and microwatts."""

from typing import Any
import numpy as np
import MomentRT as rt


def spectrum(*, settings: dict[str, Any]) -> dict[str, Any]:
    """Sample a material at the requested wavelength and across its support."""
    u = rt.ureg
    kind = settings["material"]
    wave = settings["nm"]
    n = settings["index"]
    table = None
    tissue = None
    low, high = 400, 1000
    source = "MomentRT · " + kind
    if kind == "Measured":
        table = np.asarray(settings["table"], dtype=float)
        if table.ndim != 2 or table.shape[1] != 4 or len(table) < 2 or not np.isfinite(table).all() or np.any(np.diff(table[:, 0]) <= 0) or np.any(table[:, 0] <= 0) or np.any(table[:, 1:3] < 0) or np.any(abs(table[:, 3]) >= 1):
            raise ValueError("Provide increasing nm, nonnegative μa and μs′, and |g| < 1.")
        low, high = table[0, 0], table[-1, 0]
        source = settings["source"].strip()
        if not source:
            raise ValueError("Supply the measurement source.")
    elif kind in ("Perfused dermis", "Blood", "Water absorption"):
        blood = kind == "Blood"
        water = kind == "Water absorption"
        tissue = rt.PerfusedDermis(
            blood_volume_fraction=1 if blood else 0 if water else settings["blood"],
            oxygen_saturation=settings["oxygen"],
            hydration=1 if water else settings["water"],
            hemoglobin_concentration=settings["hb"] * u.g / u.L,
            reduced_scattering_at_500nm=settings["mu500"] / u.mm,
            scattering_power=settings["exponent"],
            refractive_index=n,
            anisotropy=settings["g"],
        )
        source = "Prahl OMLC hemoglobin and bundled water absorption · user-defined scattering law"
    elif kind == "Intralipid":
        low = 600
    if not low <= wave <= high:
        raise ValueError(f"Select a wavelength between {low:g} and {high:g} nm.")
    rows = []
    for nm in np.unique(np.append(np.linspace(low, high, 61), wave)):
        if table is not None:
            rows.append([float(nm), *[float(np.interp(nm, table[:, 0], col)) for col in table.T[1:]]])
            continue
        wavelength = float(nm) * u.nm
        if tissue is not None:
            material = tissue.at(wavelength=wavelength)
        elif kind == "Epidermis":
            material = rt.materials.Epidermis(melanin_fraction=settings["melanin"], wavelength=wavelength, refractive_index=n)
        elif kind == "Dermis":
            material = rt.materials.Dermis(hydration=settings["water"], wavelength=wavelength, refractive_index=n)
        elif kind == "Intralipid":
            material = rt.materials.Intralipid(concentration=settings["concentration"], wavelength=wavelength, refractive_index=n)
        else:
            raise ValueError("Unknown material.")
        rows.append([float(nm), float(material.absorption.to("1/mm").magnitude), float(material.reduced_scattering.to("1/mm").magnitude), float(material.anisotropy)])
    return dict(rows=rows, source=source, selected=next(row for row in rows if row[0] == wave))


def readout(*, result: Any, settings: dict[str, Any]) -> list[list[Any]]:
    """Convert each detector power to electrical signal and noise at the model wavelength."""
    u = rt.ureg
    wave = next(iter(result.detectors.values())).wavelength
    grid = np.array([0.99, 1.01]) * wave
    diode = rt.Photodiode(
        responsivity=rt.DetectorResponsivity(wavelengths=grid, responsivity=np.full(2, settings["response"]) * u.A / u.W),
        dark_current=settings["dark"] * u.nA,
        noise_density=settings["density"] * u.pA / u.Hz**0.5,
        bandwidth=settings["bandwidth"] * u.Hz,
        saturation_current=settings["saturation"] * u.uA,
        optical_filter=rt.OpticalFilter(wavelengths=grid, transmission=np.full(2, settings["transmission"])),
    )
    rows = []
    for key, item in result.detectors.items():
        reading = diode.read(measurement=item)
        rows.append([key, float(item.collected_power.to("uW").magnitude), float(reading.photocurrent.to("uA").magnitude), float(reading.shot_noise.to("pA").magnitude), float(reading.noise.to("pA").magnitude), reading.snr, reading.saturated])
    return rows


def recover(*, result: Any, settings: dict[str, Any]) -> dict[str, Any]:
    """Recover regional absorption changes from detector-ordered powers and RMS errors."""
    study = result.sensitivities()
    u = rt.ureg
    data = np.asarray(settings["measurements"], dtype=float)
    if data.shape != (len(study.sensitivities), 2) or np.any(data[:, 0] < 0):
        raise ValueError("Supply one power and positive RMS uncertainty per detector in order.")
    shape = settings.get("shape")
    edges = None
    bounds = None
    if shape is None:
        labels, groups = np.unique(study.labels, return_inverse=True)
        if labels[0] > 1:
            raise ValueError("First region is unresolved. Refine the mesh.")
        names = [study.region_names[int(i - labels[0])] for i in labels]
    else:
        if not isinstance(shape, list) or len(shape) != 2 or not all(type(v) is int and 2 <= v <= 12 for v in shape):
            raise ValueError("Use 2–12 bins per axis.")
        nx, nz = shape
        centers = next(iter(study.sensitivities.values())).positions.to("mm").magnitude[:, [0, 2]]
        points = result.fluence.mesh.points.to("mm").magnitude.reshape(-1, 3)[:, [0, 2]]
        lower, upper = points.min(axis=0), points.max(axis=0)
        bounds = [lower.tolist(), upper.tolist()]
        ix, iz = np.floor((centers - lower) / (upper - lower) * shape).astype(int).T
        groups = iz * nx + ix
        if not np.array_equal(np.unique(groups), np.arange(nx * nz)):
            raise ValueError("Empty reconstruction bins. Reduce bin count or refine the mesh.")
        bins = np.arange(nx * nz).reshape(nz, nx)
        edges = np.vstack([np.column_stack((bins[:, :-1].ravel(), bins[:, 1:].ravel())), np.column_stack((bins[:-1].ravel(), bins[1:].ravel()))])
        names = [f"X{x + 1} Z{z + 1}" for z in range(nz) for x in range(nx)]
    problem = rt.Reconstruction(studies=[study], labels=groups, measurements=data[:, 0] * u.uW, noise=data[:, 1] * u.uW, scale=settings["scale"] / u.mm)
    fit = problem.solve(strength=settings["strength"], positive=settings["positive"], edges=edges, tv_strength=settings.get("tv", 0) if shape else 0)
    prediction = fit.prediction.to("uW").magnitude
    matrix = problem.matrix * problem.scale / problem.noise[:, None]
    return dict(
        shape=shape,
        bounds=bounds,
        regions=names,
        changes=fit.change.to("1/mm").magnitude.tolist(),
        rank=fit.rank,
        converged=fit.converged,
        history=list(map(float, fit.objectives)),
        singular=np.linalg.svd(matrix, compute_uv=False).tolist(),
        channels=[[name, float(base * 1e6), float(power), float(value), float((value - power) / noise)] for name, base, (power, noise), value in zip(study.sensitivities, problem.baseline, data, prediction, strict=True)],
    )
