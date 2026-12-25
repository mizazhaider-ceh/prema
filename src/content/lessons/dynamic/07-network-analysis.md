---
id: network-analysis
title: Faking and reading the network
track: dynamic
order: 7
minutes: 45
summary: Build an isolated lab network, answer a sample's DNS and HTTP requests with fake services such as FakeNet-NG, capture and filter the traffic in Wireshark, and interpret lookups, beacons and odd domains without overclaiming.
prereqs: dynamic-methodology, procmon, safe-lab
concepts: fakenet, dns, host-only, opsec, ioc, beacon, dga, wireshark-filter, downloader, botnet
tools: fakenet, wireshark, procmon, process-explorer
labs: lab-network
---

## In short

- Never let a sample reach the real internet. Isolate the VM and give it a **fake** network instead.
- Fake services answer DNS and HTTP so the sample continues to its next step and shows you what it wants.
- Manual kit: ApateDNS or fakedns, a netcat listener (`nc -l -p 80`), `python -m http.server 80`, or an INetSim VM.
- FakeNet-NG does it all on the analysis VM: DNS, HTTP, HTTPS, SMTP, FTP, IRC and raw TCP/UDP, with a pcap and a report.
- In Wireshark, filter with `dns`, `http`, `tcp.port == 80` and follow streams. A connection shows capability and intent hints, not proof of what the operator would do.

## What it is

:::beginner
Many samples want to "phone home": ask a server for orders, download more code, or send stolen data. If you cut the network, they stop early and you learn little. If you give them the real internet, you risk real harm.

The answer is a **fake internet**:

- When the sample asks "where is `update.notes.example`?", a fake DNS says "here, at this address".
- When the sample connects there, a fake web server answers "OK".
- You record every request.
:::

:::intermediate
Network analysis in the lab has three parts:

| Part | Purpose | Tools |
|---|---|---|
| Isolation | no route to the real internet | host-only adapter or no adapter |
| Simulation | answer requests so the sample continues | FakeNet-NG, ApateDNS, netcat, Python HTTP server, INetSim |
| Capture | record and read the traffic | FakeNet-NG logs and pcap, Wireshark, Procmon network events |
:::

:::advanced
Simulation is an experiment, not a neutral observation. The answer you give shapes the next step:

- DNS answer at all, or NXDOMAIN?
- HTTP 200 with an HTML page, a 404, or a file?
- TLS handshake accepted with a fake certificate, or refused?

A sample may check the content of the reply (a magic header, a signature, an expected command) and stop if it is wrong. So "it connected and then stopped" often means "our fake reply was not what it expected", not "it has no further behaviour".
:::

## Why it exists

:::beginner
- To stay safe: the sample cannot attack or infect real machines.
- To stay quiet: the people behind the sample do not see your lab.
- To learn more: the sample shows its next step.
:::

:::intermediate
Network indicators are some of the most useful IOCs:

- domain names and IP addresses to block
- URL paths and HTTP headers to write detection rules for
- user agent strings
- timing patterns for beacon detection
:::

:::advanced
OPSEC again: a real connection from your lab to a live server tells the operator that their sample is being run, from which IP, at what time. Some infrastructures also serve a different payload to analysts or block them. An isolated, faked network avoids all of that and gives repeatable results.
:::

## How it works: isolation

::diagram[lab-network]

:::beginner
**Host-only** networking makes a tiny private network between your VM and your own computer. There is no road to the internet.

Even safer: no network adapter at all, and fake services running inside the VM.
:::

:::intermediate
| Setting | Internet | Can reach the host | Use |
|---|---|---|---|
| NAT / bridged | yes | yes | never while a sample runs |
| Host-only | no | yes, through the virtual adapter | lab with a second VM such as INetSim |
| Internal / LAN segment | no | no, only other VMs on that segment | two VM lab, safer than host-only |
| Disconnected | no | no | single VM with FakeNet-NG inside |

Host-only still connects to your host. A sample that scans the local network can see the host's virtual adapter. Disable that adapter on the host side, or use an internal segment, when you do not need it.
:::

:::advanced
Two VM layout:

