import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('oauth_authorization_codes', (t) => {
    t.uuid('id').primary();
    t.string('code').notNullable().unique();
    t.uuid('client_id').references('id').inTable('oauth_clients').onDelete('CASCADE');
    t.uuid('user_id').references('id').inTable('users').onDelete('CASCADE');
    t.string('redirect_uri').notNullable();
    t.string('scope').nullable();
    t.timestamp('expires_at').notNullable();
    t.timestamp('created_at').defaultTo(knex.fn.now());
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('oauth_authorization_codes');
}


