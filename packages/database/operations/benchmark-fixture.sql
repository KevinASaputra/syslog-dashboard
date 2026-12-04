\set ON_ERROR_STOP on
DO $fixture$
BEGIN
  IF current_database() !~ '^phase6_bench(_[a-z0-9]+)?$'
    OR EXISTS (SELECT FROM public.devices LIMIT 1)
    OR EXISTS (SELECT FROM public.logs LIMIT 1)
    OR EXISTS (SELECT FROM public.poll_samples LIMIT 1) THEN
    RAISE EXCEPTION 'Use an empty, migrated Phase 6 benchmark database';
  END IF;
END
$fixture$;

INSERT INTO devices(name, ip_address, device_type)
SELECT 'fixture-' || lpad(n::text, 3, '0'), ('192.0.2.' || n)::inet, 'switch' FROM generate_series(1,100) n;

INSERT INTO interfaces(device_id, if_index, name, admin_up, oper_up)
SELECT d.id, n, 'eth' || n, true, true
FROM devices d CROSS JOIN generate_series(1,24) n;

INSERT INTO logs(received_at, event_timestamp, source_ip, source_port, transport, device_id,
  hostname, severity, facility, application, process_id, message_id, message, raw_message, structured_data)
SELECT
  timestamptz '2026-01-01 UTC' + ((n/25) * interval '1 second') + (n%5)*interval '1 microsecond',
  timestamptz '2026-01-01 UTC' + (n/25)*interval '1 second',
  d.ip_address, 1514, 'udp', d.id, d.name, n%8, 20, 'snmp-agent', '4242', 'LINK',
  sample, '<165>1 2026-01-01T00:00:00Z ' || d.name || ' snmp-agent 4242 LINK - ' || sample,
  '[{"id":"meta@32473","params":[{"name":"class","value":"link"}]}]'
FROM generate_series(1,250000) n
JOIN devices d ON d.name='fixture-' || lpad(((n-1)%100+1)::text, 3, '0')
CROSS JOIN LATERAL (
  SELECT 'Link event with details ' || md5(n::text) || md5((n+1)::text) AS sample
) payload;

INSERT INTO poll_samples(device_id, sampled_at, uptime_ticks, host_uptime_ticks, cpu_percent,
  memory_total_bytes, memory_used_bytes, disks, partial)
SELECT d.id, timestamptz '2026-01-01 UTC' + j * interval '1 minute',
  50000+j*6000, 50000+j*6000, 20, 8589934592, 2147483648,
  '[{"index":1,"name":"/","totalBytes":"68719476736","usedBytes":"17179869184"}]', false
FROM devices d CROSS JOIN generate_series(1,120) j;

INSERT INTO poll_samples(device_id, interface_id, sampled_at, uptime_ticks, host_uptime_ticks,
  in_octets, out_octets, in_counter_bits, out_counter_bits, interface_last_change_ticks,
  counter_discontinuity_ticks, speed_bps, in_bytes_per_second, out_bytes_per_second,
  in_counter_observed_at, out_counter_observed_at, oper_status, partial)
SELECT i.device_id, i.id, stamp, 50000+j*6000, 50000+j*6000,
  4294967296+j*1000079, 4294967296+j*2000009, 64, 64, 1, 0, 1000000000, 16000, 32000,
  stamp, stamp, '1', false
FROM interfaces i
CROSS JOIN generate_series(1,120) j
CROSS JOIN LATERAL (SELECT timestamptz '2026-01-01 UTC' + j * interval '1 minute' AS stamp) t;

VACUUM ANALYZE;
