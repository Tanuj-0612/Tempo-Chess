import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { Chess } from "chess.js";

const root = "public/generated/";
mkdirSync(root, { recursive: true });
for (const name of ["stockfish-19-single", "stockfish-19-lite-single"]) {
  for (const ext of [".js", ".wasm"])
    copyFileSync("node_modules/stockfish/bin/" + name + ext, root + name + ext);
}
copyFileSync("node_modules/stockfish/Copying.txt", root + "GPL-3.0.txt");
const book = [],
  positions = new Map();
for (const file of "abcde") {
  const rows = readFileSync("data/" + file + ".tsv", "utf8")
    .trim()
    .split(/\r?\n/)
    .slice(1);
  for (const row of rows) {
    const [eco, name, pgn] = row.split("\t");
    const moves = pgn.split(/\s+/).filter((m) => !m.endsWith("."));
    const b = new Chess();
    let last;
    for (const [ply, san] of moves.entries()) {
      const key = b.fen().split(" ").slice(0, 4).join(" ");
      if (!positions.has(key)) positions.set(key, {});
      const info = positions.get(key);
      info.replies ??= {};
      const old = info.replies[san];
      if (!old || book[old[0]]?.length > moves.length)
        info.replies[san] = [book.length, ply];
      last = b.move(san).lan;
    }
    const key = b.fen().split(" ").slice(0, 4).join(" ");
    const info = positions.get(key) ?? {};
    info.line = book.length;
    positions.set(key, info);
    book.push({
      eco,
      name,
      id: moves.join(" "),
      final: b.fen(),
      last,
      length: moves.length,
    });
  }
}
writeFileSync(root + "openings.json", JSON.stringify(book));
writeFileSync(
  root + "positions.json",
  JSON.stringify(Object.fromEntries(positions)),
);
copyFileSync("data/samples.json", root + "samples.json");
