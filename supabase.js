const crypto = require('crypto');

const SUPABASE_URL = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const OWNER_EMAIL = String(process.env.OWNER_EMAIL || '').trim().toLowerCase();
const OWNER_PASSCODE = String(process.env.OWNER_PASSCODE || '');
const TOKEN_SECRET = String(process.env.TOKEN_SECRET || crypto.createHash('sha256').update(SUPABASE_KEY || OWNER_PASSCODE || 'edusend-local-dev').digest('hex'));

function supabaseEnabled() {
  return Boolean(SUPABASE_URL && SUPABASE_KEY);
}

function ownerConfigured() {
  return Boolean(OWNER_EMAIL && OWNER_PASSCODE);
}

function sbHeaders(extra = {}) {
  return {
    'apikey': SUPABASE_KEY,
    'Authorization': `Bearer ${SUPABASE_KEY}`,
    'Content-Type': 'application/json',
    ...extra
  };
}

async function sbFetch(pathAndQuery, options = {}) {
  if (!supabaseEnabled()) throw new Error('Supabase is not configured on this server.');
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${pathAndQuery}`, {
    ...options,
    headers: sbHeaders(options.headers || {})
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = (data && (data.message || data.error || data.hint)) || text.slice(0, 200) || `Supabase error ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

function hashPasscode(passcode) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(passcode), salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPasscode(passcode, stored) {
  const parts = String(stored || '').split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  const candidate = crypto.scryptSync(String(passcode), salt, 32);
  const expected = Buffer.from(hashHex, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function signToken(payload) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + 24 * 60 * 60 * 1000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload || !payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function computeSnapshot(workspaceKey, db) {
  const user = (db.users || [])[0] || {};
  const cls = (db.classes || [])[0] || {};
  const assessment = (db.assessments || []).find(a => a.id === cls.activeAssessmentId) || (db.assessments || [])[0] || {};
  const subjects = (db.subjects || []).filter(s => s.classId === cls.id && s.active !== false);
  const pupils = (db.pupils || []).filter(p => p.classId === cls.id && p.active !== false);
  const marks = db.marks || {};
  const isPromoAssessment = String(cls.term || '').trim() === 'Term 3' && String(assessment.name || '').trim() === 'End of Term Test';

  let completedCount = 0;
  let proceedCount = 0;
  let repeatCount = 0;

  for (const p of pupils) {
    let checked = 0;
    let passed = 0;
    for (const s of subjects) {
      const raw = marks[`${assessment.id}:${p.id}:${s.id}`];
      const absent = raw === 'ABSENT';
      const hasMark = !absent && raw !== null && raw !== undefined && raw !== '' && Number.isFinite(Number(raw));
      if (absent || hasMark) checked++;
      if (hasMark && Number(raw) >= 40) passed++;
    }
    const isComplete = subjects.length > 0 && checked === subjects.length;
    if (isComplete) {
      completedCount++;
      if (isPromoAssessment) {
        if (passed >= 4) proceedCount++;
        else repeatCount++;
      }
    }
  }

  const snapshotKey = [
    workspaceKey,
    String(cls.name || 'class').trim().toLowerCase(),
    String(cls.term || 'term').trim().toLowerCase(),
    String(cls.academicYear || '').trim(),
    String(assessment.name || 'assessment').trim().toLowerCase()
  ].join('|');

  return {
    snapshot_key: snapshotKey,
    workspace_key: workspaceKey,
    school_name: String(cls.schoolName || '').trim(),
    class_name: String(cls.name || '').trim(),
    teacher_name: String(cls.teacherName || user.name || '').trim(),
    term: String(cls.term || '').trim(),
    academic_year: String(cls.academicYear || '').trim(),
    assessment_name: String(assessment.name || '').trim(),
    total_pupils: pupils.length,
    completed_count: completedCount,
    proceed_count: proceedCount,
    repeat_count: repeatCount,
    submitted_at: new Date().toISOString()
  };
}

function hasMeaningfulData(db) {
  const pupils = (db?.pupils || []).filter(p => p.active !== false).length;
  const subjects = (db?.subjects || []).filter(s => s.active !== false).length;
  const marks = Object.keys(db?.marks || {}).length;
  return pupils > 0 || subjects > 0 || marks > 0;
}

async function syncWorkspaceToSupabase(workspaceKey, db) {
  if (!supabaseEnabled() || !workspaceKey || !hasMeaningfulData(db)) return false;
  const snap = computeSnapshot(workspaceKey, db);
  await sbFetch('edusend_workspaces?on_conflict=workspace_key', {
    method: 'POST',
    headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{
      workspace_key: workspaceKey,
      school_name: snap.school_name,
      class_name: snap.class_name,
      teacher_name: snap.teacher_name,
      term: snap.term,
      academic_year: snap.academic_year,
      assessment_name: snap.assessment_name,
      data: db,
      updated_at: snap.submitted_at
    }, ...(snap.snapshot_key && snap.snapshot_key !== workspaceKey ? [{
      workspace_key: snap.snapshot_key,
      school_name: snap.school_name,
      class_name: snap.class_name,
      teacher_name: snap.teacher_name,
      term: snap.term,
      academic_year: snap.academic_year,
      assessment_name: snap.assessment_name,
      data: db,
      updated_at: snap.submitted_at
    }] : [])])
  });
  await sbFetch('edusend_class_snapshots?on_conflict=snapshot_key', {
    method: 'POST',
    headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([snap])
  });
  return true;
}

async function authenticateAdmin(email, passcode) {
  const e = String(email || '').trim().toLowerCase();
  const p = String(passcode || '');
  if (!e || !p) return null;
  if (ownerConfigured() && e === OWNER_EMAIL) {
    const a = Buffer.from(p);
    const b = Buffer.from(OWNER_PASSCODE);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return { email: OWNER_EMAIL, displayName: 'Owner', role: 'owner', canEdit: true };
    }
    return null;
  }
  if (!supabaseEnabled()) return null;
  const rows = await sbFetch(`edusend_guidance_users?email=eq.${encodeURIComponent(e)}&select=id,email,display_name,passcode_hash,can_edit,active`);
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || !row.active) return null;
  if (!verifyPasscode(p, row.passcode_hash)) return null;
  return { id: row.id, email: row.email, displayName: row.display_name, role: 'guidance', canEdit: Boolean(row.can_edit) };
}

