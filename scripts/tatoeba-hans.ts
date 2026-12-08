import * as OpenCC from "opencc-js";

const toSimplified = OpenCC.Converter({ from: "t", to: "cn" });

export function normalizeTatoebaHans(value: string): string {
  return toSimplified(value);
}

export function tsvField(value: string): string {
  return /[\t\r\n"]/.test(value) ? `"${value.replace(/"/g, "\"\"")}"` : value;
}

function decodeTsvField(value: string): string {
  if (!value.startsWith("\"")) return value;
  if (!value.endsWith("\"")) throw new Error("Invalid quoted Tatoeba TSV field.");
  return value.slice(1, -1).replace(/""/g, "\"");
}

export function normalizeTatoebaHansColumn(tsv: string): string {
  const output: string[] = [];
  let fieldStart = 0;
  let column = 0;
  let quoted = false;

  const appendField = (end: number) => {
    const raw = tsv.slice(fieldStart, end);
    output.push(column === 3 ? tsvField(normalizeTatoebaHans(decodeTsvField(raw))) : raw);
    column++;
  };

  const finishRow = (end: number, lineEnding: string) => {
    appendField(end);
    if (column !== 12) throw new Error(`Expected 12 Tatoeba columns, received ${column}.`);
    output.push(lineEnding);
    column = 0;
    fieldStart = end + lineEnding.length;
  };

  for (let index = 0; index < tsv.length; index++) {
    const character = tsv[index]!;
    if (quoted) {
      if (character === "\"" && tsv[index + 1] === "\"") index++;
      else if (character === "\"") quoted = false;
      continue;
    }
    if (character === "\"" && index === fieldStart) {
      quoted = true;
    } else if (character === "\t") {
      appendField(index);
      output.push(character);
      fieldStart = index + 1;
    } else if (character === "\n") {
      finishRow(index, "\n");
    } else if (character === "\r" && tsv[index + 1] === "\n") {
      finishRow(index, "\r\n");
      index++;
    }
  }

  if (quoted) throw new Error("Unterminated quoted Tatoeba TSV field.");
  if (fieldStart < tsv.length) finishRow(tsv.length, "");
  return output.join("");
}
