from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
BINARY = subprocess.check_output(["mise", "which", "transfusion"], cwd=ROOT, text=True).strip()


def invoke(*args, expected=0, cwd=ROOT):
    command = [BINARY, "run", "--", *args]
    result = subprocess.run(command, cwd=cwd, text=True, capture_output=True, timeout=15)
    assert result.returncode == expected, (
        args, result.returncode, result.stdout[:512], result.stderr[:512]
    )
    return result


def lantern(*args, **kwargs):
    return invoke(*args, **kwargs).stdout.rstrip("\n")
