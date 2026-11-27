import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
export const events = sqliteTable('events', { id: text('id').primaryKey(), owner: text('owner').notNull(), title: text('title').notNull(), data: text('data').notNull(), revision: integer('revision').notNull().default(0) });
