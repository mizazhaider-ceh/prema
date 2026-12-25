import { getScenario } from "../../widgets/dynamic/model";
import NetworkExplorer from "../../widgets/dynamic/NetworkExplorer";
import { SEC } from "../../widgets/dynamic/data/rng";
import { lazy, near, numEq, textEq } from "../shared/check";
import { defineLab } from "../shared/define";
import type { EnvProps } from "../shared/spec";

const A = lazy(() => getScenario("notes-sync"));
const B = lazy(() => getScenario("invoice-viewer"));
const dnsA = () => A().dns.find((d) => d.origin === "sample")!;
const connsA = lazy(() => A().conns.filter((c) => c.origin === "sample").sort((x, y) => x.t - y.t));
/** mean seconds between the starts of the sample's connections */
export const beaconSeconds = lazy(() => {
  const c = connsA();
  return (c[c.length - 1].t - c[0].t) / (c.length - 1) / SEC;
});
const nx = () => B().dns.find((d) => d.origin === "sample" && d.rcode === "NXDOMAIN")!;
const usedDnsAnswer = () => connsA().some((c) => c.remote === dnsA().answer);

function Environment({ emit }: EnvProps) {
  return <NetworkExplorer scenario="notes-sync" onEvent={emit} />;
}

export default defineLab({
  id: "lab-network",
  title: "DNS, NXDOMAIN and a beacon",
  level: "intermediate",
  track: "dynamic",
  minutes: 30,
  summary: "Read the DNS lookups and connections of notes_sync.exe, measure its beacon interval from the timeline, and explain an NXDOMAIN from invoice_viewer.exe.",
  lessons: ["network-analysis", "attack-lifecycle", "case-studies"],
  concepts: ["dns", "fakenet", "ioc", "botnet"],
  objective: "Turn a network capture into indicators: names, addresses, ports and timing, and know what each one proves.",
  knowledge: [
    { lesson: "network-analysis", why: "DNS first, then the connection; FakeNet answers in a lab." },
    { lesson: "attack-lifecycle", why: "Command and control often checks in on a fixed timer: a beacon." },
  ],
  scenario: {
    file: "notes_sync.exe, invoice_viewer.exe",
    story: [
      "Both samples ran in a host-only lab. A simulated DNS server and FakeNet-style services answered every request, so nothing left the lab.",
      "Start with notes_sync.exe in the Network explorer. Later switch to invoice_viewer.exe with the scenario picker. All traffic is synthetic and uses reserved example names and addresses.",
    ],
  },
  layout: "stack",
  Environment,
  tasks: [
    {
      id: "qname",
      kind: "fields",
      prompt: "Which name does notes_sync.exe look up, and which IPv4 address does the DNS answer give?",
      fields: [
        { label: "Name", check: (v) => textEq(v.replace(/\.$/, ""), dnsA().qname, { caseless: true }), answer: () => dnsA().qname, wrong: "example.com" },
        { label: "Answer (IPv4)", check: (v) => textEq(v, dnsA().answer ?? ""), answer: () => dnsA().answer ?? "", wrong: "192.0.2.53" },
      ],
      hints: ["Open the DNS view. svchost.exe sends the query for the sample (the DNS Client service).", "Ignore Windows' own lookups, such as update and time servers."],
      explain: () => `${dnsA().qname} resolves to ${dnsA().answer}. The query packet comes from svchost.exe, but the timing and the next connection tie it to the sample.`,
    },
    {
      id: "conn",
      kind: "fields",
      prompt: "Where do the sample's HTTP connections go?",
      fields: [
        { label: "Remote IPv4", check: (v) => textEq(v, connsA()[0].remote), answer: () => connsA()[0].remote, wrong: dnsA().answer ?? "" },
        { label: "Port", check: (v) => numEq(v, connsA()[0].remotePort), answer: () => String(connsA()[0].remotePort), wrong: "443" },
      ],
      hints: ["Open the Connections view and filter to the sample's process.", "Look at the remote address column."],
      explain: () => `${connsA()[0].remote}:${connsA()[0].remotePort}, ${connsA()[0].http?.method} ${connsA()[0].http?.uri}.`,
    },
    {
      id: "fixed",
      kind: "choice",
      prompt: "Did those connections go to the address from the DNS answer?",
      options: ["Yes, the same address", "No: the sample connects to an address that is fixed in it or in its settings"],
      hints: ["Compare the DNS answer with the remote address of the connections."],
      explain: "The lookup is done, but the connection goes elsewhere. Record both as indicators: blocking only the domain would miss the fixed address.",
      correct: () => (usedDnsAnswer() ? 0 : 1),
    },
    {
      id: "beacon",
      kind: "fields",
      prompt: "Measure the beacon on the timeline: how many HTTP checks are in the capture, and how many seconds apart are they on average?",
      fields: [
        { label: "Checks", check: (v) => numEq(v, connsA().length), answer: () => String(connsA().length), wrong: "1" },
        { label: "Seconds between checks", check: (v) => near(v, beaconSeconds(), 2), answer: () => beaconSeconds().toFixed(1), wrong: "5" },
      ],
      hints: ["The timeline marks each connection. Read the time of the first and the last.", "Average gap = (last - first) / (checks - 1)."],
      explain: () => `${connsA().length} checks, about ${beaconSeconds().toFixed(1)} s apart. A steady interval is a beacon. It matches the Interval value (60) the sample stored in its settings key.`,
    },
    {
      id: "nxdomain",
      kind: "text",
      prompt: "Switch the scenario to invoice_viewer.exe. Which name gets an NXDOMAIN answer?",
      label: "Name",
      hints: ["Use the scenario picker at the top of the Network explorer.", "In the DNS view, look at the result column for NXDOMAIN."],
      explain: () => `${nx().qname} does not exist (NXDOMAIN). It was asked for by ${nx().requester}, the dropped file, not by the first program.`,
      check: (v) => textEq(v.replace(/\.$/, ""), nx().qname, { caseless: true }),
      answer: () => nx().qname,
      wrong: dnsA().qname,
    },
    {
      id: "nx-meaning",
      kind: "choice",
      prompt: "What does that NXDOMAIN mean for your analysis?",
      options: [
        "The name does not exist, so no connection followed. The name is still an indicator, and the code that would have run after it was not seen.",
        "The sample is broken and harmless.",
        "The firewall blocked the connection.",
      ],
      hints: ["What happens after a failed lookup? Is there a connection in the capture?", "Random-looking names are sometimes tried until one works."],
      explain: "No answer means no connection, so behaviour after it stays unknown. Analysts record the name, and may answer it with a lab DNS (FakeNet) to see what the sample does next.",
      correct: () => (B().conns.filter((c) => c.origin === "sample").length === 0 ? 0 : 2),
    },
  ],
  solution: () => [
    `notes_sync.exe: DNS ${dnsA().qname} = ${dnsA().answer}.`,
    `HTTP ${connsA()[0].http?.method} ${connsA()[0].http?.uri} to ${connsA()[0].remote}:${connsA()[0].remotePort}, ${connsA().length} times, ${beaconSeconds().toFixed(1)} s apart.`,
    `The connections ${usedDnsAnswer() ? "use" : "do not use"} the DNS answer: record both the name and the fixed address.`,
    `invoice_viewer.exe: ${nx().requester} asks for ${nx().qname}, NXDOMAIN, and no connection follows.`,
  ],
  explore: [
    "In the Packets view, try the display filter `dns` and then `http`. How many packets belong to Windows itself?",
    "Read the FakeNet log: what would the sample have received as its HTTP answer?",
    "Write the network indicators of notes_sync.exe as a short list: name, address, port, URI, interval.",
  ],
});
