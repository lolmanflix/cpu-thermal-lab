"""Mathematical core of the CPU heating and cooling project.

Governing model (Newton's law of cooling plus internal heat generation)
----------------------------------------------------------------------
    dT/dt = q - k (T - T_a)

where T is the CPU temperature in degrees Celsius, t is time in seconds,
T_a is the ambient temperature, q is the heat-generation rate in °C/s and
k > 0 is the cooling coefficient in 1/s.

For constant q the exact solution is

    T(t) = T_a + q/k + (T_0 - T_a - q/k) e^{-k t}.

Euler's method advances the same model numerically:

    T_{n+1} = T_n + h [q - k (T_n - T_a)].

Everything in this module is pure mathematics: no HTML, no Flask and no
presentation code lives here, so the numbers can be tested independently
from the website.
"""

from __future__ import annotations

import math
from dataclasses import asdict, dataclass, replace

MODES = ("heating", "cooling", "cycle")

#: Hard ceiling on the number of Euler steps, to keep a request bounded.
MAX_STEPS = 5000

DEFAULTS = {
    "t0": 45.0,       # initial CPU temperature, °C
    "ta": 25.0,       # ambient temperature, °C
    "q": 1.2,         # heat generation, °C/s
    "k": 0.02,        # cooling coefficient, 1/s
    "duration": 180.0,  # simulated time, s
    "h": 5.0,         # Euler step, s
    "mode": "heating",
    "switch_time": 90.0,
}


class ValidationError(ValueError):
    """Raised when user-supplied parameters are not physically meaningful."""

    def __init__(self, errors: dict):
        super().__init__("Invalid simulation parameters")
        self.errors = errors


@dataclass(frozen=True)
class Params:
    t0: float
    ta: float
    q: float
    k: float
    duration: float
    h: float
    mode: str = "heating"
    switch_time: float | None = None

    def to_dict(self) -> dict:
        return asdict(self)


def _number(raw, key: str, label: str, errors: dict, default: float | None = None):
    """Coerce ``raw`` to a finite float, recording a readable error otherwise."""
    if raw is None:
        raw = default
    if isinstance(raw, bool) or raw is None:
        errors[key] = f"{label} must be a number."
        return None
    try:
        value = float(raw)
    except (TypeError, ValueError):
        errors[key] = f"{label} must be a number."
        return None
    if not math.isfinite(value):
        errors[key] = f"{label} must be a finite number."
        return None
    return value


def parse_params(payload: dict) -> Params:
    """Validate a request payload and return a :class:`Params` instance.

    Raises :class:`ValidationError` with a ``{field: message}`` mapping so the
    API can tell the interface exactly what to fix.
    """
    if not isinstance(payload, dict):
        raise ValidationError({"_": "The request body must be a JSON object."})

    errors: dict = {}

    t0 = _number(payload.get("t0"), "t0", "Initial CPU temperature", errors, DEFAULTS["t0"])
    if t0 is not None and not (-20.0 <= t0 <= 150.0):
        errors["t0"] = "Initial temperature must be between -20 °C and 150 °C."

    ta = _number(payload.get("ta"), "ta", "Ambient temperature", errors, DEFAULTS["ta"])
    if ta is not None and not (-20.0 <= ta <= 60.0):
        errors["ta"] = "Ambient temperature must be between -20 °C and 60 °C."

    q = _number(payload.get("q"), "q", "Heat-generation rate", errors, DEFAULTS["q"])
    if q is not None and not (0.0 <= q <= 50.0):
        errors["q"] = "Heat generation q must be between 0 and 50 °C/s."

    k = _number(payload.get("k"), "k", "Cooling coefficient", errors, DEFAULTS["k"])
    if k is not None:
        if k <= 0.0:
            errors["k"] = "The cooling coefficient k must be strictly greater than 0."
        elif k > 5.0:
            errors["k"] = "The cooling coefficient k must not exceed 5 s⁻¹."

    duration = _number(payload.get("duration"), "duration", "Simulation duration", errors, DEFAULTS["duration"])
    if duration is not None and not (1.0 <= duration <= 3600.0):
        errors["duration"] = "Simulation duration must be between 1 s and 3600 s."

    h = _number(payload.get("h"), "h", "Euler step size", errors, DEFAULTS["h"])
    if h is not None:
        if h <= 0.0:
            errors["h"] = "The Euler step size h must be strictly greater than 0."
        elif duration is not None and h > duration:
            errors["h"] = "The Euler step size h cannot exceed the simulation duration."
        elif duration is not None and math.ceil(duration / h - 1e-12) > MAX_STEPS:
            errors["h"] = (
                f"A step of {h:g} s needs more than {MAX_STEPS:,} steps. "
                "Increase h or shorten the simulation."
            )

    mode = str(payload.get("mode", DEFAULTS["mode"])).strip().lower()
    if mode not in MODES:
        errors["mode"] = "Operating mode must be heating, cooling, or cycle."

    switch_time = None
    if mode == "cycle":
        switch_time = _number(
            payload.get("switch_time"), "switch_time", "Heating-phase duration", errors, None
        )
        if switch_time is None and "switch_time" not in errors:
            switch_time = (duration or 0.0) / 2.0
        if switch_time is not None:
            if switch_time <= 0.0:
                errors["switch_time"] = "The heating phase must last longer than 0 s."
            elif duration is not None and switch_time >= duration:
                errors["switch_time"] = "The heating phase must end before the simulation ends."

    if errors:
        raise ValidationError(errors)

    return Params(
        t0=float(t0),
        ta=float(ta),
        q=float(q),
        k=float(k),
        duration=float(duration),
        h=float(h),
        mode=mode,
        switch_time=None if switch_time is None else float(switch_time),
    )


