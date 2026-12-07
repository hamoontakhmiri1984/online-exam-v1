import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import TextBox from '../src/components/TextBox/TextBox';
import OtpInput from '../src/components/OtpInput/OtpInput';

test('text fields expose invalid state and one associated inline error', () => {
  const message = 'ایمیل را وارد کنید';
  const html = renderToString(
    createElement(TextBox, {
      type: 'text',
      id: 'login-identifier',
      placeholder: 'ایمیل',
      value: '',
      onChange() {},
      error: message,
    }),
  );

  assert.ok(html.includes('aria-invalid="true"'));
  assert.ok(html.includes('aria-describedby="login-identifier-error"'));
  assert.ok(html.includes('id="login-identifier-error"'));
  assert.ok(html.includes('role="alert"'));
  assert.equal((html.match(/ایمیل را وارد کنید/g) ?? []).length, 1);
});

test('OTP errors are announced once and associated with every digit field', () => {
  const message = 'کد تأیید را کامل وارد کنید';
  const html = renderToString(
    createElement(OtpInput, {
      value: '12',
      onChange() {},
      error: true,
      errorMessage: message,
      autoFocus: false,
    }),
  );

  assert.equal((html.match(/aria-invalid="true"/g) ?? []).length, 6);
  assert.equal(
    (html.match(/aria-describedby="verification-code-error"/g) ?? []).length,
    6,
  );
  assert.ok(html.includes('id="verification-code-error"'));
  assert.ok(html.includes('role="alert"'));
  assert.equal((html.match(/کد تأیید را کامل وارد کنید/g) ?? []).length, 1);
});
