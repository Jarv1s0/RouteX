interface MihomoConfig {
  'external-controller-pipe': string
  'external-controller-unix': string
  'external-controller': string
  'external-ui': string
  'external-ui-url': string
  'external-ui-name'?: string
  'external-controller-cors'?: {
    'allow-origins'?: string[]
    'allow-private-network'?: boolean
  }
  secret?: string
  ipv6: boolean
  mode: OutboundMode
  'mixed-port': number
  'allow-lan': boolean
  'unified-delay': boolean
  'tcp-concurrent': boolean
  'interface-name': string
  'log-level': LogLevel
  'find-process-mode': FindProcessMode
  'routing-mark'?: number
  'external-controller-routing-mark'?: number
  'socks-port'?: number
  'redir-port'?: number
  'tproxy-port'?: number
  'keep-alive-idle': number
  'keep-alive-interval': number
  'disable-keep-alive': boolean
  'skip-auth-prefixes'?: string[]
  'bind-address'?: string
  'lan-allowed-ips'?: string[]
  'lan-disallowed-ips'?: string[]
  authentication: string[]
  port?: number
  proxies?: MihomoProxyConfig[]
  'proxy-groups'?: MihomoProxyGroupConfig[]
  rules?: string[]
  hosts?: { [key: string]: string | string[] }
  'geodata-mode'?: boolean
  'geo-auto-update'?: boolean
  'geo-update-interval'?: number
  'geox-url'?: {
    geoip?: string
    geosite?: string
    mmdb?: string
    asn?: string
  }
  tun: MihomoTunConfig
  dns: MihomoDNSConfig
  sniffer: MihomoSnifferConfig
  profile: MihomoProfileConfig
  listeners?: MihomoInboundListenerConfig[]
  'rule-providers'?: Record<string, RuleProviderConfig>
  'proxy-providers'?: Record<string, ProxyProviderConfig>
}

interface MihomoProxyConfig {
  [key: string]: unknown
  name?: string
  type?: string
  server?: string
  port?: number
  username?: string
  password?: string
  userkey?: string
  udp?: boolean
  ws?: boolean
  'ws-opts'?: {
    [key: string]: unknown
    path?: string
    headers?: Record<string, string>
  }
  'xhttp-opts'?: {
    [key: string]: unknown
    'max-receive-buffer-per-stream'?: number
    'download-settings'?: {
      [key: string]: unknown
      'max-receive-buffer-per-stream'?: number
    }
  }
  'client-fingerprint'?: string
  'skip-cert-verify'?: boolean
  'name-cert-verify'?: string
  'shadow-tls-opts'?: MihomoShadowTlsOptions
  'restls-opts'?: MihomoRestlsOptions
  'jls-opts'?: MihomoJlsOptions
  'data-ciphers'?: string[]
  'data-ciphers-fallback'?: string
  'tls-auth'?: string
  'key-direction'?: '0' | '1'
  'tls-crypt'?: string
  'tls-crypt-v2'?: string
  ping?: number
  'ping-restart'?: number
  'handshake-timeout'?: number
  'tran-window'?: number
  'client-metadata'?: string
  'ip-stack'?: MihomoIPStackOptions
  'amnezia-wg-option'?: MihomoAmneziaWGOptions
  network?: string
  'state-dir'?: string
  'identity-secret'?: string
  planet?: string
  mtu?: number
  'physical-mtu'?: number
  'primary-port'?: number
  'secondary-port'?: number
  'tcp-fallback-mode'?: 'auto' | 'force' | 'disable'
  'tcp-fallback-relay'?: string
  'remote-trace-target'?: string
  'remote-trace-level'?: number
  'low-bandwidth'?: boolean
  'encrypted-hello'?: boolean
  orbit?: MihomoZeroTierOrbitOptions[]
  'remote-dns-resolve'?: boolean
  dns?: string[]
  'network-name'?: string
  'network-secret'?: string
  hostname?: string
  ipv4?: string
  dhcp?: boolean
  peers?: string[]
  listeners?: string[]
  'no-listener'?: boolean
  'mapped-listeners'?: string[]
  'exit-nodes'?: string[]
  'proxy-networks'?: string[]
  'instance-name'?: string
  'accept-dns'?: boolean
  'enable-exit-node'?: boolean
  'enable-encryption'?: boolean
  'encryption-algorithm'?: string
  'private-mode'?: boolean
  'latency-first'?: boolean
  'disable-p2p'?: boolean
  'enable-kcp-proxy'?: boolean
  'disable-kcp-input'?: boolean
  'enable-quic-proxy'?: boolean
  'disable-quic-input'?: boolean
  'tld-dns-zone'?: string
  'secure-mode'?: boolean
  'local-private-key'?: string
  'local-public-key'?: string
}

interface MihomoIPStackOptions {
  mode?: 'auto' | 'gvisor' | 'mips'
  'congestion-controller'?: 'cubic' | 'reno' | 'bbr' | 'bbr3'
}

interface MihomoAmneziaWGOptions {
  [key: string]: unknown
  version?: number
  'header-protection-key'?: string
  'content-padding-addition'?: string
  'rekey-after-time'?: string | number
  'rekey-timeout'?: string | number
  'reject-after-time'?: string | number
  'keepalive-timeout'?: string | number
  'max-handshake-attempts'?: string | number
  'random-trailers'?: boolean
  'disable-cookies'?: boolean
}

interface MihomoZeroTierOrbitOptions {
  world: string
  seed: string
}

interface MihomoInboundRestlsOptions {
  enable?: boolean
  dest?: string
  password?: string
  'restls-script'?: string
  'min-record-len'?: number
  'rate-limit'?: number
  proxy?: string
}

