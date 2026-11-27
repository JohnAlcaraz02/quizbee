import { pgTable, text, integer, timestamp } from 'drizzle-orm/pg-core';
export const events = pgTable('events', { id: text('id').primaryKey(), owner: text('owner').notNull(), title: text('title').notNull(), data: text('data').notNull(), revision: integer('revision').notNull().default(0), createdAt: timestamp('created_at', {withTimezone:true}).notNull().defaultNow() });
