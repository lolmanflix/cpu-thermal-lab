"""Verification of the mathematics and of the Flask API.

Run from the project root:

    .venv/bin/python -m unittest discover -s tests -v
"""

from __future__ import annotations

import math
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import app  # noqa: E402
from cpu_model import (  # noqa: E402
    ValidationError,
    exact_temperature,
    parse_params,
    simulate,
    step_study,
    temperature_constant_q,
)


def make(**overrides):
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


class AnalyticalSolutionTests(unittest.TestCase):
    def test_initial_condition_heating(self):
        p = make()
        self.assertAlmostEqual(exact_temperature(p, 0.0), p.t0, places=12)

    def test_initial_condition_cooling(self):
        p = make(mode="cooling")
        self.assertAlmostEqual(exact_temperature(p, 0.0), p.t0, places=12)

    def test_solution_satisfies_the_differential_equation(self):
        p = make()
        for t in (1.0, 3.25, 41.0, 120.0, 178.0):
            h = 1e-6
            derivative = (exact_temperature(p, t + h) - exact_temperature(p, t - h)) / (2 * h)
            rhs = p.q - p.k * (exact_temperature(p, t) - p.ta)
            self.assertAlmostEqual(derivative, rhs, places=6)

    def test_constant_q_solution_matches_formula(self):
        p = make()
        t = 37.0
        expected = p.ta + p.q / p.k + (p.t0 - p.ta - p.q / p.k) * math.exp(-p.k * t)
        self.assertAlmostEqual(exact_temperature(p, t), expected, places=12)

    def test_cooling_is_q_zero_limit(self):
        p = make(mode="cooling")
        t = 50.0
        expected = p.ta + (p.t0 - p.ta) * math.exp(-p.k * t)
        self.assertAlmostEqual(exact_temperature(p, t), expected, places=12)

    def test_half_life_brings_temperature_halfway_to_ambient(self):
        p = make(mode="cooling")
        half_life = math.log(2) / p.k
        halfway = p.ta + (p.t0 - p.ta) / 2
        self.assertAlmostEqual(exact_temperature(p, half_life), halfway, places=10)

    def test_equilibrium_is_approached_from_below(self):
        p = make(duration=1200.0)
        equilibrium = p.ta + p.q / p.k
        self.assertLess(exact_temperature(p, p.duration), equilibrium)
        self.assertAlmostEqual(exact_temperature(p, p.duration), equilibrium, places=3)


class EulerTests(unittest.TestCase):
    def test_one_euler_step_uses_the_documented_formula(self):
        p = make(duration=20.0, h=5.0)
        rows = simulate(p)["rows"]
        first = rows[0]
        slope = p.q - p.k * (p.t0 - p.ta)
        self.assertAlmostEqual(first["slope"], slope, places=12)
        self.assertAlmostEqual(first["T"], p.t0 + 5.0 * slope, places=12)
        self.assertAlmostEqual(first["increment"], 5.0 * slope, places=12)

    def test_errors_are_absolute_differences_at_each_step(self):
        result = simulate(make())
        for row in result["rows"]:
            self.assertAlmostEqual(row["error"], abs(row["T"] - row["exact"]), places=12)
            self.assertAlmostEqual(row["exact"], exact_temperature(make(), row["t"]), places=9)

    def test_max_and_mean_metrics_match_the_table(self):
        result = simulate(make())
        errors = [row["error"] for row in result["rows"]]
        self.assertAlmostEqual(result["metrics"]["max_error"], max(errors), places=12)
        self.assertAlmostEqual(result["metrics"]["mean_error"], sum(errors) / len(errors), places=12)
        self.assertEqual(result["metrics"]["steps"], len(errors))

    def test_final_step_lands_exactly_on_duration(self):
        p = make(duration=182.0, h=7.0)
        rows = simulate(p)["rows"]
        self.assertAlmostEqual(rows[-1]["t"], p.duration, places=9)
        self.assertLessEqual(rows[-1]["h"], p.h + 1e-9)

    def test_convergence_is_first_order(self):
        errors = []
        for h in (16.0, 8.0, 4.0, 2.0):
            p = make(duration=120.0, h=h)
            errors.append(simulate(p)["metrics"]["max_error"])
        for coarse, fine in zip(errors, errors[1:]):
            ratio = coarse / fine
            self.assertGreater(ratio, 1.7)
            self.assertLess(ratio, 2.3)

        study = step_study(make(duration=120.0, h=8.0))
        self.assertAlmostEqual(study["observed_order"], 1.0, delta=0.2)

    def test_unstable_step_is_flagged(self):
        p = make(duration=240.0, h=150.0)  # k*h = 3 > 2
        result = simulate(p)
        self.assertFalse(result["model"]["stable"])
        self.assertGreater(result["metrics"]["max_error"], 50.0)

    def test_stable_step_is_flagged(self):
        self.assertTrue(simulate(make(h=5.0))["model"]["stable"])


