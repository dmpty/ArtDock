import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_SUBCATEGORIES } from '@artdock/shared';

export class ArtDockDatabase {
  public readonly db: DatabaseSync;

  constructor(dbPath: string) {
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.migrate();
    this.seedSubcategories();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS subcategories (
        id TEXT PRIMARY KEY,
        major_category TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        is_builtin INTEGER NOT NULL DEFAULT 0,
        is_hidden INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 100
      );

      CREATE TABLE IF NOT EXISTS assets (
        id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        original_filename TEXT NOT NULL,
        ext TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_size INTEGER NOT NULL DEFAULT 0,
        sha256 TEXT NOT NULL DEFAULT '',
        storage_mode TEXT NOT NULL,
        file_path TEXT NOT NULL,
        managed_filename TEXT,
        major_category TEXT NOT NULL,
        subcategory_id TEXT NOT NULL,
        width INTEGER,
        height INTEGER,
        duration_sec REAL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        provenance_json TEXT NOT NULL DEFAULT '{}',
        copyright_json TEXT NOT NULL DEFAULT '{}',
        extra_json TEXT NOT NULL DEFAULT '{}',
        is_trashed INTEGER NOT NULL DEFAULT 0,
        trashed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_assets_major_sub ON assets(major_category, subcategory_id, is_trashed);
      CREATE INDEX IF NOT EXISTS idx_assets_trashed ON assets(is_trashed);
      CREATE INDEX IF NOT EXISTS idx_assets_sha256 ON assets(sha256, is_trashed);

      CREATE TABLE IF NOT EXISTS asset_references (
        source_asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
        derived_asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
        relation_note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        PRIMARY KEY (source_asset_id, derived_asset_id)
      );

      CREATE INDEX IF NOT EXISTS idx_asset_ref_source ON asset_references(source_asset_id);
      CREATE INDEX IF NOT EXISTS idx_asset_ref_derived ON asset_references(derived_asset_id);

      CREATE TABLE IF NOT EXISTS virtual_folders (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        parent_id TEXT REFERENCES virtual_folders(id) ON DELETE SET NULL,
        color TEXT NOT NULL DEFAULT '#6366f1',
        description TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS folder_assets (
        folder_id TEXT NOT NULL REFERENCES virtual_folders(id) ON DELETE CASCADE,
        asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
        added_at TEXT NOT NULL,
        PRIMARY KEY (folder_id, asset_id)
      );

      CREATE INDEX IF NOT EXISTS idx_folder_assets_asset ON folder_assets(asset_id);

      CREATE TABLE IF NOT EXISTS artboard_projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        parent_id TEXT REFERENCES artboard_projects(id) ON DELETE SET NULL,
        description TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS artboards (
        id TEXT PRIMARY KEY,
        project_id TEXT REFERENCES artboard_projects(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        width INTEGER NOT NULL DEFAULT 1920,
        height INTEGER NOT NULL DEFAULT 1080,
        background_color TEXT NOT NULL DEFAULT '#0f172a',
        layers_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS artboard_snapshots (
        id TEXT PRIMARY KEY,
        artboard_id TEXT NOT NULL REFERENCES artboards(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        width INTEGER NOT NULL,
        height INTEGER NOT NULL,
        background_color TEXT NOT NULL,
        layers_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS credentials (
        id TEXT PRIMARY KEY,
        key TEXT NOT NULL UNIQUE,
        group_name TEXT NOT NULL DEFAULT '通用',
        description TEXT NOT NULL DEFAULT '',
        mcp_visible INTEGER NOT NULL DEFAULT 1,
        iv TEXT NOT NULL,
        auth_tag TEXT NOT NULL,
        ciphertext TEXT NOT NULL,
        value_preview TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    // Backward-compatible column migration for existing databases
    const folderCols = this.db.prepare('PRAGMA table_info(virtual_folders)').all() as Array<{
      name: string;
    }>;
    if (!folderCols.some((c) => c.name === 'sort_order')) {
      this.db.exec('ALTER TABLE virtual_folders ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;');
      const existing = this.db
        .prepare('SELECT id FROM virtual_folders ORDER BY name ASC, created_at ASC')
        .all() as Array<{ id: string }>;
      const updateStmt = this.db.prepare('UPDATE virtual_folders SET sort_order = ? WHERE id = ?');
      existing.forEach((row, idx) => updateStmt.run((idx + 1) * 10, row.id));
    }
  }

  private seedSubcategories(): void {
    const insert = this.db.prepare(`
      INSERT OR IGNORE INTO subcategories (id, major_category, name, description, is_builtin, is_hidden, sort_order)
      VALUES (?, ?, ?, ?, 1, 0, ?)
    `);
    for (const sub of DEFAULT_SUBCATEGORIES) {
      insert.run(sub.id, sub.majorCategory, sub.name, sub.description, sub.sortOrder);
    }
  }

  public close(): void {
    this.db.close();
  }
}
