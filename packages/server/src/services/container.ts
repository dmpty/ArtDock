import type { ServerConfig } from '../config.js';
import { ArtDockDatabase } from '../db/database.js';
import { AppEventBus } from './eventBus.js';
import { CategoryService } from './categoryService.js';
import { AssetService } from './assetService.js';
import { FolderService } from './folderService.js';
import { ArtboardService } from './artboardService.js';
import { CredentialService } from './credentialService.js';
import { IntegrationService } from './integrationService.js';
import { AutoIngestService } from './autoIngestService.js';

export interface ServiceContainer {
  config: ServerConfig;
  database: ArtDockDatabase;
  eventBus: AppEventBus;
  categories: CategoryService;
  assets: AssetService;
  folders: FolderService;
  artboards: ArtboardService;
  credentials: CredentialService;
  integrations: IntegrationService;
  autoIngest: AutoIngestService;
  close(): void;
}

export function createServiceContainer(
  config: ServerConfig,
  options?: { externalNotifyUrl?: string; integrationHomeDir?: string; startAutoIngest?: boolean }
): ServiceContainer {
  const database = new ArtDockDatabase(config.dbPath);
  const eventBus = new AppEventBus(options?.externalNotifyUrl);
  const categories = new CategoryService(database.db, eventBus);
  const assets = new AssetService(database.db, config, eventBus);
  const folders = new FolderService(database.db, eventBus);
  const artboards = new ArtboardService(database.db, eventBus);
  const credentials = new CredentialService(database.db, config.keyPath, eventBus);
  const integrations = new IntegrationService(config, { homeDir: options?.integrationHomeDir });
  const autoIngest = new AutoIngestService(config, assets, folders, {
    homeDir: options?.integrationHomeDir,
    startWatcher: Boolean(options?.startAutoIngest),
  });

  return {
    config,
    database,
    eventBus,
    categories,
    assets,
    folders,
    artboards,
    credentials,
    integrations,
    autoIngest,
    close() {
      autoIngest.stop();
      database.close();
    },
  };
}
