import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

// A VU is one dedicated student account. Each VU owns its cookie jar.
const apiBaseUrl = (__ENV.API_BASE_URL || '').replace(/\/+$/, '');
const clientOrigin = (__ENV.CLIENT_ORIGIN || '').trim();
const examId = (__ENV.EXAM_ID || '').trim();
const targetVUs = Number(__ENV.VUS || 50);
const sessionDurationSeconds = Number(__ENV.SESSION_DURATION_SECONDS || 900);
const autosaveIntervalSeconds = Number(__ENV.AUTOSAVE_INTERVAL_SECONDS || 30);
const questionRefreshIntervalSeconds = Number(__ENV.QUESTION_REFRESH_INTERVAL_SECONDS || 120);
const tokenRefreshIntervalSeconds = Number(__ENV.TOKEN_REFRESH_INTERVAL_SECONDS || 600);
const tokenFile = __ENV.STUDENT_TOKENS_FILE || './student-session-tokens.local.json';

if (!apiBaseUrl) throw new Error('API_BASE_URL is required');
if (!examId) throw new Error('EXAM_ID is required');
if (!Number.isSafeInteger(targetVUs) || targetVUs < 1) throw new Error('VUS must be a positive integer');
if (!Number.isSafeInteger(sessionDurationSeconds) || sessionDurationSeconds < 60 || sessionDurationSeconds > 21600) {
  throw new Error('SESSION_DURATION_SECONDS must be an integer between 60 and 21600');
}
if (!Number.isSafeInteger(autosaveIntervalSeconds) || autosaveIntervalSeconds < 5 || autosaveIntervalSeconds > 300) {
  throw new Error('AUTOSAVE_INTERVAL_SECONDS must be an integer between 5 and 300');
}
if (!Number.isSafeInteger(questionRefreshIntervalSeconds) || questionRefreshIntervalSeconds < 30 || questionRefreshIntervalSeconds > 600) {
  throw new Error('QUESTION_REFRESH_INTERVAL_SECONDS must be an integer between 30 and 600');
}
if (!Number.isSafeInteger(tokenRefreshIntervalSeconds) || tokenRefreshIntervalSeconds < 30 || tokenRefreshIntervalSeconds > 840) {
  throw new Error('TOKEN_REFRESH_INTERVAL_SECONDS must be an integer between 30 and 840; keep it below JWT_ACCESS_EXPIRES_IN');
}
if (autosaveIntervalSeconds > tokenRefreshIntervalSeconds) {
  throw new Error('AUTOSAVE_INTERVAL_SECONDS must not exceed TOKEN_REFRESH_INTERVAL_SECONDS');
}

let apiUrl;
let clientOriginUrl;
try {
  apiUrl = new URL(apiBaseUrl);
  clientOriginUrl = new URL(clientOrigin);
} catch (_error) {
  throw new Error('API_BASE_URL and CLIENT_ORIGIN must be valid absolute URLs');
}
if (!['http:', 'https:'].includes(apiUrl.protocol) || apiUrl.search || apiUrl.hash) {
  throw new Error('API_BASE_URL must use HTTP(S) and must not contain a query or fragment');
}
if (!clientOrigin || !['http:', 'https:'].includes(clientOriginUrl.protocol) ||
    clientOriginUrl.pathname !== '/' || clientOriginUrl.search || clientOriginUrl.hash) {
  throw new Error('CLIENT_ORIGIN must be an origin only, without path, query, or fragment');
}

let studentSessions;
try {
  studentSessions = JSON.parse(open(tokenFile));
} catch (_error) {
  throw new Error('Could not read ' + tokenFile + '. Provide a local JSON array of access/refresh token pairs.');
}
if (!Array.isArray(studentSessions) || studentSessions.length < targetVUs ||
    studentSessions.slice(0, targetVUs).some(session =>
      !session || typeof session.accessToken !== 'string' || !session.accessToken.trim() ||
      typeof session.refreshToken !== 'string' || !session.refreshToken.trim())) {
  throw new Error('The token file must contain at least ' + targetVUs +
    ' objects with non-empty accessToken and refreshToken values.');
}

const flowFailures = new Rate('sustained_exam_flow_failures');
const startDuration = new Trend('sustained_exam_start_duration', true);
const refreshDuration = new Trend('sustained_token_refresh_duration', true);
const questionDuration = new Trend('sustained_question_refresh_duration', true);
const autosaveDuration = new Trend('sustained_autosave_duration', true);
const finishDuration = new Trend('sustained_exam_finish_duration', true);

const startP95 = Number(__ENV.START_P95_MS || 2500);
const refreshP95 = Number(__ENV.REFRESH_P95_MS || 2500);
const questionP95 = Number(__ENV.QUESTION_P95_MS || 2500);
const autosaveP95 = Number(__ENV.AUTOSAVE_P95_MS || 2500);
const finishP95 = Number(__ENV.FINISH_P95_MS || 3000);

export const options = {
  scenarios: {
    sustained_exam_sessions: {
      executor: 'per-vu-iterations',
      vus: targetVUs,
      iterations: 1,
      maxDuration: __ENV.MAX_DURATION || (sessionDurationSeconds + 180) + 's',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    sustained_exam_flow_failures: ['rate<0.01'],
    sustained_exam_start_duration: ['p(95)<' + startP95],
    sustained_token_refresh_duration: ['p(95)<' + refreshP95],
    sustained_question_refresh_duration: ['p(95)<' + questionP95],
    sustained_autosave_duration: ['p(95)<' + autosaveP95],
    sustained_exam_finish_duration: ['p(95)<' + finishP95],
  },
};

function createClientId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
    const value = Math.floor(Math.random() * 16);
    return (character === 'x' ? value : (value & 0x3) | 0x8).toString(16);
  });
}

