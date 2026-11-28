/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue';
import Management from '@/pages/admin/institutional-invites.management.vue';
import Page from '@/pages/admin/institutional-invites.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';

const mocks = vi.hoisted(() => ({ api: vi.fn(), confirm: vi.fn(), success: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/os.js', () => ({ confirm: mocks.confirm, success: mocks.success }));
vi.mock('@/instance.js', () => ({ fetchInstance: vi.fn() }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/i.js', async () => ({ $i: (await import('vue')).reactive({ id: 'admin', token: 'fictional-token', isAdmin: true }) }));
vi.mock('@/components/MkButton.vue', () => ({ default: { props: ['disabled', 'type'], template: '<button :type="type === \'submit\' ? \'submit\' : \'button\'" :disabled="disabled"><slot/></button>' } }));
vi.mock('@/components/MkTextarea.vue', () => ({ default: { props: ['modelValue', 'disabled'], emits: ['update:modelValue'], template: '<label><slot name="label"/><textarea :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)"/><slot name="caption"/></label>' } }));
vi.mock('@/components/MkSwitch.vue', () => ({ default: { props: ['modelValue', 'disabled'], emits: ['update:modelValue'], template: '<label><input type="checkbox" :checked="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.checked)"><slot name="label"/></label>' } }));
vi.mock('@/components/MkInfo.vue', () => ({ default: { template: '<div><slot/></div>' } }));

const settings = { institutionalSignupEnabled: true, signupEmailDomains: ['example.test'], enableEmail: true };
const invitation = { id: 'b', recipientEmail: 'student@example.test', invitationUrl: 'http://ifeed.test/signup/invitation/fictional-code', createdAt: '2026-01-01T00:00:00Z', expiresAt: '2026-01-08T00:00:00Z', sentAt: null, state: 'unused', deliveryStatus: 'pending' };
const global = { components: { PageWithHeader: { template: '<main><slot/></main>' }, MkA: { props: ['to'], template: '<a :href="to"><slot/></a>' }, MkTime: { props: ['time'], template: '<time>{{ time }}</time>' }, MkLoading: { template: '<div role="status">Loading</div>' } } };

beforeEach(() => {
	Object.assign($i!, { id: 'admin', token: 'fictional-token', isAdmin: true });
	mocks.confirm.mockReset().mockResolvedValue({ canceled: false }); mocks.success.mockReset();
	mocks.api.mockReset().mockImplementation(async endpoint => {
		if (endpoint === 'admin/meta') return settings;
		if (endpoint === 'admin/invite/institutional-list') return [];
		if (endpoint === 'admin/invite/institutional-create') return [invitation];
		if (endpoint === 'admin/invite/institutional-send') return { ...invitation, deliveryStatus: 'sent' };
		return undefined;
	});
});
afterEach(cleanup);

test.each([false])('a nonadministrator sees no recipients, settings request, or invitation query', async isAdmin => {
	$i!.isAdmin = isAdmin;
	const view = render(Page, { global });
	expect(view.getByText(i18n.ts.permissionDeniedErrorDescription)).toBeTruthy();
	expect(mocks.api).not.toHaveBeenCalled();
});

test('loads settings and the first page once, with the authorized session token', async () => {
	const view = render(Management, { global });
	await view.findByLabelText(i18n.ts._institutionalSignup.recipients, { exact: false });
	await waitFor(() => expect(mocks.api).toHaveBeenCalledTimes(2));
	expect(mocks.api).toHaveBeenCalledWith('admin/meta', {}, 'fictional-token', expect.any(AbortSignal));
	expect(mocks.api).toHaveBeenCalledWith('admin/invite/institutional-list', { limit: 20, untilId: undefined }, 'fictional-token', expect.any(AbortSignal));
});

test('previews unique recipients, rejects outside domains, and submits normalized addresses only once', async () => {
	const view = render(Management, { global });
	const input = await view.findByLabelText(i18n.ts._institutionalSignup.recipients, { exact: false });
	await fireEvent.update(input, ' STUDENT@EXAMPLE.TEST \nstudent@example.test\noutside@other.test');
	expect((view.getByRole('button', { name: i18n.ts._institutionalSignup.createAndSend }) as HTMLButtonElement).disabled).toBe(true);
	await fireEvent.update(input, ' STUDENT@EXAMPLE.TEST \nstudent@example.test');
	const button = view.getByRole('button', { name: i18n.ts._institutionalSignup.createAndSend });
	await fireEvent.click(button);
	await view.findByText(i18n.ts._institutionalSignup.delivery.sent, { exact: false });
	expect(mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'admin/invite/institutional-create')).toEqual([['admin/invite/institutional-create', { emails: ['student@example.test'] }, 'fictional-token']]);
	expect(mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'admin/invite/institutional-send')).toHaveLength(1);
});

test('cancelling issuance preserves input and never sends email', async () => {
	const view = render(Management, { global });
	const input = await view.findByLabelText(i18n.ts._institutionalSignup.recipients, { exact: false });
	await fireEvent.update(input, 'student@example.test'); mocks.confirm.mockResolvedValueOnce({ canceled: true });
	await fireEvent.click(view.getByRole('button', { name: i18n.ts._institutionalSignup.createAndSend }));
	expect((input as HTMLTextAreaElement).value).toBe('student@example.test');
	expect(mocks.api.mock.calls.every(([endpoint]) => ['admin/meta', 'admin/invite/institutional-list'].includes(endpoint))).toBe(true);
});

test('invalid batch or server failure preserves the complete typed list', async () => {
	const view = render(Management, { global });
	const input = await view.findByLabelText(i18n.ts._institutionalSignup.recipients, { exact: false });
	await fireEvent.update(input, 'student@example.test'); mocks.api.mockRejectedValueOnce(new Error('offline'));
	await fireEvent.click(view.getByRole('button', { name: i18n.ts._institutionalSignup.createAndSend }));
	await view.findByRole('alert'); expect((input as HTMLTextAreaElement).value).toBe('student@example.test');
});

test('a configuration failure preserves domain input and does not report success', async () => {
	const view = render(Management, { global });
	const input = await view.findByLabelText(i18n.ts._institutionalSignup.domains, { exact: false });
	await fireEvent.update(input, 'new.example.test'); mocks.api.mockRejectedValueOnce(new Error('offline'));
	await fireEvent.click(view.getByRole('button', { name: i18n.ts.save }));
	await view.findByText(i18n.ts._institutionalSignup.configurationFailed);
	expect((input as HTMLTextAreaElement).value).toBe('new.example.test'); expect(mocks.success).not.toHaveBeenCalled();
});

test('a failed initial query offers retry and does not claim an empty invitation list', async () => {
	mocks.api.mockRejectedValueOnce(new Error('offline'));
	const view = render(Management, { global });
	await view.findByRole('alert'); expect(view.queryByText(i18n.ts.nothing)).toBeNull();
	await fireEvent.click(view.getByRole('button', { name: i18n.ts.retry }));
	await view.findByLabelText(i18n.ts._institutionalSignup.recipients, { exact: false });
});

test('late responses after account change cannot restore the former administrator data', async () => {
	let resolve!: (value: unknown) => void;
	mocks.api.mockReturnValueOnce(new Promise(res => { resolve = res; }));
	const view = render(Page, { global });
	await waitFor(() => expect(mocks.api).toHaveBeenCalledOnce());
	Object.assign($i!, { id: 'student', token: 'another-fictional-token', isAdmin: false });
	await view.findByText(i18n.ts.permissionDeniedErrorDescription);
	resolve(settings);
	await new Promise(res => setTimeout(res, 0));
	expect(view.queryByRole('textbox')).toBeNull(); expect(mocks.api).toHaveBeenCalledTimes(1);
});

test('pagination uses the oldest loaded ID instead of resetting to the first page', async () => {
	const firstPage = Array.from({ length: 20 }, (_, i) => ({ ...invitation, id: `id${99 - i}` }));
	mocks.api.mockImplementation(async (endpoint, params) => endpoint === 'admin/meta' ? settings : params?.untilId ? [{ ...invitation, id: 'id01' }] : firstPage);
	const view = render(Management, { global });
	await view.findByRole('button', { name: i18n.ts.loadMore });
	await fireEvent.click(view.getByRole('button', { name: i18n.ts.loadMore }));
	await waitFor(() => expect(view.getAllByRole('article')).toHaveLength(21));
	expect(mocks.api).toHaveBeenLastCalledWith('admin/invite/institutional-list', { limit: 20, untilId: 'id80' }, 'fictional-token', expect.any(AbortSignal));
});

test('failed list query does not show a successful empty state', async () => {
	mocks.api.mockImplementation(async endpoint => {
		if (endpoint === 'admin/meta') return settings;
		throw new Error('offline');
	});
	const view = render(Management, { global });
	await view.findByRole('alert');
	expect(view.queryByText(i18n.ts.nothing)).toBeNull();
});

test('a batch response from the previous administrator cannot trigger sends with a new account', async () => {
	const view = render(Management, { global });
	const input = await view.findByRole('textbox', { name: i18n.ts._institutionalSignup.recipients });
	await fireEvent.update(input, 'student@example.test');
	let resolve!: (value: unknown) => void;
	mocks.api.mockReturnValueOnce(new Promise(res => { resolve = res; }));
	await fireEvent.click(view.getByRole('button', { name: i18n.ts._institutionalSignup.createAndSend }));
	await waitFor(() => expect(mocks.api.mock.calls.some(([endpoint]) => endpoint === 'admin/invite/institutional-create')).toBe(true));
	Object.assign($i!, { id: 'second-admin', token: 'second-fictional-token', isAdmin: true });
	resolve([invitation]);
	await new Promise(res => setTimeout(res, 0));
	expect(mocks.api.mock.calls.filter(([endpoint]) => endpoint === 'admin/invite/institutional-send')).toHaveLength(0);
	expect(view.queryByRole('article')).toBeNull();
});
