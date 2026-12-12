// v0.1.9: a workflow review is recorded only after `FULL=1 ./runall.sh` ends `VERDICT: PASS` on a commit that contains its
// `last_review_commit` (M132, seeded from MailToDrive L132). runall's GUARDs run only inside runall.sh, so a review approved
// from single suites can approve a commit runall fails (MailToDrive 028de23). tests/workflow_review.json `full_runall` names
// that run: { sha, verdict, where, date }. It stays null only while no review has been held: in the unfilled template
// (`last_review_commit` still the placeholder) and in a new project whose `last_review_commit` is its first commit
// (README § Start a project, step 4), which needs full history to tell. Checked here on this repository's own record, then
// on a scratch git repository with MailToDrive's mutants (v31220 §4) and the null cases.
// Run: node tests/v019.test.js
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const D = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, m, x = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + m + (c || !x ? '' : '  -- ' + String(x).slice(0, 300))); };
const PLACEHOLDER = 'SET_TO_THE_FIRST_COMMIT_AFTER_CREATING_THE_PROJECT';
const NOGC = { GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'gc.auto', GIT_CONFIG_VALUE_0: '0', GIT_CONFIG_KEY_1: 'maintenance.auto', GIT_CONFIG_VALUE_1: 'false' };
const ENV = { ...process.env, ...NOGC, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t.invalid' };
const run = (cwd, ...a) => cp.spawnSync('git', a, { cwd, env: ENV, encoding: 'utf8' });
const git = (cwd, ...a) => { const r = run(cwd, ...a); if (r.status !== 0) throw new Error('git ' + a.join(' ') + ': ' + r.stderr); return r.stdout.trim(); };

// problems(rec, dir): what is wrong with a review record in the git repository at dir ([] = nothing)
function problems(rec, dir) {
  if (!rec || typeof rec !== 'object' || !('full_runall' in rec)) return ['tests/workflow_review.json has no full_runall field (null until the first review)'];
  const lrc = String(rec.last_review_commit || ''), f = rec.full_runall;
  if (lrc === PLACEHOLDER) return f === null ? [] : ['full_runall is set while last_review_commit is still the placeholder'];
  if (run(dir, 'rev-parse', '--is-shallow-repository').stdout.trim() !== 'false') return ['the clone is shallow: its history cannot show where last_review_commit and full_runall.sha sit (fetch with full history)'];
  const isAnc = (a, b) => run(dir, 'merge-base', '--is-ancestor', a, b).status === 0;
  if (f === null) {
    const roots = run(dir, 'rev-list', '--max-parents=0', 'HEAD').stdout.split('\n').filter(Boolean);
    return roots.includes(lrc) ? [] : ['full_runall is null but last_review_commit ' + lrc.slice(0, 7) + ' is not the first commit: a review is recorded with the FULL runall PASS it rests on'];
  }
  if (typeof f !== 'object') return ['full_runall is neither null nor a record'];
  const out = [];
  if (!/^[0-9a-f]{40}$/.test(String(f.sha || ''))) out.push('full_runall.sha is not a full commit SHA');
  if (!/^PASS - no regressions$/.test(String(f.verdict || ''))) out.push('full_runall.verdict is not runall\'s PASS line: ' + f.verdict);
  if (!String(f.where || '').trim()) out.push('full_runall.where is empty');
  if (!/^\d{4}-\d\d-\d\d$/.test(String(f.date || ''))) out.push('full_runall.date is not YYYY-MM-DD');
  if (!out.length && !isAnc(lrc, f.sha)) out.push('full_runall.sha ' + f.sha.slice(0, 7) + ' does not contain last_review_commit ' + lrc.slice(0, 7));
  if (!out.length && !isAnc(f.sha, 'HEAD')) out.push('full_runall.sha ' + f.sha.slice(0, 7) + ' is not an ancestor of HEAD');
  if (!out.length) {
    const cd = run(dir, 'show', '-s', '--format=%cs', f.sha).stdout.trim();
    const real = !isNaN(Date.parse(f.date + 'T00:00:00Z')) && new Date(f.date + 'T00:00:00Z').toISOString().slice(0, 10) === f.date;
    if (!real || !cd || f.date < cd) out.push('full_runall.date ' + f.date + ' is not a real date on or after its commit date ' + cd);
  }
  return out;
}

// 1. this repository's own record
{ const rec = JSON.parse(fs.readFileSync(path.join(D, 'tests', 'workflow_review.json'), 'utf8'));
  const p = problems(rec, D);
  ok(p.length === 0, 'tests/workflow_review.json: full_runall is null before the first review, else a FULL runall PASS on a commit containing last_review_commit', p.join('; ')); }

// 2. the check itself, on a scratch repository: A (first commit) - B (reviewed) - C (FULL run), and a side branch S off C
{ const T = fs.mkdtempSync(path.join(os.tmpdir(), 'v019-'));
  try {
    const R = path.join(T, 'r'); fs.mkdirSync(R);
    git(R, 'init', '-q', '-b', 'main');
    const commit = m => { fs.appendFileSync(path.join(R, 'f.txt'), m + '\n'); git(R, 'add', '-A'); git(R, 'commit', '-qm', m); return git(R, 'rev-parse', 'HEAD'); };
    const A = commit('A'), B = commit('B'), C = commit('C');
    git(R, 'checkout', '-qb', 'side'); const S = commit('S'); git(R, 'checkout', '-q', 'main');
    const day = git(R, 'show', '-s', '--format=%cs', C);
    const base = { last_review_commit: B, last_review_date: day, full_runall: { sha: C, verdict: 'PASS - no regressions', where: 'test', date: day } };
    const withF = o => Object.assign({}, base, { full_runall: Object.assign({}, base.full_runall, o) });
    const good = [
      ['a review recorded with its FULL run', base],
      ['no review yet: last_review_commit is the first commit, full_runall null', { last_review_commit: A, full_runall: null }],
      ['the unfilled template: placeholder and null', { last_review_commit: PLACEHOLDER, full_runall: null }],
    ];
    for (const [name, r] of good) { const p = problems(r, R); ok(p.length === 0, 'accepted: ' + name, p.join('; ')); }
    const bad = [
      ['no full_runall field', { last_review_commit: B }],
      ['a review recorded with full_runall null', Object.assign({}, base, { full_runall: null })],
      ['a record while last_review_commit is the placeholder', Object.assign({}, base, { last_review_commit: PLACEHOLDER })],
      ['a REGRESSION verdict', withF({ verdict: 'REGRESSION - 1 problem(s)' })],
      ['a typed verdict "PASS"', withF({ verdict: 'PASS' })],
      ['a short SHA', withF({ sha: C.slice(0, 7) })],
      ['no where', withF({ where: ' ' })],
      ['a run on a commit older than the review', withF({ sha: A })],
      ['a run on a side branch (contains the review commit, not an ancestor of HEAD)', withF({ sha: S })],
      ['a run dated before its commit (1999-01-01)', withF({ date: '1999-01-01' })],
      ['an impossible date (2026-13-45)', withF({ date: '2026-13-45' })],
    ];
    for (const [name, r] of bad) ok(problems(r, R).length > 0, 'caught: ' + name);
    // a shallow clone cannot tell its first commit: its shallow tip has no parents there
    const SH = path.join(T, 'sh');
    git(T, 'clone', '-q', '--depth', '1', '--no-local', 'file://' + R, SH);
    const tip = git(SH, 'rev-parse', 'HEAD');
    const ps = problems({ last_review_commit: tip, full_runall: null }, SH);
    ok(ps.length > 0 && /shallow/.test(ps[0]), 'caught: null with last_review_commit = the tip of a shallow clone (looks like a first commit there)', ps.join('; '));
  } finally { fs.rmSync(T, { recursive: true, force: true }); } }

// 3. the rule is written where agents and new projects read it
{ const md = fs.readFileSync(path.join(D, 'CLAUDE.md'), 'utf8').replace(/\s+/g, ' ');
  ok(md.includes('A review is recorded only after `FULL=1 ./runall.sh` ends `VERDICT: PASS` on a commit that contains `last_review_commit`'),
    'CLAUDE.md § Workflow-integrity review says a review needs a FULL runall PASS first');
  const rd = fs.readFileSync(path.join(D, 'README.md'), 'utf8').replace(/\s+/g, ' ');
  ok(rd.includes('leave `full_runall` null'), 'README § Start a project step 4 says full_runall stays null');
  const ls = fs.readFileSync(path.join(D, 'tests', 'LESSONS.md'), 'utf8').split('\n').find(l => l.startsWith('| M132 |')) || '';
  ok(ls.includes('full_runall') && ls.includes('tests/v019.test.js'), 'tests/LESSONS.md M132 names the record field and its test'); }

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