- **Analysis VM** (Windows): IP `10.10.10.20`, gateway and DNS set to `10.10.10.1`.
- **Services VM** (Linux with INetSim): IP `10.10.10.1`, answers DNS, HTTP, HTTPS, SMTP and more.
- Both on an internal segment. Wireshark on the services VM sees everything the sample sends, without any capture tool running inside the analysis VM, which helps against tool detection.
:::

## How it works: manual fake services

:::beginner
You can build a fake internet from small pieces:

- A **fake DNS** answers every name with your chosen address.
- A **listener** waits for connections and prints what arrives.
:::

:::intermediate
**ApateDNS** (Windows GUI): set a DNS Reply IP, start the server, and it answers every query with that IP while logging the names. It can also return NXDOMAIN for the first N queries, which reveals fallback domains.

**fakedns** scripts do the same on Linux.

**Netcat listener** (traditional netcat syntax):

```text
nc -l -p 80
```

```text
GET /api/v1/check?id=1234 HTTP/1.1
User-Agent: NotesSync/2.1
Host: sync.notes-cloud.example
```

The sample's full request appears on screen. It hangs because netcat sends no reply, but you already have the URL, the user agent and the host header.

**Python web server**:

```text
python -m http.server 80
```

It serves the current folder and logs each request line. A request for a missing file gets a 404, which is itself informative: you see the path the sample asked for.
:::

:::advanced
**INetSim** (Linux) simulates many services at once: DNS, HTTP and HTTPS, SMTP and SMTPS, POP3, FTP, TFTP, IRC, NTP and more. In fake mode its HTTP server returns a default file matched to the requested extension, for example a small harmless executable for any `.exe` URL, so a downloader believes its download worked. Configuration lives in `inetsim.conf`; the key settings are the bind address, the default DNS answer and the list of services to start. It writes a per session report of every connection.

Compare that with netcat: netcat shows exactly what was sent but never answers, so you see only the **first** request.
:::

## How it works: FakeNet-NG

::diagram[fakenet]

:::beginner
FakeNet-NG is an all in one fake internet that runs **inside** the analysis VM. Start it, then run the sample. It catches traffic and answers it.

- Start it from an administrator command prompt.
- Stop it with **Ctrl+C**. It then saves a capture file and a report.
:::

:::intermediate
How it works on Windows:

- A **diverter** (using the WinDivert driver) intercepts outgoing packets.
- Packets for a known protocol and port are redirected to a local **listener**.
- Replies are rewritten so they look like they came from the original server.
- With `RedirectAllTraffic` on, traffic to unknown ports goes to a default proxy listener that guesses the protocol.

Default listeners include:

| Listener | Port | Behaviour |
|---|---|---|
| DNS | UDP 53 | answers A queries with `192.0.2.123` by default |
| HTTP | TCP 80 | serves files from its default web root, logs requests and POST bodies |
| HTTPS | TCP 443 | same over TLS with FakeNet-NG's own certificate |
| SMTP | TCP 25 | accepts mail |
| FTP, IRC, POP, TFTP | 21, 6667, 110, UDP 69 | simple fake servers |
| Raw TCP and UDP | 1337 | echo style listener |

On Windows it also redirects pings (ICMP echo) to outside addresses so they get replies.

Outputs:

- Console log: each DNS name, each HTTP request with headers, and the process name and PID that sent it.
- `packets_<timestamp>.pcap` when `DumpPackets` is on (default yes).
- An HTML report of network indicators on exit.
:::

:::advanced
Configuration is in `configs\default.ini`, or pass your own with `-c`. Useful knobs:

- `[DNS Server]` `ResponseA`: the IP every name resolves to. `NXDomains`: how many queries to fail first, to reveal fallback domains.
- `[HTTPListener80]` `Webroot`: the folder of files it serves. Put a harmless file with the exact name a downloader expects to see what it does next.
- `ProcessBlackList` and `HostBlackList`: traffic that should not be faked.
- Custom listener plugins (Python) can answer a protocol the way a specific sample expects.

Limits:

