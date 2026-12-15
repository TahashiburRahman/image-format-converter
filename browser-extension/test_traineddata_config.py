"""Verify that extension packaging removes only unsupported Bengali settings."""
import gzip
import importlib.util
import struct
import sys
from pathlib import Path

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("extension_builder", Path(__file__).with_name("build-extension.py"))
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


def components(content):
    data = gzip.decompress(content)
    count, = struct.unpack_from("<i", data)
    offsets = struct.unpack_from(f"<{count}q", data, 4)
    ends = iter([*filter(lambda offset: offset >= 0, offsets), len(data)])
    next(ends)
    return {index: data[offset:next(ends)] for index, offset in enumerate(offsets) if offset >= 0}


def main():
    default = build.MODULES / "@tesseract.js-data/ben/4.0.0_best_int/ben.traineddata.gz"
    original = (Path(sys.argv[1]) if len(sys.argv) > 1 else default).read_bytes()
    updated = build.clean_bengali_config(original)
    assert updated == build.clean_bengali_config(original), "Gzip payload is nondeterministic"
    base, patched = components(original), components(updated)
    config = base.pop(0).splitlines(keepends=True)
    new_config = patched.pop(0).splitlines(keepends=True)
    assert base == patched, "A model component beyond config was changed"
    assert new_config == [line for line in config
                          if not line.split() or line.split()[0] not in build.LEGACY_BENGALI_CONFIG]
    assert len(config) - len(new_config) == 2
    print("PASS: reproducible Bengali config patch; two legacy entries removed and every other component matches byte for byte.")


if __name__ == "__main__":
    main()
