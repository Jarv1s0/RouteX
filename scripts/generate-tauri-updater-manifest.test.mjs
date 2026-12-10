import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { spawnSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'vitest'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./generate-tauri-updater-manifest.mjs', import.meta.url))

function generateManifest(assetNames, assetVersion = '') {
  const directory = mkdtempSync(path.join(tmpdir(), 'routex-updater-manifest-'))
  const output = path.join(directory, 'latest.json')
  const release = {
    tag_name: 'v4.5.0',
    body: '更新说明',
    published_at: '2026-10-23T00:00:00Z',
    assets: assetNames.flatMap((name) => [
      { name, url: `https://example.invalid/${name}` },
      { name: `${name}.sig`, url: `https://example.invalid/${name}.sig` }
    ])
  }
  const mockFetch = `globalThis.fetch = async (url) => new Response(
    String(url).endsWith('.sig') ? 'test-signature' : JSON.stringify(${JSON.stringify(release)})
  )`
  const preload = `data:text/javascript;base64,${Buffer.from(mockFetch).toString('base64')}`
  try {
    const result = spawnSync(process.execPath, ['--import', preload, script, 'v4.5.0', output], {
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_REPOSITORY: 'test/routex',
        GH_TOKEN: '',
        GITHUB_TOKEN: '',
        VERSION: assetVersion,
        RELEASE_ASSET_VERSION: assetVersion
      }
    })
    return {
      ...result,
      manifest: result.status === 0 ? JSON.parse(readFileSync(output, 'utf8')) : null
    }
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

test('原生安装包和 macOS 压缩应用继续生成签名更新清单', () => {
  const result = generateManifest([
    'RouteX-setup.exe',
    'RouteX.msi',
    'RouteX.app.tar.gz',
    'RouteX.AppImage',
    'RouteX.deb',
    'RouteX.rpm',
    'RouteX-portable.exe',
    'RouteX-setup.exe.zip',
    'RouteX.AppImage.tar.gz'
  ])
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.manifest.version, '4.5.0')
  assert.deepEqual(Object.keys(result.manifest.platforms).sort(), [
    'darwin-aarch64',
    'darwin-aarch64-app',
    'linux-x86_64',
    'linux-x86_64-appimage',
    'linux-x86_64-deb',
    'linux-x86_64-rpm',
    'windows-x86_64',
    'windows-x86_64-msi',
    'windows-x86_64-nsis'
  ])
  for (const platform of Object.values(result.manifest.platforms)) {
    assert.equal(platform.signature, 'test-signature')
    assert.ok(platform.url.startsWith('https://github.com/test/routex/releases/download/v4.5.0/'))
    assert.doesNotMatch(platform.url, /portable|\.exe\.zip$|\.AppImage\.tar\.gz$/)
  }
})

test('仅有旧版压缩格式时拒绝生成无法安装的更新清单', () => {
  const result = generateManifest(['RouteX-setup.exe.zip', 'RouteX.AppImage.tar.gz'])
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /No signed updater platforms found/)
})

test('自动构建的签名安装包保留完整应用版本并进入更新清单', () => {
  const version = '4.5.0-autobuild.205'
  const result = generateManifest(
    [
      `RouteX-${version}-linux-x86_64.rpm`,
      `RouteX_${version}_amd64.deb`,
      `RouteX-${version}-macos-arm64.app.tar.gz`,
      `RouteX_${version}_x64-setup.exe`,
      'RouteX-4.5.0-autobuild.204-linux-x86_64.rpm'
    ],
    version
  )
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.manifest.version, version)
  assert.deepEqual(Object.keys(result.manifest.platforms).sort(), [
    'darwin-aarch64',
    'darwin-aarch64-app',
    'linux-x86_64-deb',
    'linux-x86_64-rpm',
    'windows-x86_64',
    'windows-x86_64-nsis'
  ])
  assert.ok(
    result.manifest.platforms['linux-x86_64-rpm'].url.endsWith(`${version}-linux-x86_64.rpm`)
  )
  assert.equal(result.manifest.platforms['linux-x86_64-rpm'].signature, 'test-signature')
})

test('发布前可从暂存的本轮构建安装包和签名生成更新清单', () => {
  const version = '4.6.0-autobuild.232'
  const directory = mkdtempSync(path.join(tmpdir(), 'routex-staged-release-'))
  const output = path.join(directory, 'latest.json')
  const assets = path.join(directory, 'assets')
  const notes = path.join(directory, 'release-notes.md')
  const assetNames = [
    `RouteX-${version}-linux-x86_64.rpm`,
    `RouteX_${version}_amd64.deb`,
    `RouteX-${version}-macos-arm64.app.tar.gz`,
    `RouteX_${version}_x64-setup.exe`,
    'RouteX-4.6.0-autobuild.231-linux-x86_64.rpm'
  ]

  mkdirSync(assets)
  writeFileSync(notes, '当前构建更新说明')
  for (const name of assetNames) {
    writeFileSync(path.join(assets, name), 'package')
    writeFileSync(path.join(assets, `${name}.sig`), `signature:${name}`)
  }

  try {
    const result = spawnSync(process.execPath, [script, 'autobuild-main', output], {
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_REPOSITORY: 'test/routex',
        RELEASE_ASSET_DIR: assets,
        RELEASE_NOTES_FILE: notes,
        RELEASE_ASSET_VERSION: version,
        VERSION: version,
        REQUIRED_UPDATE_PLATFORMS:
          'windows-x86_64-nsis,linux-x86_64-deb,linux-x86_64-rpm,darwin-aarch64-app'
      }
    })

    assert.equal(result.status, 0, result.stderr)
    const manifest = JSON.parse(readFileSync(output, 'utf8'))
    assert.equal(manifest.version, version)
    assert.equal(manifest.notes, '当前构建更新说明')
    assert.equal(Object.keys(manifest.platforms).length, 6)
    assert.ok(
      Object.values(manifest.platforms).every(({ signature }) => signature.startsWith('signature:'))
    )
    assert.ok(Object.values(manifest.platforms).every(({ url }) => url.includes(version)))

    const macAsset = `RouteX-${version}-macos-arm64.app.tar.gz`
    unlinkSync(path.join(assets, macAsset))
    unlinkSync(path.join(assets, `${macAsset}.sig`))
    const incompleteResult = spawnSync(process.execPath, [script, 'autobuild-main', output], {
      encoding: 'utf8',
      env: {
        ...process.env,
        GITHUB_REPOSITORY: 'test/routex',
        RELEASE_ASSET_DIR: assets,
        RELEASE_NOTES_FILE: notes,
        RELEASE_ASSET_VERSION: version,
        VERSION: version,
        REQUIRED_UPDATE_PLATFORMS: 'darwin-aarch64-app'
      }
    })
    assert.notEqual(incompleteResult.status, 0)
    assert.match(incompleteResult.stderr, /Missing signed updater platforms.*darwin-aarch64-app/)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
