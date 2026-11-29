# CPU Heating and Cooling — A Plain-Language Guide to the Differential Equation

**Purpose of this file:** explain, step by step, the mathematics behind the
"CPU Thermal Lab" website, in language simple enough for a student and precise
enough for a tutor. You can paste this whole file into ChatGPT and ask it to
teach you the topic, quiz you, or check your understanding.

Suggested prompt to ChatGPT:

> Read this file completely. Then explain the differential equation and its
> solution to me in simple steps, as if I were seeing it for the first time.
> After each step, ask me one short question to check that I understood. At the
> end, give me five exam-style questions with worked answers.

Everything below uses the same numbers as the website's default simulation, so
the examples can be checked directly in the simulator.

---

## 1. The whole idea in one paragraph

A CPU heats up while it works and cools down when it is idle. The hotter it is
compared with the room, the faster it loses heat. The website writes that
sentence as a first-order linear differential equation:

    dT/dt = q − k(T − Ta)

The left side is how fast the temperature changes. The right side is heat
generated minus heat lost. Solving the equation gives a formula for the
temperature at any time. Because that formula is an exponential, the CPU
approaches a steady temperature but never quite reaches it in finite time.
The website also solves the same equation numerically with Euler's method and
measures how far the numerical answer drifts from the exact one.

---

## 2. The variables and their units

| Symbol | Meaning | Unit |
| --- | --- | --- |
| `t` | time since the simulation started | s |
| `T(t)` | CPU temperature at time `t` | °C |
| `T0` | temperature at `t = 0` | °C |
| `Ta` | ambient (room) temperature | °C |
| `q` | heat-generation rate: positive under load, 0 when idle | °C/s |
| `k` | cooling coefficient, always `k > 0` | 1/s |
| `T∞` | equilibrium temperature, `Ta + q/k` | °C |
| `τ` | time constant, `1/k` | s |
| `h` | Euler step size | s |

Why `q` has units °C/s: it is a rate of temperature rise supplied by the
processor, before any cooling is subtracted.

Why `k` has units 1/s: `k(T − Ta)` must have units °C/s, and `T − Ta` is in °C,
so `k` must be in 1/s.

The website's default values are:

    T0 = 45 °C,  Ta = 25 °C,  q = 1.2 °C/s,  k = 0.02 1/s,
    simulation length = 180 s,  Euler step h = 5 s

These are **illustrative assumptions**, not measurements of a real processor.

---

## 3. The equation translated into words

    dT/dt  =  q  −  k(T − Ta)

Read it as:

> The rate at which the CPU temperature changes equals the heat the CPU
> generates per second, minus the heat it loses per second.

The loss term `k(T − Ta)` has three important consequences:

1. If `T = Ta`, the CPU loses no heat.
2. If `T` is far above `Ta`, the loss is large, so the CPU cools quickly.
3. As `T` gets closer to `Ta`, the loss shrinks, so cooling slows down.

This is why the temperature curve flattens out instead of falling in a straight
line. It is Newton's law of cooling with an extra source term `q`.

The model makes simplifying assumptions: the CPU is one lumped body at a single
temperature, `q` and `k` are constant during a phase, the room stays at `Ta`,
and there is no throttling or fan switching.

---

## 4. What "equilibrium" means

Equilibrium means the temperature stops changing, so

    dT/dt = 0.

Substitute that into the equation:

    0 = q − k(T∞ − Ta)

Solve for `T∞`:

    k(T∞ − Ta) = q
    T∞ − Ta = q/k
    T∞ = Ta + q/k

So the equilibrium temperature is the room temperature plus the temperature
rise caused by the workload.

For the default values:

    T∞ = 25 + 1.2/0.02 = 25 + 60 = 85 °C.

Interpretation: if the CPU ran at this workload forever, it would approach
85 °C. With `q = 0` (idle), `T∞ = Ta = 25 °C`.

`T∞` is **not** the ambient temperature unless `q = 0`. Mixing up `Ta` and `T∞`
is one of the most common mistakes in this topic.

---

## 5. Solving the equation, step by step

We solve

    dT/dt = q − k(T − Ta)

with the initial condition `T(0) = T0`.

### Step 1 — Replace the constant terms with one equilibrium

Let

    T∞ = Ta + q/k.

Then `q = k(T∞ − Ta)`. Substitute this into the equation:

    dT/dt = k(T∞ − Ta) − k(T − Ta)
           = k(T∞ − Ta − T + Ta)
           = k(T∞ − T)
           = −k(T − T∞)

