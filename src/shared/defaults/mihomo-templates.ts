export const MIHOMO_V11928_YAML_SNIPPETS = [
  {
    label: 'mihomo-tailscale-proxy',
    detail: 'Tailscale outbound',
    info: 'Insert a Mihomo Tailscale outbound template.',
    snippet: `- name: \${name}
  type: tailscale
  hostname: \${hostname}
  auth-key: \${auth_key}
  state-dir: \${state_dir}
  udp: true
  accept-routes: true
  exit-node: \${exit_node}
  exit-node-allow-lan-access: true`
  },
  {
    label: 'mihomo-openvpn-proxy',
    detail: 'OpenVPN outbound',
    info: 'Insert a Mihomo OpenVPN outbound template.',
    snippet: `- name: \${name}
  type: openvpn
  server: \${server}
  port: \${port}
  proto: udp
  dev: tun
  cipher: AES-256-GCM
  auth: SHA256
  ca: |
    \${ca_pem}
  cert: |
    \${cert_pem}
  key: |
    \${key_pem}
  username: \${username}
  password: \${password}
  ping: 10
  ping-restart: 60
  mtu: 1500
  udp: true`
  },
  {
    label: 'mihomo-gost-relay-proxy',
    detail: 'GOST relay outbound',
    info: 'Insert a Mihomo GOST relay outbound template.',
    snippet: `- name: \${name}
  type: gost-relay
  server: \${server}
  port: \${port}
  username: \${username}
  password: \${password}
  tls: true
  sni: \${sni}
  mux: true
  udp: true
  skip-cert-verify: false`
  },
  {
    label: 'mihomo-empty-fallback-group',
    detail: 'Proxy group empty fallback',
    info: 'Insert a proxy group template with empty-fallback. The fallback must be a proxy node, not a proxy group.',
    snippet: `- name: \${group_name}
  type: select
  use:
    - \${provider_name}
  empty-fallback: \${fallback_proxy_node}`
  },
  {
    label: 'mihomo-pass-rule',
    detail: 'PASS-RULE target',
    info: 'Insert a rule using the built-in PASS-RULE target.',
    snippet: `- \${rule_type},\${rule_payload},PASS-RULE`
  },
  {
    label: 'mihomo-age-proxy-provider',
    detail: 'Age encrypted proxy provider',
    info: 'Insert a proxy provider template with age-secret-key.',
    snippet: `\${provider_name}:
  type: http
  url: \${provider_url}
  path: ./providers/\${provider_name}.yaml
  interval: 3600
  age-secret-key: \${age_secret_key}
  health-check:
    enable: true
    url: https://www.gstatic.com/generate_204
    interval: 300`
  },
  {
    label: 'mihomo-bundle-rule-provider',
    detail: 'Bundle rule provider',
    info: 'Insert a rule provider template with path-in-bundle.',
    snippet: `\${provider_name}:
  type: http
  behavior: classical
  format: mrs
  url: \${bundle_url}
  path: ./rules/\${bundle_file}
  path-in-bundle: \${inner_rule_path}
  interval: 86400`
  },
  {
    label: 'mihomo-vless-listener-insecure',
    detail: 'VLESS listener allow-insecure',
    info: 'Insert a VLESS listener template with allow-insecure.',
    snippet: `- name: \${listener_name}
  type: vless
  enable: true
  listen: :\${port}
  users:
    - username: \${username}
      uuid: \${uuid}
  certificate: \${cert_path}
  private-key: \${key_path}
  allow-insecure: true`
  }
] as const

