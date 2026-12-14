"""Wrap the assembled local launcher in a Windows x64 PE/COFF image."""

import argparse
from pathlib import Path
import struct
import subprocess
from xml.sax.saxutils import escape

pack = struct.pack
align = lambda n, a: (n + a - 1) & -a
LANGUAGE = 0x0409
UNICODE_CP = 1200


def pad(raw, boundary):
    return raw + bytes(align(len(raw), boundary) - len(raw))


def version_block(key, value=b'', children=(), text=False):
    """Encode a Win32 VERSIONINFO block; lengths are bytes or UTF-16 words."""
    result = bytearray(pad(pack("<HHH", 0, len(value) // (2 if text else 1), int(text)) +
                           (key + "\0").encode("utf-16le"), 4))
    result += value
    for child in children:
        result = bytearray(pad(result, 4))
        result += child
    struct.pack_into("<H", result, 0, len(result))
    return bytes(result)


def version_resource(components):
    version = '.'.join(map(str, components[:3]))
    major, minor, patch, build = components
    upper, lower = major << 16 | minor, patch << 16 | build
    fixed = pack("<13I", 0xfeef04bd, 0x10000, upper, lower, upper, lower,
                 0x3f, 0, 0x00040004, 1, 0, 0, 0)
    strings = {
        "FileDescription": "LocalConvert Offline Toolbox launcher",
        "FileVersion": version,
        "InternalName": "LocalConvert",
        "OriginalFilename": "LocalConvert.exe",
        "ProductName": "LocalConvert Toolbox",
        "ProductVersion": version,
    }
    table = version_block(f"{LANGUAGE:04x}{UNICODE_CP:04x}", children=[
        version_block(key, (value + "\0").encode("utf-16le"), text=True)
        for key, value in strings.items()
    ], text=True)
    return version_block("VS_VERSION_INFO", fixed, children=[
        version_block("StringFileInfo", children=[table], text=True),
        version_block("VarFileInfo", children=[
            version_block("Translation", pack("<HH", LANGUAGE, UNICODE_CP)),
        ], text=True),
    ])


def manifest_resource(components):
    version = escape('.'.join(map(str, components)))
    return f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly manifestVersion="1.0" xmlns="urn:schemas-microsoft-com:asm.v1">
  <assemblyIdentity version="{version}" processorArchitecture="amd64"
                    name="LocalConvert.WindowsLauncher" type="win32"/>
  <description>LocalConvert Offline Toolbox launcher</description>
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3">
    <security><requestedPrivileges>
      <requestedExecutionLevel level="asInvoker" uiAccess="false"/>
    </requestedPrivileges></security>
  </trustInfo>
</assembly>
""".encode('utf-8')


def resource_section(rva, resources):
    """Three-level numeric-only PE directory: type -> id 1 -> language."""
    items = sorted(resources.items())
    result = bytearray(16 + 8 * len(items))

    def reserve(size):
        offset = len(result)
        result.extend(bytes(size))
        return offset

    directory_flag = 0x80000000
    struct.pack_into("<H", result, 14, len(items))
    for i, (type_id, (code_page, payload)) in enumerate(items):
        id_dir = reserve(24)
        lang_dir = reserve(24)
        data_entry = reserve(16)
        result.extend(bytes(align(len(result), 4) - len(result)))
        payload_offset = len(result)
        result += pad(payload, 4)
        struct.pack_into("<II", result, 16 + 8 * i, type_id, id_dir | directory_flag)
        struct.pack_into("<HII", result, id_dir + 14, 1, 1, lang_dir | directory_flag)
        struct.pack_into("<HII", result, lang_dir + 14, 1, LANGUAGE, data_entry)
        struct.pack_into("<IIII", result, data_entry, rva + payload_offset, len(payload), code_page, 0)
    return bytes(result)


def make_pe(components):
    symbols = {}
    for line in subprocess.check_output(["nm", "launcher.elf"], text=True).splitlines():
        parts = line.split()
        if len(parts) == 3:
            symbols[parts[2]] = int(parts[0], 16)
    code = Path("launcher-code.bin").read_bytes()
    data = Path("launcher-data.bin").read_bytes()
    text_rva, data_rva = 0x1000, 0x2000
    if len(code) > data_rva - text_rva:
        raise ValueError("Launcher code exceeds its reserved virtual range")
    rsrc_rva = align(data_rva + len(data), 0x1000)
    rsrc = resource_section(rsrc_rva, {
        16: (UNICODE_CP, version_resource(components)),  # RT_VERSION
        24: (65001, manifest_resource(components)),     # RT_MANIFEST
    })
    pe = bytearray(0x200)
    pe[:2] = b"MZ"
    struct.pack_into("<I", pe, 0x3c, 0x80)
    pe[0x80:0x84] = b"PE\0\0"
    code_raw, data_raw, rsrc_raw = (align(len(s), 0x200) for s in (code, data, rsrc))
    size = align(rsrc_rva + len(rsrc), 0x1000)
    struct.pack_into("<HHIIIHH", pe, 0x84, 0x8664, 3, 0, 0, 0, 240, 0x22)
    offset = 0x98

    def put(at, fmt, *args):
        struct.pack_into("<" + fmt, pe, offset + at, *args)

    put(0, "HBBIIIIIQII", 0x20b, 0, 0, code_raw, data_raw + rsrc_raw, 0,
        symbols["start"], text_rva, 0x140000000, 0x1000, 0x200)
    put(40, "HHHHHHIIIIHH", 6, 0, components[0], components[1], 6, 0,
        0, size, 0x200, 0, 2, 0x100)
    put(72, "QQQQII", 0x100000, 0x1000, 0x100000, 0x1000, 0, 16)
    for index, name in [(1, "imports"), (12, "iat")]:
        put(112 + index * 8, "II", symbols[name], symbols[name + "_end"] - symbols[name])
    put(112 + 2 * 8, "II", rsrc_rva, len(rsrc))
    put(240, "8sIIIIIIHHI", b".text", len(code), text_rva, code_raw, 0x200, 0, 0, 0, 0, 0x60000020)
    put(280, "8sIIIIIIHHI", b".data", len(data), data_rva, data_raw, 0x200 + code_raw, 0, 0, 0, 0, 0xc0000040)
    put(320, "8sIIIIIIHHI", b".rsrc", len(rsrc), rsrc_rva, rsrc_raw,
        0x200 + code_raw + data_raw, 0, 0, 0, 0, 0x40000040)
    Path("LocalConvert.exe").write_bytes(pe + pad(code, 0x200) + pad(data, 0x200) + pad(rsrc, 0x200))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("version", help="dotted major.minor.patch version")
    parts = parser.parse_args().version.split(".")
    if len(parts) != 3 or any(not item.isascii() or not item.isdigit() or int(item) > 65535 for item in parts):
        parser.error("version must have three unsigned 16-bit numeric components")
    make_pe(tuple(map(int, parts)) + (0,))
