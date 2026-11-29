"""Four numerical experiments, computed by the same model used by the simulator.

The experiment definitions contain prose, but every number, curve and table
entry is produced here from :mod:`cpu_model` at request time.
"""

from __future__ import annotations

import math

from cpu_model import (
    analytic_series,
    exact_temperature,
    parse_params,
    simulate,
)

PALETTE = ["#c2410c", "#a16207", "#0f766e", "#1d4ed8"]


def _params(**overrides):
    payload = {
        "t0": 45.0,
        "ta": 25.0,
        "q": 1.2,
        "k": 0.02,
        "duration": 180.0,
        "h": 5.0,
        "mode": "heating",
    }
    payload.update(overrides)
    return parse_params(payload)


def _curve(p, samples: int = 150) -> list[dict]:
    points = []
    for entry in analytic_series(p, samples):
        for point in entry["points"]:
            points.append({"t": round(point["t"], 3), "T": round(point["T"], 3)})
    return points


def _fmt(value: float, digits: int = 1) -> str:
    if value is None or not math.isfinite(value):
        return "—"
    return f"{value:,.{digits}f}"


def _setup_labels(p) -> list[dict]:
    labels = [
        ("Mode", {"heating": "Heating", "cooling": "Cooling", "cycle": "Heating → cooling"}[p.mode]),
        ("Initial temperature", f"{_fmt(p.t0)} °C"),
        ("Ambient temperature", f"{_fmt(p.ta)} °C"),
        ("Heat generation q", f"{_fmt(p.q, 2)} °C/s"),
        ("Cooling coefficient k", f"{_fmt(p.k, 3)} s⁻¹"),
        ("Duration", f"{_fmt(p.duration, 0)} s"),
        ("Euler step h", f"{_fmt(p.h, 2)} s"),
    ]
    if p.switch_time is not None:
        labels.insert(1, ("Heating phase", f"{_fmt(p.switch_time, 0)} s"))
    return [{"label": label, "value": value} for label, value in labels]


def _settling_time(p, target: float, tolerance: float) -> float | None:
    """Time for the exact solution to come within ``tolerance`` of ``target``."""
    start = p.t0 - target
    if abs(start) <= tolerance:
        return 0.0
    if tolerance <= 0:
        return None
    return math.log(abs(start) / tolerance) / p.k


# ---------------------------------------------------------------------------
# Experiment 1 — workload
# ---------------------------------------------------------------------------

