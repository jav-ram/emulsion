import { convert } from "./convert";

const [command, input, output] = process.argv.slice(2);

if (command === "convert" && input && output) {
  convert(input, output);
} else {
  console.error("usage: emulsion convert <input> <output>");
  process.exitCode = 2;
}