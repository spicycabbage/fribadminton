import postgres from 'postgres';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  // We intentionally don't throw at import-time to avoid build breaks without envs
  // API routes will error if this is missing when called.
}

const useTransactionPooler = Boolean(databaseUrl && /:6543(?:\/|$|\?)/.test(databaseUrl));

export const sql = databaseUrl
  ? postgres(databaseUrl, {
      max: 1,
      ssl: 'require',
      prepare: !useTransactionPooler,
    })
  : ((() => {
      throw new Error('DATABASE_URL not set');
    }) as any);

let schemaReady: Promise<void> | null = null;

export function ensureSchema(): Promise<void> {
  if (schemaReady) return schemaReady;
  schemaReady = (async () => {
    const existing = await sql`select to_regclass('public.tournaments') as tournaments`;
    if (existing[0]?.tournaments) return;

    await sql`create table if not exists tournaments (
      id text primary key,
      access_code text not null,
      date text not null,
      current_round int not null default 1,
      is_finalized boolean not null default false,
      type text not null default 'weekly',
      created_at timestamptz not null default now()
    )`;

    await sql`create table if not exists players (
      tournament_id text not null,
      id int not null,
      name text not null,
      total_score int not null default 0,
      team_id int not null default 1,
      primary key (tournament_id, id),
      foreign key (tournament_id) references tournaments(id) on delete cascade
    )`;

    await sql`create table if not exists matches (
      tournament_id text not null,
      id int not null,
      round int not null,
      team_a_p1 int not null,
      team_a_p2 int not null,
      team_b_p1 int not null,
      team_b_p2 int not null,
      score_a int,
      score_b int,
      completed boolean not null default false,
      winner_team text,
      court int not null default 1,
      team_a_id int not null default 1,
      team_b_id int not null default 2,
      primary key (tournament_id, id),
      foreign key (tournament_id) references tournaments(id) on delete cascade
    )`;
    
    // Add winner_team column if it doesn't exist (for existing databases)
    try {
      await sql`alter table matches add column if not exists winner_team text`;
    } catch (e) {
      // Column might already exist, ignore error
    }

    try {
      await sql`alter table tournaments add column if not exists type text not null default 'weekly'`;
    } catch (e) {
      // Column might already exist, ignore error
    }

    // Names compare case-insensitively. The trigger keeps the stored spelling
    // on the most common existing form ("chi ho" is saved as "Chi Ho").
    await sql`create extension if not exists citext with schema extensions`;
    await sql`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'players'
            AND column_name = 'name'
            AND udt_name <> 'citext'
        ) THEN
          ALTER TABLE players
            ALTER COLUMN name TYPE extensions.citext
            USING btrim(name)::extensions.citext;
        END IF;
      END
      $$
    `;
    await sql`
      CREATE OR REPLACE FUNCTION canonicalize_player_name()
      RETURNS trigger
      LANGUAGE plpgsql
      SET search_path = public, extensions
      AS $$
      DECLARE
        preferred text;
      BEGIN
        IF NEW.name IS NULL THEN
          RETURN NEW;
        END IF;

        NEW.name := btrim(NEW.name::text);
        IF NEW.name::text = '' THEN
          RETURN NEW;
        END IF;

        SELECT spelling INTO preferred
        FROM (
          SELECT btrim(name::text) AS spelling, COUNT(*) AS n
          FROM players
          WHERE lower(btrim(name::text)) = lower(NEW.name::text)
            AND NOT (tournament_id = NEW.tournament_id AND id = NEW.id)
          GROUP BY btrim(name::text)
        ) spellings
        ORDER BY n DESC, spelling
        LIMIT 1;

        IF preferred IS NOT NULL THEN
          NEW.name := preferred;
        END IF;

        RETURN NEW;
      END;
      $$
    `;
    await sql`drop trigger if exists players_canonicalize_name on players`;
    await sql`
      create trigger players_canonicalize_name
      before insert or update of name on players
      for each row execute function canonicalize_player_name()
    `;

    // Add performance indexes (safe - no data changes)
    try {
      await sql`create index if not exists idx_players_tournament_name on players(tournament_id, name)`;
      await sql`create index if not exists idx_players_name on players(name)`;
      await sql`create index if not exists idx_matches_tournament_completed on matches(tournament_id, completed)`;
      await sql`create index if not exists idx_matches_tournament_round on matches(tournament_id, round)`;
      await sql`create index if not exists idx_matches_completed_winner on matches(completed, winner_team) where completed = true`;
      await sql`create index if not exists idx_tournaments_finalized on tournaments(is_finalized)`;
      await sql`create index if not exists idx_tournaments_access_code on tournaments(access_code)`;
      await sql`create index if not exists idx_matches_winner on matches(tournament_id, winner_team, completed)`;
      await sql`create index if not exists idx_tournaments_date on tournaments(date)`;
      await sql`create index if not exists idx_tournaments_finalized_date on tournaments(is_finalized, date)`;
      await sql`create index if not exists idx_tournaments_type on tournaments(type)`;
    } catch (e) {
      // Indexes might already exist, ignore error
    }
  })();
  return schemaReady;
}

export type DbTournamentRow = {
  id: string;
  access_code: string;
  date: string;
  current_round: number;
  is_finalized: boolean;
  created_at: string;
  type?: string;
};
