/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import { defineComponent, h, nextTick, reactive, ref } from 'vue';
import { EventEmitter } from 'eventemitter3';
import RuleQueue from '@/pages/admin/note-reviews.vue';
import AdminAccess from '@/ui/_common_/admin-access.vue';
import MobileFooter from '@/ui/_common_/mobile-footer-menu.vue';
import { usePendingAbuseReports } from '@/composables/use-pending-abuse-reports.js';
import { globalEvents } from '@/events.js';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';

const session = vi.hoisted(() => ({ user: null as null | { id: string; token: string; isModerator?: boolean; isAdmin?: boolean } }));
const mocks = vi.hoisted(() => ({ api: vi.fn(), useStream: vi.fn() }));
vi.mock('@/i.js', () => ({ get $i() { return session.user; } }));
vi.mock('@/stream.js', () => ({ useStream: mocks.useStream }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/navbar.js', () => ({ navbarItemDef: {} }));
vi.mock('@/router.js', async () => {
	const { ref } = await import('vue');
	const router = {
		currentRoute: ref({ path: '/feed' }),
		currentRef: ref({ _parsedRoute: { fullPath: '/feed', hash: null as string | null } }),
		push: vi.fn(),
	};
	return { mainRouter: router, useRouter: () => router };
});
vi.mock('@/pages/admin/note-reviews.queue.vue', () => ({ default: { template: '<p>private-rule-terms</p>' } }));
vi.mock('@/os.js', () => ({ post: vi.fn() }));

const global = {
	components: { MkA: { props: ['to'], template: '<a :href="to"><slot/></a>' } },
	directives: { tooltip: {} },
};
const Probe = defineComponent({ setup() { usePendingAbuseReports(); return () => null; } });
let stream: EventEmitter;
let channel: EventEmitter;
let dispose: ReturnType<typeof vi.fn>;
let useChannel: ReturnType<typeof vi.fn>;

beforeEach(() => {
	vi.useFakeTimers();
	Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
	stream = new EventEmitter();
	channel = new EventEmitter();
	dispose = vi.fn();
	useChannel = vi.fn(() => Object.assign(channel, { dispose }));
	mocks.useStream.mockReturnValue(Object.assign(stream, { useChannel }));
	mocks.api.mockReset().mockImplementation(async () => []);
	session.user = reactive({ id: 'moderator', token: 'fake-token', isModerator: true });
});
afterEach(() => { cleanup(); vi.clearAllTimers(); vi.useRealTimers(); vi.clearAllMocks(); });

describe('shared moderation indicator', () => {
	test.each([{ compact: false }, { compact: true }, { compact: true, horizontal: true }])('only the current administrative destination is selected: %j', async props => {
		mocks.api.mockResolvedValue([{ id: 'pending' }]);
		const view = render(AdminAccess, {
			props: { ...props, activeClass: 'selected' },
			global,
			slots: { default: ({ panelActive }: { panelActive: boolean }) => h('a', {
				href: '/admin', class: panelActive ? 'selected' : undefined,
				'aria-current': panelActive ? 'page' : undefined,
			}, 'Panel') },
		});
		await vi.advanceTimersByTimeAsync(0);
		const router = useRouter();
		for (const [fullPath, destination] of [
			['/admin', '/admin'],
			['/admin/users', '/admin'],
			['/admin/abuses', '/admin/abuses'],
			['/admin/abuses#rules', '/admin/abuses#rules'],
			['/admin/abuses?state=resolved#rules', '/admin/abuses#rules'],
			['/admin/abuses#human', '/admin/abuses'],
			['/admin/abuses', '/admin/abuses'],
			['/feed', null],
			['/administrator', null],
		] as const) {
			router.currentRef.value = { _parsedRoute: { fullPath, hash: fullPath.split('#')[1] ?? null } } as typeof router.currentRef.value;
			await nextTick();
			const selected = view.container.querySelectorAll('a[aria-current="page"]');
			expect(selected).toHaveLength(destination ? 1 : 0);
			expect(view.container.querySelectorAll('a.selected')).toHaveLength(destination ? 1 : 0);
			if (destination) expect(selected[0].getAttribute('href')).toBe(destination);
		}
	});

	test.each(['visitor', 'user', 'moderator', 'admin'])('%s only starts authorized monitoring', async role => {
		session.user = role === 'visitor' ? null : { id: role, token: 'fake-token', isModerator: role === 'moderator', isAdmin: role === 'admin' };
		mocks.api.mockImplementation(async endpoint => endpoint === 'admin/abuse-user-reports' ? [{ id: 'private-report', comment: 'must not appear', reporterId: 'private-reporter' }] : []);
		const view = render(AdminAccess, { global });
		await vi.advanceTimersByTimeAsync(0);
		const authorized = role === 'moderator' || role === 'admin';
		expect(mocks.api).toHaveBeenCalledTimes(authorized ? 2 : 0);
		expect(useChannel).toHaveBeenCalledTimes(authorized ? 1 : 0);
		expect(view.queryByRole('link', { name: new RegExp(i18n.ts.thereIsUnresolvedAbuseReportWarning) }) !== null).toBe(authorized);
		expect(view.container.textContent).not.toContain('private');
		if (authorized) expect(mocks.api).toHaveBeenCalledWith('admin/abuse-user-reports', { state: 'unresolved', limit: 1 }, 'fake-token', expect.any(AbortSignal));
	});

	test('multiple consumers share one subscription even when the first unmounts', async () => {
		const visible = ref(true);
		render(defineComponent({ setup: () => () => [visible.value ? h(Probe) : null, h(Probe)] }));
		await vi.advanceTimersByTimeAsync(0);
		expect(useChannel).toHaveBeenCalledOnce();
		expect(mocks.api).toHaveBeenCalledTimes(2);
		visible.value = false;
		await nextTick();
		expect(dispose).not.toHaveBeenCalled();
		channel.emit('newAbuseUserReport', { comment: 'ignored' });
		stream.emit('_connected_');
		globalEvents.emit('abuseReportResolved');
		window.dispatchEvent(new Event('focus'));
		await vi.advanceTimersByTimeAsync(250);
		expect(mocks.api).toHaveBeenCalledTimes(4);
		cleanup();
		expect(dispose).toHaveBeenCalledOnce();
		expect(stream.listenerCount('_connected_')).toBe(0);
		expect(channel.listenerCount('newAbuseUserReport')).toBe(0);
		expect(channel.listenerCount('noteReviewCreated')).toBe(0);
		expect(channel.listenerCount('noteReviewResolved')).toBe(0);
		expect(globalEvents.listenerCount('abuseReportResolved')).toBe(0);
		window.dispatchEvent(new Event('focus'));
		await vi.advanceTimersByTimeAsync(60_000);
		expect(mocks.api).toHaveBeenCalledTimes(4);
	});

	test('creation, remote reconnection and local resolution revalidate the displayed result', async () => {
		const view = render(AdminAccess, { global });
		await vi.advanceTimersByTimeAsync(0);
		expect(view.queryByRole('link')).toBeNull();
		mocks.api.mockResolvedValueOnce([{ id: 'report' }]);
		channel.emit('newAbuseUserReport', {});
		await vi.advanceTimersByTimeAsync(250);
		expect(view.getByRole('link').getAttribute('href')).toBe('/admin/abuses');
		globalEvents.emit('abuseReportResolved');
		await vi.advanceTimersByTimeAsync(250);
		expect(view.queryByRole('link')).toBeNull();
		stream.emit('_connected_');
		await vi.advanceTimersByTimeAsync(250);
		expect(mocks.api).toHaveBeenCalledTimes(8);
	});

	test.each([{ compact: false }, { compact: true }, { compact: true, horizontal: true }])('preserves panel and queue links with accessible error recovery: %j', async props => {
		mocks.api.mockRejectedValueOnce(new Error('offline'));
		const view = render(AdminAccess, { props, global, slots: { default: '<a href="/admin">Panel</a>' } });
		expect(view.getAllByRole('link', { name: new RegExp(i18n.ts.loading) })).toHaveLength(2);
		await vi.advanceTimersByTimeAsync(0);
		expect(view.getByRole('link', { name: 'Panel' }).getAttribute('href')).toBe('/admin');
		expect(view.getByRole('link', { name: new RegExp(i18n.ts.abuseReportsUpdateFailed) }).getAttribute('href')).toBe('/admin/abuses');
		mocks.api.mockResolvedValueOnce([{ id: 'report' }]);
		await fireEvent.click(view.getByRole('button', { name: `${i18n.ts.moderation}: ${i18n.ts.retry}` }));
		await vi.advanceTimersByTimeAsync(250);
		expect(view.getByRole('link', { name: new RegExp(i18n.ts.thereIsUnresolvedAbuseReportWarning) })).toBeTruthy();
		expect(view.queryByRole('button')).toBeNull();
	});

	test('the mobile menu exposes the pending state before the drawer opens', async () => {
		mocks.api.mockResolvedValue([{ id: 'report' }]);
		const view = render(MobileFooter, { global });
		await vi.advanceTimersByTimeAsync(0);
		await fireEvent.click(view.getByRole('button', { name: new RegExp(i18n.ts.thereIsUnresolvedAbuseReportWarning) }));
		expect(view.emitted('update:drawerMenuShowing')).toEqual([[true]]);
	});

	test('pagehide releases the channel; pageshow and visibility restore monitoring', async () => {
		render(Probe);
		await vi.advanceTimersByTimeAsync(0);
		window.dispatchEvent(new Event('pagehide'));
		expect(dispose).toHaveBeenCalledOnce();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(mocks.api).toHaveBeenCalledTimes(2);
		window.dispatchEvent(new Event('pageshow'));
		await vi.advanceTimersByTimeAsync(250);
		expect(useChannel).toHaveBeenCalledTimes(2);
		Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
		document.dispatchEvent(new Event('visibilitychange'));
		const count = mocks.api.mock.calls.length;
		await vi.advanceTimersByTimeAsync(120_000);
		expect(mocks.api).toHaveBeenCalledTimes(count);
		Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
		document.dispatchEvent(new Event('visibilitychange'));
		await vi.advanceTimersByTimeAsync(250);
		expect(mocks.api).toHaveBeenCalledTimes(count + 2);
	});

	test('a reactive account switch and permission revocation release the old session', async () => {
		let resolve!: (reports: unknown[]) => void;
		mocks.api.mockReturnValueOnce(new Promise(res => { resolve = res; }));
		const view = render(AdminAccess, { global });
		const oldSignal = mocks.api.mock.calls[0][3];
		session.user!.token = 'new-account-token';
		await vi.advanceTimersByTimeAsync(0);
		expect(oldSignal.aborted).toBe(true);
		expect(mocks.api.mock.calls[2][2]).toBe('new-account-token');
		resolve([{ id: 'old-private-report' }]);
		await vi.advanceTimersByTimeAsync(0);
		expect(view.queryByRole('link')).toBeNull();
		session.user!.isModerator = false;
		expect(dispose).toHaveBeenCalledTimes(2);
		window.dispatchEvent(new Event('focus'));
		await vi.advanceTimersByTimeAsync(60_000);
		expect(mocks.api).toHaveBeenCalledTimes(4);
	});

	test('accountChanging immediately clears and aborts pending session data', async () => {
		let resolve!: (reports: unknown[]) => void;
		mocks.api.mockReturnValueOnce(new Promise(res => { resolve = res; }));
		const view = render(AdminAccess, { global });
		globalEvents.emit('accountChanging');
		expect(mocks.api.mock.calls[0][3].aborted).toBe(true);
		resolve([{ id: 'old-private-report' }]);
		await vi.advanceTimersByTimeAsync(0);
		expect(view.queryByRole('link')).toBeNull();
		expect(dispose).toHaveBeenCalledOnce();
	});
});

test('the queue unmounts and removes matched terms after permission revocation or account change', async () => {
	session.user = reactive({ id: 'queue-moderator', token: 'queue-session', isModerator: true });
	const view = render(RuleQueue);
	await vi.advanceTimersByTimeAsync(0);
	expect(view.getByText('private-rule-terms')).toBeTruthy();
	session.user!.isModerator = false;
	await nextTick();
	expect(view.queryByText('private-rule-terms')).toBeNull();
	const count = mocks.api.mock.calls.length;
	window.dispatchEvent(new Event('focus')); await vi.advanceTimersByTimeAsync(120_000);
	expect(mocks.api).toHaveBeenCalledTimes(count);
});