async function listSnapshots() {
  if (!supabaseEnabled()) return [];
  return await sbFetch('edusend_class_snapshots?select=*&order=submitted_at.desc');
}

async function getWorkspaceRecord(workspaceKey) {
  if (!supabaseEnabled()) return null;
  const rows = await sbFetch(`edusend_workspaces?workspace_key=eq.${encodeURIComponent(workspaceKey)}&select=*`);
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function listGuidanceUsers() {
  if (!supabaseEnabled()) return [];
  return await sbFetch('edusend_guidance_users?select=id,email,display_name,can_edit,active,created_at&order=created_at.desc');
}

async function upsertGuidanceUser({ email, displayName, passcode, canEdit, active }) {
  const e = String(email || '').trim().toLowerCase();
  const name = String(displayName || '').trim() || e;
  if (!e || !e.includes('@')) throw new Error('Enter a valid email address.');
  const existing = await sbFetch(`edusend_guidance_users?email=eq.${encodeURIComponent(e)}&select=id,passcode_hash`);
  const row = Array.isArray(existing) ? existing[0] : null;
  if (!row && !String(passcode || '').trim()) throw new Error('Enter a passcode for the new Guidance member.');
  const body = {
    email: e,
    display_name: name,
    can_edit: Boolean(canEdit),
    active: active !== false
  };
  if (String(passcode || '').trim()) body.passcode_hash = hashPasscode(String(passcode).trim());
  else body.passcode_hash = row.passcode_hash;
  const res = await sbFetch('edusend_guidance_users?on_conflict=email', {
    method: 'POST',
    headers: { 'Prefer': 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify([body])
  });
  return Array.isArray(res) ? res[0] : res;
}

async function deleteGuidanceUser(id) {
  return await sbFetch(`edusend_guidance_users?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
}

async function deleteSnapshot(snapshotKey) {
  if (!supabaseEnabled() || !snapshotKey) return false;
  await sbFetch(`edusend_class_snapshots?snapshot_key=eq.${encodeURIComponent(snapshotKey)}`, { method: 'DELETE' });
  if (snapshotKey.includes('|')) {
    await sbFetch(`edusend_workspaces?workspace_key=eq.${encodeURIComponent(snapshotKey)}`, { method: 'DELETE' });
  }
  return true;
}

const DEVICE_PREFIX = '__device__|';

function cleanDeviceId(id) {
  return String(id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function describeDevice(ua) {
  const s = String(ua || '');
  let os = 'Device';
  if (/iPhone/i.test(s)) os = 'iPhone';
  else if (/iPad/i.test(s)) os = 'iPad';
  else if (/Android/i.test(s)) {
    const m = s.match(/Android\s+([0-9.]+)(?:;\s*([^;\)]+))?/i);
    const model = m && m[2] ? m[2].replace(/\s*Build\/.*$/i, '').trim() : '';
    os = model ? `${model} (Android ${m[1]})` : (m ? `Android ${m[1]}` : 'Android');
  } else if (/Windows/i.test(s)) os = 'Windows PC';
  else if (/Mac OS X/i.test(s)) os = 'Mac';
  let browser = 'Browser';
  if (/Edg\//i.test(s)) browser = 'Edge';
  else if (/SamsungBrowser\//i.test(s)) browser = 'Samsung Internet';
  else if (/OPR\/|Opera/i.test(s)) browser = 'Opera';
  else if (/Phoenix/i.test(s)) browser = 'Phoenix';
  else if (/Firefox|FxiOS/i.test(s)) browser = 'Firefox';
  else if (/Chrome|CriOS/i.test(s)) browser = 'Chrome';
  else if (/Safari/i.test(s)) browser = 'Safari';
  return `${os} • ${browser}`;
}
async function recordDeviceEvent(payload = {}, errorEntry = null) {
  if (!supabaseEnabled()) return false;
  const deviceId = cleanDeviceId(payload.deviceId);
  if (!deviceId) return false;
  const key = DEVICE_PREFIX + deviceId;
  const now = new Date().toISOString();
  let existingData = {};
  try {
    const prev = await getWorkspaceRecord(key);
    if (prev && prev.data && typeof prev.data === 'object') existingData = prev.data;
  } catch (e) {}

  const ua = String(payload.userAgent || existingData.userAgent || '').slice(0, 300);
  const errors = Array.isArray(existingData.errors) ? existingData.errors.slice(0, 9) : [];
  let lastError = existingData.lastError || null;
  if (errorEntry && (errorEntry.reason || errorEntry.target)) {
    const entry = {
      at: now,
      kind: String(errorEntry.kind || 'error').slice(0, 40),
      target: String(errorEntry.target || '').slice(0, 220),
      status: errorEntry.status != null ? Number(errorEntry.status) : null,
      reason: String(errorEntry.reason || 'Unknown error').slice(0, 300),
      ms: errorEntry.ms != null ? Number(errorEntry.ms) : null,
      host: String(payload.host || '').slice(0, 120),
      version: String(payload.version || '').slice(0, 24)
    };
    errors.unshift(entry);
    lastError = entry;
  }

  const host = String(payload.host || existingData.host || '').slice(0, 120);
  const version = String(payload.version || existingData.version || '').slice(0, 24);
  const teacherName = String(payload.teacherName || existingData.teacherName || '').slice(0, 120);
  const className = String(payload.className || existingData.className || '').slice(0, 120);
  const data = {
    deviceId,
    deviceLabel: describeDevice(ua),
    userAgent: ua,
    version,
    host,
    online: payload.online !== undefined ? Boolean(payload.online) : existingData.online,
    net: String(payload.net || existingData.net || '').slice(0, 80),
    screen: String(payload.screen || existingData.screen || '').slice(0, 40),
    language: String(payload.language || existingData.language || '').slice(0, 30),
    teacherName,
    className,
    workspaceKey: String(payload.workspaceKey || existingData.workspaceKey || '').slice(0, 80),
    firstSeen: existingData.firstSeen || now,
    lastSeen: now,
    lastError,
    errors: errors.slice(0, 10)
  };

  await sbFetch('edusend_workspaces?on_conflict=workspace_key', {
    method: 'POST',
    headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{
      workspace_key: key,
      school_name: host,
      class_name: className,
      teacher_name: teacherName,
      term: version,
      academic_year: '',
      assessment_name: lastError ? 'ERROR' : 'OK',
      data,
      updated_at: now
    }])
  });
  return true;
}
async function listDevices() {
  if (!supabaseEnabled()) return [];
  const rows = await sbFetch('edusend_workspaces?workspace_key=like.__device__|*&select=workspace_key,school_name,class_name,teacher_name,term,assessment_name,data,updated_at&order=updated_at.desc');
  if (!Array.isArray(rows)) return [];
  return rows.map(r => {
    const d = (r && r.data && typeof r.data === 'object') ? r.data : {};
    const errors = Array.isArray(d.errors) ? d.errors : [];
    return {
      deviceId: d.deviceId || String(r.workspace_key || '').replace(DEVICE_PREFIX, ''),
      deviceLabel: d.deviceLabel || describeDevice(d.userAgent || ''),
      userAgent: d.userAgent || '',
      version: d.version || r.term || '',
      host: d.host || r.school_name || '',
      online: d.online !== false,
      net: d.net || '',
      screen: d.screen || '',
      language: d.language || '',
      teacherName: d.teacherName || r.teacher_name || '',
      className: d.className || r.class_name || '',
      firstSeen: d.firstSeen || r.updated_at || '',
      lastSeen: d.lastSeen || r.updated_at || '',
      lastError: d.lastError || errors[0] || null,
      errors,
      errorCount: errors.length
    };
  });
}



module.exports = {
  supabaseEnabled,
  ownerConfigured,
  computeSnapshot,
  syncWorkspaceToSupabase,
  authenticateAdmin,
  signToken,
  verifyToken,
  listSnapshots,
  getWorkspaceRecord,
  listGuidanceUsers,
  upsertGuidanceUser,
  deleteGuidanceUser,
  deleteSnapshot,
recordDeviceEvent,
listDevices
};