function requestParams(accessToken, clientId, step) {
  return {
    headers: {
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json',
      'X-Exam-Client': clientId,
      Origin: clientOriginUrl.origin,
    },
    tags: { step },
    timeout: __ENV.REQUEST_TIMEOUT || '30s',
  };
}

function failFlow() {
  // One sample per VU flow; successful earlier requests cannot dilute a failure.
  flowFailures.add(1);
}

function refreshAccessToken(refreshUrl) {
  const response = http.post(refreshUrl, null, {
    headers: {
      'Content-Type': 'application/json',
      Origin: clientOriginUrl.origin,
    },
    tags: { step: 'refresh' },
    timeout: __ENV.REQUEST_TIMEOUT || '30s',
  });
  refreshDuration.add(response.timings.duration);

  let accessToken = '';
  if (response.status === 200) {
    try {
      accessToken = response.json('accessToken') || '';
    } catch (_error) {
      accessToken = '';
    }
  }
  const valid = check(response, {
    'session refresh returns a new access token': () =>
      response.status === 200 && typeof accessToken === 'string' && accessToken.length > 0,
  });
  return valid ? accessToken : null;
}

function loadQuestions(examPath, accessToken, clientId) {
  const response = http.get(
    apiBaseUrl + examPath + '/questions',
    requestParams(accessToken, clientId, 'questions'),
  );
  questionDuration.add(response.timings.duration);

  let questions = null;
  if (response.status === 200) {
    try {
      questions = response.json();
    } catch (_error) {
      questions = null;
    }
  }
  const valid = check(questions, {
    'question snapshot contains at least one question': value =>
      Array.isArray(value) && value.length > 0 && value.every(item => item && item.id),
  });
  return response.status === 200 && valid ? questions : null;
}

export default function () {
  const session = studentSessions[__VU - 1];
  const clientId = createClientId();
  const examPath = '/exams/' + encodeURIComponent(examId);
  const refreshUrl = apiBaseUrl + '/auth/refresh';
  const cookiePath = apiUrl.pathname.replace(/\/$/, '') + '/auth';
  const jar = http.cookieJar();

  // Nginx rewrites the backend cookie path from /auth to /api/auth.
  // Derive the path from API_BASE_URL so direct API and reverse-proxy use both work.
  jar.set(refreshUrl, 'refreshToken', session.refreshToken, {
    path: cookiePath || '/auth',
    secure: apiUrl.protocol === 'https:',
    http_only: true,
  });

  // Rotate once before the load, proving that the supplied refresh session works.
  let accessToken = refreshAccessToken(refreshUrl);
  if (!accessToken) { failFlow(); return; }

  const start = http.post(
    apiBaseUrl + examPath + '/attempts/start',
    null,
    requestParams(accessToken, clientId, 'start'),
  );
  startDuration.add(start.timings.duration);
  const started = check(start, {
    'attempt start accepted (200/201)': response =>
      response.status === 200 || response.status === 201,
  });
  if (!started) { failFlow(); return; }

  let startInfo = null;
  try {
    startInfo = start.json();
  } catch (_error) {
    startInfo = null;
  }
  const expiresAt = Date.parse(startInfo && startInfo.expiresAt || '');
  const serverNow = Date.parse(startInfo && startInfo.serverNow || '');
  if (!Number.isFinite(expiresAt) || !Number.isFinite(serverNow) ||
      expiresAt - serverNow < (sessionDurationSeconds + 60) * 1000) {
    check(start, {
      'attempt expiry covers the sustained session plus safety margin': () => false,
    });
    failFlow();
    return;
  }

  let questions = loadQuestions(examPath, accessToken, clientId);
  if (!questions) { failFlow(); return; }

  const answers = {};
  for (const question of questions) {
    // Choice 0 is deterministic; this is a capacity test, not score validation.
    answers[question.id] = 0;
  }

  let elapsedSeconds = 0;
  let revision = 0;
  let nextRefreshAt = tokenRefreshIntervalSeconds;
  let nextQuestionRefreshAt = questionRefreshIntervalSeconds;

  while (elapsedSeconds < sessionDurationSeconds) {
    const waitSeconds = Math.min(autosaveIntervalSeconds, sessionDurationSeconds - elapsedSeconds);
    if (waitSeconds > 0) sleep(waitSeconds);
    elapsedSeconds += waitSeconds;

    // Refresh before subsequent API requests; default access-token TTL is 15 minutes.
    if (elapsedSeconds >= nextRefreshAt) {
      accessToken = refreshAccessToken(refreshUrl);
      if (!accessToken) { failFlow(); return; }
      nextRefreshAt = elapsedSeconds + tokenRefreshIntervalSeconds;
    }

    if (elapsedSeconds >= nextQuestionRefreshAt) {
      questions = loadQuestions(examPath, accessToken, clientId);
      if (!questions) { failFlow(); return; }
      nextQuestionRefreshAt = elapsedSeconds + questionRefreshIntervalSeconds;
    }

    revision += 1;
    const autosave = http.patch(
      apiBaseUrl + examPath + '/attempts/answers',
      JSON.stringify({ answers, revision }),
      requestParams(accessToken, clientId, 'autosave'),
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
    if (!check(autosave, { 'sustained session answers autosaved': () => saved })) {
      failFlow();
      return;
    }
  }

  const finish = http.post(
    apiBaseUrl + examPath + '/attempts/finish',
    JSON.stringify({ answers }),
    requestParams(accessToken, clientId, 'finish'),
  );
  finishDuration.add(finish.timings.duration);
  const finished = check(finish, {
    'sustained session attempt finished successfully': response => response.status === 200,
  });
  if (!finished) {
    failFlow();
    return;
  }
  flowFailures.add(0);
}
