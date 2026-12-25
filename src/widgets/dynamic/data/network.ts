/** Turns DNS records and connections into a packet list and a FakeNet-NG style console log (simulated). */
import type { Conn, DnsRecord, FakeNetLine, Packet } from "./types";
import { httpRequestText, httpResponseText } from "./builder";
import { MS } from "./rng";
import { VM } from "./system";

const tag = (s: string) => `[${s.padStart(16, " ")}]`;

export function buildPackets(dns: DnsRecord[], conns: Conn[]): Packet[] {
  type Draft = Omit<Packet, "no">;
  const out: Draft[] = [];
  for (const d of dns) {
    if (d.cached || d.srcPort === undefined) continue;
    const id = d.txid ?? 0;
    const idHex = "0x" + id.toString(16).padStart(4, "0");
    const qlen = 12 + d.qname.length + 2 + 4;
    const common = { sport: d.srcPort, dport: 53, transport: "UDP" as const, proto: "DNS" as const, origin: d.origin, pid: d.senderPid, process: d.sender };
    out.push({ ...common, t: d.t, src: VM.ip, dst: VM.dnsServer, len: 42 + qlen, info: `Standard query ${idHex} A ${d.qname}`, dns: { qname: d.qname, response: false, rcode: 0, id } });
    out.push({
      ...common, t: d.t + 4 * MS, src: VM.dnsServer, dst: VM.ip, sport: 53, dport: d.srcPort, len: 42 + qlen + (d.answer ? 16 : 0),
      info: d.answer ? `Standard query response ${idHex} A ${d.qname} A ${d.answer}` : `Standard query response ${idHex} No such name A ${d.qname}`,
      dns: { qname: d.qname, response: true, rcode: d.answer ? 0 : 3, answer: d.answer, id },
    });
  }
  for (const c of conns) {
    const base = { origin: c.origin, pid: c.pid, process: c.process, connId: c.id };
    const span = Math.max(c.tEnd - c.t, 6 * MS);
    const at = (f: number) => c.t + Math.round(span * f);
    const up = { src: VM.ip, dst: c.remote, sport: c.localPort, dport: c.remotePort };
    const down = { src: c.remote, dst: VM.ip, sport: c.remotePort, dport: c.localPort };
    if (c.proto === "UDP") {
      const ntp = c.remotePort === 123;
      out.push({ ...base, ...up, t: at(0), transport: "UDP", proto: ntp ? "NTP" : "UDP", len: 42 + c.bytesOut, info: ntp ? "NTP Version 3, client" : `${c.localPort} → ${c.remotePort} Len=${c.bytesOut}` });
      out.push({ ...base, ...down, t: at(0.6), transport: "UDP", proto: ntp ? "NTP" : "UDP", len: 42 + c.bytesIn, info: ntp ? "NTP Version 3, server" : `${c.remotePort} → ${c.localPort} Len=${c.bytesIn}` });
      continue;
    }
    const seg = (d: typeof up, t: number, flags: Packet["flags"], len: number, info: string, extra: Partial<Packet> = {}) =>
      out.push({ ...base, ...d, t, transport: "TCP", proto: "TCP", len, info, flags, ...extra });
    const fl = (f: Packet["flags"]) => Object.entries(f ?? {}).filter(([, v]) => v).map(([k]) => k.toUpperCase()).join(", ");
    seg(up, at(0), { syn: true }, 66, `${c.localPort} → ${c.remotePort} [SYN] Seq=0 Win=65280 Len=0 MSS=1460 WS=256 SACK_PERM`);
    seg(down, at(0.05), { syn: true, ack: true }, 66, `${c.remotePort} → ${c.localPort} [SYN, ACK] Seq=0 Ack=1 Win=65535 Len=0 MSS=1460 WS=256 SACK_PERM`);
    seg(up, at(0.08), { ack: true }, 54, `${c.localPort} → ${c.remotePort} [ACK] Seq=1 Ack=1 Win=65280 Len=0`);
    if (c.http) {
      const req = httpRequestText(c.http);
      const resp = httpResponseText(c.http);
      const ua = c.http.headers.find(([k]) => k.toLowerCase() === "user-agent")?.[1];
      seg(up, at(0.2), { psh: true, ack: true }, 54 + req.length, `${c.http.method} ${c.http.uri} HTTP/1.1`, {
        proto: "HTTP", http: { request: true, method: c.http.method, uri: c.http.uri, host: c.http.host, ua, text: req },
      });
      const ctype = c.http.respHeaders.find(([k]) => k === "Content-Type")?.[1].split(";")[0] ?? "text/html";
      seg(down, at(0.55), { psh: true, ack: true }, 54 + resp.length, `HTTP/1.1 ${c.http.status} ${c.http.reason}  (${ctype})`, {
        proto: "HTTP", http: { request: false, status: c.http.status, text: resp },
      });
    } else if (c.sni) {
      seg(up, at(0.2), { psh: true, ack: true }, 54 + c.bytesOut, `Client Hello (SNI=${c.sni})`, { proto: "TLS", tls: { sni: c.sni } });
      seg(down, at(0.45), { psh: true, ack: true }, 54 + Math.min(c.bytesIn, 1460), "Server Hello, Certificate, Server Key Exchange, Server Hello Done", { proto: "TLS", tls: {} });
      seg(up, at(0.6), { psh: true, ack: true }, 61, "Alert (Level: Fatal, Description: Unknown CA)", { proto: "TLS", tls: {} });
    }
    seg(up, at(0.85), { fin: true, ack: true }, 54, `${c.localPort} → ${c.remotePort} [${fl({ fin: true, ack: true })}] Seq=${c.bytesOut + 1} Ack=${c.bytesIn + 1} Win=65280 Len=0`);
    seg(down, at(0.92), { fin: true, ack: true }, 54, `${c.remotePort} → ${c.localPort} [FIN, ACK] Seq=${c.bytesIn + 1} Ack=${c.bytesOut + 2} Win=65535 Len=0`);
    seg(up, at(1), { ack: true }, 54, `${c.localPort} → ${c.remotePort} [ACK] Seq=${c.bytesOut + 2} Ack=${c.bytesIn + 2} Win=65280 Len=0`);
  }
  out.sort((a, b) => a.t - b.t);
  return out.map((p, i) => ({ ...p, no: i + 1 }));
}

