CREATE VIEW "public"."device_credential_presence" AS (SELECT id,
  nullif(btrim(snmp_community_encrypted), '') IS NOT NULL AS has_community,
  nullif(btrim(snmp_auth_secret_encrypted), '') IS NOT NULL AS has_auth_secret,
  nullif(btrim(snmp_privacy_secret_encrypted), '') IS NOT NULL AS has_privacy_secret
  FROM "public"."devices");
