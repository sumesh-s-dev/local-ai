#!/usr/bin/env python3
import sys

from stt_core import transcribe_file

if len(sys.argv) < 2:
    sys.exit(1)

print(transcribe_file(sys.argv[1]))