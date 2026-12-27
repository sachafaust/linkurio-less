"""Headless tests for the powers of the VR explorer (static/vr/powers/), on an emulated Quest 2. Same needs as
run_vr2_tests.py. Each power has its own file in tests/vr_powers/, with a function check_<something>(b, url) for each group.

    .venv/bin/python tests/run_vr_powers_tests.py            every power
    .venv/bin/python tests/run_vr_powers_tests.py blade      only the files whose name contains "blade"

Captures go to tests/screenshots/power-*.png (gitignored).
"""
import importlib.util
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import run_vr_desk_tests as D  # noqa: E402

T = D.T


def groups():
    for f in sorted((HERE / "vr_powers").glob("*.py")):
        if f.name.startswith("_") or (len(sys.argv) > 1 and not any(o in f.stem for o in sys.argv[1:])):
            continue
        spec = importlib.util.spec_from_file_location("vr_powers_" + f.stem, f)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        yield from (g for n, g in vars(mod).items() if n.startswith("check_") and callable(g))


if __name__ == "__main__":
    every, codes = list(groups()), []
    sys.argv = sys.argv[:1]
    schema = [g for g in every if g.__name__.startswith("check_schema")]
    # The schema has two sources, and Wiz is a made-up sample: no tenant is asked. The others see one source, as before.
    for D.GROUPS, more in (([g for g in every if g not in schema], {}), (schema, {"NEO4J_LABEL": "Cartography"})):
        if D.GROUPS:
            os.environ.update({**more, **T.quest.serve_wiz_sample()} if more else {})
            codes.append(D.main())
    sys.exit(max(codes, default=1))
