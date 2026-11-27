// Indexes up to END_BLOCK, then writes every indexed table to <outDir> in the
// same format as the Ponder reference dumps: one <table>.json per table (rows
// ordered by primary key, numeric/bigint columns as strings) plus _manifest.json.
import { sql } from 'evm-indexer/orm'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { indexer } from '../indexer.config'
import './Governor'

type Row = Record<string, unknown>

const outDir = process.argv[2]
if (!outDir || !process.env.END_BLOCK) {
  console.error('Usage: END_BLOCK=<block> pnpm snapshot <outDir>')
  process.exit(1)
}

const started = Date.now()
await indexer.start()
await indexer.done()

async function query<T = Row>(text: string): Promise<T[]> {
  const res = (await indexer.db.execute(sql.raw(text))) as unknown as {
    rows: T[]
  }
  return res.rows
}

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`
const literal = (value: string) => `'${value.replace(/'/g, "''")}'`

const schema = process.env.DATABASE_SCHEMA || 'public'
const tables = (
  await query<{ table_name: string }>(
    `select table_name from information_schema.tables where table_schema=${literal(schema)} and table_type='BASE TABLE' order by 1`
  )
)
  .map((r) => r.table_name)
  .filter((t) => !t.startsWith('_'))
const all = await query<{
  table_schema: string
  table_name: string
  table_type: string
}>(
  `select table_schema, table_name, table_type from information_schema.tables where table_schema not in ('pg_catalog','information_schema') order by 1,2`
)

const manifest = {
  schema,
  endBlock: Number(process.env.END_BLOCK),
  status: indexer.status(),
  dumpedAt: new Date().toISOString(),
  syncSeconds: (Date.now() - started) / 1000,
  tables: {} as Record<string, unknown>,
  allRelations: all.map(
    (r) => `${r.table_schema}.${r.table_name} (${r.table_type})`
  ),
}

fs.mkdirSync(outDir, { recursive: true })
for (const t of tables) {
  const cols = await query<{ column_name: string; data_type: string }>(
    `select column_name, data_type from information_schema.columns where table_schema=${literal(schema)} and table_name=${literal(t)} order by ordinal_position`
  )
  const pk = (
    await query<{ attname: string }>(
      `select a.attname from pg_index i join pg_attribute a on a.attrelid=i.indrelid and a.attnum = any(i.indkey) where i.indrelid = ${literal(`${quote(schema)}.${quote(t)}`)}::regclass and i.indisprimary`
    )
  ).map((r) => r.attname)
  const select = cols
    .map((c) =>
      ['numeric', 'bigint', 'smallint'].includes(c.data_type)
        ? `${quote(c.column_name)}::text as ${quote(c.column_name)}`
        : quote(c.column_name)
    )
    .join(', ')
  const rows = await query(
    `select ${select} from ${quote(schema)}.${quote(t)} order by ${pk.map(quote).join(', ') || 1}`
  )
  const json = JSON.stringify(rows, (_, v) =>
    typeof v === 'bigint' ? v.toString() : v
  )
  fs.writeFileSync(path.join(outDir, `${t}.json`), json)
  manifest.tables[t] = {
    rows: rows.length,
    primaryKey: pk,
    columns: cols.map((c) => `${c.column_name}:${c.data_type}`),
    sha256: createHash('sha256').update(json).digest('hex'),
  }
  console.log(t, rows.length)
}
fs.writeFileSync(
  path.join(outDir, '_manifest.json'),
  JSON.stringify(manifest, null, 1)
)

await indexer.stop()
process.exit(0)
