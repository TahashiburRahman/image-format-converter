"""Verify the portable Windows v2.2 release ZIP without executing its EXE."""

import argparse
import hashlib
import re
from pathlib import Path
import struct
from xml.etree import ElementTree
from zipfile import ZipFile

VERSION = (2, 2, 0, 0)
VERSION_TEXT = '.'.join(map(str, VERSION[:3]))
HTML_NAME = "LocalConvert-Offline.html"


def u16(raw, offset):
    return struct.unpack_from("<H", raw, offset)[0]


def u32(raw, offset):
    return struct.unpack_from("<I", raw, offset)[0]


def resources(exe):
    if exe[:2] != b"MZ":
        raise ValueError("Missing DOS/PE signature")
    pe = u32(exe, 0x3c)
    assert exe[pe:pe + 4] == b"PE\0\0"
    opt = pe + 24
    assert u16(exe, pe + 4) == 0x8664 and u16(exe, opt) == 0x20b
    assert u16(exe, opt + 68) == 2 and u16(exe, opt + 70) & 0x100  # GUI, NX
    assert struct.unpack_from("<II", exe, opt + 112 + 4 * 8) == (0, 0)  # unsigned
    rsrc, size = struct.unpack_from("<II", exe, opt + 112 + 2 * 8)
    headers = opt + u16(exe, pe + 20)
    for i in range(u16(exe, pe + 6)):
        section = headers + i * 40
        if exe[section:section + 8].rstrip(b"\0") == b".rsrc":
            virtual_size, virtual_address, raw_size, raw_offset = struct.unpack_from("<IIII", exe, section + 8)
            assert virtual_address == rsrc and virtual_size == size and raw_size >= size
            resource = exe[raw_offset:raw_offset + size]
            break
    else:
        raise ValueError("Missing .rsrc section")

    def entry(directory, target):
        named, ids = struct.unpack_from("<HH", resource, directory + 12)
        assert named == 0
        for i in range(ids):
            key, value = struct.unpack_from("<II", resource, directory + 16 + 8 * i)
            if key == target:
                return value
        raise ValueError(f"Could not find resource key {target}")

    def payload(type_id):
        type_dir = entry(0, type_id)
        assert type_dir & 0x80000000
        lang_dir = entry(type_dir & 0x7fffffff, 1)
        assert lang_dir & 0x80000000
        data_entry = entry(lang_dir & 0x7fffffff, 0x0409)
        address, length = struct.unpack_from("<II", resource, data_entry)
        start = address - rsrc
        assert 0 <= start < start + length <= len(resource)
        return resource[start:start + length]

    v = payload(16)
    assert "VS_VERSION_INFO\0".encode("utf-16le") in v
    signature = b"\xbd\x04\xef\xfe"
    fixed = v.index(signature)
    major_minor, patch_build, product_upper, product_lower = struct.unpack_from("<IIII", v, fixed + 8)
    components = (major_minor >> 16, major_minor & 0xffff, patch_build >> 16, patch_build & 0xffff)
    assert components == VERSION and (major_minor, patch_build) == (product_upper, product_lower)
    assert (VERSION_TEXT + "\0").encode("utf-16le") in v
    m = ElementTree.fromstring(payload(24))
    identity = m.find("{urn:schemas-microsoft-com:asm.v1}assemblyIdentity")
    assert identity is not None and identity.get("version") == '.'.join(map(str, VERSION))
    assert identity.get("processorArchitecture") == "amd64"
    requested = m.find(".//{urn:schemas-microsoft-com:asm.v3}requestedExecutionLevel")
    assert requested is not None and requested.get("level") == "asInvoker" and requested.get("uiAccess") == "false"


def verify(win, standalone):
    with ZipFile(win) as wrapped, ZipFile(standalone) as source:
        assert wrapped.testzip() is None and source.testzip() is None
        expected_notices = {
            name for name in source.namelist()
            if re.fullmatch(r"third-party/[^/]+", name) and name.split("/")[1] not in (".", "..")
        }
        names = wrapped.namelist()
        assert len(names) == len(set(names))
        assert set(names) == {"LocalConvert.exe", HTML_NAME, "README.txt"} | expected_notices
        for name in {HTML_NAME} | expected_notices:
            assert wrapped.read(name) == source.read(name), name
        html = wrapped.read(HTML_NAME)
        assert b"Content-Security-Policy" in html and f"LocalConvert Toolbox v{VERSION_TEXT.removesuffix('.0')}:".encode() in html
        exe = wrapped.read("LocalConvert.exe")
        assert HTML_NAME.encode("utf-16le") in exe and b"ShellExecuteW" in exe
        resources(exe)
        assert f"(version {VERSION_TEXT})".encode() in wrapped.read("README.txt")
        print(f"PASS x64 GUI PE, NX, unsigned, resources {VERSION_TEXT}, asInvoker, archive CRC, "
              f"exact HTML and {len(expected_notices)} notices")
        print("HTML SHA-256:", hashlib.sha256(html).hexdigest())
        print("ZIP SHA-256:", hashlib.sha256(Path(win).read_bytes()).hexdigest())
        print("ZIP bytes:", Path(win).stat().st_size)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("windows_zip", type=Path)
    p.add_argument("offline_zip", type=Path)
    args = p.parse_args()
    verify(args.windows_zip, args.offline_zip)
