import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";

const components = new Map();
const edges = new Map();
const visited = new Map();
function locate(name, from) {
  for (let directory = from; ; directory = dirname(directory)) {
    const file = join(directory, "node_modules", name, "package.json");
    if (existsSync(file)) return file;
    if (directory === dirname(directory)) return null;
  }
}
function visit(file) {
  const path = realpathSync(file);
  if (visited.has(path)) return visited.get(path);
  const {
    name,
    version,
    dependencies,
    optionalDependencies,
    peerDependencies,
  } = JSON.parse(readFileSync(path, "utf8"));
  if (!name || !version)
    throw new Error("An installed package lacks an SBOM identity.");
  const purl =
    "pkg:npm/" +
    name.split("/").map(encodeURIComponent).join("/") +
    "@" +
    encodeURIComponent(version);
  visited.set(path, purl);
  const scoped = name.startsWith("@") && name.includes("/");
  components.set(purl, {
    type: "library",
    "bom-ref": purl,
    ...(scoped
      ? { group: name.split("/")[0], name: name.split("/")[1] }
      : { name }),
    version,
    purl,
  });
  const children = edges.get(purl) ?? new Set();
  edges.set(purl, children);
  for (const dependency of Object.keys({
    ...dependencies,
    ...optionalDependencies,
    ...peerDependencies,
  })) {
    const installed = locate(dependency, dirname(path));
    if (installed) children.add(visit(installed));
    else if (dependencies?.[dependency] && !optionalDependencies?.[dependency])
      throw new Error(
        `Install frozen workspace dependencies first. Missing ${dependency}.`,
      );
  }
  return purl;
}

const roots = ["package.json", "apps/mobile/package.json"].map((path) =>
  visit(resolve(path)),
);
if (components.size <= roots.length)
  throw new Error("No installed dependencies were inventoried.");
const compare = ([left], [right]) => left.localeCompare(right);
mkdirSync(".artifacts", { recursive: true });
writeFileSync(
  ".artifacts/sbom.cdx.json",
  JSON.stringify(
    {
      bomFormat: "CycloneDX",
      specVersion: "1.6",
      version: 1,
      metadata: {
        component: { ...components.get(roots[0]), type: "application" },
      },
      components: [...components.entries()]
        .sort(compare)
        .filter(([ref]) => ref !== roots[0])
        .map(([ref, value]) =>
          roots.includes(ref) ? { ...value, type: "application" } : value,
        ),
      dependencies: [...edges.entries()]
        .sort(compare)
        .map(([ref, items]) => ({ ref, dependsOn: [...items].sort() })),
    },
    null,
    2,
  ) + "\n",
);
console.log(
  `Wrote CycloneDX inventory with ${components.size} package identities.`,
);
