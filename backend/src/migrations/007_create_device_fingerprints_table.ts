import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('device_fingerprints', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('user_id').references('id').inTable('users').onDelete('SET NULL');
    table.string('fingerprint').notNullable();
    table.string('user_agent').notNullable();
    table.string('screen_resolution');
    table.string('timezone');
    table.string('language');
    table.string('platform');
    table.boolean('cookie_enabled').defaultTo(true);
    table.boolean('do_not_track').defaultTo(false);
    table.jsonb('plugins').defaultTo('[]');
    table.jsonb('fonts').defaultTo('[]');
    table.string('canvas_fingerprint');
    table.string('webgl_fingerprint');
    table.string('audio_fingerprint');
    table.string('ip_address').notNullable();
    table.specificType('location', 'geometry(Point, 4326)');
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('last_seen_at').defaultTo(knex.fn.now());
    table.boolean('is_blocked').defaultTo(false);
    table.decimal('risk_score', 3, 2).defaultTo(0);
    table.jsonb('metadata').defaultTo('{}');
    table.integer('submission_count').defaultTo(0);
    table.timestamp('first_seen_at').defaultTo(knex.fn.now());
  });

  // Create indexes
  await knex.schema.alterTable('device_fingerprints', (table) => {
    table.index('user_id');
    table.index('fingerprint');
    table.index('ip_address');
    table.index('is_blocked');
    table.index('risk_score');
    table.index('last_seen_at');
    table.index('created_at');
  });

  // Create spatial index for location
  await knex.raw('CREATE INDEX idx_device_fingerprints_location ON device_fingerprints USING GIST (location)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('device_fingerprints');
}
