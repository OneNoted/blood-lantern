import json
import os
from pathlib import Path
import pty
from select import select
import subprocess
from tempfile import TemporaryDirectory

from support import BINARY, ROOT, lantern


def receive(stream, marker=b"\n"):
    reply = b""
    for _ in range(32):
        assert select([stream], [], [], 4)[0], reply
        part = os.read(stream, 8192)
        assert part, reply
        reply += part
        if marker in reply:
            return reply
    raise AssertionError(reply)


def live_pipe(folder, archived):
    path = folder / "test.txt"
    path.write_text("blue bell\nbright light\nBlue sign\n")
    flags = [str(path)]
    if archived:
        saved = folder / "test.lnt"
        lantern("build", saved, path)
        path.unlink()
        flags = ["--index", str(saved)]
    command = [BINARY, "run", "--", "session", "--json", "--explain", *flags]
    child = subprocess.Popen(
        command, cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        stderr=subprocess.PIPE, bufsize=0,
    )
    try:
        child.stdin.write(b"blue\r")
        result = json.loads(receive(child.stdout.fileno()))
        assert result["total"] == 2 and result["hits"][0]["proof"][0]["value"] == "blue"
        Path(flags[-1]).unlink()
        child.stdin.write(b"\nbright AND ")
        child.stdin.write(b"light\n")
        assert json.loads(receive(child.stdout.fileno()))["total"] == 1
        output, error = child.communicate(b"\xff\nred NOT\n" + b"x" * 1400 + b"\nblue", timeout=5)
        answers = [json.loads(row) for row in output.splitlines()]
        assert len(answers) == 4 and answers[-1] == result
        assert all("error" in row for row in answers[:3]) and not error
        assert child.returncode == 2
    finally:
        if child.poll() is None:
            child.kill()
        child.wait(timeout=5)


def terminal():
    master, slave = pty.openpty()
    child = subprocess.Popen(
        [BINARY, "run", "--", "session", "examples/platform.txt"],
        cwd=ROOT, stdin=slave, stdout=slave, stderr=slave,
    )
    try:
        assert b"lantern> " in receive(master, b"lantern> ")
        os.write(master, b"key\n")
        assert b"matches=2" in receive(master, b"lantern> ")
        os.write(master, b":quit\n")
        assert child.wait(timeout=4) == 0
    finally:
        if child.poll() is None:
            child.kill()
        child.wait(timeout=4)
        os.close(slave)
        os.close(master)


def limits():
    args = [BINARY, "run", "--", "session", "--json", "examples/platform.txt"]
    for count, code in [(256, 0), (257, 2)]:
        result = subprocess.run(args, cwd=ROOT, input=b"missing\n" * count, capture_output=True, timeout=5)
        assert result.returncode == code
        assert len(result.stdout.splitlines()) == 256
        assert (b"256 requests" in result.stderr) == (code == 2)


if __name__ == "__main__":
    with TemporaryDirectory(dir=ROOT) as folder:
        live_pipe(Path(folder), False)
        live_pipe(Path(folder), True)
        terminal()
        limits()
    print("Live terminal and JSON Lines sessions preserve a loaded snapshot and recover from bad requests.")
