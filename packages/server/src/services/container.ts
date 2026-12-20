import type { ServerConfig } from '../config.js';
import { ArtDockDatabase } from '../db/database.js';
import { AppEventBus } from './eventBus.js';
import { CategoryService } from './categoryService.js';
import { AssetService } from './assetService.js';
import { FolderService } from './folderService.js';
import { ArtboardService } from './artboardService.js';
import { CredentialService } from './credentialService.js';

export interface ServiceContainer {
  config: ServerConfig;
  database: ArtDockDatabase;
  eventBus: AppEventBus;
  categories: CategoryService;
  assets: AssetService;
  folders: FolderService;
  artboards: ArtboardService;
  credentials: CredentialService;
  close(): void;
}

export function createServiceContainer(
  config: ServerConfig,
  options?: { externalNotifyUrl?: string }
): ServiceContainer {
  const database = new ArtDockDatabase(config.dbPath);
  const eventBus = new AppEventBus(options?.externalNotifyUrl);
  const categories = new CategoryService(database.db, eventBus);
  const assets = new AssetService(database.db, config, eventBus);
  const folders = new FolderService(database.db, eventBus);
  const artboards = new ArtboardService(database.db, eventBus);
  const credentials = new CredentialService(database.db, config.keyPath, eventBus);

  return {
    config,
    database,
    eventBus,
    categories,
    assets,
    folders,
    artboards,
    credentials,
    close() {
      database.close();
    },
  };
}