- The fake TLS certificate is not trusted. A sample that validates certificates will fail its handshake. You still see the TLS Client Hello and its server name.
- A sample that checks the reply content may stop after the first exchange.
- FakeNet-NG runs inside the VM, so it is visible to a sample that looks for it.
:::

## How it works: Wireshark basics

:::beginner
Wireshark records every packet and lets you filter them. Type a filter in the bar at the top and press Enter.

- `dns`: name lookups only.
- `http`: web traffic only.
:::

:::intermediate
Display filters you will use most:

| Filter | Shows |
|---|---|
| `dns` | all DNS packets |
| `dns.qry.name contains "example"` | lookups for names containing a word |
| `http` | HTTP packets |
| `http.request` | only HTTP requests |
| `tcp.port == 80` | TCP traffic on port 80 in either direction |
| `ip.addr == 192.0.2.123` | traffic to or from one address |
| `tcp.flags.syn == 1 && tcp.flags.ack == 0` | connection attempts |
| `tls.handshake.extensions_server_name` | TLS Client Hello packets with a server name |

**Follow the stream**: right click a packet > Follow > TCP Stream (or HTTP Stream). You see the whole conversation as text, client in one colour, server in another.

**Statistics menu**:

- Conversations and Endpoints: who talked to whom, how much.
- HTTP > Requests: every URL requested.
- I/O Graphs: activity over time, good for spotting regular beacons.
:::

:::advanced
- **Capture filters** (BPF syntax, such as `port 53`) decide what is recorded. **Display filters** (such as `dns`) only hide. In analysis, capture everything and filter on display.
- With FakeNet-NG running, Wireshark on the same VM sees the original packets and the redirected ones on the loopback path. Use FakeNet-NG's own pcap, or capture on the external adapter, to avoid confusion.
- Add a column for `frame.time_delta_displayed` with filter `dns.qry.name == "sync.notes-cloud.example"` to read the interval between repeated lookups directly.
:::

::widget[network-explorer]

## In memory and in the CPU

:::beginner
A program uses Windows functions to talk to the network. Windows turns those calls into packets on the network card.
:::

:::intermediate
API families and what you see:

| APIs | Layer | Typical observation |
|---|---|---|
| `WSAStartup`, `socket`, `connect`, `send`, `recv` (ws2_32) | raw sockets | TCP connect to IP and port, custom protocol |
| `gethostbyname`, `getaddrinfo`, `DnsQuery_A` | name resolution | DNS query |
| `InternetOpenA`, `InternetOpenUrlA`, `HttpSendRequestA` (wininet) | HTTP | HTTP request with headers |
| `WinHttpOpen`, `WinHttpSendRequest` (winhttp) | HTTP | HTTP request |
| `URLDownloadToFileA` (urlmon) | download | HTTP GET then a file write |
:::

:::advanced
DNS on Windows normally goes through the DNS Client service (`svchost.exe` running `Dnscache`). Procmon and some tools then show the **service** sending UDP 53, not the sample. FakeNet-NG logs the query, and the sample's own TCP connect that follows reveals who wanted it. Raw sockets that send UDP to port 53 directly bypass the cache and show the sample's own PID.
:::

## In code and in assembly

```asm
; notes_sync.exe, simplified
push    0                     ; dwFlags
push    0                     ; lpszProxyBypass
push    0                     ; lpszProxy
push    1                     ; INTERNET_OPEN_TYPE_DIRECT
push    offset aAgent         ; "NotesSync/2.1"
call    ds:InternetOpenA
...
push    offset aUrl           ; "http://sync.notes-cloud.example/api/v1/check"
push    eax                   ; hInternet
call    ds:InternetOpenUrlA
```

:::beginner
The strings already tell you the user agent and the URL. The dynamic run confirms that the request is really sent.
:::

:::intermediate
Predict, then check: FakeNet-NG should log a DNS query for `sync.notes-cloud.example`, then an HTTP GET for `/api/v1/check` with `User-Agent: NotesSync/2.1`.
:::

:::advanced
If the URL string is built at runtime (`wsprintfA` with `%s/%s?id=%08x`), the run shows the final value. Record both the format string (static) and the concrete URL (dynamic): the format makes a better detection rule, because the ID part changes per machine.
:::

