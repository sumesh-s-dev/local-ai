#!/usr/bin/env python3
"""Long-lived STT worker — loads Whisper once, accepts wav paths on stdin (one per line)."""
import sys

from stt_core import get_model, transcribe_file


def main():
    get_model()
    sys.stderr.write("READY\n")
    sys.stderr.flush()
    for line in sys.stdin:
        path = line.strip()
        if not path:
            continue
        try:
            text = transcribe_file(path)
            sys.stdout.write(text.replace("\n", " ") + "\n")
            sys.stdout.flush()
        except Exception as exc:
            sys.stdout.write("\n")
            sys.stdout.flush()
            sys.stderr.write(f"ERR {exc}\n")
            sys.stderr.flush()


if __name__ == "__main__":
    main()