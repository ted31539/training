/** 邀請碼的讀取與網址清除（05-architecture.md〈B4. 登入與授權〉〈邀請〉）。 */
import { expect, test } from 'vitest';
import { readInvite, withoutInvite } from '../src/lib/invite.ts';

test.each([
  ['?invite=abc', 'abc'],
  ['?liff.state=%3Finvite%3Dabc', 'abc'],
  ['?liff.state=%2Fstudent%3Fx%3D1%26invite%3Dabc%23top', 'abc'],
  ['?liff.state=%2Fprivacy', undefined],
  ['?invite=', undefined],
  ['', undefined],
])('readInvite(%j)', (search, expected) => {
  expect(readInvite(search)).toBe(expected);
});

test('withoutInvite 只拿掉 invite 與 liff.state', () => {
  expect(withoutInvite('http://localhost/student?invite=abc&x=1&liff.state=%3Finvite%3Dabc#top')).toBe('/student?x=1#top');
  expect(withoutInvite('http://localhost/?invite=abc')).toBe('/');
});