So the equation becomes

    dT/dt = −k(T − T∞).

This is the key step: the source term has been absorbed into the equilibrium
temperature.

### Step 2 — Measure the temperature relative to equilibrium

Define a new variable `U`:

    U = T − T∞.

Because `T∞` is constant, `dU/dt = dT/dt`. Therefore

    dU/dt = −kU.

Now the equation says something very simple: **the gap between the CPU and its
equilibrium shrinks at a rate proportional to the gap itself.**

### Step 3 — Separate the variables

Divide both sides by `U` and multiply by `dt`:

    dU/U = −k dt.

This step assumes `U ≠ 0`. If `U = 0`, then `T = T∞`, which is the constant
equilibrium solution; it is added back at the end.

### Step 4 — Integrate both sides

    ∫ dU/U = ∫ −k dt

The left side is the standard integral `ln|U|`. Because `k` is constant, the
right side is `−kt` plus a constant:

    ln|U| = −kt + C.

### Step 5 — Remove the logarithm

Exponentiate both sides:

    |U| = e^(−kt + C) = e^C · e^(−kt).

The absolute value can be absorbed into a new constant `A` that may be positive
or negative:

    U = A e^(−kt).

Equivalently,

    T − T∞ = A e^(−kt).

### Step 6 — Apply the initial condition

At `t = 0`, `T = T0`, and `e^0 = 1`, so

    T0 − T∞ = A.

### Step 7 — Substitute back

    T − T∞ = (T0 − T∞) e^(−kt)

and therefore

    T(t) = T∞ + (T0 − T∞) e^(−kt).

### Step 8 — Write it with the original symbols

Since `T∞ = Ta + q/k`:

    T(t) = Ta + q/k + (T0 − Ta − q/k) e^(−kt).

This is the exact solution used by the website.

For idle cooling, `q = 0`, so `T∞ = Ta` and the formula becomes

    T(t) = Ta + (T0 − Ta) e^(−kt).

---

## 6. Checking that the solution is correct

Three checks are enough.

**Check 1 — Initial condition.**

At `t = 0`, `e^0 = 1`, so

    T(0) = T∞ + (T0 − T∞) = T0. ✓

**Check 2 — Long-time behaviour.**

Because `k > 0`, `e^(−kt) → 0` as `t → ∞`, so

    T(t) → T∞. ✓

**Check 3 — It satisfies the differential equation.**

Differentiate the solution:

    T(t) = T∞ + (T0 − T∞) e^(−kt)
    dT/dt = −k(T0 − T∞) e^(−kt).

But `(T0 − T∞) e^(−kt) = T(t) − T∞`, so

    dT/dt = −k(T − T∞) = q − k(T − Ta). ✓

The website also repeats this verification by differentiation in its
"Mathematical Model" section.

---

## 7. The three operating modes on the website

### Mode 1 — Heating (constant workload)

`q > 0` for the whole run. Use

    T(t) = Ta + q/k + (T0 − Ta − q/k) e^(−kt).

With the default values:

    T∞ = 85 °C,   T0 − T∞ = 45 − 85 = −40 °C,
    T(t) = 85 − 40 e^(−0.02 t).

So the CPU starts at 45 °C, which is below equilibrium, and rises toward 85 °C.
At `t = 180 s`:

    T(180) = 85 − 40 e^(−3.6) ≈ 83.91 °C.

It has not reached 85 °C, and it never will in finite time.

### Mode 2 — Cooling (idle)

`q = 0` for the whole run, so

    T(t) = Ta + (T0 − Ta) e^(−kt).

With the defaults: `T(t) = 25 + 20 e^(−0.02 t)`, which falls from 45 °C toward
25 °C.

### Mode 3 — Heating, then cooling (cycle)

The workload runs until a switch time `ts`, then stops. The model is piecewise.

For `0 ≤ t ≤ ts` (heating):

    T(t) = Ta + q/k + (T0 − Ta − q/k) e^(−kt).

Let `Ts = T(ts)` be the temperature at the switch. For `t > ts` (cooling):

    T(t) = Ta + (Ts − Ta) e^(−k(t − ts)).

Why `(t − ts)`? Because the cooling clock restarts at the switch. The cooling
phase behaves like a brand-new cooling problem whose initial temperature is
`Ts`.

