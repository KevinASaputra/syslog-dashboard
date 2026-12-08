-- Run on the application database as a role administrator with access to grant on the application objects.
\set ON_ERROR_STOP on
BEGIN;
DO $roles$
DECLARE
  group_name text;
BEGIN
  FOREACH group_name IN ARRAY ARRAY['syslog_web','syslog_collector','syslog_poller','syslog_maintenance']
  LOOP
    IF EXISTS (
      SELECT 1 FROM pg_roles WHERE rolname = group_name
        AND (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
    ) THEN
      RAISE EXCEPTION 'Existing role % must be a restricted NOLOGIN group', group_name;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = group_name) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN', group_name);
    END IF;
  END LOOP;
END
$roles$;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO syslog_web, syslog_collector, syslog_poller, syslog_maintenance;

GRANT SELECT (id, received_at, source_ip, hostname, severity, application, message)
ON public.logs TO syslog_web;
GRANT SELECT (id, name, hostname, sys_description, ip_address, device_type, vendor, model,
  snmp_enabled, snmp_version, snmp_host, snmp_port, poll_interval_seconds, snmp_username,
  snmp_security_level, snmp_auth_protocol, snmp_privacy_protocol, status, last_poll_at,
  last_log_at, created_at, updated_at),
INSERT (name, hostname, ip_address, device_type, snmp_enabled, snmp_username,
  snmp_security_level, snmp_auth_protocol, snmp_privacy_protocol, snmp_auth_secret_encrypted,
  snmp_privacy_secret_encrypted, poll_interval_seconds, snmp_host, snmp_port,
  snmp_version, snmp_community_encrypted),
UPDATE (name, hostname, ip_address, device_type, snmp_enabled, snmp_username,
  snmp_security_level, snmp_auth_protocol, snmp_privacy_protocol, snmp_auth_secret_encrypted,
  snmp_privacy_secret_encrypted, poll_interval_seconds, snmp_host, snmp_port, snmp_version,
  snmp_community_encrypted, updated_at, next_poll_at, poll_failure_count, poll_failure_code)
ON public.devices TO syslog_web;
GRANT SELECT ON public.device_credential_presence TO syslog_web;
GRANT SELECT (id, device_id, if_index, name, description, admin_up, oper_up)
ON public.interfaces TO syslog_web;
GRANT SELECT (id, device_id, interface_id, sampled_at, oper_status, in_octets, out_octets,
  in_bytes_per_second, out_bytes_per_second, uptime_ticks, host_uptime_ticks, cpu_percent,
  memory_total_bytes, memory_used_bytes, disks, partial)
ON public.poll_samples TO syslog_web;
GRANT SELECT ON public.device_events TO syslog_web;
GRANT SELECT (id, username, password_hash, role, active, created_at),
  INSERT (username, password_hash, role), UPDATE (password_hash, role, active, updated_at)
ON public.users TO syslog_web;
GRANT SELECT (token_hash, user_id, expires_at, revoked_at),
  INSERT (token_hash, user_id, expires_at), UPDATE (revoked_at)
ON public.sessions TO syslog_web;

GRANT SELECT (id, ip_address, last_log_at), UPDATE (last_log_at)
ON public.devices TO syslog_collector;
GRANT SELECT (id, device_id, received_at),
  INSERT (id, received_at, event_timestamp, source_ip, source_port, transport, device_id,
    hostname, facility, severity, application, process_id, message_id, message, raw_message,
    structured_data)
ON public.logs TO syslog_collector;

GRANT SELECT (id, ip_address, snmp_enabled, snmp_host, snmp_port, snmp_version,
    snmp_community_encrypted, snmp_username, snmp_security_level,
    snmp_auth_protocol, snmp_auth_secret_encrypted, snmp_privacy_protocol, snmp_privacy_secret_encrypted,
    status, next_poll_at, poll_lease_expires_at, poll_lease_token, last_poll_at, poll_interval_seconds,
    poll_failure_count, snmp_metric_fresh_until, hostname, sys_description, updated_at),
  UPDATE (poll_lease_token, poll_lease_expires_at, status, last_poll_at, hostname, sys_description,
    snmp_transport_status, snmp_authentication_status, snmp_metric_status, snmp_metric_fresh_until,
    poll_failure_code, poll_failure_count, next_poll_at)
ON public.devices TO syslog_poller;
GRANT SELECT (id, device_id, if_index, name, description, admin_up, oper_up,
    stale_at, updated_at, last_seen_at, fresh_until,
    in_counter_fresh_until, out_counter_fresh_until),
  INSERT (device_id, if_index, name, description, admin_up, oper_up, updated_at, last_seen_at,
    fresh_until, in_counter_fresh_until, out_counter_fresh_until),
  UPDATE (name, description, admin_up, oper_up, last_seen_at, fresh_until, stale_at,
    in_counter_fresh_until, out_counter_fresh_until, updated_at)
ON public.interfaces TO syslog_poller;
GRANT SELECT (device_id, interface_id, sampled_at, uptime_ticks, host_uptime_ticks,
    in_octets, out_octets, in_counter_bits, out_counter_bits, in_counter_observed_at,
    out_counter_observed_at, interface_last_change_ticks, counter_discontinuity_ticks, speed_bps, oper_status),
  INSERT (device_id, sampled_at, uptime_ticks, host_uptime_ticks, cpu_percent,
    memory_total_bytes, memory_used_bytes, disks, partial, interface_id, in_octets, out_octets,
    in_counter_bits, out_counter_bits, counter_discontinuity_ticks, speed_bps, in_bytes_per_second,
    out_bytes_per_second, oper_status, in_counter_observed_at, out_counter_observed_at,
    interface_last_change_ticks)
ON public.poll_samples TO syslog_poller;
GRANT INSERT (device_id, previous_status, current_status, occurred_at)
ON public.device_events TO syslog_poller;

GRANT SELECT (id, received_at), DELETE ON public.logs TO syslog_maintenance;
GRANT SELECT (id, sampled_at), DELETE ON public.poll_samples TO syslog_maintenance;
GRANT SELECT (id, expires_at), DELETE ON public.sessions TO syslog_maintenance;
COMMIT;
