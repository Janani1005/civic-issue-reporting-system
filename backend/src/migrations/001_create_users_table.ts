import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('users', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('email').unique().notNullable();
    table.string('phone').unique();
    table.string('first_name').notNullable();
    table.string('last_name').notNullable();
    table.enum('role', [
      'citizen',
      'admin',
      'moderator',
      'ngo',
      'rwa',
      'municipal_official',
      'verifier'
    ]).notNullable().defaultTo('citizen');
    table.boolean('is_verified').defaultTo(false);
    table.boolean('is_active').defaultTo(true);
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.timestamp('last_login_at');
    table.string('device_fingerprint');
    table.jsonb('location');
    table.string('password_hash');
    table.string('email_verification_token');
    table.string('password_reset_token');
    table.timestamp('password_reset_expires');
    table.jsonb('preferences');
    table.integer('reputation_score').defaultTo(0);
    table.string('avatar_url');
    table.string('organization_name');
    table.string('organization_type');
    table.boolean('consent_for_public_use').defaultTo(false);
    table.boolean('consent_for_data_processing').defaultTo(false);
    table.timestamp('consent_updated_at');
  });

  // Create indexes
  await knex.schema.alterTable('users', (table) => {
    table.index('email');
    table.index('phone');
    table.index('role');
    table.index('is_verified');
    table.index('is_active');
    table.index('device_fingerprint');
    table.index('created_at');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('users');
}
