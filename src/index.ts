import { startCli } from './chat/cli.js';

startCli().catch((error) => {
  console.error(error);
  process.exit(1);
});
