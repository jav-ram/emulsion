import { convert } from "./convert";
import { expose } from "./expose";

const [command, ...args] = process.argv.slice(2);

switch (command) {
  case "convert":
    let [convertInput, convertOutput] = args;
    convert(convertInput, convertOutput);
    break;
  case "expose":
    let [exposeInput, exposeStockPath, exposeOutput] = args;
    expose(exposeInput, exposeStockPath, exposeOutput);
    break;
  default:
    console.error("usage: emulsion convert <input> <output>");
    process.exitCode = 2;
}