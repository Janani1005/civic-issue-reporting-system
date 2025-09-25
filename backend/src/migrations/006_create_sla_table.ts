import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('sla_rules', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.enum('category', [
      'infrastructure',
      'sanitation',
      'water',
      'electricity',
      'roads',
      'transport',
      'health',
      'education',
      'safety',
      'environment',
      'other'
    ]).notNullable();
    table.enum('priority', ['low', 'medium', 'high', 'urgent', 'critical']).notNullable();
    table.string('department').notNullable();
    table.integer('resolution_time_hours').notNullable();
    table.integer('escalation_time_hours').notNullable();
    table.boolean('is_active').defaultTo(true);
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.text('description');
    table.jsonb('escalation_actions').defaultTo('[]');
    table.integer('priority_order').defaultTo(0);
  });

  // Create indexes
  await knex.schema.alterTable('sla_rules', (table) => {
    table.index('category');
    table.index('priority');
    table.index('department');
    table.index('is_active');
    table.index('priority_order');
  });

  // Create unique constraint
  await knex.schema.alterTable('sla_rules', (table) => {
    table.unique(['category', 'priority', 'department']);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('sla_rules');
}
