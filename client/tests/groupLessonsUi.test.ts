import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const modal = readFileSync('src/components/Modal/Modal.tsx', 'utf8');
const page = readFileSync('src/pages/GroupLessonsPage/GroupLessonsPage.tsx', 'utf8');
const form = readFileSync('src/pages/GroupLessonsPage/components/SessionFormModal.tsx', 'utf8');
const sessionCard = readFileSync('src/pages/GroupLessonsPage/components/SessionListItem.tsx', 'utf8');
const player = readFileSync('src/pages/GroupLessonsPage/components/SessionPlayer.tsx', 'utf8');

test('group lessons use the shared learning layout and render one coherent empty state', () => {
  assert.match(page, /<LearningPageLayout/);
  assert.match(page, /eyebrow="مدیریت محتوای آموزشی"/);
  assert.match(page, /title={group\.name}/);
  assert.match(page, /sessions\.length === 0 \? \([\s\S]*?<EmptyState[\s\S]*?: \([\s\S]*?<SessionPlayer/);
  assert.doesNotMatch(page, /form\.validationError && \([\s\S]*?<Toast/);
});

test('lesson cards expose the current selection and distinct accessible edit/delete actions', () => {
  assert.match(sessionCard, /aria-current={isActive \? 'true' : undefined}/);
  assert.match(sessionCard, /aria-label={`پخش جلسه \$\{index \+ 1\}: \$\{session\.title\}`}/);
  assert.match(sessionCard, /aria-label={`ویرایش \$\{session\.title\}`}/);
  assert.match(sessionCard, /aria-label={`حذف \$\{session\.title\}`}/);
  assert.match(sessionCard, /session\.attachments\.length/);
});

test('lesson form keeps link and upload flows, accessible field errors and safe busy states', () => {
  assert.match(form, /scrollBody/);
  assert.match(form, /hideCloseButton/);
  assert.match(form, /onVideoTypeChange\('link'\)/);
  assert.match(form, /onVideoTypeChange\('upload'\)/);
  assert.match(form, /accept="video\/\*"/);
  assert.match(form, /accept="application\/pdf"/);
  assert.match(form, /aria-invalid={titleInvalid}/);
  assert.match(form, /aria-describedby={titleInvalid \? 'session-title-error' : undefined}/);
  assert.match(form, /aria-invalid={videoInvalid}/);
  assert.match(form, /aria-describedby={videoInvalid \? 'session-video-error' : undefined}/);
  assert.match(form, /videoFormatInvalid/);
  assert.match(form, /type="url"/);
  assert.match(form, /لینک ویدیو معتبر نیست/);
  assert.match(form, /disabled={uploadBusy}/);
});

test('modal traps focus, locks page scrolling, and restores previous focus and overflow', () => {
  assert.match(modal, /document\.body\.style\.overflow = 'hidden'/);
  assert.match(modal, /document\.documentElement\.style\.overflow = 'hidden'/);
  assert.match(modal, /document\.body\.style\.overflow = previousBodyOverflow/);
  assert.match(modal, /document\.documentElement\.style\.overflow = previousDocumentOverflow/);
  assert.match(modal, /event\.key !== 'Tab'/);
  assert.match(modal, /previous\.focus\(\)/);
});

test('lesson video player cancels stale signed-url requests and keeps native video controls', () => {
  assert.match(player, /let cancelled = false/);
  assert.match(player, /if \(!cancelled\) setVideoUrl\(url\)/);
  assert.match(player, /return \(\) => \{\s*cancelled = true;/);
  assert.match(player, /controls/);
  assert.match(player, /rel = 'noreferrer'/);
});
