import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('timeline_events', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('issue_id').references('id').inTable('issues').onDelete('CASCADE');
    table.enum('type', [
      'created',
      'updated',
      'status_changed',
      'assigned',
      'verified',
      'escalated',
      'resolved',
      'closed',
      'reopened',
      'comment_added',
      'attachment_added',
      'vote_added',
      'sla_breach',
      'duplicate_marked',
      'merged'
    ]).notNullable();
    table.string('title').notNullable();
    table.text('description');
    table.uuid('actor_id').references('id').inTable('users').onDelete('SET NULL');
    table.enum('actor_type', ['user', 'system', 'admin']).notNullable();
    table.jsonb('metadata').defaultTo('{}');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.boolean('is_public').defaultTo(true);
    table.string('old_status');
    table.string('new_status');
    table.string('old_priority');
    table.string('new_priority');
  });

  // Create indexes
  await knex.schema.alterTable('timeline_events', (table) => {
    table.index('issue_id');
    table.index('type');
    table.index('actor_id');
    table.index('actor_type');
    table.index('created_at');
    table.index('is_public');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('timeline_events');
}
