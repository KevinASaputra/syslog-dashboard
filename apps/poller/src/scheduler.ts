import { credentialKeyFromEnvironment, decryptSecret } from "@syslog/core/credentials";
import { transitionStatus } from "@syslog/core/polling";
import { pollDevice } from "@syslog/snmp/client";
import { Pool } from "pg";

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
const key = credentialKeyFromEnvironment();
const concurrency = Number(process.env.POLL_CONCURRENCY ?? 5);

export async function runPollCycle(): Promise<void> {
  const { rows: devices } = await pool.query("SELECT * FROM devices WHERE snmp_enabled = true");
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, devices.length) }, async () => {
      while (next < devices.length) {
        const device = devices[next++];
        if (!device) continue;
        const previousStatus = device.status as "up" | "down" | "unknown";
        try {
          const data = await pollDevice(
            {
              host: device.ip_address,
              username: device.snmp_username,
              securityLevel: device.snmp_security_level,
              authProtocol: device.snmp_auth_protocol,
              authKey: decryptSecret(device.snmp_auth_secret_encrypted, key),
              ...(device.snmp_security_level === "authPriv"
                ? {
                    privacyProtocol: "aes",
                    privacyKey: decryptSecret(device.snmp_privacy_secret_encrypted, key),
                  }
                : {}),
            },
            Number(process.env.SNMP_TIMEOUT_MS ?? 3000),
          );
          const client = await pool.connect();
          try {
            await client.query("BEGIN");
            await client.query(
              "UPDATE devices SET status='up', hostname=COALESCE($2, hostname), model=COALESCE($3, model), last_poll_at=NOW() WHERE id=$1",
              [device.id, data.sysName, data.sysDescr],
            );
            if (transitionStatus(previousStatus, "up"))
              await client.query(
                "INSERT INTO device_events(device_id,previous_status,current_status) VALUES($1,$2,'up')",
                [device.id, previousStatus],
              );
            for (const iface of data.interfaces) {
              const existing = await client.query(
                "SELECT id FROM interfaces WHERE device_id=$1 AND if_index=$2",
                [device.id, iface.index],
              );
              const saved = existing.rows[0]
                ? await client.query(
                    "UPDATE interfaces SET name=$3,description=$4,admin_up=$5,oper_up=$6,updated_at=NOW() WHERE id=$1 RETURNING id",
                    [
                      existing.rows[0].id,
                      device.id,
                      iface.name,
                      iface.description,
                      iface.adminStatus === 1,
                      iface.operStatus === 1,
                    ],
                  )
                : await client.query(
                    "INSERT INTO interfaces(device_id,if_index,name,description,admin_up,oper_up) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",
                    [
                      device.id,
                      iface.index,
                      iface.name,
                      iface.description,
                      iface.adminStatus === 1,
                      iface.operStatus === 1,
                    ],
                  );
              await client.query(
                "INSERT INTO poll_samples(device_id,interface_id,uptime_ticks,in_octets,out_octets,oper_status) VALUES($1,$2,$3,$4,$5,$6)",
                [
                  device.id,
                  saved.rows[0]?.id,
                  data.uptimeTicks?.toString() ?? null,
                  iface.inOctets?.toString() ?? null,
                  iface.outOctets?.toString() ?? null,
                  iface.operStatus === null ? null : String(iface.operStatus),
                ],
              );
            }
            await client.query("COMMIT");
          } catch (error) {
            await client.query("ROLLBACK");
            throw error;
          } finally {
            client.release();
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : "unknown";
          await pool.query("UPDATE devices SET status='down',last_poll_at=NOW() WHERE id=$1", [
            device.id,
          ]);
          if (transitionStatus(previousStatus, "down"))
            await pool.query(
              "INSERT INTO device_events(device_id,previous_status,current_status) VALUES($1,$2,'down')",
              [device.id, previousStatus],
            );
          console.error("[poller] Poll failed", device.ip_address, message);
        }
      }
    }),
  );
}

export async function closePoller(): Promise<void> {
  await pool.end();
}
