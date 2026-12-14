"""Wrap the linked launcher blob in a Windows x64 PE/COFF image."""
from pathlib import Path
import struct
import subprocess

pack = struct.pack
align = lambda n, a: (n+a-1) & -a
symbols = {}
for line in subprocess.check_output(["nm", "launcher.elf"], text=True).splitlines():
    parts = line.split()
    if len(parts) == 3:
        symbols[parts[2]] = int(parts[0], 16)
code = Path("launcher-code.bin").read_bytes()
data = Path("launcher-data.bin").read_bytes()
pe = bytearray(0x200)
pe[:2] = b"MZ"
struct.pack_into("<I", pe, 0x3c, 0x80)
pe[0x80:0x84] = b"PE\0\0"
raw = align(len(data), 0x200)
code_raw = align(len(code), 0x200)
size = align(0x2000 + len(data), 0x1000)
struct.pack_into("<HHIIIHH", pe, 0x84, 0x8664, 2, 0, 0, 0, 240, 0x22)
offset=0x98
def put(at, fmt, *args):
    struct.pack_into("<"+fmt, pe, offset+at, *args)
put(0, "HBBIIIIIQII", 0x20b, 0, 0, code_raw, raw, 0, symbols["start"], 0x1000, 0x140000000, 0x1000, 0x200)
put(40, "HHHHHHIIIIHH", 6, 0, 0, 0, 6, 0, 0, size, 0x200, 0, 2, 0x100)
put(72, "QQQQII", 0x100000, 0x1000, 0x100000, 0x1000, 0, 16)
for index, name in [(1,"imports"),(12,"iat")]:
    put(112+index*8, "II", symbols[name], symbols[name+"_end"]-symbols[name])
put(240, "8sIIIIIIHHI", b".text", len(code), 0x1000, code_raw, 0x200, 0,0,0,0,0x60000020)
put(280, "8sIIIIIIHHI", b".data", len(data), 0x2000, raw, 0x200+code_raw, 0,0,0,0,0xc0000040)
Path("LocalConvert.exe").write_bytes(pe+code+bytes(code_raw-len(code))+data+bytes(raw-len(data)))