export function buildFakeNetLog(dns: DnsRecord[], conns: Conn[], fakeAnswer: string): FakeNetLine[] {
  const lines: FakeNetLine[] = [];
  for (const d of dns) {
    if (d.cached) continue;
    lines.push({ t: d.t, source: "Diverter", text: `${d.sender} (${d.senderPid}) requested UDP ${VM.dnsServer}:53`, origin: d.origin });
    lines.push({ t: d.t + 1, source: "DNS Server", text: `Received A request for domain '${d.qname}'.`, origin: d.origin });
    lines.push({ t: d.t + 2, source: "DNS Server", text: d.answer ? `Responding with '${fakeAnswer}'` : "Responding with NXDOMAIN", origin: d.origin });
  }
  for (const c of conns) {
    lines.push({ t: c.t, source: "Diverter", text: `${c.process} (${c.pid}) requested ${c.proto} ${c.remote}:${c.remotePort}`, origin: c.origin });
    if (c.http) {
      const l = `HTTPListener${c.remotePort}`;
      lines.push({ t: c.t + 1, source: l, text: `  ${c.http.method} ${c.http.uri} HTTP/1.1`, origin: c.origin });
      c.http.headers.forEach(([k, v], i) => lines.push({ t: c.t + 2 + i, source: l, text: `  ${k}: ${v}`, origin: c.origin }));
      if (c.http.body) lines.push({ t: c.t + 20, source: l, text: `  ${c.http.body}`, origin: c.origin });
    } else if (c.sni) {
      lines.push({ t: c.t + 1, source: `HTTPListener${c.remotePort}`, text: `TLS client hello for '${c.sni}'; client closed the connection (certificate not trusted)`, origin: c.origin });
    } else if (c.proto === "UDP") {
      lines.push({ t: c.t + 1, source: "RawUDPListener", text: `Received ${c.bytesOut} bytes, echoed`, origin: c.origin });
    }
  }
  lines.sort((a, b) => a.t - b.t);
  return lines;
}

export function formatFakeNet(l: FakeNetLine): string {
  return `${tag(l.source)} ${l.text}`;
}
