// CLI entrypoint for PersonaMemory local runtime commands.
import { runLocalDevCli } from "./local-dev";

if (process.argv[1]?.endsWith("cli.ts") === true) {
  await runLocalDevCli(process.argv.slice(2));
}