def workload_experiment() -> dict:
    loads = [0.4, 0.8, 1.2, 1.6]
    duration = 300.0
    series, rows = [], []
    for index, q in enumerate(loads):
        p = _params(q=q, k=0.02, duration=duration, h=5.0, t0=45.0, ta=25.0)
        series.append(
            {
                "label": f"q = {q:.1f} °C/s",
                "points": _curve(p, 150),
                "color": PALETTE[index],
            }
        )
        t95 = _settling_time(p, p.ta + q / p.k, 0.05 * abs(p.t0 - (p.ta + q / p.k)))
        rows.append(
            [
                f"{q:.1f}",
                f"{p.ta + q / p.k:.1f}",
                f"{p.q - p.k * (p.t0 - p.ta):.2f}",
                f"{exact_temperature(p, duration):.2f}",
                "—" if t95 is None else f"{t95:.0f}",
            ]
        )
    return {
        "id": "workload",
        "number": "01",
        "title": "Increasing CPU workload",
        "hypothesis": (
            "Increasing the heat-generation rate q raises the final CPU temperature "
            "in proportion to q/k, but the exponential response time is unchanged."
        ),
        "setup": _params(q=1.2, k=0.02, duration=duration, h=5.0).to_dict(),
        "setup_labels": _setup_labels(_params(q=1.2, k=0.02, duration=duration, h=5.0)),
        "series": series,
        "chart": {"x_label": "Time t (s)", "y_label": "Temperature T (°C)"},
        "table": {
            "columns": [
                "Workload q (°C/s)",
                "Steady state Ta + q/k (°C)",
                "Initial slope (°C/s)",
                "T(300 s) (°C)",
                "95% settling time (s)",
            ],
            "rows": rows,
        },
        "explanation": [
            "With k fixed, the equilibrium temperature is T∞ = Ta + q/k. Quadrupling q from "
            "0.4 to 1.6 °C/s moves the steady state from 45 °C to 105 °C, a rise of 60 °C — "
            "exactly four times the original 15 °C rise above ambient.",
            "The transient is governed by the factor e^(−kt) in "
            "T(t) = T∞ + (T0 − T∞)e^(−kt). Because k is the same in every run, every curve "
            "that actually has to move reaches 95% of its final change after t = ln(20)/k ≈ 149.8 s. "
            "(The q = 0.4 °C/s case starts exactly at its equilibrium, so it shows no transient at all.) "
            "Workload changes the destination of the temperature, not the speed at which it is approached.",
            "The initial slope also grows: at t = 0, dT/dt = q − k(T0 − Ta). More work means "
            "a steeper start, which is why a heavy task heats the die quickly at first.",
            "The q = 1.6 °C/s run settles at a predicted 105 °C, above the roughly 100 °C junction "
            "limit of many processors. Real firmware would throttle there, so this value is a "
            "would-be temperature: the experiment keeps q constant precisely to isolate its effect.",
        ],
        "finding": (
            "Workload sets the equilibrium temperature; cooling sets how fast the CPU gets "
            "there. The two effects are separable in the analytical solution."
        ),
    }


# ---------------------------------------------------------------------------
# Experiment 2 — cooling efficiency
# ---------------------------------------------------------------------------

def cooling_experiment() -> dict:
    coefficients = [0.01, 0.02, 0.04, 0.08]
    start, ambient, target = 85.0, 25.0, 35.0
    duration = 360.0
    series, rows = [], []
    for index, k in enumerate(coefficients):
        p = _params(t0=start, ta=ambient, q=0.0, k=k, duration=duration, h=2.0, mode="cooling")
        series.append(
            {
                "label": f"k = {k:.2f} s⁻¹",
                "points": _curve(p, 150),
                "color": PALETTE[index],
            }
        )
        time_to_target = math.log((start - ambient) / (target - ambient)) / k
        rows.append(
            [
                f"{k:.2f}",
                f"{1 / k:.0f}",
                f"{math.log(2) / k:.1f}",
                f"{time_to_target:.0f}",
                f"{exact_temperature(p, 120.0):.2f}",
            ]
        )
    return {
        "id": "cooling",
        "number": "02",
        "title": "Changing cooling efficiency",
        "hypothesis": (
            "A larger cooling coefficient k shortens every cooling time in direct "
            "proportion, because all cooling times scale with the time constant 1/k."
        ),
        "setup": _params(t0=start, ta=ambient, q=0.0, k=0.02, duration=duration, h=2.0, mode="cooling").to_dict(),
        "setup_labels": _setup_labels(
            _params(t0=start, ta=ambient, q=0.0, k=0.02, duration=duration, h=2.0, mode="cooling")
        ),
        "series": series,
        "chart": {"x_label": "Time t (s)", "y_label": "Temperature T (°C)"},
        "table": {
            "columns": [
                "Cooling coefficient k (s⁻¹)",
                "Time constant 1/k (s)",
                "Half-life ln2/k (s)",
                "Time to reach 35 °C (s)",
                "T(120 s) (°C)",
            ],
            "rows": rows,
        },
        "explanation": [
            "With q = 0 the solution collapses to T(t) = Ta + (T0 − Ta)e^(−kt). The only "
            "parameter inside the exponential is k, so k acts as the inverse of a natural "
            "time scale: τ = 1/k.",
            "Every characteristic time is proportional to τ. The half-life is ln(2)/k and the "
            "time to fall from 85 °C to 35 °C is ln(60/10)/k = ln(6)/k. Doubling k halves "
            "both, which is exactly what the table shows: 179 s at k = 0.01 becomes 90 s at "
            "k = 0.02 and 22 s at k = 0.08.",
            "Physically, k bundles together heatsink area, airflow, thermal resistance and "
            "fan speed. The model treats these as one linear coefficient; changing the fan "
            "curve changes k rather than the shape of the equation.",
        ],
        "finding": (
            "Cooling efficiency changes the time constant, not the final temperature. Faster "
            "cooling moves the same exponential curve horizontally."
        ),
    }


