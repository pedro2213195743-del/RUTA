import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Client } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const migrationsDir = path.join(repoRoot, "migrations");

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error(
    "ERROR: Define DATABASE_URL apuntando a tu instancia PostgreSQL antes de ejecutar npm run migrate."
  );
  process.exit(1);
}

const client = new Client({ connectionString: databaseUrl });
await client.connect();

try {
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  console.log(`=== Aplicando ${files.length} migraciones oficiales RUTA v35.0.0 ===`);
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    console.log(` -> ${file}`);
    await client.query(sql);
  }

  const check = await client.query(`
    SELECT
      (SELECT max_authorized FROM driver_capacity_control WHERE id = 1) AS max_drivers,
      (SELECT COUNT(*)::int FROM coverage_municipalities WHERE state_code = '21') AS puebla_count,
      (SELECT COUNT(*)::int FROM coverage_municipalities WHERE state_code = '29') AS tlaxcala_count,
      (SELECT inegi_code FROM coverage_municipalities WHERE is_initial_hub = TRUE) AS hub_code,
      (SELECT initial_locality || ', ' || name || ', ' || state_name FROM coverage_municipalities WHERE is_initial_hub = TRUE) AS hub_label
  `);
  const row = check.rows[0];
  console.log(
    `OK PostgreSQL RUTA | cupo_max_conductores=${row.max_drivers} | puebla=${row.puebla_count} | tlaxcala=${row.tlaxcala_count} | punto_inicial=${row.hub_code} (${row.hub_label})`
  );
} finally {
  await client.end();
}