The two formulas agree at `t = ts`, so **temperature is continuous**. The
derivative is not continuous: the slope jumps from `q − k(Ts − Ta)` to
`−k(Ts − Ta)` because `q` suddenly becomes zero.

With the defaults and `ts = 90 s`:

    T(90) = 85 − 40 e^(−1.8) ≈ 78.39 °C,
    T(180) = 25 + (78.39 − 25) e^(−0.02 · 90)
           = 25 + 53.39 e^(−1.8) ≈ 33.83 °C.

Each phase has its own equilibrium:

- during heating, `T∞ = 85 °C`;
- during cooling, `T∞ = Ta = 25 °C`.

That is why the website's temperature graph shows two dotted equilibrium
guides at two different heights, not one line across the whole run.

---

## 8. What `k` and `τ` tell you

The time constant is

    τ = 1/k.

For the default `k = 0.02 1/s`, `τ = 50 s`.

Meaning: in every interval of length `τ`, the gap between the CPU temperature
and its equilibrium shrinks by the factor `e^(−1) ≈ 0.368`. In other words,
about **63.2%** of the remaining gap disappears every `τ` seconds.

Check with the exact solution:

    T(t) − T∞ = (T0 − T∞) e^(−kt)
    T(τ) − T∞ = (T0 − T∞) e^(−1) ≈ 0.368 (T0 − T∞).

So after 50 s the default CPU has closed about 63.2% of the gap from 45 °C to
85 °C. After 100 s it has closed about 86.5%. After 150 s about 95%.

Increasing `k` (better cooling) makes `τ` smaller: the same curve happens
faster. Increasing `q` raises the equilibrium `T∞ = Ta + q/k` but does not
change how fast the CPU approaches it, because the exponential rate depends
only on `k`.

The initial slope is

    dT/dt at t = 0 = q − k(T0 − Ta) = 1.2 − 0.02(45 − 25) = 0.8 °C/s.

If you drew the tangent line at `t = 0`, the curve would leave at 0.8 °C/s, but
it bends downward because the loss term grows as the CPU heats up.

---

## 9. Why the graph has that shape

- At `t = 0`, the gap to equilibrium is largest, so the curve is steepest.
- As `T` approaches `T∞`, the gap shrinks, so the curve flattens.
- The exponential never equals zero, so the curve never exactly reaches
  equilibrium in finite time.
- With `T0 < T∞` the curve rises and flattens from below; with `T0 > T∞` it
  falls and flattens from above. Either way it approaches the same equilibrium.
- In cycle mode, the curve rises toward 85 °C, then after the switch bends down
  toward 25 °C. The kink is a change in slope, not a jump in temperature.

---

## 10. Euler's method: solving it numerically

### The idea

The exact formula is available here, but many real differential equations have
no closed-form solution. Euler's method is the simplest numerical method: start
at the known initial temperature, use the current slope to take a small step
forward in time, then recompute the slope and repeat.

### The recursion

    T(n+1) = T(n) + h [ q − k(T(n) − Ta) ]

In words:

1. Evaluate the right-hand side of the differential equation at the current
   temperature. This is the current slope.
2. Multiply that slope by the step size `h`. This is the temperature change over
   the step.
3. Add it to the current temperature to get the next temperature.
4. Repeat.

This is also written as

    T(n+1) = T(n) + h · f(T(n)),   where f(T) = q − k(T − Ta).

Euler's method follows the tangent line for one step, then turns and follows a
new tangent line. The result is a polygonal path, not a smooth curve.

### Worked first steps with the default values

Default: `T0 = 45`, `Ta = 25`, `q = 1.2`, `k = 0.02`, `h = 5`.

**Step 1**

    slope = 1.2 − 0.02(45 − 25) = 1.2 − 0.4 = 0.8 °C/s
    change = 5 × 0.8 = 4.0 °C
    T1 = 45 + 4.0 = 49.0 °C

The exact solution at `t = 5 s` is

    T(5) = 85 − 40 e^(−0.1) ≈ 48.81 °C,

so the error after one step is

    |49.0 − 48.81| ≈ 0.19 °C.

**Step 2**

    slope = 1.2 − 0.02(49.0 − 25) = 1.2 − 0.48 = 0.72 °C/s
    change = 5 × 0.72 = 3.6 °C
    T2 = 49.0 + 3.6 = 52.6 °C

Exact at `t = 10 s`: `85 − 40 e^(−0.2) ≈ 52.25 °C`.
Error: `|52.6 − 52.25| ≈ 0.35 °C`.