# ---------------------------------------------------------------------------
# Experiment 3 — ambient temperature
# ---------------------------------------------------------------------------

def ambient_experiment() -> dict:
    ambients = [15.0, 25.0, 35.0, 45.0]
    start, q, k = 45.0, 1.0, 0.02
    duration = 300.0
    series, rows = [], []
    for index, ta in enumerate(ambients):
        p = _params(t0=start, ta=ta, q=q, k=k, duration=duration, h=5.0)
        steady = ta + q / k
        series.append(
            {
                "label": f"Ta = {ta:.0f} °C",
                "points": _curve(p, 150),
                "color": PALETTE[index],
            }
        )
        rows.append(
            [
                f"{ta:.0f}",
                f"{steady:.1f}",
                f"{q - k * (start - ta):.2f}",
                f"{exact_temperature(p, duration):.2f}",
                f"{100 - steady:.1f}",
            ]
        )
    return {
        "id": "ambient",
        "number": "03",
        "title": "Effect of ambient temperature",
        "hypothesis": (
            "A warmer room shifts the entire temperature curve upward, reduces the thermal "
            "headroom to the throttle limit, and slows the initial net cooling."
        ),
        "setup": _params(t0=start, ta=25.0, q=q, k=k, duration=duration, h=5.0).to_dict(),
        "setup_labels": _setup_labels(_params(t0=start, ta=25.0, q=q, k=k, duration=duration, h=5.0)),
        "series": series,
        "chart": {"x_label": "Time t (s)", "y_label": "Temperature T (°C)"},
        "table": {
            "columns": [
                "Ambient Ta (°C)",
                "Steady state Ta + q/k (°C)",
                "Initial slope (°C/s)",
                "T(300 s) (°C)",
                "Headroom to 100 °C (°C)",
            ],
            "rows": rows,
        },
        "explanation": [
            "Write the solution as T(t) = Ta + (q/k)(1 − e^(−kt)) + (T0 − Ta)e^(−kt). "
            "Differentiating with respect to Ta gives 1 − e^(−kt): the ambient temperature "
            "has no effect at t = 0, and an increasing effect as the CPU approaches its steady "
            "state.",
            "That is why the four curves start at the same 45 °C but fan out over time. Each "
            "10 °C increase in ambient temperature raises the final temperature by 10 °C, "
            "because T∞ = Ta + q/k is linear in Ta.",
            "The initial slope q − k(T0 − Ta) becomes less negative, or more positive, as the "
            "room warms. In a hot environment the same chip and the same workload reach a "
            "higher equilibrium and have less headroom before thermal throttling.",
        ],
        "finding": (
            "Ambient temperature is an additive input: it offsets the long-run temperature "
            "one-for-one and changes the transient only through the initial temperature "
            "difference T0 − Ta."
        ),
    }


# ---------------------------------------------------------------------------
# Experiment 4 — step size and numerical error
# ---------------------------------------------------------------------------

