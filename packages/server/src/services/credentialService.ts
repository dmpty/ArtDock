import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { CredentialSummary } from '@artdock/shared';
import type { AppEventBus } from './eventBus.js';

interface CredentialRow {
  id: string;
  key: string;
  group_name: string;
  description: string;
  mcp_visible: number;
  iv: string;
  auth_tag: string;
  ciphertext: string;
  value_preview: string;
  created_at: string;
  updated_at: string;
}

function maskSecret(val: string): string {
  if (!val) return '';
  if (val.length <= 4) return '••••';
  if (val.length <= 10) return `${val.slice(0, 2)}••••${val.slice(-2)}`;
  return `${val.slice(0, 4)}••••••${val.slice(-4)}`;
}

/**
 * Pure Key-Value credential vault encrypted at rest with AES-256-GCM.
 * Intentionally provides NO third-party API calling tools.
 */
export class CredentialService {
  private readonly masterKey: Buffer;

  constructor(
    private readonly db: DatabaseSync,
    keyPath: string,
    private readonly eventBus: AppEventBus
  ) {
    this.masterKey = this.loadOrCreateKey(keyPath);
  }

  private loadOrCreateKey(keyPath: string): Buffer {
    if (fs.existsSync(keyPath)) {
      const hex = fs.readFileSync(keyPath, 'utf8').trim();
      const buf = Buffer.from(hex, 'hex');
      if (buf.length === 32) return buf;
    }
    fs.mkdirSync(path.dirname(keyPath), { recursive: true });
    const key = crypto.randomBytes(32);
    fs.writeFileSync(keyPath, key.toString('hex'), { mode: 0o600 });
    return key;
  }

