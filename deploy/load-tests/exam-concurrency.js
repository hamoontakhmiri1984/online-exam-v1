import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

// One virtual user represents one distinct student. Every VU runs exactly one
// attempt so a unique exam/student pair is never reused within a test run.
const apiBaseUrl = (__ENV.API_BASE_URL || '').replace(/\/+$/, '');
const examId = (__ENV.EXAM_ID || '').trim();
const targetVUs = Number(__ENV.VUS || 50);
const thinkTimeSeconds = Number(__ENV.THINK_TIME_SECONDS || 0.2);
const tokenFile = __ENV.STUDENT_TOKENS_FILE || './student-tokens.local.json';

if (!apiBaseUrl) throw new Error('API_BASE_URL is required and must include the /api path');
if (!examId) throw new Error('EXAM_ID is required');
if (!Number.isSafeInteger(targetVUs) || targetVUs < 1) throw new Error('VUS must be a positive integer');
if (!Number.isFinite(thinkTimeSeconds) || thinkTimeSeconds < 0 || thinkTimeSeconds > 10) {
  throw new Error('THINK_TIME_SECONDS must be between 0 and 10');
}

let studentTokens;
try {
  studentTokens = JSON.parse(open(tokenFile));
} catch (_error) {
  throw new Error(`Could not read ${tokenFile}. Provide a local JSON array of student access tokens.`);
}

if (
  !Array.isArray(studentTokens) ||
  studentTokens.length < targetVUs ||
  studentTokens.slice(0, targetVUs).some((token) => typeof token !== 'string' || !token.trim())
) {
  throw new Error(`The token file must contain at least ${targetVUs} non-empty student access tokens.`);
}

const flowFailures = new Rate('exam_flow_failures');
const startDuration = new Trend('exam_start_duration', true);
const questionDuration = new Trend('question_fetch_duration', true);
const autosaveDuration = new Trend('autosave_duration', true);
const finishDuration = new Trend('exam_finish_duration', true);

const startP95 = Number(__ENV.START_P95_MS || 2500);
const questionP95 = Number(__ENV.QUESTION_P95_MS || 2500);
const autosaveP95 = Number(__ENV.AUTOSAVE_P95_MS || 2500);
const finishP95 = Number(__ENV.FINISH_P95_MS || 3000);

export const options = {
  scenarios: {
    simultaneous_exam_start: {
      executor: 'per-vu-iterations',
      vus: targetVUs,
      iterations: 1,
      maxDuration: __ENV.MAX_DURATION || '10m',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    exam_flow_failures: ['rate<0.01'],
    exam_start_duration: [`p(95)<${startP95}`],
    question_fetch_duration: [`p(95)<${questionP95}`],
    autosave_duration: [`p(95)<${autosaveP95}`],
    exam_finish_duration: [`p(95)<${finishP95}`],
  },
};

function createClientId() {
  // The API requires a UUID v4 for its per-student exam-tab lease.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const value = Math.floor(Math.random() * 16);
    return (character === 'x' ? value : (value & 0x3) | 0x8).toString(16);
  });
}

function params(token, clientId, step) {
  return {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Exam-Client': clientId,
    },
    tags: { step },
    timeout: __ENV.REQUEST_TIMEOUT || '30s',
  };
}

function failFlow() {
  // One sample per VU flow; do not dilute a failed attempt with prior successful steps.
  flowFailures.add(1);
}

export default function () {
  const token = studentTokens[__VU - 1];
  const clientId = createClientId();
  const examPath = `/exams/${encodeURIComponent(examId)}`;

  const start = http.post(
    `${apiBaseUrl}${examPath}/attempts/start`,
    null,
    params(token, clientId, 'start'),
  );
  startDuration.add(start.timings.duration);
  const started = check(start, {
    'attempt start accepted (200/201)': (response) =>
      response.status === 200 || response.status === 201,
  });
  if (!started) { failFlow(); return; }

  if (thinkTimeSeconds) sleep(thinkTimeSeconds);

  const questionResponse = http.get(
    `${apiBaseUrl}${examPath}/questions`,
    params(token, clientId, 'questions'),
  );
  questionDuration.add(questionResponse.timings.duration);

  let questions = null;
  if (questionResponse.status === 200) {
    try {
      questions = questionResponse.json();
    } catch (_error) {
      questions = null;
    }
  }

  const questionsLoaded = check(questions, {
    'question snapshot contains at least one question': (value) =>
      Array.isArray(value) && value.length > 0 && value.every((item) => item && item.id),
  });
  if (!(questionResponse.status === 200 && questionsLoaded)) { failFlow(); return; }

  const answers = {};
  for (const question of questions) {
    // Choice 0 is deterministic; this is a capacity test, not score validation.
    answers[question.id] = 0;
  }

  if (thinkTimeSeconds) sleep(thinkTimeSeconds);

  const autosave = http.patch(
    `${apiBaseUrl}${examPath}/attempts/answers`,
    JSON.stringify({ answers, revision: 1 }),
    params(token, clientId, 'autosave'),
  );
  autosaveDuration.add(autosave.timings.duration);
  let saved = false;
  if (autosave.status === 200) {
    try {
      saved = autosave.json('saved') === true;
    } catch (_error) {
      saved = false;
    }
  }
  if (!check(autosave, { 'answers autosaved': () => saved })) { failFlow(); return; }

  if (thinkTimeSeconds) sleep(thinkTimeSeconds);

  const finish = http.post(
    `${apiBaseUrl}${examPath}/attempts/finish`,
    JSON.stringify({ answers }),
    params(token, clientId, 'finish'),
  );
  finishDuration.add(finish.timings.duration);
  const finished = check(finish, {
    'attempt finished successfully': (response) => response.status === 200,
  });
  if (!finished) {
    failFlow();
    return;
  }
  flowFailures.add(0);
}
