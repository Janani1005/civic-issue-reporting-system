import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('issue_attachments', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('issue_id').references('id').inTable('issues').onDelete('CASCADE');
    table.string('filename').notNullable();
    table.string('original_name').notNullable();
    table.string('mime_type').notNullable();
    table.bigInteger('size').notNullable();
    table.string('url').notNullable();
    table.string('thumbnail_url');
    table.boolean('is_redacted').defaultTo(false);
    table.string('redacted_url');
    table.string('hash').notNullable();
    table.timestamp('uploaded_at').defaultTo(knex.fn.now());
    table.jsonb('metadata').defaultTo('{}');
    table.jsonb('redaction_data').defaultTo('{}');
    table.boolean('is_processed').defaultTo(false);
    table.string('processing_status').defaultTo('pending');
    table.text('processing_error');
  });

  // Create indexes
  await knex.schema.alterTable('issue_attachments', (table) => {
    table.index('issue_id');
    table.index('hash');
    table.index('mime_type');
    table.index('is_redacted');
    table.index('is_processed');
    table.index('uploaded_at');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('issue_attachments');
}
