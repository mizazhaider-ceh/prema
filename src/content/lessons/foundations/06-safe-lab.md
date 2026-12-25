---
id: safe-lab
title: Building a safe analysis lab
track: foundations
order: 6
minutes: 35
summary: Set up an isolated analysis VM with snapshots and the right network mode, move samples in safely, and keep your analysis from tipping off an attacker.
prereqs: how-computers-run-programs, building-software
concepts: virtual-machine, snapshot, host-only, opsec, sandbox, vm-detection, hash, fakenet
tools: hashing, procmon, process-explorer, wireshark, fakenet
labs: lab-hashing
---

## In short

- Analyse samples only inside a **virtual machine** (VM), never on your own computer.
- Take a **clean snapshot** before any sample touches the VM. Revert to it after every run.
- Pick the network mode on purpose: **none** or **host-only** for most work, never bridged with real malware.
- Move samples inside **password-protected archives**, then cut every link to the host before you run anything.
- Look samples up by **hash**. Do not upload them unless you have decided it is safe to.

## What it is

:::beginner
A virtual machine is a computer inside your computer. It is a program that pretends to be a full PC, with its own Windows, disk and network card.

Think of a glovebox in a lab. You handle dangerous things through the gloves. If something spills, it stays inside the box. A VM is your glovebox for suspicious files.
:::

:::intermediate
A safe lab has these parts:

| Part | Purpose |
|---|---|
| hypervisor (VMware Workstation, VirtualBox, Hyper-V) | runs the VM |
| analysis VM (usually Windows) | where samples are opened and run |
| analysis tools inside the VM | hex editor, PE viewers, disassembler, debugger, monitors |
| snapshots | saved states you can return to in seconds |
| controlled network | none, host-only, or a private lab network |
| optional second VM with fake services | answers the sample's network requests (DNS, HTTP) |
:::

:::advanced
A VM is "safe enough", not perfectly safe.

- In the end, a VM is just a **process** on the host's physical hardware.
- A **VM escape** is a bug in the hypervisor that lets code inside the guest run on the host. These bugs exist and are serious, but they are **rare** and valuable. Common malware does not carry them.
- The bigger, everyday risks are your own **settings**: an open network, a shared folder, a shared clipboard, a plugged-in USB drive.

Keep the hypervisor updated. Turn off features you do not need while a sample runs.
:::

::diagram[lab-network]

## Why it exists

:::beginner
Some samples are harmful. They may encrypt files, steal data or spread to other computers. If you run one on your own PC, the damage is real.

A VM limits the damage to a machine you can wipe in seconds.
:::

:::intermediate
A VM gives you three things a real PC does not:

- **Isolation**: the sample cannot easily reach your files or network.
- **Reset**: a snapshot brings the VM back to a known clean state.
- **Repeatability**: you can run the same sample again from the same start and compare results.
:::

:::advanced
Repeatability is what makes dynamic analysis trustworthy. If every run starts from the same snapshot, then every difference you see (a new file, a new registry value, a new connection) was caused by the sample. That is the idea behind before-and-after tools such as a registry snapshot diff.
:::

## How it works: snapshots

:::beginner
A **snapshot** saves the whole VM at one moment: disk, settings and, if you want, memory. Later you click "revert" and the VM is back to that exact moment.

Rule: **snapshot early and often.**
:::

:::intermediate
A good snapshot plan:

1. Install Windows in the VM. Install updates.
2. Install your tools. Set up the desktop the way you like.
3. Turn off the network. Take the snapshot **"clean baseline"**.
4. Before each sample, revert to the clean baseline.
5. During a long analysis, take extra snapshots at useful points ("unpacked in memory", "after first run").
6. When done, revert. Never keep working in a VM that ran a sample.

Name snapshots clearly, with a date: `clean-2026-12-24`.
:::

:::advanced
Details worth knowing:

- A snapshot with **memory** lets you return to a running state, for example a debugger paused at a breakpoint. It takes more disk space.
- Snapshots form a tree. Reverting does not delete later snapshots, so prune old ones.
- A snapshot is not a backup of the host. It lives with the VM files on the host disk.
- Some malware checks uptime or file dates. A baseline taken years ago may look odd to the sample. Refresh baselines from time to time.
:::

## How it works: network modes

:::beginner
The network setting decides who the VM can talk to. This is the most important setting in your lab.
:::