**Step 3**

    slope = 1.2 − 0.02(52.6 − 25) = 1.2 − 0.552 = 0.648 °C/s
    change = 5 × 0.648 = 3.24 °C
    T3 = 52.6 + 3.24 = 55.84 °C

Exact at `t = 15 s`: `85 − 40 e^(−0.3) ≈ 55.37 °C`.
Error: `|55.84 − 55.37| ≈ 0.47 °C`.

These are the first three rows of the website's step table.

### What the website reports

For the default heating run:

- 36 Euler steps of `h = 5 s`;
- exact final temperature at `t = 180 s`: about `83.91 °C`;
- Euler final temperature: about `84.10 °C`;
- final absolute error: about `0.192 °C` (0.229%);
- maximum absolute error: about `0.768 °C`, reached around `t = 50 s`;
- average absolute error: about `0.501 °C`.

Maximum error and average error are computed only at the Euler nodes, comparing
Euler's value with the exact value at the same time:

    error(n) = |T_Euler(t_n) − T_exact(t_n)|.

### Why the error behaves as it does

Each Euler step cuts off the curved part of the solution. A Taylor expansion
shows that one step misses the true value by a term of order `h²`. Over
`N = duration/h` steps those local errors accumulate to a global error of order
`h`. That is why the method is called **first-order**: halving `h` roughly
halves the error.

The website's step-size study re-runs the simulation for several `h` values and
estimates the observed order from

    p = ln(error_large / error_small) / ln(h_large / h_small).

For the default run the estimate is close to 1 (about 1.05–1.07 depending on
the step sizes tested), which is consistent with first-order convergence.

### Stability

Euler's method can blow up if the step is too large. Rewrite the recursion
around the equilibrium:

    T(n+1) − T∞ = (1 − kh)(T(n) − T∞).

So the error is multiplied by `(1 − kh)` at every step. It shrinks only when

    |1 − kh| < 1,

which is equivalent to

    0 < kh < 2,   that is,   h < 2/k.

For `k = 0.02`, the limit is `h < 100 s`. A step of `h = 120 s` violates it:
Euler oscillates with growing amplitude and produces nonsense. When that
happens the website flags the run as numerically unstable and explains that the
huge error comes from the method, not from the physical model.

### Two details that can confuse people

1. **The last step may be shorter.** If `h` does not divide the duration, the
   final step is shortened so the simulation ends exactly at the requested
   time. That is why some rows show a smaller `h` than the chosen value.
2. **The switch step may be shorter.** In cycle mode, a step that would cross
   the switch time is shortened so the simulation lands exactly on `ts`. The
   next step then begins the cooling phase. This keeps the phase boundary
   exact and makes the table easy to check by hand.

---

## 11. The full default example, end to end

Heating mode, `T0 = 45`, `Ta = 25`, `q = 1.2`, `k = 0.02`, `h = 5`,
`duration = 180`.

1. Equilibrium: `T∞ = 25 + 1.2/0.02 = 85 °C`.
2. Time constant: `τ = 1/0.02 = 50 s`.
3. Exact solution: `T(t) = 85 − 40 e^(−0.02 t)`.
4. Initial slope: `0.8 °C/s`.
5. Exact final temperature: `T(180) ≈ 83.91 °C`.
6. Euler with 36 steps: `T(180) ≈ 84.10 °C`.
7. Maximum error: `0.768 °C` at about `t = 50 s`.
8. Average error: `0.501 °C`.
9. Stability limit: `h < 100 s`, so `h = 5 s` is comfortably stable.

Cycle mode with `ts = 90 s`:

1. Heating phase uses the heating formula until `t = 90`.
2. `T(90) ≈ 78.39 °C`.
3. Cooling phase restarts from that value:
   `T(t) = 25 + 53.39 e^(−0.02(t − 90))`.
4. `T(180) ≈ 33.83 °C`.
5. Euler gives about `33.10 °C`, with maximum error about `0.83 °C` and average
   error about `0.63 °C`.
6. Each phase's equilibrium is different: 85 °C while heating, 25 °C while
   cooling.

---

## 12. The four experiments and what they test

1. **Workload experiment.** Vary `q` and hold `k` fixed. A larger `q` raises
   `T∞ = Ta + q/k`; the curve still has the same time constant `1/k`, so it
   simply aims at a higher plateau. This separates "where the temperature is
   going" from "how fast it gets there".

