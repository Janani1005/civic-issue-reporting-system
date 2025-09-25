import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('community_votes', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('issue_id').references('id').inTable('issues').onDelete('CASCADE');
    table.uuid('voter_id').references('id').inTable('users').onDelete('CASCADE');
    table.enum('voter_type', ['citizen', 'ngo', 'rwa', 'verifier']).notNullable();
    table.enum('vote_type', ['severity', 'legitimacy', 'priority']).notNullable();
    table.integer('value').notNullable(); // 1-5 scale
    table.text('comment');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.boolean('is_verified').defaultTo(false);
    table.uuid('verified_by').references('id').inTable('users').onDelete('SET NULL');
    table.timestamp('verified_at');
  });

  // Create indexes
  await knex.schema.alterTable('community_votes', (table) => {
    table.index('issue_id');
    table.index('voter_id');
    table.index('voter_type');
    table.index('vote_type');
    table.index('created_at');
    table.index('is_verified');
  });

  // Create unique constraint to prevent duplicate votes
  await knex.schema.alterTable('community_votes', (table) => {
    table.unique(['issue_id', 'voter_id', 'vote_type']);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('community_votes');
}
