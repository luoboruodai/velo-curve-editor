#!/usr/bin/env python3
import json
import math
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'src' / 'python'))
import curve_logic

CLI = ROOT / 'ae' / 'tools' / 'model_cli.js'
NODE = shutil.which('node')
if NODE is None:
    raise SystemExit(
        'test_td_parity.py requires Node.js (`node`) on PATH to run ae/tools/model_cli.js '
        'and ae/VeloAE/js/curve-model.js for AE-vs-TD parity.\n'
        'Install Node.js (https://nodejs.org/ or `brew install node` / `nvm install --lts`), '
        'verify `node --version` works in this shell, then re-run: python3 ae/tools/test_td_parity.py'
    )


def run_node(arguments, payload):
    """Run Node.js with a JSON payload on stdin and return parsed stdout."""
    try:
        raw = subprocess.check_output([NODE, *arguments], input=json.dumps(payload).encode(), stderr=subprocess.PIPE)
    except FileNotFoundError as error:
        raise SystemExit(
            f'Unable to execute Node.js at {NODE!r}: {error}.\n'
            'Install Node.js and ensure `node` is on PATH, then re-run: python3 ae/tools/test_td_parity.py'
        ) from error
    except subprocess.CalledProcessError as error:
        detail = error.stderr.decode('utf-8', errors='replace').strip()
        raise SystemExit(f'Node.js exited with status {error.returncode} during TD parity sampling:\n{detail}') from error
    return json.loads(raw)


states = [curve_logic.preset_state(name) for name in curve_logic.PRESETS]
states.extend([
    curve_logic.normalized_state({'mode': 'elastic', 'direction': direction, 'frequency': 3.25, 'decay': 7.5, 'elastic_gain': 0.72})
    for direction in ('in', 'out', 'inout')
])
states.extend([
    curve_logic.normalized_state({'mode': 'bounce', 'direction': direction, 'restitution': 0.68, 'bounce_period': 0.37})
    for direction in ('in', 'out', 'inout')
])

for index, state in enumerate(states, 1):
    payload = {'state': {key: state.get(key) for key in (
        'model', 'mode', 'direction', 'x1', 'y1', 'x2', 'y2', 'elastic_gain',
        'frequency', 'decay', 'restitution', 'bounce_period', 'precision')}, 'count': 257}
    result = run_node([str(CLI)], payload)
    expected, _ = curve_logic.sample_curve(state, 257)
    actual = result['samples']['values']
    for sample_index, (left, right) in enumerate(zip(expected, actual)):
        if not math.isclose(left, right, rel_tol=0, abs_tol=2e-9):
            raise AssertionError((index, state['mode'], state['direction'], sample_index, left, right))
    print(f"ok {index} - TD parity {state['mode']} {state['direction']}")

# --- Numerical-edge parity grid --------------------------------------------
# Runs the whole grid through a single node process so hundreds of states stay fast.
GRID_KEYS = (
    'model', 'mode', 'direction', 'x1', 'y1', 'x2', 'y2', 'elastic_gain',
    'frequency', 'decay', 'restitution', 'bounce_period', 'precision',
    'stiff', 'settle', 'heavy', 'first_bounce', 'sparse_keys',
)
BATCH_JS = (
    "const fs=require('fs');"
    f"const model=require({json.dumps(str(ROOT / 'ae' / 'VeloAE' / 'js' / 'curve-model.js'))});"
    "const items=JSON.parse(fs.readFileSync(0,'utf8'));"
    "process.stdout.write(JSON.stringify(items.map((item)=>{"
    "const s=model.sample(model.normalize(item.state),item.count||257);"
    "return {values:s.values,speeds:s.speeds};})));"
)
GRID_TOL = 1e-6
SQRT_0999 = math.sqrt(0.999)

bezier_grid = [
    curve_logic.normalized_state({'mode': 'bezier', 'x1': x1, 'y1': y1, 'x2': x2, 'y2': y2})
    for x1 in (0.0, 0.25, 0.5, 0.75, 1.0)
    for x2 in (0.0, 0.25, 0.5, 0.75, 1.0)
    for y1, y2 in ((0.0, 1.0), (0.42, 0.58), (-0.5, 1.5), (2.0, -1.0), (8.0, -8.0))
]
elastic_grid = [
    curve_logic.normalized_state({'mode': 'elastic', 'direction': direction,
                                  'frequency': frequency, 'decay': decay, 'elastic_gain': gain})
    for frequency in (0.5, 1.0, 2.0, 3.25, 5.0, 10.0)
    for decay in (1.0, 2.0, 5.0, 12.0, 20.0)
    for gain in (0.0, 0.5, 1.0)
    for direction in ('in', 'out', 'inout')
]
bounce_grid = [
    curve_logic.normalized_state({'mode': 'bounce', 'direction': direction,
                                  'restitution': restitution, 'bounce_period': period})
    for restitution in (0.0, 1e-12, 0.2, 0.5, 0.85, 0.99, SQRT_0999)
    for period in (0.0001, 0.01, 0.1, 0.37, 0.5, 1.0, 2.0)
    for direction in ('in', 'out', 'inout')
]


def ae_batch(grid):
    payload = [{'state': {key: state.get(key) for key in GRID_KEYS}, 'count': 257} for state in grid]
    return run_node(['-e', BATCH_JS], payload)