:::intermediate
| Mode | VM can reach | Risk with live malware |
|---|---|---|
| None (cable unplugged) | nothing | lowest, but the sample may stop early without a network |
| Host-only | the host and other host-only VMs | low, but the sample can still reach services on your host |
| Internal or lab network | other VMs on that network only | low, good for a fake-services VM |
| NAT | the internet, through the host | high: the sample can reach real servers |
| Bridged | your real local network, as its own device | highest: the sample sits next to your other devices |

"Pulling the cable" (no network) is the simplest safe choice.
:::

:::advanced
Host-only is not the same as "no network":

- The host has an address on the host-only network. A sample can scan it and talk to any service the host listens on (file shares, a local web server, remote desktop).
- Firewall the host's host-only adapter, or stop those services, during analysis.

For network behaviour, use a **lab network**: an internal network with a second VM that runs fake services (for example FakeNet-NG on Windows, or INetSim on Linux). The sample asks DNS for `update.example`, the fake server answers, and the sample sends its request to your fake server. You see what it wanted without letting it reach the internet. Capture the traffic with Wireshark.
:::

## How it works: moving samples in

:::beginner
There is no perfect way to move a file into a VM. Every way opens a small door between the VM and your computer. So:

1. **Pack** the sample in a password-protected archive.
2. **Move** the archive in.
3. **Close** the door (network, shared folder, clipboard) before you open the archive.
:::

:::intermediate
| Method | Notes |
|---|---|
| shared folder | easy, but a running sample can write to it. Remove or disable it before you run anything. |
| drag and drop, copy and paste | needs the guest tools. Fast. Turn it off before you run the sample. |
| `scp` or `sftp` | encrypted, but needs a network path to the host. |
| a small web server on the host | for example `python -m http.server` on the host, then download in the VM. Needs a network. Stop it afterwards. |
| USB passthrough | avoid. The guest gets direct access to the device. |

Why a **password-protected archive**?

- The contents are encrypted. Antivirus on the host cannot see or quarantine the sample while it travels. It also cannot accidentally run.
- Nobody can double-click the sample by mistake.
- Email and web filters will not strip or block it in transit.
- By habit, analysts often use the password `infected` for sample archives so others know what is inside.
:::

:::advanced
Archive details:

- Classic ZIP encryption (ZipCrypto) is weak. Prefer **AES-256** (7-Zip offers it for ZIP and 7z).
- Standard ZIP encrypts file **contents** but not file **names**. The 7z format can encrypt names too.
- After extraction inside the VM, **defang** the name: rename `notes_sync.exe` to `notes_sync.exe_` or `.bin`. Now it cannot run by double-click.
- Record the SHA-256 of the sample before and after transfer. They must match.
:::

:::warn Close every door before running
Before you run a sample: network set to none (or your lab network), shared folders off, drag and drop and shared clipboard off, no USB devices attached. Then take a "pre-run" snapshot.
:::

::diagram[fakenet]

## In memory and in the CPU

:::beginner
The VM's "hardware" is software. The guest Windows believes it has a real CPU, disk and network card. The hypervisor turns each request into work on the real host.
:::

:::intermediate
Modern hypervisors use CPU features (Intel VT-x, AMD-V) so guest code runs directly on the real CPU at near full speed. The hypervisor steps in only for sensitive operations: device access, certain instructions, memory mapping. The guest's memory is ordinary memory owned by the hypervisor process on the host.
:::

:::advanced
This is why VMs can be detected. A VM is close to real hardware, but not identical:

- The `cpuid` instruction with `EAX = 1` sets bit 31 of `ECX` (the "hypervisor present" bit) on most hypervisors.
- `cpuid` with `EAX = 0x40000000` returns a vendor string such as `VMwareVMware` or `VBoxVBoxVBox`.
- Virtual network cards have known MAC address prefixes: `00:0C:29` and `00:50:56` for VMware, `08:00:27` for VirtualBox.
- Guest tools leave processes, services, drivers and registry keys (for example `vmtoolsd.exe`, `VBoxService.exe`, `HKLM\SOFTWARE\VMware, Inc.\VMware Tools`).
- Small disks, little RAM, one CPU core, no recent files and no mouse movement all look like a lab.

Some malware uses these checks and then **behaves differently**: sleeps, exits, or shows harmless behaviour.
:::

## In code and in assembly

:::intermediate
This is what a hypervisor check can look like in a disassembly. You do not write this. You learn to **recognise** it.

```asm
mov     eax, 1
cpuid
test    ecx, 80000000h     ; hypervisor present bit
jnz     short looks_like_vm
```

And a string check you might see in a strings scan or in code:

