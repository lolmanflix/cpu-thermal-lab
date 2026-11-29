# CPU Thermal Lab

**Mathematical Modeling and Numerical Analysis of CPU Heating and Cooling Using Differential Equations**  
Math 3 project · Differential Equations

An interactive educational website that models a CPU as a lumped thermal system, solves the cooling equation exactly, approximates it with Euler's method, and measures the numerical error. All calculations run in Python; the browser is only a view of the numbers returned by the Flask API.

---

## 1. The model

Newton's law of cooling with an internal heat source:

\[
\frac{dT}{dt}=q-k(T-T_a)
\]

| Symbol | Meaning | Units |
| --- | --- | --- |
| \(T(t)\) | CPU temperature | °C |
| \(T_a\) | Ambient temperature | °C |
| \(T_0\) | Initial CPU temperature | °C |
| \(q\) | Heat-generation rate (positive under load, 0 when idle) | °C/s |
| \(k\) | Cooling coefficient, \(k>0\) | s⁻¹ |
| \(t\) | Time | s |
| \(T_\infty\) | Equilibrium \(T_a+q/k\) while heating, \(T_a\) when \(q=0\) | °C |
| \(\tau\) | Time constant \(1/k\) | s |

### Analytical solution

Define \(T_\infty=T_a+q/k\). Then

\[
\frac{dT}{dt}=-k(T-T_\infty)
\quad\Longrightarrow\quad
\frac{dT}{T-T_\infty}=-k\,dt.
\]

Integrating both sides gives \(\ln|T-T_\infty|=-kt+C\), so

\[
T-T_\infty=Ae^{-kt}.
\]

The initial condition \(T(0)=T_0\) gives \(A=T_0-T_a-q/k\), hence

\[
\boxed{T(t)=T_a+\frac{q}{k}+\left(T_0-T_a-\frac{q}{k}\right)e^{-kt}}.
\]

For idle cooling, \(q=0\):

\[
T(t)=T_a+(T_0-T_a)e^{-kt}.
\]

For heating followed by cooling at switch time \(t_s\), the same formula is applied piecewise: the heating phase runs to \(t_s\), and its final temperature becomes the initial condition of the cooling phase. The derivative jumps at \(t_s\), but the temperature is continuous. Each phase has its own equilibrium — \(T_a+q/k\) during heating and \(T_a\) after the workload stops — and the graphs, captions and metrics report both rather than quoting the heating value for the whole run.

Every step, including the verification by differentiation, is written out in section 02 of the website.

### Euler's method

\[
T_{n+1}=T_n+h\left[q-k(T_n-T_a)\right]
\]

The solver records, for every step, the starting temperature, the slope used, the increment \(h\cdot(\text{slope})\), the new temperature, the exact temperature at the same time, and the absolute error. It also reports:

- maximum absolute error,
- average absolute error over all steps,
- final absolute and relative error,
- a convergence study over several step sizes with an estimated order

The step is shortened at a phase change so that the switch time is hit exactly. If \(h\) does not divide the duration, the final interval is shortened as well.

---

## 2. Project structure

```
.
├── app.py                    # Flask routes and JSON API
├── cpu_model.py              # validation, analytical solution, Euler method, step study
├── experiments.py            # the four experiments, computed from cpu_model
├── requirements.txt
├── tests/
│   └── test_cpu_model.py     # maths + API verification (30 tests)
├── templates/
│   └── index.html            # all page content and the derivation
├── static/
│   ├── css/styles.css
│   ├── js/app.js             # controls, charts, tables, experiment cards
│   └── vendor/chart.umd.min.js  # Chart.js 4.4.1 (MIT), vendored for offline use
└── README.md
```

The mathematical layer (`cpu_model.py`, `experiments.py`) has no knowledge of HTML or Flask, so it can be imported and tested on its own.

---

## 3. Run the project locally

