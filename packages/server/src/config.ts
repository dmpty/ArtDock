import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// packages/server/src -> repo root is ../../../
export const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

export interface ServerConfig {
  host: string;
  port: number;
  dataDir: string;
  dbPath: string;
  libraryDir: string;
  trashDir: string;
  keyPath: string;
  webDistDir: string;
}

export function loadConfig(overrides?: Partial<ServerConfig>): ServerConfig {
  const dataDir = path.resolve(
    overrides?.dataDir ?? process.env.ARTDOCK_DATA_DIR ?? path.join(REPO_ROOT, 'data')
  );
  const libraryDir = path.join(dataDir, 'library');
  const trashDir = path.join(dataDir, 'trash');
  const dbPath = overrides?.dbPath ?? path.join(dataDir, 'artdock.db');
  const keyPath = overrides?.keyPath ?? path.join(dataDir, 'master.key');
  const webDistDir =
    overrides?.webDistDir ?? path.join(REPO_ROOT, 'packages', 'web', 'dist');

  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(libraryDir, { recursive: true });
  fs.mkdirSync(trashDir, { recursive: true });

  return {
    host: overrides?.host ?? process.env.ARTDOCK_HOST ?? '127.0.0.1',
    port: overrides?.port ?? Number(process.env.ARTDOCK_PORT ?? 3840),
    dataDir,
    dbPath,
    libraryDir,
    trashDir,
    keyPath,
    webDistDir,
  };
}
