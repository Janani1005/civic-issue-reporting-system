import { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('issues', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('title').notNullable();
    table.text('description').notNullable();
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
    table.string('subcategory');
    table.enum('priority', ['low', 'medium', 'high', 'urgent', 'critical'])
      .notNullable().defaultTo('medium');
    table.enum('status', [
      'reported',
      'verified',
      'in_progress',
      'resolved',
      'closed',
      'reopened',
      'escalated',
      'duplicate',
      'invalid'
    ]).notNullable().defaultTo('reported');
    
    // Location data with PostGIS
    table.specificType('location', 'geometry(Point, 4326)').notNullable();
    table.string('address').notNullable();
    table.string('ward');
    table.string('zone');
    
    // User references
    table.uuid('reporter_id').references('id').inTable('users').onDelete('CASCADE');
    table.uuid('assigned_to').references('id').inTable('users').onDelete('SET NULL');
    table.string('department');
    
    // Privacy and consent
    table.boolean('is_public').defaultTo(true);
    table.boolean('is_anonymous').defaultTo(false);
    table.boolean('consent_for_public_use').defaultTo(false);
    
    // Timestamps
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());
    table.timestamp('reported_at').defaultTo(knex.fn.now());
    table.timestamp('verified_at');
    table.timestamp('escalated_at');
    table.timestamp('resolved_at');
    table.timestamp('closed_at');
    table.timestamp('estimated_resolution_date');
    table.timestamp('actual_resolution_date');
    
    // Additional fields
    table.jsonb('tags').defaultTo('[]');
    table.string('hash').notNullable(); // For deduplication
    table.uuid('duplicate_of').references('id').inTable('issues').onDelete('SET NULL');
    table.uuid('merged_into').references('id').inTable('issues').onDelete('SET NULL');
    table.integer('sla_breach_count').defaultTo(0);
    table.integer('escalation_level').defaultTo(0);
    table.integer('community_vote_count').defaultTo(0);
    table.decimal('community_severity_score', 3, 2).defaultTo(0);
    table.decimal('community_legitimacy_score', 3, 2).defaultTo(0);
    table.jsonb('metadata').defaultTo('{}');
  });

  // Create indexes
  await knex.schema.alterTable('issues', (table) => {
    table.index('reporter_id');
    table.index('assigned_to');
    table.index('category');
    table.index('priority');
    table.index('status');
    table.index('department');
    table.index('created_at');
    table.index('reported_at');
    table.index('hash');
    table.index('duplicate_of');
    table.index('merged_into');
    table.index('sla_breach_count');
    table.index('escalation_level');
    table.index('is_public');
    table.index('is_anonymous');
  });

  // Create spatial index for location
  await knex.raw('CREATE INDEX idx_issues_location ON issues USING GIST (location)');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('issues');
}