def describe(state):
    if state['mode'] == 'bezier':
        return f"{state['x1']},{state['y1']},{state['x2']},{state['y2']}"
    if state['mode'] == 'elastic':
        return f"{state['direction']} f={state['frequency']} d={state['decay']} g={state['elastic_gain']}"
    return f"{state['direction']} c={state['restitution']:.6f} p={state['bounce_period']}"


def check_grid(label, grid, check_speed=False):
    worst_value = (0.0, None)
    worst_speed = (0.0, None)
    for state, reference in zip(grid, ae_batch(grid)):
        td_values, td_speeds = curve_logic.sample_curve(state, 257)
        ae_values, ae_speeds = reference['values'], reference['speeds']
        if len(td_values) != 257 or len(ae_values) != 257:
            raise AssertionError((label, describe(state), 'sample count', len(td_values), len(ae_values)))
        if not all(math.isfinite(v) for v in td_values) or not all(math.isfinite(v) for v in ae_values):
            raise AssertionError((label, describe(state), 'non-finite fade sample'))
        if (td_values[0], td_values[-1]) != (0.0, 1.0) or (ae_values[0], ae_values[-1]) != (0.0, 1.0):
            raise AssertionError((label, describe(state), 'endpoints', td_values[0], td_values[-1], ae_values[0], ae_values[-1]))
        if state['mode'] == 'bounce' and (td_speeds[-1] != 0.0 or ae_speeds[-1] != 0.0):
            raise AssertionError((label, describe(state), 'bounce end speed', td_speeds[-1], ae_speeds[-1]))
        for sample_index, (left, right) in enumerate(zip(td_values, ae_values)):
            diff = abs(left - right)
            if diff > worst_value[0]:
                worst_value = (diff, describe(state), sample_index, left, right)
            if diff > GRID_TOL:
                raise AssertionError((label, describe(state), sample_index, left, right))
        if check_speed:
            for sample_index, (left, right) in enumerate(zip(td_speeds, ae_speeds)):
                if not (math.isfinite(left) and math.isfinite(right)):
                    if left != right:
                        raise AssertionError((label, describe(state), 'speed', sample_index, left, right))
                    continue
                diff = abs(left - right)
                if diff > worst_speed[0]:
                    worst_speed = (diff, describe(state), sample_index, left, right)
                if diff > GRID_TOL:
                    raise AssertionError((label, describe(state), 'speed', sample_index, left, right))
    return worst_value[0], worst_speed[0]


settle_over_one = sum(
    1 for state in bounce_grid
    if state['restitution'] >= 1e-10 and state['bounce_period'] * (1 / (1 - state['restitution']) - 0.5) > 1
)
grid_checks = [
    ('bezier grid (incl. vertical tangents x1==x2==0/1)', bezier_grid, False),
    ('elastic grid (incl. decay=1, frequency=10)', elastic_grid, True),
    (f'bounce grid (incl. restitution=sqrt(0.999), period=1e-4, {settle_over_one} settle>1 states)', bounce_grid, True),
]

test_count = len(states)
for label, grid, check_speed in grid_checks:
    max_value_diff, max_speed_diff = check_grid(label, grid, check_speed)
    test_count += 1
    detail = f"{len(grid)} states, max |dY|={max_value_diff:.2e}"
    if check_speed:
        detail += f", max |dS|={max_speed_diff:.2e}"
    print(f"ok {test_count} - TD parity {label}: {detail}")

# Direct TD-side hardening guarantees mirrored from AE curve-model.js.
sys.path.insert(0, str(ROOT / 'src' / 'python'))
import curve_model

test_count += 1
cutoffs_checked = 0
for ci in range(1, 201):
    restitution = SQRT_0999 * ci / 200.0
    for di in range(40):
        period = 1e-4 * (20000.0 ** (di / 39.0))
        if period * (1 / (1 - restitution) - 0.5) <= 1:
            continue
        cutoff = curve_model.bounce_cutoff(restitution, period)
        if not 0 < cutoff < 1:
            continue
        cutoffs_checked += 1
        state = curve_logic.normalized_state({'mode': 'bounce', 'direction': 'out',
                                              'restitution': restitution, 'bounce_period': period})
        before, _ = curve_model.bounce_pair(cutoff - 1e-12, state)
        at, at_speed = curve_model.bounce_pair(cutoff, state)
        # The settle>1 tail tapers smoothly onto [cutoff, 1] instead of hard-stopping at cutoff,
        # so the value stays continuous through 1.0 while the speed tapers to 0 at t = 1.
        if abs(at - before) > GRID_TOL or abs(at - 1.0) > 1e-9 or not math.isfinite(at_speed):
            raise AssertionError(('bounce cutoff discontinuity', restitution, period, cutoff, before, at, at_speed))
        if curve_model.bounce_pair(1.0, state) != (1.0, 0.0):
            raise AssertionError(('bounce endpoint', restitution, period, curve_model.bounce_pair(1.0, state)))
assert cutoffs_checked > 100, cutoffs_checked
print(f"ok {test_count} - TD bounce settle>1 cutoff continuity and exact (1.0, 0.0) endpoint: {cutoffs_checked} cutoffs")

print(f'1..{test_count}')