## How to observe it

:::beginner
1. Disconnect or set host-only.
2. Start FakeNet-NG as administrator.
3. Run the sample from cmd.
4. Watch the FakeNet-NG console.
5. Stop with Ctrl+C and keep the pcap and report.
:::

:::intermediate
Cross check across tools:

- FakeNet-NG says: DNS `sync.notes-cloud.example`, GET `/api/v1/check` from `notes_sync.exe` PID 2944.
- Procmon says: `TCP Connect` from PID 2944 to `192.0.2.123:80`.
- Wireshark says: the full request and the fake response.

Three sources agree, so confidence is high.
:::

:::advanced
To probe the next stage safely, change one thing at a time: serve a different file from the web root, raise NXDomains, or let a second run keep FakeNet-NG's HTTPS listener off. Restore the snapshot between runs so the sample starts fresh.
:::

## Interpreting what you see

:::beginner
- A DNS lookup means the sample wanted to find a server.
- An HTTP request shows what it asked for.
- Odd random looking names can be computer generated domains.
:::

:::intermediate
Patterns to recognise:

| Observation | Possible meaning |
|---|---|
| one lookup, one GET, then quiet | check in, or connectivity test |
| same request every 60 s ± a few seconds | **beacon**: polling for commands |
| POST with a body after reading files | data upload |
| GET for `/files/stage2.bin` then `WriteFile` and `Process Create` | downloader |
| many lookups of names like `kq3vz9w1pxe7rt.example`, `ws8hn2lq0d.example` | possible domain generation algorithm (DGA) |
| lookup for a well known site, such as a search engine, then exit | internet connectivity check |
:::

:::advanced
Random looking domains: long, few vowels, digits mixed in, many NXDOMAINs in a row. A DGA computes many candidate names (often from the date) and tries them until one resolves. FakeNet-NG answers all of them, so the sample may stop at the first. Setting `NXDomains` to a higher number lets you collect more of the list.

**Beacon timing**: compute the intervals between repeated requests. Regular intervals with small jitter (60, 58, 63, 61 s) suggest a timer with randomisation. Long gaps may be sleep commands from the server, which a fake server never sends.

**Evidence limits**:

- A connection proves the sample **tried** to talk to that name. It does not prove the name is malicious, owned by the attacker, or still active.
- A DNS name may be a legitimate service used as cover, or a decoy.
- What the sample would do with a real server reply is unknown from a fake one. Write "the sample requested X; with a generic reply it then did Y".
:::

## Common mistakes

:::mistake "It made no connections, so it has no network function"
Maybe it checked connectivity first, maybe it sleeps, maybe the reply was wrong. Look at imports and strings, and try again with a longer wait or a different fake reply.
:::

- Running the sample with NAT or bridged networking.
- Starting FakeNet-NG after the sample, so the first lookup failed.
- Confusing capture filters and display filters.
- Reading the DNS service's traffic as the sample's.
- Writing "C2 server confirmed" from a single lookup.
- Forgetting to stop FakeNet-NG with Ctrl+C, so no pcap or report is written.

:::exam Network in five lines
FakeNet-NG on before the sample. Read DNS names and HTTP requests from its console. Note the PID. Confirm with Procmon `TCP Connect`. Copy the exact URL, host and user agent into your notes.
:::

## How it connects

- `procmon` shows network events with PIDs on the host side.
- `sandboxes` explains why "no internet" makes samples stop early.
- `anti-analysis` covers connectivity and environment checks.
- `behavioral-evidence` explains how to report network findings with the right confidence.
- `detection-iocs-yara` turns domains, URLs and user agents into detections.

## You should now be able to

- Choose a safe network mode for a run and explain what host-only still allows.
- Use ApateDNS, netcat and a Python HTTP server to reveal a sample's first request.
- Run FakeNet-NG, read its log, and find its pcap and report.
- Apply the core Wireshark display filters and follow a TCP stream.
- Recognise beacons, downloads, connectivity checks and DGA style names.
- State what a network observation proves and what it does not.
