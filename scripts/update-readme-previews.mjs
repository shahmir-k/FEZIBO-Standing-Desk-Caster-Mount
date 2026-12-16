import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath, pathToFileURL} from 'node:url';

// Optional argument: a directory containing the meshoptimizer package.
const specifier = process.argv[2]
  ? pathToFileURL(path.resolve(process.argv[2], 'index.js')).href
  : 'meshoptimizer';
const {MeshoptSimplifier} = await import(specifier);
await MeshoptSimplifier.ready;
const root = fileURLToPath(new URL('../', import.meta.url));
const previews = path.join(root, 'models/previews');
const readme = path.join(root, 'README.md');
const start = '<!-- START EMBEDDED MODEL PREVIEWS -->';
const end = '<!-- END EMBEDDED MODEL PREVIEWS -->';
const current = await fs.readFile(readme, 'utf8');
const existing = new RegExp(`${start}[\\s\\S]*?${end}\\n\\n`);
const base = current.replace(existing, '');
const manifest = JSON.parse(await fs.readFile(path.join(root,'models/sources.json'), 'utf8'));

function parseSTL(buffer) {
  const count = buffer.readUInt32LE(80);
  if (buffer.length !== 84 + count * 50) throw Error('Invalid binary STL');
  const positions = [], indices = [], lookup = new Map();
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < 3; j++) {
      const offset = 84 + i * 50 + 12 + j * 12;
      const vertex = [0, 4, 8].map(k => buffer.readFloatLE(offset + k));
      const key = vertex.join(',');
      if (!lookup.has(key)) {
        lookup.set(key, positions.length / 3);
        positions.push(...vertex);
      }
      indices.push(lookup.get(key));
    }
  }
  return {count, positions: new Float32Array(positions), indices: new Uint32Array(indices)};
}

const fmt = x => Number(x.toFixed(6)).toString();
function asciiSTL(name, positions, indices) {
  const lines = [`solid ${name}`];
  for (let i = 0; i < indices.length; i += 3) {
    const vertices = [...indices.slice(i, i + 3)].map(index =>
      [...positions.slice(index * 3, index * 3 + 3)].map(x => Number(fmt(x))));
    const [a,b,c] = vertices;
    const u = b.map((v,k) => v-a[k]), v = c.map((x,k) => x-a[k]);
    const normal = [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const length = Math.hypot(...normal);
    if (length < 1e-10) throw Error('Degenerate preview triangle after rounding');
    lines.push(`facet normal ${normal.map(x => fmt(x/length)).join(' ')}`, 'outer loop',
      ...vertices.map(vertex => `vertex ${vertex.map(fmt).join(' ')}`), 'endloop', 'endfacet');
  }
  lines.push(`endsolid ${name}`, '');
  return lines.join('\n');
}

const sources = [];
for (const file of manifest.files.filter(f => f.format === 'STL')) {
  const buffer = await fs.readFile(path.join(root, 'models', file.file));
  if (crypto.createHash('sha256').update(buffer).digest('hex') !== file.sha256)
    throw Error(`Source checksum mismatch: ${file.file}`);
  sources.push({file, mesh: parseSTL(buffer)});
}
let result;
for (const target of [1200, 1000, 800]) {
  const models = sources.map(({file,mesh}) => {
    const [indices,error] = MeshoptSimplifier.simplify(mesh.indices,mesh.positions,3,target*3,0.002,['RegularizeLight']);
    const name = `${file.part} Preview`;
    return {file, sourceTriangles:mesh.count, triangles:indices.length/3, relativeError:error,
      name, ascii:asciiSTL(name,mesh.positions,indices)};
  });
  const sections = models.map(model => `### ${model.file.part}\n\n\`\`\`stl\n${model.ascii}\`\`\`\n`);
  const block = `${start}\n### Interactive 3D previews\n\nDrag to rotate each preview. Use the download links above for the full-resolution printing files.\n\n${sections.join('\n')}\n${end}\n\n`;
  const updated = base.replace('## Compatibility\n',block+'## Compatibility\n');
  if (updated === base) throw Error('Compatibility heading not found');
  if (Buffer.byteLength(updated) < 380*1024) {result={models,updated};break;}
}
if (!result) throw Error('Cannot fit previews within the README size budget without exceeding the error limit');
await fs.mkdir(previews, {recursive:true});
const records = [];
for (const model of result.models) {
  const filename = `${model.file.part}-preview.stl`;
  await fs.writeFile(path.join(previews,filename),model.ascii);
  records.push({part:model.file.part,file:filename,source:`../${model.file.file}`,
    sourceSha256:model.file.sha256,sourceTriangles:model.sourceTriangles,previewTriangles:model.triangles,
    simplificationRelativeError:model.relativeError,simplificationFlags:['RegularizeLight'],coordinateDecimals:6,
    sha256:crypto.createHash('sha256').update(model.ascii).digest('hex')});
  console.log(`${model.file.part}: ${model.sourceTriangles} -> ${model.triangles} triangles, ${Buffer.byteLength(model.ascii)} ASCII bytes, relative error ${model.relativeError}`);
}
await fs.writeFile(path.join(previews,'sources.json'),JSON.stringify({purpose:'README visualization only; use original models for printing',simplifier:'meshoptimizer 1.3.0',files:records},null,2)+'\n');
await fs.writeFile(readme,result.updated);
console.log(`README: ${Buffer.byteLength(result.updated)} bytes`);
