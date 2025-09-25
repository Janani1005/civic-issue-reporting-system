import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('notifications', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('user_id').references('id').inTable('users').onDelete('CASCADE');
    table.enum('type', [
      'issue_created',
      'issue_updated',
      'issue_resolved',
      'issue_escalated',
      'comment_added',
      'vote_added',
      'sla_breach',
      'verification_request',
      'assignment',
      'system_alert'
    ]).notNullable();
    table.string('title').notNullable();
    table.text('message').notNullable();
    table.jsonb('data').defaultTo('{}');
    table.boolean('is_read').defaultTo(false);
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('read_at');
    table.timestamp('expires_at');
    table.string('priority').defaultTo('normal'); // low, normal, high, urgent
    table.jsonb('delivery_channels').defaultTo('["in_app"]'); // in_app, email, sms, push
    table.boolean('is_sent').defaultTo(false);
    table.timestamp('sent_at');
    table.text('delivery_error');
  });

  // Create indexes
  await knex.schema.alterTable('notifications', (table) => {
    table.index('user_id');
    table.index('type');
    table.index('is_read');
    table.index('created_at');
    table.index('expires_at');
    table.index('priority');
    table.index('is_sent');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('notifications');
}
