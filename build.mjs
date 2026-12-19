import { copyFileSync } from "node:fs";
for (const [name, weight] of [
  ["anton", 400],
  ["space-grotesk", 500],
])
  copyFileSync(
    "node_modules/@fontsource/" +
      name +
      "/files/" +
      name +
      "-latin-" +
      weight +
      "-normal.woff2",
    "public/" + name.split("-")[0] + ".woff2",
  );
