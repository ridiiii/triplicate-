import { database } from '../db/client.js'

/** Counts a hit in a fixed window and returns the count. Lives in Postgres because serverless instances share no memory. */
export async function hit(bucket: string, windowSeconds: number): Promise<number> {
  const rows = await (await database()).query(
    `insert into rate_limits (bucket, hits, resets_at) values ($1, 1, now() + make_interval(secs => $2))
     on conflict (bucket) do update set
       hits = case when rate_limits.resets_at < now() then 1 else rate_limits.hits + 1 end,
       resets_at = case when rate_limits.resets_at < now() then excluded.resets_at else rate_limits.resets_at end
     returning hits`,
    [bucket, windowSeconds],
  )
  return rows[0]!.hits
}