class CycleTests(unittest.TestCase):
    def test_two_phases_and_continuity_at_switch(self):
        p = make(mode="cycle", switch_time=60.0, duration=180.0, h=5.0)
        result = simulate(p)
        phases = {row["phase"] for row in result["rows"]}
        self.assertEqual(phases, {"heating", "cooling"})
        before = exact_temperature(p, 60.0 - 1e-7)
        after = exact_temperature(p, 60.0 + 1e-7)
        self.assertAlmostEqual(before, after, places=5)

    def test_each_phase_reports_its_own_equilibrium(self):
        p = make(mode="cycle", switch_time=60.0, duration=180.0, h=5.0)
        equilibria = simulate(p)["model"]["equilibria"]
        self.assertEqual([segment["phase"] for segment in equilibria], ["heating", "cooling"])
        self.assertAlmostEqual(equilibria[0]["equilibrium"], p.ta + p.q / p.k, places=12)
        self.assertAlmostEqual(equilibria[1]["equilibrium"], p.ta, places=12)
        self.assertAlmostEqual(equilibria[0]["start"], 0.0, places=12)
        self.assertAlmostEqual(equilibria[0]["end"], 60.0, places=12)
        self.assertAlmostEqual(equilibria[1]["start"], 60.0, places=12)
        self.assertAlmostEqual(equilibria[1]["end"], 180.0, places=12)

    def test_single_phase_modes_report_one_equilibrium(self):
        heating = simulate(make())["model"]["equilibria"]
        self.assertEqual(len(heating), 1)
        self.assertAlmostEqual(heating[0]["equilibrium"], 25.0 + 1.2 / 0.02, places=12)
        cooling = simulate(make(mode="cooling"))["model"]["equilibria"]
        self.assertEqual(len(cooling), 1)
        self.assertAlmostEqual(cooling[0]["equilibrium"], 25.0, places=12)

    def test_cooling_phase_decays_toward_ambient(self):
        p = make(mode="cycle", switch_time=60.0, duration=2000.0, h=5.0)
        peak = exact_temperature(p, 60.0)
        self.assertGreater(peak, p.ta)
        self.assertAlmostEqual(exact_temperature(p, 2000.0), p.ta, places=3)
        self.assertGreater(peak, exact_temperature(p, 200.0))


class ValidationTests(unittest.TestCase):
    def test_negative_cooling_coefficient_rejected(self):
        with self.assertRaises(ValidationError) as ctx:
            make(k=-0.01)
        self.assertIn("k", ctx.exception.errors)

    def test_zero_cooling_coefficient_rejected(self):
        with self.assertRaises(ValidationError) as ctx:
            make(k=0.0)
        self.assertIn("k", ctx.exception.errors)

    def test_non_positive_step_rejected(self):
        for h in (0.0, -2.0):
            with self.assertRaises(ValidationError) as ctx:
                make(h=h)
            self.assertIn("h", ctx.exception.errors)

    def test_step_larger_than_duration_rejected(self):
        with self.assertRaises(ValidationError) as ctx:
            make(duration=10.0, h=20.0)
        self.assertIn("h", ctx.exception.errors)

    def test_too_many_steps_rejected(self):
        with self.assertRaises(ValidationError) as ctx:
            make(duration=3600.0, h=0.1)
        self.assertIn("h", ctx.exception.errors)

    def test_bad_mode_rejected(self):
        with self.assertRaises(ValidationError) as ctx:
            make(mode="turbo")
        self.assertIn("mode", ctx.exception.errors)

    def test_cycle_switch_outside_range_rejected(self):
        with self.assertRaises(ValidationError) as ctx:
            make(mode="cycle", switch_time=180.0, duration=180.0)
        self.assertIn("switch_time", ctx.exception.errors)

    def test_non_numeric_and_infinite_values_rejected(self):
        with self.assertRaises(ValidationError) as ctx:
            parse_params({"q": "hot", "k": float("inf")})
        self.assertIn("q", ctx.exception.errors)
        self.assertIn("k", ctx.exception.errors)


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_page_loads(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"CPU", response.data)

    def test_simulate_returns_series_and_errors(self):
        response = self.client.post("/api/simulate", json=make().to_dict())
        self.assertEqual(response.status_code, 200)
        data = response.get_json()
        self.assertIn("analytic_series", data)
        self.assertIn("rows", data)
        self.assertIn("step_study", data)
        self.assertGreater(data["metrics"]["steps"], 10)
        self.assertGreater(data["metrics"]["max_error"], 0)

    def test_invalid_parameters_return_400_with_field_errors(self):
        response = self.client.post("/api/simulate", json={"k": -1, "h": 0})
        self.assertEqual(response.status_code, 400)
        errors = response.get_json()["errors"]
        self.assertIn("k", errors)
        self.assertIn("h", errors)

    def test_experiments_endpoint_returns_four_computed_experiments(self):
        response = self.client.get("/api/experiments")
        self.assertEqual(response.status_code, 200)
        experiments = response.get_json()["experiments"]
        self.assertEqual(len(experiments), 4)
        for experiment in experiments:
            self.assertTrue(experiment["series"])
            self.assertTrue(experiment["table"]["rows"])
            self.assertIn("hypothesis", experiment)


if __name__ == "__main__":
    unittest.main()
