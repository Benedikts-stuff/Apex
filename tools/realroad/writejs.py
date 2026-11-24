"""Writing the baked data as a script the game loads with a plain <script> tag (no fetch, works from file:// too)."""
import base64
import json

import numpy as np


def b64(array):
    """Raw little-endian bytes of a numpy array as base64. The game wraps them in a Uint16Array/Uint8Array (all
    browsers it runs on are little-endian)."""
    a = np.ascontiguousarray(array)
    if a.dtype.byteorder == ">":
        a = a.astype(a.dtype.newbyteorder("<"))
    return base64.b64encode(a.tobytes()).decode("ascii")


def write(path, varpath, obj, header=""):
    """Write `varpath = obj;` with every parent object of the path created on the way (AX.TRACK_WORLD.kesselberg)."""
    parts = varpath.split(".")
    lines = ["/* %s */" % header] if header else []
    for i in range(2, len(parts)):
        p = ".".join(parts[:i])
        lines.append("%s = %s || {};" % (p, p))
    lines.append("%s = %s;" % (varpath, json.dumps(obj, separators=(",", ":"))))
    with open(path, "w") as f:
        f.write("\n".join(lines) + "\n")
