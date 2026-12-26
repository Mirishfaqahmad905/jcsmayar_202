import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { get, put } from '@vercel/blob';
const DATA_DIR = path.join(process.cwd(), 'server', 'data');
const FILES = ['admin.json','college.json','faculty.json','programs.json','admissions.json','about.json','contact.json','notifications.json','gallery.json','settings.json','carousel.json'];
const blobEnabled = Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
const cache = new Map<string, unknown>();
const pending = new Set<Promise<unknown>>();
let loadPromise: Promise<void> | null = null;
let lastLoad = 0;
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export const storageMode = () => (blobEnabled ? 'vercel-blob' : 'local-files');
async function loadFromBlob() {
  await Promise.all(FILES.map(async (filename) => {
    try {
      const result: any = await get(`jcsmayar-data/${filename}`, { access: 'private', useCache: false } as any);
      if (!result || result.statusCode !== 200 || !result.stream) return;
      const text = await new Response(result.stream).text();
      if (text) cache.set(filename, JSON.parse(text));
    } catch (e) { console.error('[Blob Store] load', filename, e); }
  }));
  lastLoad = Date.now();
}
export async function ensureDataLoaded(force = false) {
  if (!blobEnabled) return;
  if (loadPromise) return loadPromise;
  if (!force && Date.now() - lastLoad < 5000) return;
  loadPromise = (async () => { await flushDataWrites(); await loadFromBlob(); })();
  try { await loadPromise; } finally { loadPromise = null; }
}
export async function flushDataWrites() { while (pending.size) await Promise.allSettled([...pending]); }
function bundled(filename: string) {
  try { const p = path.join(DATA_DIR, filename); if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf-8')); } catch (e) { console.error('[JSON Store] bundled', filename, e); }
  return undefined;
}
export function readJsonFile<T>(filename: string, defaultValue: T): T {
  if (cache.has(filename)) {
    const cached: any = cache.get(filename);
    const seedData: any = bundled(filename);
    if (Array.isArray(cached) && cached.length === 0 && Array.isArray(seedData) && seedData.length > 0) { writeJsonFile(filename, seedData); return clone(seedData as T); }
    if (filename === 'programs.json' && Array.isArray(cached) && Array.isArray(seedData) && cached.some((p: any) => p?.id === 'prog-004' || /humanities/i.test(String(p?.name || '')))) { writeJsonFile(filename, seedData); return clone(seedData as T); }
    if (filename === 'notifications.json' && Array.isArray(cached) && Array.isArray(seedData) && cached.some((n: any) => !n?.message)) { writeJsonFile(filename, seedData); return clone(seedData as T); }
    if (filename === 'college.json' && cached && typeof cached === 'object' && (cached.principalName !== 'Syed Jamal' || !cached.stats?.students)) { const fixed = { ...cached, principalName: 'Syed Jamal', principalTitle: 'Director / Principal', stats: { students: '1200+', faculty: '45+', years: '14+', ...(cached.stats || {}), programs: '3' } }; writeJsonFile(filename, fixed); return clone(fixed as T); }
    return clone(cached as T);
  }
  const seed = bundled(filename);
  if (seed !== undefined) { cache.set(filename, seed); return clone(seed as T); }
  cache.set(filename, clone(defaultValue)); writeJsonFile(filename, defaultValue); return clone(defaultValue);
}
export function writeJsonFile<T>(filename: string, data: T): boolean {
  cache.set(filename, clone(data)); const json = JSON.stringify(data, null, 2);
  if (blobEnabled) {
    const p = put(`jcsmayar-data/${filename}`, json, { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 0 } as any).catch((e) => console.error('[Blob Store] write', filename, e));
    pending.add(p); void p.finally(() => pending.delete(p)); return true;
  }
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); const filePath = path.join(DATA_DIR, filename); const tmp = `${filePath}.${Date.now()}.tmp`; fs.writeFileSync(tmp, json, 'utf-8'); fs.renameSync(tmp, filePath); return true; } catch (e) { console.error('[JSON Store] write', filename, e); return false; }
}
export async function initializeSeedData() {
  await ensureDataLoaded();
  const admin: any = readJsonFile('admin.json', { username: '', passwordHash: '', jwtSecret: '', role: 'admin' });
  const envUser = process.env.ADMIN_USERNAME; const envPass = process.env.ADMIN_PASSWORD;
  if (envUser && envPass && (admin.username !== envUser || !(await bcrypt.compare(envPass, admin.passwordHash || '')))) {
    writeJsonFile('admin.json', { username: envUser, passwordHash: await bcrypt.hash(envPass, 10), jwtSecret: process.env.JWT_SECRET || admin.jwtSecret || '', role: 'admin' });
  } else if (!admin.passwordHash) {
    writeJsonFile('admin.json', { username: envUser || admin.username || 'admin', passwordHash: await bcrypt.hash(envPass || 'change-me', 10), jwtSecret: process.env.JWT_SECRET || admin.jwtSecret || '', role: 'admin' });
  }
  readJsonFile('college.json', { name: 'Jamal College of Sciences Mayar', shortName: 'JCS Mayar', tagline: 'Excellence in Education, Character & Innovation', established: '2012', location: 'Mayar, Jandool, Lower Dir, Khyber Pakhtunkhwa, Pakistan', principalName: 'Syed Jamal', principalTitle: 'Director / Principal', principalMessage: 'Welcome to Jamal College of Sciences Mayar.', principalPhoto: '', logo: '', bannerImage: '', stats: { students: '1200+', faculty: '45+', programs: '3', years: '14+' } });
  readJsonFile('faculty.json', []); readJsonFile('programs.json', []);
  readJsonFile('admissions.json', { isOpen: true, session: '2026-2028', lastDate: '2026-08-31', eligibility: ['Matriculation (SSC) passed from BISE Malakand or equivalent board.'], requiredDocuments: ['Matric DMC (Original + 2 Photocopies)', 'School Leaving Certificate (Original)', 'CNIC / B-Form Copy', 'Father CNIC Copy', '4 Passport Size Photographs'], steps: [{ title: 'Submit Application', description: 'Fill out the online application form or visit the campus admission office.' }, { title: 'Document Verification', description: 'Submit required documents for verification.' }, { title: 'Merit List & Interview', description: 'Check merit lists and attend interview.' }, { title: 'Fee Submission', description: 'Pay admission fee to confirm your seat.' }], feeStructure: [], scholarships: [] });
  readJsonFile('about.json', { history: 'Jamal College of Sciences Mayar was established to provide quality science and arts education in Mayar, Jandool, Lower Dir.', mission: 'To empower students with knowledge, character, and skills.', vision: 'To be a leading institution of academic excellence in Khyber Pakhtunkhwa.', values: ['Integrity', 'Excellence', 'Respect', 'Innovation', 'Community Service'], facilities: [] });
  readJsonFile('contact.json', { address: 'Jamal College of Sciences, Main Road Mayar, Tehsil Jandool, District Lower Dir, KPK, Pakistan', phone: '', mobile: '', email: 'info@jcsmayar.edu.pk', officeHours: 'Monday - Saturday: 8:00 AM - 2:00 PM', mapEmbedUrl: '', socialLinks: { facebook: 'https://www.facebook.com/JCSmayar/', youtube: '', instagram: '', twitter: '' } });
  readJsonFile('notifications.json', []); readJsonFile('gallery.json', []);
  readJsonFile('settings.json', { siteTitle: 'Jamal College of Sciences Mayar', metaDescription: 'Official website of Jamal College of Sciences Mayar, Jandool, Lower Dir.', themeColor: '#0f766e', announcementBar: { enabled: true, text: 'Admissions Open for Session 2026-2028', link: '#admissions' }, footerText: 'Jamal College of Sciences Mayar. All rights reserved.', maintenanceMode: false });
  readJsonFile('carousel.json', []);
  await flushDataWrites();
}