export const MIHOMO_V119_YAML_SNIPPETS = [
  ...MIHOMO_V11928_YAML_SNIPPETS,
  {
    label: 'mihomo-shadowquic-proxy',
    detail: 'ShadowQUIC outbound',
    info: 'Insert a Mihomo v1.19.29 ShadowQUIC outbound template.',
    snippet: `- name: \${name}
  type: shadowquic
  server: \${server}
  port: \${port}
  username: \${username}
  password: \${password}
  sni: \${sni}
  alpn:
    - h3
  congestion-controller: bbr
  udp: true`
  },
  {
    label: 'mihomo-openvpn-v11929-options',
    detail: 'OpenVPN v1.19.29 options',
    info: 'Insert OpenVPN cipher negotiation and TLS key options introduced in Mihomo v1.19.29.',
    snippet: `data-ciphers:
  - AES-256-GCM
  - AES-128-GCM
data-ciphers-fallback: AES-128-CBC
tls-auth: |
  \${tls_auth_key}
key-direction: "1"
# tls-crypt-v2: |
#   \${tls_crypt_v2_key}`
  },
  {
    label: 'mihomo-tls-obfuscation-options',
    detail: 'ShadowTLS / Restls / JLS options',
    info: 'Insert TLS obfuscation options supported by Mihomo v1.19.29.',
    snippet: `name-cert-verify: \${certificate_name}
# Choose one of the following option blocks.
shadow-tls-opts:
  version: 3
  password: \${shadow_tls_password}
# restls-opts:
#   password: \${restls_password}
#   version-hint: tls13
# jls-opts:
#   username: \${jls_username}
#   password: \${jls_password}`
  },
  {
    label: 'mihomo-provider-override-expr',
    detail: 'Proxy provider override expressions',
    info: 'Insert proxy-provider override expressions introduced in Mihomo v1.19.29.',
    snippet: `override:
  name-cert-verify: \${certificate_name}
  override-expr:
    - '.name = "[\${provider_name}] " + .name'
    - '(select(.port == 443) | .tls) = true'`
  },
  {
    label: 'mihomo-zerotier-proxy',
    detail: 'ZeroTier outbound',
    info: 'Insert a Mihomo v1.19.30 ZeroTier outbound template.',
    snippet: `- name: \${name}
  type: zerotier
  network: "\${network_id}"
  state-dir: ./zerotier-node
  # Sensitive: complete identity.secret contents. Do not share this value.
  # identity-secret: "\${identity_secret}"
  mtu: 1400
  physical-mtu: 1432
  udp: true
  remote-dns-resolve: true
  ip-stack:
    mode: auto
    congestion-controller: cubic`
  },
  {
    label: 'mihomo-easytier-proxy',
    detail: 'EasyTier outbound',
    info: 'Insert a Mihomo v1.19.31 EasyTier outbound template.',
    snippet: `- name: \${name}
  type: easytier
  network-name: \${network_name}
  network-secret: "\${network_secret}"
  dhcp: true
  peers:
    - "tcp://\${peer_host}:\${peer_port}"
  state-dir: ./easytier
  udp: true`
  },
  {
    label: 'mihomo-ip-stack-options',
    detail: 'WireGuard-style outbound IP stack',
    info: 'Insert IP stack options supported by WireGuard, ZeroTier, OpenVPN, and Masque. Since v1.19.32, auto uses MIPS; congestion-controller is ignored by gVisor.',
    snippet: `ip-stack:
  mode: auto
  congestion-controller: bbr3`
  },
  {
    label: 'mihomo-amneziawg-v3-options',
    detail: 'AmneziaWG v3.1 options',
    info: 'Insert AmneziaWG v3 and v3.1 options supported by Mihomo v1.19.30.',
    snippet: `amnezia-wg-option:
  version: 3
  header-protection-key: \${header_protection_key_base64}
  content-padding-addition: 0-32
  rekey-after-time: 120
  rekey-timeout: 5
  reject-after-time: 180
  keepalive-timeout: 10
  max-handshake-attempts: 18
  random-trailers: true
  disable-cookies: true`
  },
  {
    label: 'mihomo-hysteria2-v11930-options',
    detail: 'Hysteria2 v1.19.30 options',
    info: 'Insert the Hysteria2 handshake timeout introduced in Mihomo v1.19.30.',
    snippet: `handshake-timeout: 30`
  },
  {
    label: 'mihomo-openvpn-v11930-options',
    detail: 'OpenVPN v1.19.30 options',
    info: 'Insert OpenVPN transition-window and IP stack options introduced in Mihomo v1.19.30.',
    snippet: `tran-window: 3600
ip-stack:
  mode: auto
  congestion-controller: cubic`
  },
  {
    label: 'mihomo-anytls-client-metadata',
    detail: 'AnyTLS client metadata',
    info: 'Explicitly configure AnyTLS client metadata, which is no longer sent by default in Mihomo v1.19.30.',
    snippet: `client-metadata: \${client_metadata}`
  },
  {
    label: 'mihomo-restls-listener-rate-limit',
    detail: 'Restls listener fallback rate limit',
    info: 'Insert the Restls listener fallback rate limit introduced in Mihomo v1.19.30.',
    snippet: `res-tls:
  enable: true
  dest: \${fallback_host}:\${fallback_port}
  password: \${restls_password}
  rate-limit: 0`
  },
  {
    label: 'mihomo-load-balance-in-user',
    detail: 'Load balance by inbound user (v1.19.32)',
    info: 'Pin requests by authenticated inbound user. Only consistent-hashing and sticky-sessions support hash-key; round-robin rejects it. Unauthenticated requests use the strategy default key.',
    snippet: `- name: \${group_name}
  type: load-balance
  proxies:
    - \${proxy_name}
  url: https://www.gstatic.com/generate_204
  interval: 300
  strategy: consistent-hashing
  hash-key: in-user`
  },
  {
    label: 'mihomo-tun-congestion-controller',
    detail: 'TUN congestion controller (v1.19.32)',
    info: 'Insert TUN options. Congestion control only applies to the mips stack; supported values are cubic, reno, bbr, and bbr3. The same options apply to TUN listeners.',
    snippet: `tun:
  stack: mips
  congestion-controller: cubic`
  },
  {
    label: 'mihomo-tun-dns-mode',
    detail: 'TUN system DNS mode (v1.19.33)',
    info: 'Configure system DNS for TUN or TUN listeners: disabled, native, or hijack. Empty preserves legacy behavior. Extra hijacking requires strict-route on Windows or auto-redirect on Linux. This is separate from dns-hijack.',
    snippet: `tun:
  # disabled / native / hijack; empty preserves legacy behavior
  dns-mode: ""`
  },
  {
    label: 'mihomo-fake-ip-disable-mapping',
    detail: 'Fake-IP real IP mapping (v1.19.35)',
    info: 'Disable redir-host mapping in fake-ip mode. False preserves existing behavior.',
    snippet: `dns:
  enhanced-mode: fake-ip
  fake-ip-disable-mapping: false`
  },
  {
    label: 'mihomo-xhttp-receive-window',
    detail: 'XHTTP HTTP/2 receive window (v1.19.35)',
    info: 'HTTP/2 only, in bytes (0–2147483647). Zero uses the library default. Download settings inherit when omitted; explicit zero restores the default.',
    snippet: `xhttp-opts:
  max-receive-buffer-per-stream: 0
  # download-settings:
  #   max-receive-buffer-per-stream: 8388608`
  },
  {
    label: 'mihomo-gost-websocket-proxy',
    detail: 'GOST WebSocket outbound (v1.19.35)',
    info: 'Combine ws with tls and mux for WSS, MWS, or MWSS. Match the path and Host header to the server.',
    snippet: `- name: \${name}
  type: gost-relay
  server: \${server}
  port: \${port}
  username: \${username}
  password: \${password}
  ws: true
  ws-opts:
    path: /ws
    headers:
      Host: \${host}
  tls: true
  udp: true
  skip-cert-verify: false`
  },
  {
    label: 'mihomo-snell-v6-userkey',
    detail: 'Snell v6 user key (v1.19.35)',
    info: 'Optional ClientID for Snell v6, at most 255 bytes. The v6 PSK must be 12–255 bytes.',
    snippet: `- name: \${name}
  type: snell
  server: \${server}
  port: \${port}
  psk: "\${psk_12_to_255_bytes}"
  version: 6
  userkey: "\${userkey}"
  udp: true`
  }
] as const