2. **Cooling-efficiency experiment.** Vary `k` and hold `q` fixed. A larger `k`
   lowers `T∞` and shortens `τ`, so the CPU both runs cooler and reacts faster.
   With idle cooling, larger `k` means the CPU reaches a target temperature
   sooner.

3. **Ambient-temperature experiment.** Vary `Ta`. The whole curve shifts with
   the room, and `T∞` shifts by the same amount. This shows the difference
   between ambient temperature and equilibrium temperature.

4. **Step-size experiment.** Vary `h` and compare maximum error. Smaller `h`
   reduces the error roughly in proportion to `h`, until round-off and very
   small errors make the estimate noisy. One deliberately large step violates
   `h < 2/k` and demonstrates numerical instability.

The experiments are illustrations of the model, not measurements; all parameter
values are labelled as illustrative assumptions on the website.

---

## 13. Common mistakes and questions a tutor may ask

**Q: Why is the solution an exponential?**
Because the equation says the rate of change is proportional to the distance
from equilibrium. That is the defining property of exponential decay. In the
shifted variable `U = T − T∞`, the equation is `dU/dt = −kU`, whose solution is
`U = U0 e^(−kt)`.

**Q: Why does `q/k` appear?**
It is the temperature rise needed for heat loss to balance heat generation. It
shifts the equilibrium from `Ta` to `Ta + q/k`.

**Q: Why can `k` not be negative or zero?**
If `k = 0` there is no cooling at all, so the temperature rises without bound
under any positive `q`. If `k < 0`, the "loss" term would add heat when the CPU
is hotter than ambient, which is unphysical; the solution would grow
exponentially. The model requires `k > 0`.

**Q: Does the CPU ever reach `T∞`?**
No, not in finite time. The exponential only tends to zero as `t → ∞`. In
practice it gets close enough that the difference is negligible.

**Q: Why is temperature continuous at the switch but the slope is not?**
Temperature is a physical state: it cannot jump instantaneously in this model.
The slope is the net heating rate, and `q` changes abruptly from a positive
value to zero, so the derivative jumps. The solution is continuous but not
differentiable at `ts`.

**Q: Why does Euler's method overshoot or undershoot?**
Euler follows the tangent line for the whole step. For a concave-down heating
curve, the tangent lies above the curve, so Euler overshoots. The error grows
while the curve is strongly curved and can shrink as the curve flattens.

**Q: Why does the error eventually stop decreasing when `h` is very small?**
Rounding error in floating-point arithmetic eventually dominates the truncation
error. The website keeps step counts bounded, but the principle is general.

**Q: Why is the observed order not exactly 1?**
The estimate uses finite differences of errors that include rounding and
phase-boundary effects, so it is approximate. Values near 1 support the theory;
they do not need to equal 1 exactly.

**Q: What is the difference between `Ta`, `T∞` and `T0`?**
`Ta` is the room temperature. `T∞` is the steady state the CPU approaches
(`Ta + q/k`). `T0` is where the CPU starts. Only when `q = 0` does `T∞ = Ta`.

**Q: What does "stable" mean for the numerical method?**
It means small errors do not grow from step to step. For this recursion the
error is multiplied by `1 − kh` each step, so stability requires
`|1 − kh| < 1`, i.e. `h < 2/k`.

---

## 14. Mini glossary

- **Differential equation:** an equation relating a quantity to its rate of
  change.
- **First-order:** only the first derivative appears.
- **Linear:** the unknown `T` and its derivative appear to the first power, not
  multiplied together.
- **Separable:** the equation can be rearranged so all `T` terms are on one side
  and all `t` terms on the other.
- **Equilibrium / steady state:** the constant solution where the derivative is
  zero.
- **Time constant `τ`:** the time for the gap to equilibrium to shrink by a
  factor `e`.
- **Explicit solution:** a formula for `T(t)`.
- **Numerical solution:** an approximate sequence of values produced by a
  method such as Euler's.
- **Local truncation error:** the error introduced by one step.
- **Global error:** the accumulated error at a given time.
- **Order of a method:** how fast the global error shrinks as `h` shrinks;
  Euler is first-order, `O(h)`.
- **Stability:** whether errors stay bounded as the computation proceeds.

---

## 15. One-line summary to memorize

> The CPU's temperature obeys `dT/dt = q − k(T − Ta)`; its distance from the
> equilibrium `T∞ = Ta + q/k` decays exponentially as `e^(−kt)`, and Euler's
> method approximates that curve with tangent steps whose total error is
> proportional to `h`.
