ALTER TABLE devices ADD COLUMN snmp_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE devices ADD COLUMN snmp_username varchar(150);
ALTER TABLE devices ADD COLUMN snmp_security_level varchar(20);
ALTER TABLE devices ADD COLUMN snmp_auth_protocol varchar(20);
ALTER TABLE devices ADD COLUMN snmp_privacy_protocol varchar(20);
ALTER TABLE devices ADD COLUMN snmp_auth_secret_encrypted text;
ALTER TABLE devices ADD COLUMN snmp_privacy_secret_encrypted text;
ALTER TABLE devices ADD COLUMN poll_interval_seconds integer NOT NULL DEFAULT 60;
ALTER TABLE devices ADD COLUMN status varchar(20) NOT NULL DEFAULT 'unknown';
ALTER TABLE devices ADD COLUMN last_poll_at timestamptz;

CREATE TABLE interfaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  if_index bigint NOT NULL,
  name varchar(255),
  description varchar(500),
  admin_up boolean,
  oper_up boolean,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX interfaces_device_idx ON interfaces(device_id);

CREATE TABLE poll_samples (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  interface_id uuid REFERENCES interfaces(id) ON DELETE CASCADE,
  sampled_at timestamptz NOT NULL DEFAULT now(),
  uptime_ticks numeric(30,0),
  in_octets numeric(30,0),
  out_octets numeric(30,0),
  oper_status varchar(20)
);
CREATE INDEX poll_samples_device_time_idx ON poll_samples(device_id, sampled_at);
CREATE INDEX poll_samples_interface_time_idx ON poll_samples(interface_id, sampled_at);

CREATE TABLE device_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  previous_status varchar(20),
  current_status varchar(20) NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX device_events_device_time_idx ON device_events(device_id, occurred_at);