Requires Python 3.9+.

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python app.py
```

Open **http://127.0.0.1:5001**.

To use a different port, set `PORT`:

```bash
PORT=8000 .venv/bin/python app.py
```

The Flask development server is sufficient for a local demonstration. Chart.js is served locally from `static/vendor/`, so the graphs work without an internet connection; only the optional Google Fonts improve typography and degrade gracefully when offline.

---

## 4. Verification

```bash
.venv/bin/python -m unittest discover -s tests -v
```

The suite checks, among other things:

- the analytical solution satisfies the ODE and the initial condition (central finite-difference check),
- the cooling formula is the \(q=0\) limit and has the correct half-life,
- one Euler step matches the stated recursion exactly,
- each tabulated error equals \(|T_{\text{exact}}-T_{\text{Euler}}|\),
- the final Euler node lands on the requested duration,
- halving \(h\) roughly halves the maximum error and the fitted order is ≈ 1,
- unstable steps (\(k h > 2\)) are flagged,
- the piecewise heating/cooling solution is continuous at the switch time,
- invalid inputs are rejected (negative or zero \(k\), non-positive \(h\), \(h>t_{\text{end}}\), too many steps, bad mode, invalid switch time, non-numeric values),
- the Flask page loads and the JSON endpoints return the expected structure.

### API

`POST /api/simulate`

```json
{
  "t0": 45, "ta": 25, "q": 1.2, "k": 0.02,
  "duration": 180, "h": 5,
  "mode": "heating", "switch_time": 90
}
```

Returns `params`, `model` (per-phase `equilibria`, time constant, stability \(kh\)), `analytic_series`, `euler` points, per-step `rows`, `metrics`, and `step_study`. Invalid parameters return HTTP 400 with a `{"errors": {"field": "message"}}` object.

`GET /api/experiments` returns the four experiments with their curves, result tables, hypotheses and explanations, recomputed on every request.

`GET /api/health` returns `{"status": "ok"}`.

### Validation rules (server-side)

| Parameter | Rule |
| --- | --- |
| `t0` | −20 … 150 °C |
| `ta` | −20 … 60 °C |
| `q` | 0 … 50 °C/s |
| `k` | \(0 < k \le 5\) s⁻¹ (zero and negative values rejected) |
| `duration` | 1 … 3600 s |
| `h` | \(0 < h \le\) duration, at most 5,000 steps |
| `mode` | `heating`, `cooling`, or `cycle` |
| `switch_time` | required for `cycle`, \(0 < t_s <\) duration |

The interface uses narrower, physically sensible ranges (for example 0.005–0.2 s⁻¹ for \(k\) and 30–1200 s for the duration) and clamps typed values to those bounds, but the server remains the authority.

---

## 5. The four experiments

All results are computed by Python and shown in the site.

1. **Increasing CPU workload** — \(q \in \{0.4, 0.8, 1.2, 1.6\}\) °C/s. Shows that the steady state \(T_a+q/k\) rises linearly with \(q\), while the time constant \(1/k\) and the 95 % settling time stay fixed.
2. **Changing cooling efficiency** — \(k \in \{0.01, 0.02, 0.04, 0.08\}\) s⁻¹ while idling from 85 °C. Every cooling time (half-life, time to 35 °C) is proportional to \(1/k\); doubling \(k\) halves the cooling time.
3. **Effect of ambient temperature** — \(T_a \in \{15, 25, 35, 45\}\) °C. Ambient shifts the long-run temperature one-for-one and reduces the headroom to 100 °C; the initial effect is smaller because \(T(0)\) is fixed.
4. **Euler step size** — \(h \in \{120, 60, 30, 15, 7.5, 3.75\}\) s. The maximum error falls roughly in proportion to \(h\) (observed order ≈ 1), and \(h=120\) s violates the stability condition \(h<2/k=100\) s, producing oscillations and divergence. The card includes both trajectory and log-scale error graphs.

---

## 6. Assumptions and limitations

- **Illustrative parameters.** \(T_0=45\) °C, \(T_a=25\) °C, \(q=1.2\) °C/s and \(k=0.02\) s⁻¹ are chosen to make the curves readable. They are not measurements of a specific processor.
- **Lumped capacitance.** The die, heat spreader and heatsink are represented by one temperature. Internal gradients and a Biot-number validity check are outside the scope of this single-node model.
- **Constant coefficients.** \(k\) and \(q\) are constant within each phase. Fan curves, thermal throttling, paste ageing and bursty workloads are not modelled; they would require time-varying or temperature-dependent coefficients.
- **Ideal Euler.** Only forward Euler is implemented. Improved Euler or RK4 could be added for comparison.

A real thermal design would fit \(k\) and \(q\) from measurements, then use this model for interpolation and control design. The project uses it to show the mathematics clearly: an exact exponential solution, a first-order numerical method, visible error, and a stability limit that is separate from accuracy.

---

## 7. References

1. Boyce, W. E., DiPrima, R. C., & Meade, D. B. (2021). *Elementary Differential Equations and Boundary Value Problems* (12th ed.). Wiley.
2. Zill, D. G. (2018). *A First Course in Differential Equations with Modeling Applications* (11th ed.). Cengage.
3. Stewart, J. (2020). *Calculus: Early Transcendentals* (9th ed.). Cengage.
4. Burden, R. L., & Faires, J. D. (2016). *Numerical Analysis* (10th ed.). Cengage.
5. Incropera, F. P., DeWitt, D. P., Bergman, T. L., & Lavine, A. S. (2017). *Fundamentals of Heat and Mass Transfer* (8th ed.). Wiley.
6. Skadron, K., Stan, M. R., Sankaranarayanan, K., Huang, W., Velusamy, S., & Tarjan, D. (2004). Temperature-aware microarchitecture: Modeling and implementation. *ACM Transactions on Architecture and Code Optimization*, 1(1), 94–125.
7. [Newton's law of cooling — Wikipedia](https://en.wikipedia.org/wiki/Newton%27s_law_of_cooling)
8. [Differential Equations library — LibreTexts](https://math.libretexts.org/Bookshelves/Differential_Equations)
