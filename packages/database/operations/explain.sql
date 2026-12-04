\set ON_ERROR_STOP on
\echo === Old count and deep OFFSET ===
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF) SELECT count(*) FROM logs;
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
  SELECT id,source_ip,hostname,severity,application,message,received_at FROM logs
  ORDER BY received_at DESC,id DESC LIMIT 25 OFFSET 200000;

-- Compute a fixed deep cursor outside the timed plan, as if received from the previous page.
SELECT received_at AS cursor_time, id AS cursor_id FROM logs
  ORDER BY received_at DESC,id DESC LIMIT 1 OFFSET 199999 \gset

\echo === Deep keyset, severity and substring search ===
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
  WITH page_keys AS MATERIALIZED (
    SELECT id,received_at FROM logs WHERE (received_at,id) < (:'cursor_time'::timestamptz,:'cursor_id'::uuid)
    ORDER BY received_at DESC,id DESC LIMIT 26
  )
  SELECT l.id,l.source_ip,l.hostname,l.severity,l.application,l.message,
    to_char(p.received_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS received_at
  FROM page_keys p JOIN logs l ON l.id=p.id ORDER BY p.received_at DESC,p.id DESC;
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
  WITH page_keys AS MATERIALIZED (
    SELECT id,received_at FROM logs WHERE severity=6
      AND (received_at,id) < (:'cursor_time'::timestamptz,:'cursor_id'::uuid)
    ORDER BY received_at DESC,id DESC LIMIT 26
  )
  SELECT l.id,l.source_ip,l.hostname,l.severity,l.application,l.message,
    to_char(p.received_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS received_at
  FROM page_keys p JOIN logs l ON l.id=p.id ORDER BY p.received_at DESC,p.id DESC;
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
  WITH page_keys AS MATERIALIZED (
    SELECT id,received_at FROM logs
    WHERE source_ip::text ILIKE '%fixture-098%' OR hostname ILIKE '%fixture-098%'
    ORDER BY received_at DESC,id DESC LIMIT 26
  )
  SELECT l.id,l.source_ip,l.hostname,l.severity,l.application,l.message,
    to_char(p.received_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS received_at
  FROM page_keys p JOIN logs l ON l.id=p.id ORDER BY p.received_at DESC,p.id DESC;
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
  WITH page_keys AS MATERIALIZED (
    SELECT id,received_at FROM logs
    WHERE source_ip::text ILIKE '%no-matching-source%' OR hostname ILIKE '%no-matching-source%'
    ORDER BY received_at DESC,id DESC LIMIT 26
  )
  SELECT l.id,l.source_ip,l.hostname,l.severity,l.application,l.message,
    to_char(p.received_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS received_at
  FROM page_keys p JOIN logs l ON l.id=p.id ORDER BY p.received_at DESC,p.id DESC;

\echo === Device metrics and SNMP retention candidates ===
SELECT id AS device_id FROM devices WHERE name='fixture-001' \gset
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
  SELECT id,sampled_at,uptime_ticks,host_uptime_ticks,cpu_percent,memory_total_bytes,
    memory_used_bytes,disks,partial FROM poll_samples
  WHERE device_id=:'device_id'::uuid AND interface_id IS NULL
  ORDER BY sampled_at DESC,id DESC LIMIT 20;
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
  SELECT id FROM poll_samples WHERE sampled_at < '2026-01-01 02:00:00+00'::timestamptz
  ORDER BY sampled_at,id LIMIT 1000;

\echo === Size including indexes and TOAST ===
SELECT 'logs' AS relation, count(*) AS rows, pg_total_relation_size('logs') AS bytes,
  round(pg_total_relation_size('logs')::numeric / nullif(count(*),0), 1) AS bytes_per_row FROM logs
UNION ALL
SELECT 'poll_samples', count(*), pg_total_relation_size('poll_samples'),
  round(pg_total_relation_size('poll_samples')::numeric / nullif(count(*),0), 1) FROM poll_samples;
