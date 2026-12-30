"""Starts the speech service, and has it share the graphics card with a model that takes nearly all of it.

Left to itself, the service begins to load its own model whenever a recording arrives. Beside the assistant's
model that does not fit: it fails, and keeps what it took of the card until the next recording that works. With
that much gone, the assistant's model may find no room either, and notes wait.

So it waits until there is room, which is a minute after the other one was last asked something. And when there
turns out to be none after all, it ends, and Docker starts it anew with nothing kept. Whatever got no answer is
sent again by the app a minute later.
"""
import os
import subprocess
import time

import uvicorn
from speaches.model_manager import SelfDisposingModel

NEEDS = int(os.environ.get("SPEECH_NEEDS_MIB", "4500"))
# In seconds. The app waits five minutes for an answer.
WAITS = 240

load = SelfDisposingModel._load


def room() -> int:
    """MiB of the card that nobody uses. Enough, where that cannot be found out."""
    ask = ["nvidia-smi", "--query-gpu=memory.free", "--format=csv,noheader,nounits"]
    try:
        answer = subprocess.run(ask, capture_output=True, text=True, timeout=10, check=True)
        return max(int(line) for line in answer.stdout.split())
    except (OSError, ValueError, subprocess.SubprocessError):
        return NEEDS


def wait_for_room() -> None:
    """There has to be room twice in a row. Right after a recording the other one comes back, to read what was said."""
    until = time.monotonic() + WAITS
    looks = 0
    while looks < 2:
        free = room()
        looks = looks + 1 if free >= NEEDS else 0
        if looks == 0 and time.monotonic() > until:
            raise RuntimeError(f"no room on the graphics card: {free} MiB are free, {NEEDS} needed")
        if looks < 2:
            time.sleep(1.5)


def load_with_room(self: SelfDisposingModel) -> None:
    wait_for_room()
    try:
        load(self)
    except RuntimeError as problem:
        if "out of memory" not in str(problem):
            raise
        print("The graphics card was full after all. Starting anew, to keep nothing of it.", flush=True)
        os._exit(1)


SelfDisposingModel._load = load_with_room
# The host and the port are in the image, as UVICORN_HOST and UVICORN_PORT.
uvicorn.main(["--factory", "speaches.main:create_app"])
