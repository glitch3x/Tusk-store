import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const isWin = process.platform === 'win32';
const pnpmCmd = isWin ? 'pnpm.cmd' : 'pnpm';

function launch(name, args) {
  const child = spawn(pnpmCmd, args, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: isWin,
  });
  child.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });
  return child;
}

console.log('Starting Tusk Storage/Indexer/Runner (:4001) and Frontend (:5173)...');
const indexer = launch('indexer', ['--dir', 'indexer', 'start']);
const frontend = launch('frontend', ['--dir', 'front end', 'dev']);

function shutdown() {
  indexer.kill('SIGINT');
  frontend.kill('SIGINT');
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