# ---------------------------------------------------------------------------
# Analytical solution
# ---------------------------------------------------------------------------

def equilibrium_temperature(p: Params, q: float | None = None) -> float:
    """Steady state of dT/dt = q - k(T - Ta), namely Ta + q/k."""
    heat = p.q if q is None else q
    return p.ta + heat / p.k


def temperature_constant_q(p: Params, elapsed: float, q: float, start: float) -> float:
    """Exact solution of dT/dt = q - k(T - Ta) with T(0) = start."""
    if q == 0.0:
        return p.ta + (start - p.ta) * math.exp(-p.k * elapsed)
    return p.ta + q / p.k + (start - p.ta - q / p.k) * math.exp(-p.k * elapsed)


def phases(p: Params):
    """Return ``(start, end, q)`` segments for the selected operating mode."""
    if p.mode == "cycle":
        return [
            (0.0, p.switch_time, p.q),
            (p.switch_time, p.duration, 0.0),
        ]
    heat = p.q if p.mode == "heating" else 0.0
    return [(0.0, p.duration, heat)]


def phase_equilibria(p: Params) -> list[dict]:
    """Equilibrium temperature of each phase, with the interval it applies to.

    A cycle has two distinct steady states: ``Ta + q/k`` while the workload
    runs and ``Ta`` once q = 0. Both are reported so the interface never
    quotes the heating equilibrium for the cooling phase.
    """
    return [
        {
            "phase": "heating" if q > 0 else "cooling",
            "start": a,
            "end": b,
            "q": q,
            "equilibrium": p.ta + q / p.k,
        }
        for a, b, q in phases(p)
    ]


def phase_at(p: Params, t: float) -> str:
    if p.mode == "cycle":
        return "heating" if t < p.switch_time - 1e-12 else "cooling"
    return "heating" if p.mode == "heating" else "cooling"


def exact_temperature(p: Params, t: float) -> float:
    """Exact piecewise temperature at absolute time ``t``."""
    t = min(max(float(t), 0.0), p.duration)
    start = p.t0
    for a, b, q in phases(p):
        if t <= b + 1e-12:
            return temperature_constant_q(p, t - a, q, start)
        start = temperature_constant_q(p, b - a, q, start)
    return start


def curve_points(p: Params, samples: int = 240) -> list[dict]:
    """Sample the exact solution over the whole simulated interval."""
    points: list[dict] = []
    for a, b, _q in phases(p):
        share = (b - a) / p.duration
        n = max(30, int(round(samples * share)))
        for i in range(n + 1):
            t = a + (b - a) * i / n
            if points and abs(t - points[-1]["t"]) < 1e-9:
                continue
            points.append({"t": t, "T": exact_temperature(p, t)})
    if abs(points[-1]["t"] - p.duration) > 1e-9:
        points.append({"t": p.duration, "T": exact_temperature(p, p.duration)})
    return points


def analytic_series(p: Params, samples: int = 240) -> list[dict]:
    """Exact solution split by phase, ready for a two-colour graph."""
    series = []
    for a, b, q in phases(p):
        share = (b - a) / p.duration
        n = max(30, int(round(samples * share)))
        points = [
            {"t": a + (b - a) * i / n, "T": exact_temperature(p, a + (b - a) * i / n)}
            for i in range(n + 1)
        ]
        series.append(
            {
                "phase": "heating" if q > 0 else "cooling",
                "tone": "hot" if q > 0 else "cool",
                "points": points,
            }
        )
    return series


# ---------------------------------------------------------------------------
# Euler's method
# ---------------------------------------------------------------------------