interface MihomoShadowTlsOptions {
  version?: number
  password?: string
}

interface MihomoRestlsOptions {
  password?: string
  'version-hint'?: 'tls12' | 'tls13'
  'restls-script'?: string
}

interface MihomoJlsOptions {
  username?: string
  password?: string
}

interface MihomoProxyGroupConfig {
  [key: string]: unknown
  name?: string
  type?: string
  proxies?: string[]
  use?: string[]
  url?: string
  interval?: number
  timeout?: number
  strategy?: 'consistent-hashing' | 'round-robin' | 'sticky-sessions'
  'hash-key'?: 'in-user'
  'empty-fallback'?: string
  'default-selected'?: string
  lazy?: boolean
  filter?: string
  hidden?: boolean
  icon?: string
}

type MihomoTunDNSMode = '' | 'disabled' | 'native' | 'hijack'

interface MihomoTunConfig {
  enable?: boolean
  stack?: TunStack
  'congestion-controller'?: MihomoIPStackOptions['congestion-controller']
  'auto-route'?: boolean
  'auto-redirect'?: boolean
  'auto-detect-interface'?: boolean
  'dns-hijack'?: string[]
  'dns-mode'?: MihomoTunDNSMode
  device?: string
  mtu?: number
  'strict-route'?: boolean
  'disable-icmp-forwarding'?: boolean
  gso?: boolean
  'gso-max-size'?: number
  'udp-timeout'?: number
  'iproute2-table-index'?: number
  'iproute2-rule-index'?: number
  'endpoint-independent-nat'?: boolean
  'route-address-set'?: string[]
  'route-exclude-address-set'?: string[]
  'route-address'?: string[]
  'route-exclude-address'?: string[]
  'include-interface'?: string[]
  'exclude-interface'?: string[]
  'include-uid'?: number[]
  'include-uid-range'?: string[]
  'exclude-uid'?: number[]
  'exclude-uid-range'?: string[]
  'include-android-user'?: string[]
  'include-package'?: string[]
  'exclude-package'?: string[]
}

interface MihomoDNSConfig {
  enable?: boolean
  listen?: string
  ipv6?: boolean
  'ipv6-timeout'?: number
  'prefer-h3'?: boolean
  'enhanced-mode'?: DnsMode
  'fake-ip-range'?: string
  'fake-ip-range6'?: string
  'fake-ip-filter'?: string[]
  'fake-ip-filter-mode'?: FilterMode
  'fake-ip-disable-mapping'?: boolean
  'use-hosts'?: boolean
  'use-system-hosts'?: boolean
  'respect-rules'?: boolean
  'default-nameserver'?: string[]
  nameserver?: string[]
  fallback?: string[]
  'fallback-filter'?: { [key: string]: boolean | string | string[] }
  'proxy-server-nameserver'?: string[]
  'direct-nameserver'?: string[]
  'direct-nameserver-follow-policy'?: boolean
  'fallback-lazy-query'?: boolean
  'listen-routing-mark'?: number
  'nameserver-policy'?: { [key: string]: string | string[] }
  'cache-algorithm'?: string
}

interface MihomoSnifferConfig {
  enable?: boolean
  'parse-pure-ip'?: boolean
  'override-destination'?: boolean
  'force-dns-mapping'?: boolean
  'force-domain'?: string[]
  'skip-domain'?: string[]
  'skip-dst-address'?: string[]
  'skip-src-address'?: string[]
  sniff?: {
    HTTP?: {
      ports: (number | string)[]
      'override-destination'?: boolean
    }
    TLS?: {
      ports: (number | string)[]
    }
    QUIC?: {
      ports: (number | string)[]
    }
  }
}

interface MihomoProfileConfig {
  'store-selected'?: boolean
  'store-fake-ip'?: boolean
}

interface ProxyProviderConfig {
  type?: string
  path?: string
  url?: string
  proxy?: string
  behavior?: string
  interval?: number
  filter?: string
  'exclude-filter'?: string
  'dialer-proxy'?: string
  'size-limit'?: number
  payload?: Record<string, unknown>[]
  'age-secret-key'?: string
  override?: ProxyProviderOverrideConfig
  'health-check'?: {
    enable?: boolean
    url?: string
    interval?: number
    timeout?: number
    lazy?: boolean
    'expected-status'?: string
  }
  header?: Record<string, string[]>
}

interface ProxyProviderOverrideConfig {
  [key: string]: unknown
  udp?: boolean
  up?: string
  down?: string
  'dialer-proxy'?: string
  'skip-cert-verify'?: boolean
  'name-cert-verify'?: string
  'interface-name'?: string
  'routing-mark'?: number
  'ip-version'?: string
  'additional-prefix'?: string
  'additional-suffix'?: string
  'override-expr'?: string[]
}

interface RuleProviderConfig {
  type?: string
  behavior?: string
  path?: string
  url?: string
  proxy?: string
  interval?: number
  format?: string
  payload?: string[]
  header?: Record<string, string[]>
  'path-in-bundle'?: string
}

interface MihomoInboundListenerConfig {
  [key: string]: unknown
  'dns-mode'?: MihomoTunDNSMode
  'congestion-controller'?: MihomoIPStackOptions['congestion-controller']
  type?: string
  enable?: boolean
  listen?: string
  users?: Record<string, string> | Record<string, unknown>[]
  certificate?: string
  'private-key'?: string
  'client-auth-cert'?: string
  'routing-mark'?: number
  'allow-insecure'?: boolean
  'res-tls'?: MihomoInboundRestlsOptions
}
