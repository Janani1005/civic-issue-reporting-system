import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('audit_logs', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('user_id').references('id').inTable('users').onDelete('SET NULL');
    table.string('action').notNullable();
    table.string('resource').notNullable();
    table.string('resource_id').notNullable();
    table.jsonb('old_values');
    table.jsonb('new_values');
    table.string('ip_address').notNullable();
    table.string('user_agent');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.string('session_id');
    table.string('request_id');
    table.jsonb('metadata').defaultTo('{}');
  });

  // Create indexes
  await knex.schema.alterTable('audit_logs', (table) => {
    table.index('user_id');
    table.index('action');
    table.index('resource');
    table.index('resource_id');
    table.index('ip_address');
    table.index('created_at');
    table.index('session_id');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('audit_logs');
}