  private encrypt(plaintext: string): { iv: string; authTag: string; ciphertext: string } {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.masterKey, iv);
    const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return {
      iv: iv.toString('base64'),
      authTag: authTag.toString('base64'),
      ciphertext: enc.toString('base64'),
    };
  }

  private decrypt(ivB64: string, authTagB64: string, ciphertextB64: string): string {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      this.masterKey,
      Buffer.from(ivB64, 'base64')
    );
    decipher.setAuthTag(Buffer.from(authTagB64, 'base64'));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(ciphertextB64, 'base64')),
      decipher.final(),
    ]);
    return dec.toString('utf8');
  }

  private mapSummary(r: CredentialRow): CredentialSummary {
    return {
      id: r.id,
      key: r.key,
      groupName: r.group_name,
      description: r.description,
      mcpVisible: Boolean(r.mcp_visible),
      maskedValue: r.value_preview,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  public listCredentials(): CredentialSummary[] {
    const rows = this.db
      .prepare('SELECT * FROM credentials ORDER BY group_name ASC, key ASC')
      .all() as unknown as CredentialRow[];
    return rows.map((r) => this.mapSummary(r));
  }

  public listCredentialsForMcp(): Array<{
    key: string;
    groupName: string;
    description: string;
    updatedAt: string;
  }> {
    const rows = this.db
      .prepare(
        'SELECT key, group_name, description, updated_at FROM credentials WHERE mcp_visible = 1 ORDER BY group_name ASC, key ASC'
      )
      .all() as Array<{ key: string; group_name: string; description: string; updated_at: string }>;
    return rows.map((r) => ({
      key: r.key,
      groupName: r.group_name,
      description: r.description,
      updatedAt: r.updated_at,
    }));
  }

  public revealById(id: string): { key: string; value: string } {
    const row = this.db.prepare('SELECT * FROM credentials WHERE id = ?').get(id) as unknown as
      | CredentialRow
      | undefined;
    if (!row) throw new Error(`凭证不存在: ${id}`);
    return {
      key: row.key,
      value: this.decrypt(row.iv, row.auth_tag, row.ciphertext),
    };
  }

  public getForMcp(key: string): { key: string; value: string; groupName: string; description: string } {
    const row = this.db
      .prepare('SELECT * FROM credentials WHERE key = ?')
      .get(key.trim()) as unknown as CredentialRow | undefined;
    if (!row) {
      throw new Error(`未找到凭证 Key: ${key}`);
    }
    if (!row.mcp_visible) {
      throw new Error(`凭证 Key「${key}」已禁止通过 MCP 读取`);
    }
    return {
      key: row.key,
      value: this.decrypt(row.iv, row.auth_tag, row.ciphertext),
      groupName: row.group_name,
      description: row.description,
    };
  }

  public createCredential(input: {
    key: string;
    value: string;
    groupName?: string;
    description?: string;
    mcpVisible?: boolean;
  }): CredentialSummary {
    const cleanKey = input.key.trim();
    if (!cleanKey) throw new Error('Key 名称不能为空');
    const existing = this.db.prepare('SELECT id FROM credentials WHERE key = ?').get(cleanKey);
    if (existing) throw new Error(`Key「${cleanKey}」已存在`);

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const enc = this.encrypt(input.value);
    const preview = maskSecret(input.value);

    this.db
      .prepare(
        `INSERT INTO credentials (id, key, group_name, description, mcp_visible, iv, auth_tag, ciphertext, value_preview, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        cleanKey,
        input.groupName?.trim() || '通用',
        input.description?.trim() || '',
        input.mcpVisible === false ? 0 : 1,
        enc.iv,
        enc.authTag,
        enc.ciphertext,
        preview,
        now,
        now
      );

    this.eventBus.emit({
      type: 'credential:changed',
      actor: 'user',
      targetId: id,
      summary: `新增凭证「${cleanKey}」`,
    });

    const row = this.db.prepare('SELECT * FROM credentials WHERE id = ?').get(id) as unknown as CredentialRow;
    return this.mapSummary(row);
  }

  public updateCredential(
    id: string,
    patch: {
      key?: string;
      value?: string;
      groupName?: string;
      description?: string;
      mcpVisible?: boolean;
    }
  ): CredentialSummary {
    const existing = this.db.prepare('SELECT * FROM credentials WHERE id = ?').get(id) as unknown as
      | CredentialRow
      | undefined;
    if (!existing) throw new Error(`凭证不存在: ${id}`);

    const cleanKey = patch.key !== undefined ? patch.key.trim() : existing.key;
    if (!cleanKey) throw new Error('Key 名称不能为空');
    if (cleanKey !== existing.key) {
      const dup = this.db.prepare('SELECT id FROM credentials WHERE key = ?').get(cleanKey);
      if (dup) throw new Error(`Key「${cleanKey}」已存在`);
    }

    const groupName = patch.groupName !== undefined ? patch.groupName.trim() || '通用' : existing.group_name;
    const description =
      patch.description !== undefined ? patch.description.trim() : existing.description;
    const mcpVisible =
      patch.mcpVisible !== undefined ? (patch.mcpVisible ? 1 : 0) : existing.mcp_visible;

    let iv = existing.iv;
    let authTag = existing.auth_tag;
    let ciphertext = existing.ciphertext;
    let preview = existing.value_preview;
    if (patch.value !== undefined) {
      const enc = this.encrypt(patch.value);
      iv = enc.iv;
      authTag = enc.authTag;
      ciphertext = enc.ciphertext;
      preview = maskSecret(patch.value);
    }

    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE credentials
         SET key = ?, group_name = ?, description = ?, mcp_visible = ?, iv = ?, auth_tag = ?, ciphertext = ?, value_preview = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(cleanKey, groupName, description, mcpVisible, iv, authTag, ciphertext, preview, now, id);

    this.eventBus.emit({
      type: 'credential:changed',
      actor: 'user',
      targetId: id,
      summary: `更新凭证「${cleanKey}」`,
    });

    const row = this.db.prepare('SELECT * FROM credentials WHERE id = ?').get(id) as unknown as CredentialRow;
    return this.mapSummary(row);
  }

  public deleteCredential(id: string): void {
    const existing = this.db.prepare('SELECT key FROM credentials WHERE id = ?').get(id) as
      | { key: string }
      | undefined;
    if (!existing) throw new Error(`凭证不存在: ${id}`);
    this.db.prepare('DELETE FROM credentials WHERE id = ?').run(id);
    this.eventBus.emit({
      type: 'credential:changed',
      actor: 'user',
      targetId: id,
      summary: `删除凭证「${existing.key}」`,
    });
  }
}
