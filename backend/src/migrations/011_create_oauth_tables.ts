import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('oauth_clients', (t) => {
    t.uuid('id').primary();
    t.string('name').notNullable();
    t.string('client_id').notNullable().unique();
    t.string('client_secret').notNullable();
    t.string('redirect_uris').notNullable();
    t.string('grants').notNullable(); // e.g. client_credentials, authorization_code, refresh_token
    t.boolean('is_active').notNullable().defaultTo(true);
    t.timestamp('created_at').defaultTo(knex.fn.now());
    t.timestamp('updated_at').defaultTo(knex.fn.now());
  });

  await knex.schema.createTable('oauth_tokens', (t) => {
    t.uuid('id').primary();
    t.string('access_token').notNullable().unique();
    t.string('refresh_token').nullable().unique();
    t.uuid('client_id').references('id').inTable('oauth_clients').onDelete('CASCADE');
    t.uuid('user_id').nullable().references('id').inTable('users').onDelete('SET NULL');
    t.string('scope').nullable();
    t.timestamp('expires_at').notNullable();
    t.timestamp('created_at').defaultTo(knex.fn.now());
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('oauth_tokens');
  await knex.schema.dropTableIfExists('oauth_clients');
}