def euler_solution(p: Params):
    """Run Euler's method and return ``(rows, points)``.

    Each row records one step with everything needed for a hand-checkable
    table: the starting temperature, the slope, ``h * slope`` and the result.
    The step is shortened automatically at a phase change so that the switch
    time is hit exactly.
    """
    rows: list[dict] = []
    points = [{"t": 0.0, "T": p.t0, "phase": phase_at(p, 0.0)}]
    temp = p.t0
    n = 0

    for a, b, q in phases(p):
        local = a
        while b - local > 1e-10:
            step = min(p.h, b - local)
            slope = q - p.k * (temp - p.ta)
            increment = step * slope
            nxt = temp + increment
            local_next = local + step
            exact = exact_temperature(p, local_next)
            n += 1
            rows.append(
                {
                    "n": n,
                    "phase": "heating" if q > 0 else "cooling",
                    "t_start": local,
                    "t": local_next,
                    "h": step,
                    "T_start": temp,
                    "slope": slope,
                    "increment": increment,
                    "T": nxt,
                    "exact": exact,
                    "error": abs(nxt - exact),
                }
            )
            local = local_next
            temp = nxt
            points.append({"t": local, "T": temp, "phase": phase_at(p, local)})

    return rows, points


def error_metrics(p: Params, rows: list[dict]) -> dict:
    exact_end = exact_temperature(p, p.duration)
    euler_end = rows[-1]["T"] if rows else p.t0
    errors = [row["error"] for row in rows] or [0.0]
    endpoint_error = abs(euler_end - exact_end)
    relative = endpoint_error / abs(exact_end) * 100.0 if abs(exact_end) > 1e-12 else None
    return {
        "steps": len(rows),
        "analytic_end": exact_end,
        "euler_end": euler_end,
        "endpoint_error": endpoint_error,
        "max_error": max(errors),
        "mean_error": sum(errors) / len(errors),
        "relative_endpoint_error": relative,
        "max_error_time": max(rows, key=lambda row: row["error"])["t"] if rows else 0.0,
    }


def model_summary(p: Params) -> dict:
    first_q = phases(p)[0][2]
    return {
        "mode": p.mode,
        "equilibrium": equilibrium_temperature(p, first_q),
        "equilibria": phase_equilibria(p),
        "time_constant": 1.0 / p.k,
        "initial_rate": first_q - p.k * (p.t0 - p.ta),
        "steady_rise": first_q / p.k,
        "delta_t0": p.t0 - p.ta,
        "k_h": p.k * p.h,
        "stable": p.k * p.h < 2.0 - 1e-12,
        "switch_time": p.switch_time,
    }


def simulate(p: Params) -> dict:
    """Full simulation payload: series, step table, metrics and model data."""
    rows, points = euler_solution(p)
    return {
        "params": p.to_dict(),
        "model": model_summary(p),
        "analytic_series": analytic_series(p),
        "euler": points,
        "rows": rows,
        "metrics": error_metrics(p, rows),
    }


# ---------------------------------------------------------------------------
# Step-size convergence study
# ---------------------------------------------------------------------------

def step_study(p: Params, factors=(4.0, 2.0, 1.0, 0.5, 0.25, 0.125)) -> dict:
    """Compare maximum error for several step sizes and estimate the order.

    Euler's global error for this linear problem is O(h), so halving h should
    roughly halve the error. The observed order is estimated with

        p = ln(e_large / e_small) / ln(h_large / h_small).
    """
    smallest = p.duration / MAX_STEPS
    candidates = {round(min(p.duration, max(smallest, p.h * f)), 8) for f in factors}
    candidates.add(round(p.h, 8))
    step_sizes = sorted(candidates, reverse=True)

    rows = []
    previous = None
    for h in step_sizes:
        variant = replace(p, h=h)
        steps, _points = euler_solution(variant)
        metrics = error_metrics(variant, steps)
        order = None
        ratio = None
        if previous and metrics["max_error"] > 0 and previous["max_error"] > 0:
            ratio = previous["max_error"] / metrics["max_error"]
            order = math.log(ratio) / math.log(previous["h"] / h)
        rows.append(
            {
                "h": h,
                "steps": metrics["steps"],
                "max_error": metrics["max_error"],
                "endpoint_error": metrics["endpoint_error"],
                "ratio": ratio,
                "order": order,
                "stable": p.k * h < 2.0 - 1e-12,
            }
        )
        previous = {"h": h, "max_error": metrics["max_error"]}

    overall_order = None
    if len(rows) >= 2:
        first, last = rows[0], rows[-1]
        if first["max_error"] > 0 and last["max_error"] > 0 and first["h"] > last["h"]:
            overall_order = math.log(first["max_error"] / last["max_error"]) / math.log(
                first["h"] / last["h"]
            )

    return {"rows": rows, "observed_order": overall_order, "stable_limit": 2.0 / p.k}