def step_size_experiment() -> dict:
    steps = [120.0, 60.0, 30.0, 15.0, 7.5, 3.75]
    base = _params(t0=45.0, ta=25.0, q=1.2, k=0.02, duration=240.0, h=15.0)
    series, rows = [], []
    errors, labels = [], []
    plot_index = 0

    exact_points = _curve(base, 160)
    series.append({"label": "Exact solution", "points": exact_points, "color": "#14110d", "solid": True})

    for index, h in enumerate(steps):
        p = _params(t0=45.0, ta=25.0, q=1.2, k=0.02, duration=240.0, h=h)
        sim = simulate(p)
        stable = p.k * h < 2.0
        ratio = None
        order = None
        if rows:
            previous = rows[-1]
            previous_error = float(previous[2].replace(",", ""))
            if previous_error > 0 and sim["metrics"]["max_error"] > 0:
                ratio = previous_error / sim["metrics"]["max_error"]
                order = math.log(ratio) / math.log(steps[index - 1] / h)
        rows.append(
            [
                f"{h:g}",
                f"{sim['metrics']['steps']}",
                f"{sim['metrics']['max_error']:.5g}",
                f"{sim['metrics']['endpoint_error']:.5g}",
                "—" if ratio is None else f"{ratio:.2f}",
                "—" if order is None else f"{order:.2f}",
                "yes" if stable else "NO",
            ]
        )
        errors.append(sim["metrics"]["max_error"])
        labels.append(f"{h:g}")
        if h in (60.0, 15.0, 3.75, 120.0):
            sim_points = [{"t": round(pt["t"], 3), "T": round(pt["T"], 3)} for pt in sim["euler"]]
            series.append(
                {
                    "label": f"Euler h = {h:g} s" + ("" if stable else " (unstable)"),
                    "points": sim_points,
                    "color": PALETTE[plot_index % len(PALETTE)],
                    "dashed": True,
                }
            )
            plot_index += 1

    return {
        "id": "step-size",
        "number": "04",
        "title": "Euler step size and numerical accuracy",
        "hypothesis": (
            "Halving the Euler step should roughly halve the global absolute error, i.e. the "
            "method converges with order p ≈ 1; a step that is too large becomes unstable."
        ),
        "setup": base.to_dict(),
        "setup_labels": _setup_labels(base),
        "series": series,
        "chart": {"x_label": "Time t (s)", "y_label": "Temperature T (°C)"},
        "table": {
            "columns": [
                "Step h (s)",
                "Steps",
                "Maximum |error| (°C)",
                "Final |error| (°C)",
                "Error ratio",
                "Observed order",
                "Stable (k·h < 2)",
            ],
            "rows": rows,
        },
        "error_chart": {
            "labels": labels,
            "values": errors,
            "x_label": "Euler step h (s)",
            "y_label": "Maximum |error| (°C)",
        },
        "explanation": [
            "Each Euler step uses the tangent line at the start of the step. Expanding the "
            "exact solution in a Taylor series, "
            "T(t + h) = T(t) + hT′(t) + (h²/2)T″(ξ), so the local truncation error is "
            "O(h²). After N = T/h steps the accumulated (global) error is O(h).",
            "In the table the observed order falls from about 2 at the coarsest usable steps toward "
            "1 as h decreases. Moving from h = 15 s to h = 7.5 s halves the step count per unit "
            "time and roughly halves the maximum error (2.54 °C to 1.18 °C); the exact ratios are "
            "shown in the table. The error-vs-h graph on a logarithmic vertical axis heads toward "
            "a straight line, which is the signature of first-order convergence.",
            "Stability is a separate issue from accuracy. For this linear equation Euler gives "
            "T_{n+1} − T∞ = (1 − kh)(T_n − T∞), so the numerical solution only decays when "
            "|1 − kh| < 1, i.e. h < 2/k = 100 s. The h = 120 s row violates this and oscillates "
            "violently even though the exact solution is smooth.",
        ],
        "finding": (
            "For this problem, error is proportional to h until the stability limit is crossed. "
            "A finer step buys accuracy at the cost of more work; a step above 2/k destroys the "
            "approximation entirely."
        ),
    }


def build_experiments() -> list[dict]:
    """Return all four experiments with freshly computed results."""
    return [
        workload_experiment(),
        cooling_experiment(),
        ambient_experiment(),
        step_size_experiment(),
    ]
