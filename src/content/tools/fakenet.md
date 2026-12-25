---
id: fakenet
name: FakeNet-NG
category: network
platform: Windows, Linux
license: Open source (Apache 2.0)
website: https://github.com/mandiant/flare-fakenet-ng
summary: Simulates the internet inside an isolated VM, answering a sample's DNS, HTTP and other requests and logging everything it tries to send.
lessons: network-analysis, safe-lab, sandboxes, running-samples, dynamic-methodology
labs: lab-network
---

## Purpose

Many samples do nothing until they can reach the network. In a safe lab there is no internet. FakeNet-NG fills that gap.

- It catches the sample's network traffic on the same machine.
- It answers with fake but believable replies: DNS answers, HTTP pages, and more.
- It logs every request and saves a packet capture and a report.

FakeNet-NG is published by the Mandiant FLARE team. Alternatives you may meet: ApateDNS (a Windows fake DNS tool) and INetSim (a Linux VM that fakes many services for a whole lab network).

:::beginner
Imagine a prisoner allowed one phone call. You connect the phone to an actor, not to the outside world. The prisoner talks freely, and you write down every word.
:::

## Main capabilities

- Diverts traffic sent to any address back to local listeners.
- Built-in listeners: DNS, HTTP, HTTPS (TLS), SMTP, raw TCP and UDP, and more.
- Answers DNS queries for any name with a lab address.
- Serves default HTTP content, which you can change.
- Writes a `.pcap` of all traffic and an HTML report.
- Configurable through `.ini` files. Plug-in support for custom responses.
- Windows: Single Host mode (fakes the network for the same machine). Linux: Multi Host mode (fakes the network for other machines), Single Host experimental.

## Install and set up

- Download from the official GitHub releases page of `mandiant/flare-fakenet-ng`. The standalone `fakenet.exe` is the preferred method on Windows.
- Alternative installs (pip from the repository, or from source) need Python 3.10.11 with a recent pip, per the project's README.
- Run it **as administrator**. It needs to divert network traffic.
- Configuration: `configs\default.ini`. Use `-c` to choose another file.
- Keep the VM network host-only. FakeNet-NG simulates; it is not a firewall.

:::warn Isolation first
FakeNet-NG makes the sample believe it is online. It does not stop a sample that finds a real route out. Keep the VM adapter host-only or disconnected, and revert after each run.
:::

## The interface

::diagram[fakenet]

FakeNet-NG is a console program:

```cmd
fakenet.exe
fakenet.exe -c configs\default.ini -l fakenet_run1.log
```

| Option | Meaning |
|---|---|
| `-c FILE` | Use this config file |
| `-v` | Verbose output |
| `-l LOG_FILE` | Also write the log to a file |
| `-n` | No console output |
| `-p` | Do not pause before the console closes |
| `-f STOP_FLAG` | Stop when this flag file is created |

To stop: press `Ctrl+C`, wait until the pcap and report are written, then press `Enter`.

Output files:

- `packets_<date>_<time>.pcap`: the capture (prefix set by `DumpPacketsFilePrefix`).
- `report_<date>_<time>.html`: a readable report, written on exit.

## Guided walkthrough

1. Revert the VM to a clean snapshot with host-only networking.
2. Open an administrator command prompt in the FakeNet-NG folder.
3. Run `fakenet.exe -l fakenet_run1.log`. Wait until the listeners report they started.
4. Start Procmon and Process Explorer if you want host evidence too.
5. Start the sample from a second command prompt: `notes_sync.exe`.
6. Watch the FakeNet-NG console. Each line shows a listener, a process and a request.
7. After a minute, press `Ctrl+C` in the FakeNet-NG window. Wait for the files, then press `Enter`.
8. Open the HTML report. Open the pcap in Wireshark.
9. Write down domains, URLs, ports and the process that made each request.

## Example input and output

Illustrative output (simulated, shortened) of the console while `notes_sync.exe` runs:

```text
[        Diverter] notes_sync.exe (5120) requested UDP 192.0.2.53:53
[      DNS Server] Received A request for domain 'update.example.com'.
[      DNS Server] Responding with '192.0.2.123'
[        Diverter] notes_sync.exe (5120) requested TCP 192.0.2.123:80
[  HTTPListener80]   GET /check?id=MIH-7F3A HTTP/1.1
[  HTTPListener80]   Host: update.example.com
[  HTTPListener80]   User-Agent: NotesSync/1.0
```

## Interpreting the results

::widget[network-explorer]

:::beginner
- The sample asked "where is `update.example.com`?". FakeNet-NG answered with a lab address.
- Then it connected on port 80 and asked for `/check?id=...`.
- You now know the domain, the path and the User-Agent without any real internet.
:::

:::intermediate
- The Diverter lines name the **process** and PID. That is something a plain Wireshark capture cannot show.
- If the sample stops after the HTTP request, it may be waiting for a special reply. FakeNet-NG's default page is not what the real server would send.
- Requests to many ports or many random domain names are important patterns. Note them all.
- Compare the `id` value with registry values from Regshot. A match links network and host evidence.
:::

:::advanced
- Edit the HTTP listener settings in the config to serve a custom file, so you can test what the sample does with a reply. Never serve real malicious content.
- FakeNet-NG answers TLS with its own certificate. A sample that checks the certificate may refuse to talk. Note that as a behaviour.
- Samples that use hard-coded IP addresses skip DNS. They still appear in the Diverter lines.
- Malware can detect simulated networks, for example by resolving a name that must not exist. If every name resolves, the sample may know it is in a lab.
:::

:::analyst How analysts use it
FakeNet-NG gives safe network indicators (domains, URLs, ports, User-Agents) and shows how the sample reacts to a server, all without touching the real internet.
:::

:::exam What to do fast
- Start FakeNet-NG before the sample, read the DNS and HTTP lines, and save the log.
:::

## Common mistakes

- Starting the sample before FakeNet-NG is ready.
- Running without administrator rights, so nothing is diverted.
- Closing the window instead of `Ctrl+C`, losing the report.
- Believing "no traffic" means "no network code". The sample may be waiting, sleeping or checking for the lab.

## Limitations

- Fake replies are generic. Protocol-specific checks by the sample may fail.
- On Windows only Single Host mode is supported.
- It changes routing on the VM, which can disturb other tools.
- It does not decrypt custom encryption inside the payload.

## Related lessons

- Network analysis
- Safe lab
- Sandboxes
- Running samples
- Dynamic methodology
