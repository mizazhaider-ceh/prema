---
id: wireshark
name: Wireshark
category: network
platform: Windows, macOS, Linux
license: Open source (GPLv2)
website: https://www.wireshark.org/
docs: https://www.wireshark.org/docs/wsug_html_chunked/
summary: Captures network packets and decodes hundreds of protocols, so you can see exactly what a sample tried to send.
lessons: network-analysis, safe-lab, behavioral-evidence, dynamic-methodology
labs: lab-network
---

## Purpose

Wireshark records packets on a network interface and shows them layer by layer.

- Which names the sample looked up (DNS).
- Which addresses and ports it contacted.
- What it sent and received (HTTP requests, raw data).

In a malware lab you capture on an **isolated** network, usually together with FakeNet-NG or INetSim, which answer the sample's requests.

:::beginner
Every message on a network travels in small envelopes called packets. Wireshark opens every envelope and reads the address and the letter inside.
:::

## Main capabilities

- Live capture on any interface, and reading saved `.pcap` / `.pcapng` files.
- Decoders (dissectors) for DNS, HTTP, TLS, SMB, SMTP and many more.
- Display filters to show only what you need.
- Capture filters to record only what you need.
- Follow a TCP, UDP or HTTP stream as readable text.
- Statistics: conversations, endpoints, protocol hierarchy, DNS.
- Export objects, for example files sent over HTTP.

## Install and set up

- Download only from `https://www.wireshark.org/download.html`.
- The current stable release on that page is 5.0.1. Installers exist for Windows x64 and Arm64 and macOS; Linux uses packages.
- Each Windows package includes Npcap, which is needed for live capture.
- In the lab, capture on the VM's **host-only** adapter. Never bridge a malware VM to your home network.
- You can also analyse the `.pcap` files that FakeNet-NG writes, on a clean machine.

:::warn Malware can look for Wireshark
Some samples check for a process named `wireshark.exe` and stay quiet. If a sample shows no traffic, try capturing with FakeNet-NG's own pcap instead, or start Wireshark after the sample has started.
:::

## The interface

::widget[network-explorer]

| Pane | What it shows |
|---|---|
| Display filter bar | The filter you type, green when valid, red when not |
| Packet list | One line per packet: number, time, source, destination, protocol, info |
| Packet details | The decoded layers of the selected packet |
| Packet bytes | Raw hex and ASCII of the selected packet |

Capture keys (from the user's guide):

| Key | Action |
|---|---|
| `Ctrl+K` | Capture options |
| `Ctrl+E` | Start or stop capture |
| `Ctrl+R` | Restart capture |
| `F5` | Refresh interfaces |

Useful display filters:

| Filter | Shows |
|---|---|
| `dns` | DNS queries and answers |
| `http.request` | HTTP requests only |
| `ip.addr == 192.0.2.10` | Traffic to or from one address |
| `tcp.port == 443` | Traffic on port 443 |
| `tcp.flags.syn == 1 && tcp.flags.ack == 0` | New TCP connection attempts |

Menus: **Analyze > Follow > TCP Stream**, **Statistics > Conversations**, **Statistics > Endpoints**, **File > Export Objects > HTTP**.

## Guided walkthrough

1. Revert the VM. Start FakeNet-NG (or have INetSim ready on the lab network).
2. Start Wireshark and select the lab adapter. Press `Ctrl+E` to start.
3. Start the sample from a command prompt.
4. Wait about a minute. Press `Ctrl+E` to stop.
5. Type `dns` in the filter bar and press Enter. List every name the sample asked for.
6. Type `http.request`. Read the host, URI and User-Agent of each request.
7. Right-click a request, then **Follow > TCP Stream**. Read the full exchange.
8. Open **Statistics > Conversations** to see every endpoint the sample talked to.
9. Save the capture (`File > Save As`) with your report.

## Example input and output

Illustrative output (simulated, shortened) of the packet list with filter `dns || http.request`:

```text
No.  Time    Source         Destination    Protocol Info
 12  2.104   192.0.2.15     192.0.2.1      DNS      Standard query A update.example.com
 13  2.106   192.0.2.1      192.0.2.15     DNS      Standard query response A update.example.com A 192.0.2.1
 18  2.130   192.0.2.15     192.0.2.1      HTTP     GET /check?id=MIH-7F3A HTTP/1.1
```

Illustrative output (simulated, shortened) of Follow TCP Stream:

```text
GET /check?id=MIH-7F3A HTTP/1.1
User-Agent: NotesSync/1.0
Host: update.example.com

HTTP/1.1 200 OK
Content-Type: text/html
...
```

## Interpreting the results

::diagram[lab-network]

:::beginner
- The DNS query shows the **name** the sample wants to reach.
- The answer here comes from the fake DNS server, so it points back to the lab.
- The HTTP request shows **what** the sample asked for.
:::

:::intermediate
- In Follow Stream, client-to-server text is red and server-to-client text is blue (default theme).
- A fixed, unusual User-Agent (`NotesSync/1.0`) is a strong network indicator.
- Query parameters such as `id=MIH-7F3A` may carry a victim ID. Compare with values in the registry (Regshot) to link the two.
- Many failed DNS lookups to random-looking names can mean a domain generation algorithm.
:::

:::advanced
- HTTPS traffic shows only the TLS handshake. The server name (SNI) in the Client Hello is still readable. Contents need the keys, which FakeNet-NG can help with because it terminates TLS itself.
- Timing matters: regular gaps between requests suggest a beacon interval.
- Use `Statistics > Protocol Hierarchy` to spot unexpected protocols, such as raw TCP on an odd port.
- Raw TCP with no known protocol: follow the stream and look at the first bytes for a custom header or magic value.
:::

:::analyst How analysts use it
The capture gives network indicators for detection: domains, IPs, URLs, User-Agents, ports and payload patterns.
:::

:::exam What to do fast
- Filter `dns` and `http.request`, follow one stream, and write down domain, URI and User-Agent.
:::

## Common mistakes

- Capturing on the wrong interface and seeing nothing.
- Connecting the malware VM to a real network "just to see".
- Typing a capture filter syntax into the display filter bar (they are different languages).
- Stopping the capture too early, before a delayed beacon.

## Limitations

- It shows traffic, not which process sent it. Procmon or FakeNet-NG logs show the process.
- Encrypted traffic is opaque without keys.
- Large captures are slow to filter.
- Traffic that never leaves the machine (loopback) needs a loopback capture interface.

## Related lessons

- Network analysis
- Safe lab
- Behavioral evidence
- Dynamic methodology
