import { getDatabase } from '@/db/client';
import type { Category, Subcategory } from '@/types/models';
import { generateUUID, nowIso } from '@/utils/id';
import { enqueueSyncOperation } from './syncHelper';

interface RawCategoryRow {
  id: string;
  name: string;
  gujarati_name: string;
  slug: string;
  kind: Category['kind'];
  color: string;
  icon: string;
  sort_order: number;
  is_default: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  version: number;
  sync_status: Category['syncStatus'];
  cloud_file_id: string | null;
  cloud_revision: string | null;
  checksum: string | null;
}

function mapCategory(row: RawCategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    gujaratiName: row.gujarati_name,
    slug: row.slug,
    kind: row.kind,
    color: row.color,
    icon: row.icon,
    sortOrder: row.sort_order,
    isDefault: Boolean(row.is_default),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    version: row.version,
    syncStatus: row.sync_status,
    cloudFileId: row.cloud_file_id,
    cloudRevision: row.cloud_revision,
    checksum: row.checksum,
  };
}

export const categoryRepo = {
  async listCategories(kind?: Category['kind']): Promise<Category[]> {
    const db = await getDatabase();
    const rows = kind
      ? await db.getAllAsync<RawCategoryRow>(
          'SELECT * FROM categories WHERE deleted_at IS NULL AND kind = ? ORDER BY sort_order ASC, name ASC',
          [kind]
        )
      : await db.getAllAsync<RawCategoryRow>(
          'SELECT * FROM categories WHERE deleted_at IS NULL ORDER BY kind ASC, sort_order ASC, name ASC'
        );
    return rows.map(mapCategory);
  },

  async createCategory(input: {
    name: string;
    gujaratiName?: string;
    kind: Category['kind'];
    color?: string;
    icon?: string;
  }): Promise<Category> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const slug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || id.slice(0, 8);
    const cat: Category = {
      id,
      name: input.name.trim(),
      gujaratiName: (input.gujaratiName ?? input.name).trim(),
      slug,
      kind: input.kind,
      color: input.color ?? '#D97706',
      icon: input.icon ?? 'folder',
      sortOrder: 99,
      isDefault: false,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
      syncStatus: 'pending',
      cloudFileId: null,
      cloudRevision: null,
      checksum: null,
    };

    const checksum = await enqueueSyncOperation({
      entityType: 'category',
      entityId: id,
      operationType: 'CREATE',
      payload: cat,
      targetFolderKey: 'database.categories',
    });
    cat.checksum = checksum;

    await db.runAsync(
      `INSERT INTO categories (id, name, gujarati_name, slug, kind, color, icon, sort_order, is_default, created_at, updated_at, version, sync_status, checksum)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 1, 'pending', ?)`,
      [cat.id, cat.name, cat.gujaratiName, cat.slug, cat.kind, cat.color, cat.icon, cat.sortOrder, ts, ts, checksum]
    );
    return cat;
  },

  async deleteCategory(id: string): Promise<void> {
    const db = await getDatabase();
    const ts = nowIso();
    await db.runAsync(
      `UPDATE categories SET deleted_at = ?, updated_at = ?, version = version + 1, sync_status = 'pending' WHERE id = ?`,
      [ts, ts, id]
    );
    await enqueueSyncOperation({
      entityType: 'category',
      entityId: id,
      operationType: 'DELETE',
      payload: { id, deletedAt: ts },
      targetFolderKey: 'database.categories',
    });
  },

  async listSubcategories(categoryId?: string): Promise<Subcategory[]> {
    const db = await getDatabase();
    const rows = categoryId
      ? await db.getAllAsync<{
          id: string;
          category_id: string;
          name: string;
          gujarati_name: string;
          sort_order: number;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
          version: number;
          sync_status: Subcategory['syncStatus'];
          cloud_file_id: string | null;
          cloud_revision: string | null;
          checksum: string | null;
        }>('SELECT * FROM subcategories WHERE deleted_at IS NULL AND category_id = ? ORDER BY sort_order ASC', [categoryId])
      : await db.getAllAsync<{
          id: string;
          category_id: string;
          name: string;
          gujarati_name: string;
          sort_order: number;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
          version: number;
          sync_status: Subcategory['syncStatus'];
          cloud_file_id: string | null;
          cloud_revision: string | null;
          checksum: string | null;
        }>('SELECT * FROM subcategories WHERE deleted_at IS NULL ORDER BY sort_order ASC');

    return rows.map((r) => ({
      id: r.id,
      categoryId: r.category_id,
      name: r.name,
      gujaratiName: r.gujarati_name,
      sortOrder: r.sort_order,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      deletedAt: r.deleted_at,
      version: r.version,
      syncStatus: r.sync_status,
      cloudFileId: r.cloud_file_id,
      cloudRevision: r.cloud_revision,
      checksum: r.checksum,
    }));
  },

  async createSubcategory(categoryId: string, name: string, gujaratiName?: string): Promise<Subcategory> {
    const db = await getDatabase();
    const id = generateUUID();
    const ts = nowIso();
    const sub: Subcategory = {
      id,
      categoryId,
      name: name.trim(),
      gujaratiName: (gujaratiName ?? name).trim(),
      sortOrder: 0,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
      version: 1,
      syncStatus: 'pending',
      cloudFileId: null,
      cloudRevision: null,
      checksum: null,
    };
    const checksum = await enqueueSyncOperation({
      entityType: 'subcategory',
      entityId: id,
      operationType: 'CREATE',
      payload: sub,
      targetFolderKey: 'database.categories',
    });
    sub.checksum = checksum;
    await db.runAsync(
      `INSERT INTO subcategories (id, category_id, name, gujarati_name, sort_order, created_at, updated_at, version, sync_status, checksum)
       VALUES (?, ?, ?, ?, 0, ?, ?, 1, 'pending', ?)`,
      [sub.id, sub.categoryId, sub.name, sub.gujaratiName, ts, ts, checksum]
    );
    return sub;
  },
};
