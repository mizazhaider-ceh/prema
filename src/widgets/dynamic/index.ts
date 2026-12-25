// Owned by the dynamic widgets work. Five explorers over synthetic, deterministic training captures.
import type { ComponentType } from "react";
import type { WidgetEntry, WidgetProps } from "../types";
import ProcessSim from "./ProcessSim";
import Procmon from "./Procmon";
import Regshot from "./Regshot";
import NetworkExplorer from "./NetworkExplorer";
import ProcessTree from "./ProcessTree";
import type { DynamicWidgetProps } from "./model";

const asWidget = (c: ComponentType<DynamicWidgetProps>) => c as ComponentType<WidgetProps>;

export const DYNAMIC_WIDGETS: Record<string, WidgetEntry> = {
  "process-sim": {
    id: "process-sim",
    title: "Process simulator",
    description: "Step through a harmless simulated process and see what each action proves and what it does not.",
    track: "dynamic",
    keywords: ["dynamic analysis", "timeline", "api", "virtualalloc", "process", "registry", "persistence", "step"],
    wide: true,
    component: asWidget(ProcessSim),
  },
  procmon: {
    id: "procmon",
    title: "Procmon explorer",
    description: "Filter thousands of synthetic file, registry, process and network events down to the sample's story.",
    track: "dynamic",
    keywords: ["procmon", "process monitor", "filter", "regsetvalue", "writefile", "process create", "noise", "run key"],
    wide: true,
    component: asWidget(Procmon),
  },
  regshot: {
    id: "regshot",
    title: "Regshot comparison",
    description: "Take two registry and file snapshots, compare them and sort each change into persistence, config, artefact or noise.",
    track: "dynamic",
    keywords: ["regshot", "registry", "snapshot", "diff", "persistence", "run key", "taskcache"],
    wide: true,
    component: asWidget(Regshot),
  },
  "network-explorer": {
    id: "network-explorer",
    title: "Network explorer",
    description: "Read synthetic DNS, connections, HTTP, packets and a FakeNet-NG style log, with a beacon timeline.",
    track: "dynamic",
    keywords: ["network", "dns", "nxdomain", "http", "fakenet", "wireshark", "display filter", "beacon"],
    wide: true,
    component: asWidget(NetworkExplorer),
  },
  "process-tree": {
    id: "process-tree",
    title: "Process tree",
    description: "A Process Explorer style tree with replay, DLLs, handles and properties of each process.",
    track: "dynamic",
    keywords: ["process explorer", "process tree", "pid", "parent", "dll", "handle", "signature", "integrity"],
    wide: true,
    component: asWidget(ProcessTree),
  },
};
