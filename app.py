"""Flask application for the CPU heating and cooling simulator.

Run locally with:

    .venv/bin/python app.py

Then open http://127.0.0.1:5001.
"""

from __future__ import annotations

import os

from flask import Flask, jsonify, render_template, request

from cpu_model import DEFAULTS, ValidationError, parse_params, simulate, step_study
from experiments import build_experiments

app = Flask(__name__)


@app.get("/")
def index():
    return render_template("index.html")


@app.get("/api/defaults")
def defaults():
    return jsonify(DEFAULTS)


@app.post("/api/simulate")
def simulate_route():
    payload = request.get_json(silent=True)
    if payload is None:
        return jsonify({"errors": {"_": "Send a JSON object with the simulation parameters."}}), 400

    try:
        params = parse_params(payload)
    except ValidationError as exc:
        return jsonify({"errors": exc.errors}), 400

    result = simulate(params)
    result["step_study"] = step_study(params)
    return jsonify(result)


@app.get("/api/experiments")
def experiments_route():
    return jsonify({"experiments": build_experiments()})


@app.get("/api/health")
def health():
    return jsonify({"status": "ok"})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5001"))
    app.run(host="127.0.0.1", port=port, debug=bool(os.environ.get("FLASK_DEBUG")))
