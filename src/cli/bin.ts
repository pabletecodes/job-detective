import { spawn } from "node:child_process";
import { runCli } from "./cli.js";

process.exitCode = await runCli(process.argv.slice(2), {
  env: process.env,
  cwd: process.cwd(),
  print: (line) => console.log(line),
  openPage: (file) => {
    const [command, ...args] =
      process.platform === "darwin" ? ["open"] : process.platform === "win32" ? ["cmd", "/c", "start", ""] : ["xdg-open"];
    spawn(command!, [...args, file], { detached: true, stdio: "ignore" })
      .on("error", () => console.log(`Could not open ${file}`))
      .unref();
  },
});
