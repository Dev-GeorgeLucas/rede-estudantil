/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const boot = vi.hoisted(() => ({ main: vi.fn(), minimum: vi.fn() }));
vi.mock('@/boot/main-boot.js', () => ({ mainBoot: boot.main }));
vi.mock('@/boot/sub-boot.js', () => ({ subBoot: boot.minimum }));
vi.mock('@/style.scss', () => ({}));
vi.mock('@tabler/icons-webfont/dist/tabler-icons.scss', () => ({}));
vi.mock('icons-subsetter/built/tabler-icons-frontend.css', () => ({}));
vi.mock('vite/modulepreload-polyfill', () => ({}));

beforeEach(() => { vi.resetModules(); boot.main.mockClear(); boot.minimum.mockClear(); });
afterEach(() => window.history.replaceState(null, '', '/'));

test.each([
	'/signup/invitation/fictional-code',
	'/signup/invitation/fictional-code?source=invitation',
	'/signup-complete/fictional-code',
	'/verify-email/fictional-code',
	'/oauth/authorize',
	'/miauth/fictional-session',
	'/auth/fictional-token',
	'/share',
])('boots the minimal layout for the standalone flow %s', async path => {
	window.history.replaceState(null, '', path);
	await import('@/_boot_.js');
	expect(boot.minimum).toHaveBeenCalledOnce();
	expect(boot.main).not.toHaveBeenCalled();
});

test.each(['/', '/feed', '/admin/institutional-invites', '/signup/invitation-other/fictional-code'])('preserves the main layout for %s', async path => {
	window.history.replaceState(null, '', path);
	await import('@/_boot_.js');
	expect(boot.main).toHaveBeenCalledOnce();
	expect(boot.minimum).not.toHaveBeenCalled();
});
