FROM node:24-bookworm-slim@sha256:dc26ae92c9fb15cf6b1d63e20f0944b2efe0f115b20e00be48fb23fceb061c54
COPY compute.mjs /opt/eve/compute.mjs
USER node
WORKDIR /tmp
# Bound the lifetime even if the caller disconnects while the VM is starting.
ENTRYPOINT ["/usr/bin/sleep", "8"]