```text
vmtoolsd.exe
VBoxService.exe
SOFTWARE\VMware, Inc.\VMware Tools
```
:::

:::advanced
Other signs of environment checks in imports or resolved APIs:

- `GetTickCount`, `QueryPerformanceCounter`, `GetSystemTime` around a sleep: timing checks.
- `GlobalMemoryStatusEx`, `GetDiskFreeSpaceExA`, `GetSystemInfo`: hardware size checks.
- `CreateToolhelp32Snapshot` with `Process32First` and `Process32Next`: walking the process list, often for tool or VM process names.
- `GetAdaptersInfo`: reading MAC addresses.

When a sample does nothing in your VM, consider that it may have noticed the VM. Analysts respond by hiding obvious artifacts, giving the VM realistic resources, or, for hard cases, running on a dedicated **bare-metal** sandbox machine.
:::

## How to observe it

:::beginner
Before every run, check your lab:

- Network: off or on your lab network.
- Shared folders, clipboard, drag and drop: off.
- Snapshot: taken.
- File extensions: shown in File Explorer.
:::

:::intermediate
Tools that help you see what a sample does in the VM:

| Tool | Watches |
|---|---|
| Process Monitor (Procmon) | file, registry, process and thread activity |
| Process Explorer | the process tree and loaded DLLs |
| Wireshark | network packets |
| FakeNet-NG | fake network services, and logs of what was asked |
| a hash tool | sample identity before and after |

Start the monitors **before** you run the sample, so you catch the first actions.
:::

:::advanced
OPSEC (operational security) is about not leaking information while you analyse:

- **Hash lookup** on a public service (for example VirusTotal) only reveals that someone asked about that hash. Usually safe.
- **Uploading** a sample shares the file with the service and its subscribers. Attackers can watch for their own sample appearing, which tells them they were caught. A sample from your organisation may also contain names, internal addresses or documents.
- A sample that reaches the internet from your lab shows the attacker **your** IP address. Use a lab network with fake services, or a separate, approved connection.
- Use a dedicated analysis VM with no personal accounts, passwords or browser sessions in it.
- Do not paste sample contents into online tools or chat services. Treat them like an upload.
:::

::widget[hash-lab]

## Interpreting what you see

:::beginner
- The sample did nothing? It may need a network, a certain date, user input, or it may have detected the VM.
- New files appeared on the host? Something in your setup was open. Stop and check.
:::

:::intermediate
Case: `mih-sample-07.exe` runs in a VM with no network. Procmon shows it reading the registry key for VMware Tools, then the process exits after 2 seconds. Reading: the sample looks for VM artifacts and quits. Record it as an anti-analysis indicator. That behaviour is itself useful for detection.
:::

:::advanced
Separate two questions: "is my lab safe?" and "did I see the real behaviour?". A very locked-down lab is safe but may hide behaviour (no network, obvious VM). A realistic lab shows more but carries more risk. Choose per sample, write down the lab conditions in your report, and say which behaviours you might have missed.
:::

## Common mistakes

:::mistake Double-clicking to see what happens
Never double-click a sample on any machine you care about. Even in the VM, start it on purpose, with monitors running and a snapshot taken.
:::

:::mistake Host-only means isolated
Host-only VMs can still reach the host's network services.
:::

:::mistake A VM is perfectly safe
VM escapes are rare, but your own open settings (shares, clipboard, network) are the common failure.
:::

- Working for hours in a VM after running a sample, then reverting and losing notes. Keep notes outside the VM, or export them before reverting.
- Uploading a confidential sample to a public scanner without thinking.
- Leaving a shared folder mounted. Ransomware encrypts mapped shares too.
- Turning off security protection on the **host**. Only the analysis VM may be loosened.

## How it connects

- **Static methodology** and **dynamic methodology** both assume this lab.
- **Sandboxes** and **running samples** in the dynamic track build on snapshots and network modes.
- **Network analysis** uses the lab network and fake services.
- **Anti-analysis** goes deeper into VM and debugger detection and how analysts handle it.
- **Hashing** in the static track explains the hash lookups used for OPSEC.

## You should now be able to

- Describe the parts of a safe analysis lab.
- Plan snapshots: a clean baseline, pre-run snapshots and reverting after each run.
- Choose a network mode and explain the risk of none, host-only, internal, NAT and bridged.
- Move a sample into a VM in a password-protected archive and explain why.
- List the doors to close before running a sample.
- Recognise common VM detection checks in strings and assembly.
- Explain the OPSEC difference between a hash lookup and an upload.
