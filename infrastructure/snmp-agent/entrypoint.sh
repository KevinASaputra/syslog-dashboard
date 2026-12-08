#!/bin/sh
set -eu
umask 077
export LC_ALL=C

valid_token() {
    case "$1" in
        ''|*[!a-zA-Z0-9_-]*) return 1 ;;
    esac
    [ "${#1}" -ge "$2" ] && [ "${#1}" -le "$3" ]
}

user=${SNMP_LAB_USERNAME:-}
auth=${SNMP_LAB_AUTH_PASSPHRASE:-}
priv=${SNMP_LAB_PRIV_PASSPHRASE:-}
case "$user" in
    -*|_*) echo "Start the lab username with a letter or digit." >&2; exit 1 ;;
esac
if ! valid_token "$user" 1 32 || ! valid_token "$auth" 8 128 ||
    ! valid_token "$priv" 8 128 || [ "$auth" = "$priv" ]; then
    echo "Set a lab username and two distinct passphrases using letters, digits, _ or -." >&2
    exit 1
fi

community_file=/run/secrets/snmp_lab_community
if [ ! -r "$community_file" ]; then
    echo "Missing the SNMPv2c lab community secret." >&2
    exit 1
fi
# Reject unsafe bytes before reading the token into a shell variable.
unsafe_bytes=$(tr -d 'a-zA-Z0-9_\r\n-' <"$community_file" | wc -c)
community=$(sed 's/\r$//' "$community_file")
if [ "$unsafe_bytes" -ne 0 ] || ! valid_token "$community" 16 64; then
    echo "Set a lab community of 16 to 64 letters, digits, underscores or hyphens." >&2
    exit 1
fi

state=/var/lib/snmp
runtime=/run/snmp-lab
install -d -m 0700 -o Debian-snmp -g Debian-snmp "$state"
install -d -m 0700 "$runtime/agent" "$runtime/client/v2c" "$runtime/client/v3"

printf 'disableSNMPv1 yes\n' >"$runtime/agent/snmp.conf"

cat >"$runtime/agent/snmpd.conf" <<EOF
agentAddress udp:161
sysName snmp-agent
sysDescr Debian Net-SNMP Docker integration test agent
view lab included .1.3.6.1.2.1
view lab included .1.3.6.1.6.3.10.2.1
rouser $user priv -V lab
rocommunity $community default .1.3.6.1.2.1
EOF

# Net-SNMP saves oldEngineID, engineBoots and localized usmUser entries here.
# The initial passphrases live in the runtime tmpfs while the daemon provisions the user.
if ! grep -qs '^usmUser[[:space:]]' "$state/snmpd.conf"; then
    printf 'createUser %s SHA-256 "%s" AES "%s"\n' "$user" "$auth" "$priv" \
        >>"$runtime/agent/snmpd.conf"
fi

printf 'defVersion 2c\ndefCommunity %s\n' "$community" >"$runtime/client/v2c/snmp.conf"

cat >"$runtime/client/v3/snmp.conf" <<EOF
defVersion 3
defSecurityName $user
defSecurityLevel authPriv
defAuthType SHA-256
defAuthPassphrase $auth
defPrivType AES
defPrivPassphrase $priv
EOF

unset SNMP_LAB_AUTH_PASSPHRASE SNMP_LAB_PRIV_PASSPHRASE auth priv community
export SNMP_PERSISTENT_DIR="$state"
export SNMPCONFPATH="$runtime/agent:$state"
exec /usr/sbin/snmpd -f -Lo -u Debian-snmp -g Debian-snmp -p "$runtime/snmpd.pid" -m ''
