// Atlas project for the app's Supabase database: the `public` schema only.
// Supabase owns auth, storage, realtime, vault, extensions, ... and Atlas never touches them.
// Run every atlas command from this directory (database/).

atlas {
  cloud {
    org = "duriyam-motors"
  }
}

// Atlas's throwaway sandbox database: same engine and version as Supabase (PostgreSQL 17),
// scoped to one schema, with stubs of the Supabase objects the schema references.
docker "postgres" "dev" {
  image    = "postgres:17"
  schema   = "public"
  baseline = file("dev-baseline.sql")
}

locals {
  src = "file://schema/main.sql"
  exclude = [
    "atlas_schema_revisions", // Atlas's own history table, created by migrate apply
  ]
}

// Your local Supabase (`supabase start`). Set LOCAL_DATABASE_URL to its database URL,
// e.g. postgres://postgres:postgres@127.0.0.1:54322/postgres?sslmode=disable
env "local" {
  url     = urlqueryset(getenv("LOCAL_DATABASE_URL"), "search_path", "public")
  dev     = docker.postgres.dev.url
  exclude = local.exclude
  schema {
    src = local.src
  }
  migration {
    dir = "file://migrations"
  }
}
