import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('escalation_rules', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('name').notNullable();
    table.jsonb('conditions').notNullable();
    table.jsonb('actions').notNullable();
    table.boolean('is_active').defaultTo(true);
    table.integer('priority').defaultTo(0);
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.text('description');
    table.string('created_by').references('id').inTable('users').onDelete('SET NULL');
    table.jsonb('metadata').defaultTo('{}');
  });

  // Create indexes
  await knex.schema.alterTable('escalation_rules', (table) => {
    table.index('is_active');
    table.index('priority');
    table.index('created_at');
    table.index('created_by');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('escalation_rules');
}
