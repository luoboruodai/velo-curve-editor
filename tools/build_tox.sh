#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

TD_APP_BIN="${TD_APP_BIN:-/Applications/TouchDesigner.app/Contents/MacOS}"

python3 - <<'PY'
from pathlib import Path

root = Path.cwd()
source = root / 'src' / 'curve_editor.tox.dir' / 'CurveEditor'
mappings = {
    'curve_logic.py': ('curve_logic.text', 'curve_logic.text'),
    'ui_style.py': ('ui_style.text', 'curve_logic.text'),
    'curve_model.py': ('curve_model.text', 'curve_logic.text'),
    'bezier_handles.py': ('bezier_handles.text', 'curve_logic.text'),
    'keyframe_export.py': ('keyframe_export.text', 'curve_logic.text'),
    'graph_engine.py': ('graph_engine.text', 'curve_logic.text'),
    'plugin_dialogs.py': ('plugin_dialogs.text', 'curve_logic.text'),
    'preset_layout.py': ('preset_layout.text', 'curve_logic.text'),
    'easecopy.py': ('easecopy.text', 'curve_logic.text'),
    'speed_shape_callbacks.py': ('speed_shape_callbacks.text', 'curve_shape_callbacks.text'),
    'user_presets.json': ('user_presets.text', 'README_CN.text'),
    'state_store.json': ('state_store.text', 'README_CN.text'),
    'drag_events.py': ('drag_events.text', 'drag_events.text'),
    'esc_events_callbacks.py': ('esc_events_callbacks.text', 'drag_events.text'),
    'README_CN.py': ('README_CN.text', 'README_CN.text'),
}
for input_name, (output_name, template_name) in mappings.items():
    payload = (root / 'src' / 'python' / input_name).read_bytes()
    if len(payload) > 65535:
        raise ValueError(f'{input_name} exceeds the TD .text payload limit')
    output = source / output_name
    template = output if output.exists() else source / template_name
    header = template.read_bytes()[:27]
    if len(header) != 27:
        raise ValueError(f'invalid TD text header: {template}')
    header = header[:0x19] + len(payload).to_bytes(2, 'big') + header[0x1b:]
    output.write_bytes(header + payload)
    check = output.read_bytes()
    assert int.from_bytes(check[0x19:0x1b], 'big') == len(payload)
    assert check[27:] == payload
    print(f'synced {input_name} -> {output_name} ({len(payload)} bytes)')
PY

if [ "${1:-}" = "--sync-only" ]; then
    exit 0
fi

for tool in toecollapse toeexpand; do
    if [ ! -x "$TD_APP_BIN/$tool" ]; then
        echo "$tool not found at $TD_APP_BIN/$tool (set TD_APP_BIN to override)" >&2
        exit 1
    fi
done

TOX_PATH="src/curve_editor.tox"
BACKUP_PATH="private/verification/previous_build.tox"

mkdir -p dist private/verification
restore_backup=0
restore_on_failure() {
    status=$?
    if [ "$status" -ne 0 ] && [ "$restore_backup" -eq 1 ]; then
        cp -f "$BACKUP_PATH" "$TOX_PATH"
        echo "restored $TOX_PATH from $BACKUP_PATH after failure (exit $status)" >&2
    fi
}
trap restore_on_failure EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [ -f "$TOX_PATH" ]; then
    cp -f "$TOX_PATH" "$BACKUP_PATH"
    rm -f "$TOX_PATH"
    restore_backup=1
fi

set +e
(
    cd src
    "$TD_APP_BIN/toecollapse" curve_editor.tox
)
status=$?
set -e
if [ "$status" -ne 0 ] || [ ! -f "$TOX_PATH" ]; then
    echo "toecollapse did not create $TOX_PATH (exit $status)" >&2
    exit 1
fi
restore_backup=0
trap - EXIT INT TERM

cp "$TOX_PATH" dist/Velo.tox
"$TD_APP_BIN/toeexpand" -b dist/Velo.tox
cp dist/Velo.tox dist/Velo_Demo.tox

velo_hash="$(shasum -a 256 dist/Velo.tox | awk '{print $1}')"
demo_hash="$(shasum -a 256 dist/Velo_Demo.tox | awk '{print $1}')"
if [ "$velo_hash" != "$demo_hash" ]; then
    echo "dist/Velo.tox and dist/Velo_Demo.tox differ: $velo_hash != $demo_hash" >&2
    exit 1
fi
shasum -a 256 dist/Velo.tox dist/Velo_Demo.tox
