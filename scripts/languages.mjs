// Sinh thẻ SVG "Most Used Languages" từ các repo PUBLIC của chủ token (bỏ qua private).
// Dùng: GITHUB_TOKEN=... node scripts/languages.mjs <thư-mục-output>
import { mkdirSync, writeFileSync } from "node:fs";

const token = process.env.GITHUB_TOKEN;
const outDir = process.argv[2] || "languages";
if (!token) throw new Error("GITHUB_TOKEN is required");

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
}

const QUERY = `query($cursor: String) {
  viewer {
    login
    repositories(ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false, first: 100, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes {
        name isPrivate
        languages(first: 100, orderBy: {field: SIZE, direction: DESC}) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;

const totals = new Map();
let cursor = null, repoCount = 0, privateCount = 0, login = "";
do {
  const { viewer } = await gql(QUERY, { cursor });
  login = viewer.login;
  for (const repo of viewer.repositories.nodes) {
    repoCount++;
    if (repo.isPrivate) privateCount++;
    for (const { size, node } of repo.languages.edges) {
      const cur = totals.get(node.name) || { size: 0, color: node.color || "#858585" };
      cur.size += size;
      totals.set(node.name, cur);
    }
  }
  cursor = viewer.repositories.pageInfo.hasNextPage ? viewer.repositories.pageInfo.endCursor : null;
} while (cursor);

if (process.env.OWNER && login.toLowerCase() !== process.env.OWNER.toLowerCase())
  throw new Error(`Token belongs to ${login}, expected ${process.env.OWNER}: use a personal access token of the profile owner`);

const sum = [...totals.values()].reduce((a, b) => a + b.size, 0);
const langs = [...totals.entries()]
  .map(([name, { size, color }]) => ({ name, color, pct: (size / sum) * 100 }))
  .sort((a, b) => b.pct - a.pct);

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fmt = (p) => (p >= 0.01 ? p.toFixed(2) : "<0.01") + "%";

function render(theme) {
  const W = 495, PAD = 25, BAR_Y = 55, LIST_Y = 85, ROW = 24;
  const rows = Math.ceil(langs.length / 2);
  const H = LIST_Y + rows * ROW + 10;
  const barW = W - PAD * 2;

  let x = 0;
  const segments = langs.map((l) => {
    const w = (l.pct / 100) * barW;
    const seg = `<rect x="${x.toFixed(2)}" y="0" width="${Math.max(w, 0).toFixed(2)}" height="8" fill="${l.color}"/>`;
    x += w;
    return seg;
  }).join("");

  const colW = barW / 2;
  const items = langs.map((l, i) => {
    const col = i < rows ? 0 : 1, row = i < rows ? i : i - rows;
    return `<g transform="translate(${PAD + col * colW}, ${LIST_Y + row * ROW})">
      <circle cx="5" cy="-4" r="5" fill="${l.color}"/>
      <text x="15" y="0" class="lang">${esc(l.name)} <tspan class="pct">${esc(fmt(l.pct))}</tspan></text>
    </g>`;
  }).join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Most used languages">
  <style>
    .title { font: 600 18px 'Segoe UI', Ubuntu, Sans-Serif; fill: ${theme.title}; }
    .lang  { font: 400 12px 'Segoe UI', Ubuntu, Sans-Serif; fill: ${theme.text}; }
    .pct   { fill: ${theme.muted}; }
    .note  { font: 400 11px 'Segoe UI', Ubuntu, Sans-Serif; fill: ${theme.muted}; }
  </style>
  <rect x="0.5" y="0.5" rx="6" width="${W - 1}" height="${H - 1}" fill="${theme.bg}"/>
  <text x="${PAD}" y="35" class="title">Most Used Languages</text>
  <text x="${W - PAD}" y="35" class="note" text-anchor="end">${repoCount} public repos</text>
  <mask id="m"><rect x="0" y="0" width="${barW}" height="8" rx="4" fill="#fff"/></mask>
  <g transform="translate(${PAD}, ${BAR_Y})" mask="url(#m)">${segments}</g>
  ${items}
</svg>
`;
}

mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/languages-light.svg`, render({ bg: "#ffffff", title: "#2f80ed", text: "#24292f", muted: "#57606a" }));
writeFileSync(`${outDir}/languages-dark.svg`, render({ bg: "#0d1117", title: "#58a6ff", text: "#c9d1d9", muted: "#8b949e" }));
console.log(`${login}: ${repoCount} repos (${privateCount} private), ${langs.length} languages`);
for (const l of langs) console.log(`  ${l.name.padEnd(20)} ${fmt(l.pct)}`);
