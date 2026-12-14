.intel_syntax noprefix
.section .text
.global start, imports, imports_end, iat, iat_end
start:
    sub rsp, 56
    xor ecx, ecx
    lea rdx, [rip + path]
    mov r8d, 32768
    call qword ptr [rip + getmodule]
    test eax,eax
    jz fail
    cmp eax,32768
    jae fail
    lea rdi,[rip+path]
find:
    test eax,eax
    jz fail
    dec eax
    cmp word ptr [rdi+rax*2],92
    jne find
    inc eax
    cmp eax,32738
    jae fail
    lea rdi,[rdi+rax*2]
    lea rsi,[rip+filename]
    mov ecx,(filename_end-filename)/2
    rep movsw
    xor ecx,ecx
    lea rdx,[rip+openverb]
    lea r8,[rip+path]
    xor r9d,r9d
    mov qword ptr [rsp+32],0
    mov qword ptr [rsp+40],1
    call qword ptr [rip+shellexec]
    cmp rax,32
    jbe fail
    xor ecx,ecx
    call qword ptr [rip+exitprocess]
fail:
    xor ecx,ecx
    lea rdx,[rip+errtext]
    lea r8,[rip+title]
    mov r9d,16
    call qword ptr [rip+messagebox]
    mov ecx,1
    call qword ptr [rip+exitprocess]
.balign 8
.section .data
.balign 8
imports:
    .long 0,0,0,kernel, getmodule
    .long 0,0,0,shell,shellexec
    .long 0,0,0,user,messagebox
    .long 0,0,0,0,0
imports_end:
.balign 8
iat:
getmodule: .quad getname
exitprocess: .quad exitname
.quad 0
shellexec: .quad shellname
.quad 0
messagebox: .quad msgname
.quad 0
iat_end:
kernel: .asciz "KERNEL32.dll"
shell: .asciz "SHELL32.dll"
user: .asciz "USER32.dll"
.balign 2
getname: .short 0
.asciz "GetModuleFileNameW"
.balign 2
exitname: .short 0
.asciz "ExitProcess"
.balign 2
shellname: .short 0
.asciz "ShellExecuteW"
.balign 2
msgname: .short 0
.asciz "MessageBoxW"
.balign 2
filename: .string16 "LocalConvert-Offline.html"
filename_end:
openverb: .string16 "open"
title: .string16 "LocalConvert"
errtext: .string16 "Extract the full ZIP and keep LocalConvert-Offline.html beside the EXE, then try again."
.balign 2
path: .space 65536
