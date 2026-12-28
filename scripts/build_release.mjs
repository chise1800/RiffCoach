import { execFileSync } from 'node:child_process';
import { constants } from 'node:fs';
import { copyFile, mkdir, open, readFile, unlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifestPaths = ['package.json', 'src-tauri/tauri.conf.json', 'src-tauri/Cargo.toml'];
const cargoLockPath = 'src-tauri/Cargo.lock';
const outputDirectory = join(root, 'releases');
const cargoTarget = join(root, 'src-tauri', 'target');
const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const bumpParts = ['major', 'minor', 'patch'];
const packageSection = /^\[package\]\r?\n[\s\S]*?(?=^\[|(?![\s\S]))/m;
const cargoVersion = /^([ \t]*version[ \t]*=[ \t]*")([^"\r\n]+)(")/m;
const require = createRequire(import.meta.url);

function readProjectFile(path) {
  return readFile(join(root, path), 'utf8');
}

function writeProjectFile(path, content) {
  return writeFile(join(root, path), content);
}

function parseArguments(args) {
  if (args.length === 2 && args[0] === '--tag' && args[1].startsWith('v') &&
      stableVersion.test(args[1].slice(1))) {
    return { tagVersion: args[1].slice(1) };
  }

  const bump = args[0] ?? 'patch';
  if (args.length <= 1 && bumpParts.includes(bump)) return { bump };
  throw new Error('Используйте pnpm build:version [patch|minor|major] или pnpm build:version --tag vX.Y.Z.');
}

function nextVersion(version, bump) {
  const changedPart = bumpParts.indexOf(bump);
  return version.split('.').map((part, index) => {
    if (index === changedPart) return String(BigInt(part) + 1n);
    return index > changedPart ? '0' : part;
  }).join('.');
}

async function buildRelease(args) {
  if (process.platform !== 'win32') throw new Error('Для этой сборки RiffCoach требуется Windows.');

  await mkdir(outputDirectory, { recursive: true });
  const lockPath = join(outputDirectory, '.build.lock');
  const lock = await open(lockPath, 'wx').catch((error) => {
    if (error.code === 'EEXIST') throw new Error('В этой папке уже запущена сборка релиза.');
    throw error;
  });

  try {
    const originals = await Promise.all([...manifestPaths, cargoLockPath].map(readProjectFile));
    const [packageJson, tauriJson, cargoToml, cargoLock] = originals;
    const packageManifest = JSON.parse(packageJson);
    const tauriConfig = JSON.parse(tauriJson);
    const cargoPackage = cargoToml.match(packageSection)?.[0];
    const current = packageManifest.version;

    if (typeof current !== 'string' || !stableVersion.test(current)) {
      throw new Error('Версия package.json должна иметь формат X.Y.Z.');
    }
    if (tauriConfig.version !== current || cargoPackage?.match(cargoVersion)?.[2] !== current) {
      throw new Error('Версии в package.json, tauri.conf.json и Cargo.toml должны совпадать.');
    }
    if (args.tagVersion && args.tagVersion !== current) {
      throw new Error('Версия тега должна совпадать с версией package.json.');
    }

    const version = args.tagVersion ?? nextVersion(current, args.bump);
    const artifact = join(outputDirectory, 'RiffCoach-v' + version + '.exe');
    try {
      const existing = await open(artifact, 'r');
      await existing.close();
      throw new Error('Файл релиза уже существует: ' + artifact);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }

    const cli = require.resolve('@tauri-apps/cli/tauri.js');
    const command = [cli, 'build', '--no-bundle'];
    if (args.tagVersion) command.push('--', '--locked');

    try {
      if (version !== current) {
        packageManifest.version = version;
        tauriConfig.version = version;
        const updatedCargoPackage = cargoPackage.replace(cargoVersion,
          (_, before, _previous, after) => before + version + after);
        const updatedManifests = [
          JSON.stringify(packageManifest, null, 2) + '\n',
          JSON.stringify(tauriConfig, null, 2) + '\n',
          cargoToml.replace(packageSection, () => updatedCargoPackage),
        ];
        for (const [index, path] of manifestPaths.entries()) {
          await writeProjectFile(path, updatedManifests[index]);
        }
      }

      console.log('Сборка RiffCoach ' + version);
      execFileSync(process.execPath, command, {
        cwd: root,
        env: { ...process.env, CARGO_TARGET_DIR: cargoTarget },
        stdio: 'inherit',
      });

      await copyFile(join(cargoTarget, 'release', 'riffcoach.exe'), artifact, constants.COPYFILE_EXCL);
    } catch (error) {
      if (version !== current) {
        for (const [index, path] of manifestPaths.entries()) {
          await writeProjectFile(path, originals[index]);
        }
        await writeProjectFile(cargoLockPath, cargoLock);
      }
      throw error;
    }
    console.log('Готово: ' + artifact);
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}

try {
  await buildRelease(parseArguments(process.argv.slice(2)));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
