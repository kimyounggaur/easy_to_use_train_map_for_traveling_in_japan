// 원천 자료 받기. 결과는 pipeline/raw/ (저장소에 넣지 않음)
// 공식 서버(국토교통성)에 접속할 수 있으면 --official 로 원본 압축 파일도 받는다(풀기는 직접).
import { mkdir, writeFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { SOURCES } from './sources.mjs';

const RAW = new URL('./raw/', import.meta.url);
await mkdir(RAW, { recursive: true });
const official = process.argv.includes('--official');

for (const src of SOURCES) {
  if (src.official && !official) continue;
  const dest = new URL(src.file, RAW);
  try { await stat(dest); if (!process.argv.includes('--force')) { console.log(`있음  ${src.file}`); continue; } } catch {}
  process.stdout.write(`받는 중 ${src.file} ... `);
  const res = await fetch(src.url);
  if (!res.ok) { console.log(`실패 (${res.status})`); process.exitCode = 1; continue; }
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(dest, buf);
  const sha = createHash('sha256').update(buf).digest('hex').slice(0, 16);
  console.log(`${(buf.length / 1e6).toFixed(1)} MB, sha256 ${sha}`);
}
