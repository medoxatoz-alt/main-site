import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSrc = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('P0 frontend regressions remain fixed', () => {
  const banners = readSrc('src/sections/admin/BannersTab.tsx');
  assert.match(banners, /api\.post\('\/upload\/image'/);
  assert.doesNotMatch(banners, /api\.post\('\/upload',/);
  assert.doesNotMatch(banners, /\bconfirm\(/);

  const vendorReg = readSrc('src/app/vendor/register/page.tsx');
  assert.match(vendorReg, /gst:\s*formData\.gstNumber/);
  assert.match(vendorReg, /address:\s*formData\.address\.trim\(\)/);

  const signin = readSrc('src/app/signin/page.tsx');
  assert.match(signin, /isSignup:\s*false/);

  const cartDrawer = readSrc('src/components/CartDrawer.tsx');
  assert.match(cartDrawer, /status === 404 \|\| status === 403/);
  assert.match(cartDrawer, /variantId/);
  assert.doesNotMatch(cartDrawer, /via\.placeholder\.com/);
});

test('P1/P2 checkout, confirm modal, footer, auth, and help phone invariants hold', () => {
  const confirmModal = readSrc('src/components/ConfirmActionModal.tsx');
  assert.doesNotMatch(confirmModal, /handleAnywayAction/);
  assert.match(confirmModal, /role="dialog"/);

  const footer = readSrc('src/components/Footer.tsx');
  assert.doesNotMatch(footer, /href:\s*'\/cart'/);
  assert.doesNotMatch(footer, /href:\s*'\/checkout'/);

  const payPage = readSrc('src/app/checkout/pay/page.tsx');
  assert.doesNotMatch(payPage, /&app=1['"`]/);

  const helpModal = readSrc('src/components/HelpSectionModal.tsx');
  assert.match(helpModal, /917997015525/);
  assert.doesNotMatch(helpModal, /919876543210/);

  const adminPage = readSrc('src/app/admin/page.tsx');
  assert.match(adminPage, /setBadgeTick/);

  const forgotPwd = readSrc('src/app/forgot-password/page.tsx');
  assert.doesNotMatch(forgotPwd, /err\.message/);

  assert.equal(fs.existsSync(path.join(root, 'src/app/error.tsx')), true);
  assert.equal(fs.existsSync(path.join(root, 'src/app/global-error.tsx')), true);
  assert.equal(fs.existsSync(path.join(root, 'src/app/not-found.tsx')), true);
});
