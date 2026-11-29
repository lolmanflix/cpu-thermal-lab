/* ==========================================================================
   CPU Thermal Lab — interactive layer
   All physics and error calculations come from the Python API. This file
   only reads controls, posts parameters, and renders the returned values.
   ========================================================================== */

(() => {
  "use strict";

  const COLORS = {
    hot: "#b93f0c",
    hotBright: "#d9531e",
    cool: "#1d4ed8",
    ink: "#17130f",
    muted: "rgba(78, 70, 59, 0.55)",
    grid: "rgba(23, 19, 15, 0.07)",
    tick: "#7d7263",
    error: "#a5281b",
    errorFill: "rgba(165, 40, 27, 0.12)",
    paper: "#fbf9f4"
  };

  const MONO = "'JetBrains Mono', monospace";
  const SANS = "'Inter', sans-serif";

  const DEFAULTS = {
    t0: 45,
    ta: 25,
    q: 1.2,
    k: 0.02,
    duration: 180,
    h: 5,
    mode: "heating",
    switch_time: 90
  };

  const FIELDS = {
    t0: { num: "t0-number", range: "t0-range", error: "t0-error" },
    ta: { num: "ta-number", range: "ta-range", error: "ta-error" },
    q: { num: "q-number", range: "q-range", error: "q-error" },
    k: { num: "k-number", range: "k-range", error: "k-error" },
    duration: { num: "duration-number", range: "duration-range", error: "duration-error" },
    h: { num: "h-number", range: "h-range", error: "h-error" },
    switch_time: { num: "switch-number", range: "switch-range", error: "switch_time-error" }
  };

  const MODE_LABELS = { heating: "heating", cooling: "cooling", cycle: "heating → cooling" };

  const MODE_HINTS = {
    heating: "Constant workload: <i>q</i> stays positive for the whole run.",
    cooling: "Idle CPU: <i>q</i> is set to 0 and the temperature decays toward ambient.",
    cycle: "The workload stops at <i>t</i><sub>s</sub>; the rest of the run is pure cooling."
  };

  const TABLE_LIMIT = 200;

  let current = null;
  let requestCounter = 0;
  let pendingTimer = null;
  let inFlight = null;
  let showAllRows = false;
  let charts = { temp: null, error: null };
  let experiments = [];

  const $ = (id) => document.getElementById(id);

  /* ------------------------------------------------------------------ */
  /* Formatting helpers                                                  */
  /* ------------------------------------------------------------------ */

  const formatters = new Map();
  function nf(digits) {
    if (!formatters.has(digits)) {
      formatters.set(
        digits,
        new Intl.NumberFormat("en-US", {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits
        })
      );
    }
    return formatters.get(digits);
  }

  function fmt(value, digits = 2) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
    return nf(digits).format(Number(value));
  }

  function fmtError(value) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
    const v = Number(value);
    if (v === 0) return "0";
    if (v < 0.001) return v.toExponential(2);
    if (v < 1) return v.toFixed(4);
    if (v < 100) return v.toFixed(3);
    return v.toFixed(1);
  }

  function fmtTick(value) {
    const v = Number(value);
    if (!Number.isFinite(v)) return "";
    if (v === 0) return "0";
    if (Math.abs(v) >= 1000) return `${(v / 1000).toFixed(1)}k`;
    if (Math.abs(v) >= 100) return v.toFixed(0);
    if (Math.abs(v) >= 1) return v.toFixed(1);
    return v.toFixed(2);
  }

  function fmtLogTick(value) {
    const v = Number(value);
    if (!Number.isFinite(v) || v === 0) return "0";
    if (v >= 0.01 && v < 1000) return String(Number(v.toPrecision(2)));
    return v.toExponential(1);
  }

  function setText(id, value) {
    const el = $(id);
    if (el) el.textContent = value;
  }

  function setHTML(id, value) {
    const el = $(id);
    if (el) el.innerHTML = value;
  }

  /* ------------------------------------------------------------------ */
  /* Controls                                                            */
  /* ------------------------------------------------------------------ */

  function currentMode() {
    const checked = document.querySelector('input[name="mode"]:checked');
    return checked ? checked.value : "heating";
  }

  function readNumber(key) {
    const input = $(FIELDS[key].num);
    if (!input) return NaN;
    const raw = input.value.trim();
    if (raw === "") return NaN;
    const value = Number(raw);
    return Number.isFinite(value) ? value : NaN;
  }

  function readValues() {
    const values = { mode: currentMode() };
    Object.keys(FIELDS).forEach((key) => {
      values[key] = readNumber(key);
    });
    return values;
  }

  function syncProgress(key) {
    const range = $(FIELDS[key].range);
    if (!range) return;
    const min = Number(range.min);
    const max = Number(range.max);
    const value = Number(range.value);
    const percent = max > min ? ((value - min) / (max - min)) * 100 : 0;
    range.style.setProperty("--progress", `${Math.min(100, Math.max(0, percent))}%`);
  }

  function syncRange(key, value) {
    const range = $(FIELDS[key].range);
    if (!range) return;
    range.value = String(value);
    syncProgress(key);
  }

  function syncNumber(key, value) {
    const input = $(FIELDS[key].num);
    if (!input) return;
    input.value = String(Number(value.toFixed(4)));
  }

  function setField(key, value) {
    syncNumber(key, value);
    syncRange(key, value);
  }

  function clampField(key) {
    const input = $(FIELDS[key].num);
    const range = $(FIELDS[key].range);
    if (!input || !range) return;
    if (input.disabled) return;
    const min = Number(range.min);
    const max = Number(range.max);
    let value = Number(input.value);
    if (input.value.trim() === "" || !Number.isFinite(value)) {
      value = Number(range.value);
    }
    value = Math.min(max, Math.max(min, value));
    syncNumber(key, value);
    syncRange(key, value);
  }

  function setError(key, message) {
    const config = FIELDS[key];
    if (!config) return;
    const errorEl = $(config.error);
    const input = $(config.num);
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.hidden = false;
    }
    if (input) input.classList.add("invalid");
  }

  function clearFieldError(key) {
    const config = FIELDS[key];
    if (!config) return;
    const errorEl = $(config.error);
    const input = $(config.num);
    if (errorEl) {
      errorEl.hidden = true;
      errorEl.textContent = "";
    }
    if (input) input.classList.remove("invalid");
  }

  function clearErrors() {
    Object.keys(FIELDS).forEach(clearFieldError);
    hideAlert();
  }

  function showAlert(message, details) {
    const alertEl = $("sim-alert");
    if (!alertEl) return;
    const list = details && details.length
      ? `<ul>${details.map((item) => `<li>${item}</li>`).join("")}</ul>`
      : "";
    alertEl.innerHTML = `${message}${list}`;
    alertEl.hidden = false;
  }

  function hideAlert() {
    const alertEl = $("sim-alert");
    if (alertEl) {
      alertEl.hidden = true;
      alertEl.innerHTML = "";
    }
  }

  function setStatus(text) {
    setText("sim-status", text);
  }

  function updateFieldBounds() {
    const duration = readNumber("duration");
    const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : DEFAULTS.duration;

    const hRange = $(FIELDS.h.range);
    const hNumber = $(FIELDS.h.num);
    const hMax = Math.max(0.5, Math.round(safeDuration * 2) / 2);
    if (hRange) {
      hRange.max = String(hMax);
      hRange.step = "0.5";
    }
    if (hNumber) hNumber.max = String(hMax);
    setText("h-max-label", `${hMax.toFixed(hMax % 1 === 0 ? 0 : 1)} s`);

    const switchMax = Math.max(5, Math.floor(safeDuration - 1));
    const switchRange = $(FIELDS.switch_time.range);
    const switchNumber = $(FIELDS.switch_time.num);
    if (switchRange) {
      switchRange.max = String(switchMax);
      switchRange.min = "5";
      switchRange.step = "1";
    }
    if (switchNumber) {
      switchNumber.max = String(switchMax);
      switchNumber.min = "5";
    }
    setText("switch-max-label", `${switchMax} s`);

    if (readNumber("h") > hMax) setField("h", hMax);
    if (readNumber("switch_time") >= safeDuration) {
      setField("switch_time", Math.max(5, Math.round(safeDuration / 2)));
    }

    ["h", "switch_time"].forEach(syncProgress);
  }

  function updateModeUI() {
    const mode = currentMode();
    setHTML("mode-hint", MODE_HINTS[mode]);
    const switchField = $("switch-field");
    if (switchField) switchField.hidden = mode !== "cycle";

    const cooling = mode === "cooling";
    const qNumber = $(FIELDS.q.num);
    const qRange = $(FIELDS.q.range);
    if (qNumber) qNumber.disabled = cooling;
    if (qRange) qRange.disabled = cooling;
    const qField = qNumber ? qNumber.closest(".field") : null;
    if (qField) qField.classList.toggle("is-disabled", cooling);

    updatePreviews();
  }

  function updatePreviews() {
    const ta = readNumber("ta");
    const q = readNumber("q");
    const k = readNumber("k");
    const mode = currentMode();
    const heatingLine = $("eq-line-heating");
    const coolingLine = $("eq-line-cooling");
    if (heatingLine) heatingLine.hidden = mode === "cooling";
    if (coolingLine) coolingLine.hidden = mode !== "cooling" && mode !== "cycle";

    if (Number.isFinite(ta) && Number.isFinite(q) && Number.isFinite(k) && k > 0) {
      setText("eq-preview", `${fmt(ta + q / k, 1)} °C`);
      setText("eq-preview-cooling", `${fmt(ta, 1)} °C`);
      setText("tau-preview", `${fmt(1 / k, 1)} s`);
    } else {
      setText("eq-preview", "—");
      setText("eq-preview-cooling", "—");
      setText("tau-preview", "—");
    }
  }

  function validate(values) {
    const errors = {};
    const limit = (key, min, max, message) => {
      const v = values[key];
      if (!Number.isFinite(v)) {
        errors[key] = "Enter a valid number.";
      } else if (v < min || v > max) {
        errors[key] = message;
      }
    };

    limit("t0", 0, 120, "Use an initial temperature between 0 °C and 120 °C.");
    limit("ta", -10, 50, "Use an ambient temperature between −10 °C and 50 °C.");
    limit("q", 0, 10, "Heat generation must be between 0 and 10 °C/s.");
    limit("k", 0.005, 0.2, "The cooling coefficient must be between 0.005 and 0.2 s⁻¹.");
    limit("duration", 30, 1200, "Duration must be between 30 s and 1,200 s.");

    if (Number.isFinite(values.k) && values.k <= 0) {
      errors.k = "The cooling coefficient must be strictly greater than 0.";
    }

    if (!Number.isFinite(values.h)) {
      errors.h = "Enter a step size.";
    } else if (values.h <= 0) {
      errors.h = "The step size must be strictly greater than 0.";
    } else if (Number.isFinite(values.duration) && values.h > values.duration) {
      errors.h = "The step size cannot exceed the simulation duration.";
    } else if (values.h < 0.5) {
      errors.h = "The smallest step supported by this interface is 0.5 s.";
    }

    if (values.mode === "cycle") {
      const ts = values.switch_time;
      if (!Number.isFinite(ts)) {
        errors.switch_time = "Enter the heating-phase duration.";
      } else if (ts <= 0) {
        errors.switch_time = "The heating phase must be longer than 0 s.";
      } else if (Number.isFinite(values.duration) && ts >= values.duration) {
        errors.switch_time = "The heating phase must end before the simulation ends.";
      }
    }

    return errors;
  }

  function showErrors(errors, generalMessage) {
    let hasFieldError = false;
    Object.entries(errors).forEach(([key, message]) => {
      if (key !== "_" && FIELDS[key]) {
        setError(key, message);
        hasFieldError = true;
      }
    });
    const general = [];
    if (errors._) general.push(errors._);
    if (errors.mode) general.push(errors.mode);
    const message = generalMessage || (general.length ? general[0] : "Some parameters are not valid. Check the highlighted fields.");
    showAlert(message, general.length > 1 ? general.slice(1) : []);
    if (hasFieldError) setStatus("Invalid parameters");
  }

  function syncAll() {
    Object.keys(FIELDS).forEach((key) => {
      const number = $(FIELDS[key].num);
      const range = $(FIELDS[key].range);
      if (!number || !range) return;
      if (number.value.trim() !== "") syncRange(key, Number(number.value));
      syncProgress(key);
    });
  }

  function bindField(key) {
    const number = $(FIELDS[key].num);
    const range = $(FIELDS[key].range);
    if (!number || !range) return;

    range.addEventListener("input", () => {
      number.value = range.value;
      number.classList.remove("invalid");
      const errorEl = $(FIELDS[key].error);
      if (errorEl) errorEl.hidden = true;
      syncProgress(key);
      updatePreviews();
      scheduleSimulation();
    });

    number.addEventListener("input", () => {
      number.classList.remove("invalid");
      const errorEl = $(FIELDS[key].error);
      if (errorEl) errorEl.hidden = true;
      if (number.value.trim() !== "" && Number.isFinite(Number(number.value))) {
        const value = Math.min(Number(range.max), Math.max(Number(range.min), Number(number.value)));
        range.value = String(value);
        syncProgress(key);
      }
      updatePreviews();
      scheduleSimulation();
    });

    number.addEventListener("change", () => {
      clampField(key);
      clearFieldError(key);
      updatePreviews();
      scheduleSimulation();
    });

    number.addEventListener("blur", () => {
      clampField(key);
      clearFieldError(key);
      updatePreviews();
      scheduleSimulation();
    });

    syncProgress(key);
  }

  /* ------------------------------------------------------------------ */
  /* Simulation request                                                  */
  /* ------------------------------------------------------------------ */

  function scheduleSimulation() {
    window.clearTimeout(pendingTimer);
    pendingTimer = window.setTimeout(runSimulation, 220);
  }

  async function runSimulation() {
    const values = readValues();
    const errors = validate(values);
    if (Object.keys(errors).length > 0) {
      showErrors(errors);
      return;
    }

    clearErrors();
    setStatus("Computing…");
    const id = ++requestCounter;

    if (inFlight) inFlight.abort();
    inFlight = new AbortController();

    try {
      const response = await fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
        signal: inFlight.signal
      });
      const data = await response.json();
      if (id !== requestCounter) return;

      if (!response.ok) {
        showErrors(data.errors || { _: "The model rejected these parameters." });
        return;
      }

      current = data;
      renderSimulation(data);
    } catch (error) {
      if (error.name === "AbortError") return;
      if (id !== requestCounter) return;
      showAlert("The Python model could not be reached. Make sure the Flask server is running, then try again.");
      setStatus("Model unavailable");
    }
  }

  /* ------------------------------------------------------------------ */
  /* Charts                                                              */
  /* ------------------------------------------------------------------ */

  function tooltipConfig() {
    return {
      backgroundColor: "#17130f",
      titleColor: "#f4f1ea",
      bodyColor: "rgba(244, 241, 234, 0.82)",
      borderColor: "rgba(244, 241, 234, 0.18)",
      borderWidth: 1,
      padding: 10,
      cornerRadius: 6,
      boxPadding: 4,
      titleFont: { family: SANS, size: 11, weight: "600" },
      bodyFont: { family: MONO, size: 10.5 },
      displayColors: true,
      boxWidth: 8,
      boxHeight: 8,
      usePointStyle: true
    };
  }

  function baseScales(xLabel, yLabel) {
    return {
      x: {
        type: "linear",
        min: 0,
        title: {
          display: true,
          text: xLabel,
          color: COLORS.tick,
          font: { family: MONO, size: 9.5 },
          padding: { top: 6 }
        },
        grid: { color: COLORS.grid, drawTicks: false },
        border: { color: "rgba(23, 19, 15, 0.18)" },
        ticks: {
          color: COLORS.tick,
          font: { family: MONO, size: 9.5 },
          maxTicksLimit: 6,
          padding: 6,
          callback: (value) => fmtTick(value)
        }
      },
      y: {
        title: {
          display: true,
          text: yLabel,
          color: COLORS.tick,
          font: { family: MONO, size: 9.5 },
          padding: { bottom: 6 }
        },
        grid: { color: COLORS.grid, drawTicks: false },
        border: { display: false },
        grace: "6%",
        ticks: {
          color: COLORS.tick,
          font: { family: MONO, size: 9.5 },
          maxTicksLimit: 6,
          padding: 6,
          callback: (value) => fmtTick(value)
        }
      }
    };
  }

  function chartOptions(xLabel, yLabel) {
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 200 },
      interaction: { mode: "nearest", intersect: false, axis: "x" },
      plugins: {
        legend: { display: false },
        tooltip: Object.assign(tooltipConfig(), {
          callbacks: {
            title: (items) => {
              const item = items[0];
              if (!item) return "";
              const x = item.parsed.x !== undefined ? item.parsed.x : item.label;
              return `t = ${fmt(x, 1)} s`;
            },
            label: (item) => `${item.dataset.label}: ${fmt(item.parsed.y, 3)} °C`
          }
        })
      },
      scales: baseScales(xLabel, yLabel)
    };
  }

  function ensureCharts() {
    if (!window.Chart) {
      showAlert("The graphing library did not load, so the charts cannot be drawn. The computed tables and metrics are still available.");
      return false;
    }
    if (!charts.temp) {
      charts.temp = new window.Chart($("temp-chart"), {
        type: "line",
        data: { datasets: [] },
        options: chartOptions("Time t (s)", "Temperature T (°C)")
      });
    }
    if (!charts.error) {
      const options = chartOptions("Time t (s)", "Absolute error (°C)");
      options.scales.y.beginAtZero = true;
      options.scales.y.grace = "8%";
      options.scales.y.ticks.callback = (value) => fmtLogTick(value);
      options.scales.x.maxTicksLimit = 6;
      charts.error = new window.Chart($("error-chart"), {
        type: "line",
        data: { datasets: [] },
        options
      });
    }
    return true;
  }

  function legendItem(label, color, dashed = false, dot = false) {
    const cls = dot ? "swatch swatch-band" : dashed ? "swatch swatch-dashed" : "swatch";
    return `<span class="legend-item"><i class="${cls}" style="--swatch:${color}"></i>${label}</span>`;
  }

  function exactDatasets(data) {
    return data.analytic_series.map((series) => ({
      label: series.phase === "heating" ? "Exact (heating)" : "Exact (cooling)",
      data: series.points.map((p) => ({ x: p.t, y: p.T })),
      borderColor: series.tone === "hot" ? COLORS.hot : COLORS.cool,
      backgroundColor: series.tone === "hot" ? "rgba(185, 63, 12, 0.06)" : "rgba(29, 78, 216, 0.05)",
      borderWidth: 2.6,
      pointRadius: 0,
      pointHoverRadius: 0,
      fill: false,
      tension: 0
    }));
  }

  function equilibriumGuides(data) {
    const segments = Array.isArray(data.model.equilibria) ? data.model.equilibria : [];
    const guides = [];
    segments.forEach((segment) => {
      const last = guides[guides.length - 1];
      if (last && Math.abs(last.equilibrium - segment.equilibrium) < 1e-9) {
        last.end = segment.end;
      } else {
        guides.push({
          phase: segment.phase,
          start: segment.start,
          end: segment.end,
          equilibrium: segment.equilibrium
        });
      }
    });
    if (!guides.length) {
      guides.push({
        phase: null,
        start: 0,
        end: data.params.duration,
        equilibrium: data.model.equilibrium
      });
    }
    return guides;
  }

  function equilibriumDatasets(guides) {
    const single = guides.length === 1;
    return guides.map((guide) => ({
      label: single ? "Equilibrium T∞" : `Equilibrium (${guide.phase})`,
      data: [
        { x: guide.start, y: guide.equilibrium },
        { x: guide.end, y: guide.equilibrium }
      ],
      borderColor: "rgba(120, 108, 92, 0.55)",
      borderWidth: 1,
      borderDash: [2, 5],
      pointRadius: 0,
      fill: false,
      tension: 0
    }));
  }

  function renderTemperatureChart(data) {
    if (!ensureCharts()) return;
    const p = data.params;
    const datasets = [];
    const guides = equilibriumGuides(data);

    datasets.push(...equilibriumDatasets(guides));

    datasets.push(...exactDatasets(data));

    datasets.push({
      label: "Euler approximation",
      data: data.euler.map((point) => ({ x: point.t, y: point.T })),
      borderColor: COLORS.ink,
      backgroundColor: COLORS.ink,
      borderWidth: 1.5,
      borderDash: [5, 4],
      pointRadius: data.euler.length <= 80 ? 2.4 : 0,
      pointHoverRadius: 4,
      pointBackgroundColor: COLORS.ink,
      pointBorderColor: COLORS.paper,
      fill: false,
      tension: 0
    });

    charts.temp.data.datasets = datasets;
    charts.temp.update();

    const items = [];
    if (data.analytic_series.some((s) => s.tone === "hot")) items.push(legendItem("Exact, heating", COLORS.hot));
    if (data.analytic_series.some((s) => s.tone === "cool")) items.push(legendItem("Exact, cooling", COLORS.cool));
    items.push(legendItem("Euler", COLORS.ink, true));
    guides.forEach((guide) =>
      items.push(
        legendItem(
          guides.length === 1 ? "Equilibrium T∞" : `Equilibrium (${guide.phase})`,
          "rgba(120, 108, 92, 0.7)",
          true
        )
      )
    );
    setHTML("temp-legend", items.join(""));

    const phaseText = MODE_LABELS[p.mode];
    let caption =
      `Exact solution (solid) and Euler nodes (dashed) for ${phaseText}, h = ${fmt(p.h, 2)} s. `;
    if (guides.length === 1) {
      caption +=
        `The dotted line is the equilibrium temperature T∞ = ${fmt(guides[0].equilibrium, 1)} °C; ` +
        `the CPU approaches it but never crosses it.`;
    } else {
      const described = guides.map(
        (guide) =>
          `${fmt(guide.equilibrium, 1)} °C during ${guide.phase} (${fmt(guide.start, 0)}–${fmt(guide.end, 0)} s)`
      );
      caption +=
        `The dotted lines give each phase its own equilibrium: ${described.join(" and ")}. ` +
        `The temperature approaches the heating value, then decays toward ambient after the switch. ` +
        `The temperature itself is continuous at the switch; only its slope jumps.`;
    }
    setText("temp-caption", caption);
  }

  function renderErrorChart(data) {
    if (!charts.error) return;
    const rows = data.rows;
    const datasets = [
      {
        label: "|exact − Euler|",
        data: rows.map((row) => ({ x: row.t, y: row.error })),
        borderColor: COLORS.error,
        backgroundColor: COLORS.errorFill,
        borderWidth: 1.8,
        pointRadius: rows.length <= 80 ? 2 : 0,
        pointHoverRadius: 4,
        pointBackgroundColor: COLORS.error,
        fill: true,
        tension: 0.15
      },
      {
        label: "Average error",
        data: [
          { x: 0, y: data.metrics.mean_error },
          { x: data.params.duration, y: data.metrics.mean_error }
        ],
        borderColor: COLORS.muted,
        borderWidth: 1,
        borderDash: [4, 4],
        pointRadius: 0,
        fill: false
      }
    ];

    charts.error.data.datasets = datasets;
    charts.error.update();

    setHTML(
      "error-legend",
      legendItem("Absolute error", COLORS.error) + legendItem("Average", COLORS.muted, true)
    );

    setText(
      "error-caption",
      `Largest error ${fmtError(data.metrics.max_error)} °C at t = ${fmt(data.metrics.max_error_time, 1)} s; ` +
        `average ${fmtError(data.metrics.mean_error)} °C across ${data.metrics.steps} Euler steps.`
    );
  }

  /* ------------------------------------------------------------------ */
  /* Numeric panels                                                      */
  /* ------------------------------------------------------------------ */

  function renderMetrics(data) {
    const m = data.metrics;
    const model = data.model;
    const guides = equilibriumGuides(data);
    setText("metric-equilibrium", guides.map((guide) => fmt(guide.equilibrium, 1)).join(" → "));
    setHTML(
      "metric-equilibrium-label",
      guides.length > 1 ? "Equilibrium T<sub>∞</sub> (per phase)" : "Equilibrium T<sub>∞</sub>"
    );
    setText("metric-tau", fmt(model.time_constant, 1));
    setText("metric-analytic", fmt(m.analytic_end, 2));
    setText("metric-euler", fmt(m.euler_end, 2));
    setText("metric-maxerr", fmtError(m.max_error));
    setText("metric-meanerr", fmtError(m.mean_error));
  }

  function renderSummary(data) {
    const p = data.params;
    const k = p.k;
    const ta = p.ta;
    const q = p.q;

    let equation = "";
    if (p.mode === "cooling") {
      equation =
        `T(t) = ${fmt(ta, 2)} + (${fmt(p.t0, 2)} − ${fmt(ta, 2)})e<sup>−${fmt(k, 4)}t</sup>`;
    } else if (p.mode === "heating") {
      const equilibrium = ta + q / k;
      const amplitude = p.t0 - equilibrium;
      equation =
        `T(t) = ${fmt(equilibrium, 2)} + (${fmt(amplitude, 2)})e<sup>−${fmt(k, 4)}t</sup>`;
    } else {
      const switchSeries = data.analytic_series[0];
      const atSwitch = switchSeries.points[switchSeries.points.length - 1].T;
      equation =
        `Heating (0 ≤ t ≤ ${fmt(p.switch_time, 1)} s): T(t) = ${fmt(ta + q / k, 2)} + (${fmt(p.t0 - ta - q / k, 2)})e<sup>−${fmt(k, 4)}t</sup>` +
        `<br>Cooling (t &gt; ${fmt(p.switch_time, 1)} s): T(t) = ${fmt(ta, 2)} + (${fmt(atSwitch - ta, 2)})e<sup>−${fmt(k, 4)}(t − ${fmt(p.switch_time, 1)})</sup>`;
    }

    setHTML("sim-equation", equation);

    const modeSentence = {
      heating: `A constant workload holds q = ${fmt(q, 2)} °C/s. The exact solution relaxes from ${fmt(p.t0, 1)} °C toward ${fmt(data.model.equilibrium, 1)} °C.`,
      cooling: `With q = 0 the CPU relaxes from ${fmt(p.t0, 1)} °C toward the ambient ${fmt(ta, 1)} °C.`,
      cycle: `The workload runs for ${fmt(p.switch_time, 1)} s, then stops; the second phase uses q = 0 and starts from the temperature reached at the switch.`
    }[p.mode];

    setText(
      "sim-summary-text",
      `${modeSentence} At t = ${fmt(p.duration, 0)} s the exact model gives ${fmt(data.metrics.analytic_end, 2)} °C; ` +
        `Euler with h = ${fmt(p.h, 2)} s (${data.metrics.steps} steps) gives ${fmt(data.metrics.euler_end, 2)} °C, ` +
        `an absolute error of ${fmtError(data.metrics.endpoint_error)} °C.`
    );
  }

  function renderStability(data) {
    const el = $("stability-readout");
    if (!el) return;
    const kh = data.model.k_h;
    if (data.model.stable) {
      el.innerHTML =
        `Here k·h = ${fmt(kh, 3)}, so |1 − k·h| = ${fmt(Math.abs(1 - kh), 3)} &lt; 1: the recursion is stable.`;
      el.style.color = "";
    } else {
      el.innerHTML =
        `Here k·h = ${fmt(kh, 2)} &gt; 2, so |1 − k·h| &gt; 1: this step is numerically unstable and the approximation will oscillate.`;
      el.style.color = COLORS.error;
    }
  }

  function renderWorkedSteps(data) {
    const rows = data.rows.slice(0, 3);
    const container = $("worked-steps");
    if (!container) return;

    if (!rows.length) {
      container.innerHTML = '<p class="placeholder">No steps were produced for these parameters.</p>';
      return;
    }

    setText("worked-phase", MODE_LABELS[data.params.mode]);

    container.innerHTML = rows
      .map((row) => {
        const prev = row.n === 1 ? "0" : String(row.n - 1);
        const qEff = row.phase === "heating" ? data.params.q : 0;
        const head = `Step ${row.n} · t ${fmt(row.t_start, 1)} → ${fmt(row.t, 1)} s · ${row.phase}`;
        return `
          <div class="worked-step">
            <div class="worked-step-head">${head}</div>
            <div class="worked-calc">
              f(T<sub>${prev}</sub>) = ${fmt(qEff, 3)} − ${fmt(data.params.k, 4)}(${fmt(row.T_start, 3)} − ${fmt(data.params.ta, 3)}) = <b>${fmt(row.slope, 4)} °C/s</b><br>
              T<sub>${row.n}</sub> = T<sub>${prev}</sub> + h · f = ${fmt(row.T_start, 3)} + ${fmt(row.h, 2)} × ${fmt(row.slope, 4)} = <span class="accent">${fmt(row.T, 3)} °C</span><br>
              exact T(${fmt(row.t, 2)}) = ${fmt(row.exact, 3)} °C &nbsp;→&nbsp; |error| = ${fmtError(row.error)} °C
            </div>
          </div>`;
      })
      .join("");
  }

  function renderSummaryPanel(data) {
    const m = data.metrics;
    setText("summary-steps", String(m.steps));
    setText("summary-max", `${fmtError(m.max_error)} °C`);
    setText("summary-mean", `${fmtError(m.mean_error)} °C`);
    setText("summary-final", `${fmtError(m.endpoint_error)} °C`);
    setText(
      "summary-relative",
      m.relative_endpoint_error === null ? "—" : `${fmt(m.relative_endpoint_error, 3)}%`
    );

    let text =
      `The largest error is ${fmtError(m.max_error)} °C at t = ${fmt(m.max_error_time, 1)} s. ` +
      `Averaged over ${m.steps} steps the absolute error is ${fmtError(m.mean_error)} °C.`;
    if (m.relative_endpoint_error !== null) {
      text += ` At the final time the Euler value differs from the exact value by ${fmt(m.relative_endpoint_error, 3)}%.`;
    }
    if (!data.model.stable) {
      text += " The very large values here are caused by numerical instability (k·h > 2), not by the physical model.";
    }
    setText("error-interpretation", text);
  }

  function renderStepTable(rows, full) {
    const body = $("step-table-body");
    if (!body) return;
    const visible = full ? rows : rows.slice(0, TABLE_LIMIT);

    if (!visible.length) {
      body.innerHTML = '<tr><td colspan="9">No steps to display.</td></tr>';
    } else {
      body.innerHTML = visible
        .map(
          (row) => `
            <tr>
              <td>${row.n}</td>
              <td class="phase-cell ${row.phase === "heating" ? "phase-heating" : "phase-cooling"}">${row.phase}</td>
              <td>${fmt(row.t, 1)}</td>
              <td>${fmt(row.T_start, 3)}</td>
              <td>${fmt(row.slope, 4)}</td>
              <td>${fmt(row.increment, 3)}</td>
              <td>${fmt(row.T, 3)}</td>
              <td>${fmt(row.exact, 3)}</td>
              <td class="error-cell">${fmtError(row.error)}</td>
            </tr>`
        )
        .join("");
    }

    setText("table-count", `${rows.length} steps`);
    setText(
      "table-summary",
      `${rows.length} Euler nodes compare the numerical and exact temperatures at identical times.`
    );
    const button = $("show-all-button");
    if (button) button.hidden = rows.length <= TABLE_LIMIT || full;
    setText(
      "table-note",
      rows.length > TABLE_LIMIT && !full
        ? `Showing the first ${TABLE_LIMIT} of ${rows.length} steps to keep the page responsive. Use “Show all steps” to inspect every row. The final interval is shortened when h does not divide the duration exactly.`
        : "The final interval is shortened when h does not divide the duration exactly; a phase change also forces the step to stop on the switch time."
    );
  }

  function renderStudy(data) {
    const study = data.step_study;
    const rows = study.rows;
    const body = $("study-table-body");
    if (body) {
      body.innerHTML = rows
        .map(
          (row) => `
            <tr>
              <td>${fmt(row.h, row.h < 1 ? 3 : 2)}</td>
              <td>${row.steps}</td>
              <td>${fmtError(row.max_error)}</td>
              <td>${fmtError(row.endpoint_error)}</td>
              <td>${row.ratio === null ? "—" : `${fmt(row.ratio, 2)}×`}</td>
              <td>${row.order === null ? "—" : fmt(row.order, 2)}</td>
              <td>${row.stable ? "yes" : '<strong style="color:#a5281b">NO</strong>'}</td>
            </tr>`
        )
        .join("");
    }

    const fine = rows[rows.length - 1];
    const coarse = rows[0];
    let verdict = "";
    if (study.observed_order !== null && fine && coarse) {
      verdict +=
        `Across h = ${fmt(coarse.h, 2)} s to ${fmt(fine.h, 2)} s the maximum error changes from ` +
        `${fmtError(coarse.max_error)} °C to ${fmtError(fine.max_error)} °C, giving an observed order of ` +
        `p ≈ ${fmt(study.observed_order, 2)}. `;
      if (Math.abs(study.observed_order - 1) < 0.25) {
        verdict +=
          "That is consistent with the first-order global error of Euler's method: halving h roughly halves the error. ";
      } else {
        verdict +=
          "The estimate is less clean here, which can happen near the stability limit or when the errors are very small. ";
      }
    }
    const unstable = rows.filter((row) => !row.stable);
    verdict +=
      `The stability condition is h < 2/k = ${fmt(study.stable_limit, 1)} s; ` +
      (unstable.length
        ? `${unstable.length} of the tested steps do not satisfy it (k·h ≥ 2), so those rows are numerically unstable.`
        : "every tested step is below that limit.");
    setText("study-verdict", verdict);
  }

  function renderSimulation(data) {
    renderMetrics(data);
    renderSummary(data);
    renderStability(data);
    renderTemperatureChart(data);
    renderErrorChart(data);
    renderWorkedSteps(data);
    renderSummaryPanel(data);
    renderStepTable(data.rows, false);
    renderStudy(data);
    showAllRows = false;

    setStatus(
      `${data.metrics.steps} Euler steps · ${MODE_LABELS[data.params.mode]} · h = ${fmt(data.params.h, 2)} s`
    );
  }

  /* ------------------------------------------------------------------ */
  /* Experiments                                                         */
  /* ------------------------------------------------------------------ */

  function experimentChartDatasets(series) {
    return series.map((s) => ({
      label: s.label,
      data: s.points.map((p) => ({ x: p.t, y: p.T })),
      borderColor: s.color,
      backgroundColor: s.color,
      borderWidth: s.dashed ? 1.7 : 2.4,
      borderDash: s.dashed ? [5, 4] : [],
      pointRadius: 0,
      pointHoverRadius: 3,
      fill: false,
      tension: 0
    }));
  }

  function mountExperimentChart(exp) {
    const canvas = $(`exp-chart-${exp.id}`);
    if (!canvas || !window.Chart) return;
    new window.Chart(canvas, {
      type: "line",
      data: { datasets: experimentChartDatasets(exp.series) },
      options: chartOptions(exp.chart.x_label, exp.chart.y_label)
    });
  }

  function mountErrorChart(exp) {
    const canvas = $(`exp-error-${exp.id}`);
    if (!canvas || !window.Chart) return;
    const options = chartOptions(exp.error_chart.x_label, exp.error_chart.y_label);
    options.scales.x = {
      type: "category",
      title: {
        display: true,
        text: exp.error_chart.x_label,
        color: COLORS.tick,
        font: { family: MONO, size: 9.5 }
      },
      grid: { color: COLORS.grid, drawTicks: false },
      border: { color: "rgba(23, 19, 15, 0.18)" },
      ticks: {
        color: COLORS.tick,
        font: { family: MONO, size: 9.5 },
        padding: 6
      }
    };
    options.scales.y = {
      type: "logarithmic",
      title: {
        display: true,
        text: exp.error_chart.y_label,
        color: COLORS.tick,
        font: { family: MONO, size: 9.5 }
      },
      grid: { color: COLORS.grid, drawTicks: false },
      border: { display: false },
      ticks: {
        color: COLORS.tick,
        font: { family: MONO, size: 9.5 },
        padding: 6,
        callback: (value) => fmtLogTick(value)
      }
    };
    options.interaction = { mode: "nearest", intersect: false };
    options.plugins.tooltip = Object.assign(tooltipConfig(), {
      callbacks: {
        title: (items) => (items.length ? `h = ${items[0].label} s` : ""),
        label: (item) => `Maximum |error|: ${fmtError(item.parsed.y)} °C`
      }
    });

    new window.Chart(canvas, {
      type: "line",
      data: {
        labels: exp.error_chart.labels,
        datasets: [
          {
            label: "Maximum |error|",
            data: exp.error_chart.values,
            borderColor: COLORS.error,
            backgroundColor: COLORS.errorFill,
            borderWidth: 1.8,
            pointRadius: 3,
            pointBackgroundColor: COLORS.error,
            fill: false,
            tension: 0
          }
        ]
      },
      options
    });
  }

  function experimentCard(exp) {
    const chips = exp.setup_labels
      .map((item) => `<span class="chip"><b>${item.label}</b>${item.value}</span>`)
      .join("");

    const legend = exp.series
      .map((s) => legendItem(s.label, s.color, Boolean(s.dashed)))
      .join("");

    const tableHead = exp.table.columns.map((column) => `<th scope="col">${column}</th>`).join("");
    const tableRows = exp.table.rows
      .map(
        (row) =>
          `<tr>${row
            .map((cell) => `<td>${cell === "NO" ? '<strong style="color:#a5281b">NO</strong>' : cell}</td>`)
            .join("")}</tr>`
      )
      .join("");

    const errorBlock = exp.error_chart
      ? `
        <div class="exp-chart-block">
          <h4>Maximum error versus step size</h4>
          <div class="exp-legend">${legendItem("Maximum |error| (log scale)", COLORS.error)}</div>
          <div class="chart-wrap">
            <canvas id="exp-error-${exp.id}" role="img" aria-label="Maximum Euler error versus step size for this experiment"></canvas>
          </div>
        </div>`
      : "";

    const explanation = exp.explanation.map((paragraph) => `<p>${paragraph}</p>`).join("");

    return `
      <article class="experiment-card">
        <header class="exp-head">
          <span class="exp-number" aria-hidden="true">${exp.number}</span>
          <div class="exp-heading">
            <p class="chart-kicker">Experiment ${exp.number}</p>
            <h3>${exp.title}</h3>
            <p class="exp-hypothesis"><strong>Hypothesis</strong>${exp.hypothesis}</p>
          </div>
        </header>
        <div class="setup-chips" aria-label="Experiment parameters">${chips}</div>
        <div class="exp-grid">
          <div class="exp-chart">
            <div class="exp-chart-block">
              <h4>Computed curves</h4>
              <div class="exp-legend">${legend}</div>
              <div class="chart-wrap">
                <canvas id="exp-chart-${exp.id}" role="img" aria-label="Computed temperature curves for experiment ${exp.number}"></canvas>
              </div>
            </div>
            ${errorBlock}
          </div>
          <div class="exp-table">
            <h4>Results</h4>
            <div class="table-scroll">
              <table class="data-table">
                <thead><tr>${tableHead}</tr></thead>
                <tbody>${tableRows}</tbody>
              </table>
            </div>
          </div>
        </div>
        <div class="exp-explanation">
          <h4>Mathematical explanation</h4>
          ${explanation}
          <div class="exp-finding"><span>Finding</span><p>${exp.finding}</p></div>
        </div>
        <button class="ghost-button exp-load" type="button" data-load-experiment="${exp.id}">
          Load this setup in the simulator ↑
        </button>
      </article>`;
  }

  function renderExperimentCards(list) {
    const container = $("experiments-list");
    if (!container) return;
    container.innerHTML = list.map(experimentCard).join("");
    if (!window.Chart) {
      container.insertAdjacentHTML(
        "afterbegin",
        '<p class="experiment-error">The graphing library did not load, so experiment curves cannot be drawn. The results tables and explanations below are still complete.</p>'
      );
      return;
    }
    list.forEach((exp) => {
      mountExperimentChart(exp);
      if (exp.error_chart) mountErrorChart(exp);
    });
  }

  async function loadExperiments() {
    const container = $("experiments-list");
    try {
      const response = await fetch("/api/experiments");
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      experiments = data.experiments;
      renderExperimentCards(experiments);
    } catch (error) {
      if (container) {
        container.innerHTML =
          '<p class="experiment-error">The four experiments could not be loaded from the Python model. ' +
          "Start the Flask server and reload the page to recompute them.</p>";
      }
    }
  }

  function loadSetup(setup) {
    const modeInput = document.querySelector(`input[name="mode"][value="${setup.mode}"]`);
    if (modeInput) modeInput.checked = true;

    setField("t0", setup.t0);
    setField("ta", setup.ta);
    setField("q", setup.q);
    setField("k", setup.k);
    setField("duration", setup.duration);
    updateFieldBounds();

    setField("h", Math.min(setup.h, Number($(FIELDS.h.range).max)));
    if (setup.mode === "cycle" && Number.isFinite(setup.switch_time)) {
      setField("switch_time", setup.switch_time);
    }

    syncAll();
    clearErrors();
    updateModeUI();
    runSimulation();
    const simulator = $("simulator");
    if (simulator) simulator.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ------------------------------------------------------------------ */
  /* Wiring                                                              */
  /* ------------------------------------------------------------------ */

  function bindGlobalControls() {
    document.querySelectorAll('input[name="mode"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        updateModeUI();
        updatePreviews();
        scheduleSimulation();
      });
    });

    const resetButton = $("reset-button");
    if (resetButton) {
      resetButton.addEventListener("click", () => {
        const modeInput = document.querySelector(`input[name="mode"][value="${DEFAULTS.mode}"]`);
        if (modeInput) modeInput.checked = true;
        setField("t0", DEFAULTS.t0);
        setField("ta", DEFAULTS.ta);
        setField("q", DEFAULTS.q);
        setField("k", DEFAULTS.k);
        setField("duration", DEFAULTS.duration);
        setField("h", DEFAULTS.h);
        setField("switch_time", DEFAULTS.switch_time);
        syncAll();
        clearErrors();
        updateFieldBounds();
        updateModeUI();
        runSimulation();
      });
    }

    const showAllButton = $("show-all-button");
    if (showAllButton) {
      showAllButton.addEventListener("click", () => {
        if (!current) return;
        showAllRows = true;
        renderStepTable(current.rows, true);
        showAllButton.hidden = true;
      });
    }

    const list = $("experiments-list");
    if (list) {
      list.addEventListener("click", (event) => {
        const button = event.target.closest("[data-load-experiment]");
        if (!button) return;
        const experiment = experiments.find((item) => item.id === button.dataset.loadExperiment);
        if (experiment) loadSetup(experiment.setup);
      });
    }

    const toggle = $("nav-toggle");
    const nav = $("site-nav");
    const setNav = (open) => {
      if (!toggle || !nav) return;
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
      nav.classList.toggle("is-open", open);
    };
    if (toggle && nav) {
      toggle.addEventListener("click", () => {
        setNav(toggle.getAttribute("aria-expanded") !== "true");
      });
      nav.addEventListener("click", (event) => {
        if (event.target.closest("a")) setNav(false);
      });
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") setNav(false);
      });
    }
  }

  function init() {
    Object.keys(FIELDS).forEach(bindField);
    bindGlobalControls();
    updateFieldBounds();
    syncAll();
    updateModeUI();
    runSimulation();
    loadExperiments();
  }

  init();
})();
