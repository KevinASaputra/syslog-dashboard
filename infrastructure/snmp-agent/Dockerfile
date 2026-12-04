FROM debian:trixie-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends snmp snmpd \
    && rm -rf /var/lib/apt/lists/*

COPY entrypoint.sh snmp-lab-query /usr/local/bin/
RUN sed -i 's/\r$//' /usr/local/bin/entrypoint.sh /usr/local/bin/snmp-lab-query \
    && chmod 0755 /usr/local/bin/entrypoint.sh /usr/local/bin/snmp-lab-query

EXPOSE 161/udp
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
