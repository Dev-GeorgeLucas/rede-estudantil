/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue';
import Form from '@/components/MkSignupDialog.form.vue';
import InvitationPage from '@/pages/signup-invitation.vue';
import { instance } from '@/instance.js';
import { i18n } from '@/i18n.js';

const mocks = vi.hoisted(() => ({ api: vi.fn(), alert: vi.fn(), login: vi.fn(), push: vi.fn(), account: null as null | { id: string } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: mocks.api }));
vi.mock('@/os.js', () => ({ alert: mocks.alert }));
vi.mock('@/accounts.js', () => ({ login: mocks.login }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ pushByPath: mocks.push }) }));
vi.mock('@/i.js', () => ({ get $i() { return mocks.account; } }));
vi.mock('@/instance.js', async () => ({ instance: (await import('vue')).reactive({ disableRegistration: false, emailRequiredForSignup: false }) }));
// Exercise the real form, with immediate input events instead of MkInput's debounce.
vi.mock('@/components/MkInput.vue', () => ({ default: { props: ['modelValue', 'type', 'required'], emits: ['update:modelValue', 'change'], template: '<label><slot name="label"/><input :type="type" :required="required" :value="modelValue" @change="$emit(\'change\', $event)" @input="$emit(\'update:modelValue\', $event.target.value)"><slot name="caption"/></label>' } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { props: ['type', 'disabled'], template: '<button :type="type === \'submit\' ? \'submit\' : \'button\'" :disabled="disabled"><slot/></button>' } }));
vi.mock('@/components/MkCaptcha.vue', () => ({ default: { template: '<div/>' } }));
vi.mock('@/components/MkInfo.vue', () => ({ default: { template: '<div role="status"><slot/></div>' } }));
vi.mock('@/components/MkSignupDialog.rules.vue', () => ({ default: { emits: ['done', 'cancel'], template: '<div><button @click="$emit(\'done\')">Accept rules</button><button @click="$emit(\'cancel\')">Cancel rules</button></div>' } }));

const global = {
	components: {
		MkLoading: { template: '<span role="status">Loading</span>' },
		PageWithAnimBg: { template: '<div><slot/></div>' },
		MkA: { props: ['to'], template: '<a :href="to"><slot/></a>' },
	},
	directives: { tooltip: () => {} },
};

beforeEach(() => {
	Object.assign(instance, { disableRegistration: false, emailRequiredForSignup: false });
	mocks.api.mockReset().mockResolvedValue({ available: true });
	mocks.alert.mockReset().mockResolvedValue(undefined);
	mocks.login.mockReset().mockResolvedValue(undefined);
	mocks.push.mockReset();
	mocks.account = null;
	vi.spyOn(window, 'fetch').mockReset().mockResolvedValue(new Response(null, { status: 204 }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function field(view: ReturnType<typeof render>, name: string) {
	return view.getByTestId(`signup-${name}`).querySelector('input')!;
}

function submit(view: ReturnType<typeof render>) {
	return fireEvent.submit(view.container.querySelector('form')!);
}

async function fill(view: ReturnType<typeof render>) {
	await fireEvent.update(field(view, 'username'), 'student');
	if (view.queryByTestId('signup-email')) await fireEvent.update(field(view, 'email'), 'student@example.test');
	await fireEvent.update(field(view, 'password'), 'FictionalPassword123!');
	await fireEvent.update(field(view, 'password-retype'), 'FictionalPassword123!');
	await waitFor(() => expect((view.getByTestId('signup-submit') as HTMLButtonElement).disabled).toBe(false));
}

test('a bound invitation prepopulates the code and requires email even when generic requirements are off', async () => {
	const view = render(Form, { props: { initialInvitationCode: 'fictional-code', autoSet: true }, global });
	expect(field(view, 'invitation-code').value).toBe('fictional-code');
	await submit(view);
	expect(window.fetch).not.toHaveBeenCalled();
	await fill(view);
	await submit(view);
	await waitFor(() => expect(view.emitted().signupEmailPending).toHaveLength(1));
	const request = vi.mocked(window.fetch).mock.calls[0][1]!;
	expect(JSON.parse(request.body as string)).toMatchObject({ username: 'student', emailAddress: 'student@example.test', invitationCode: 'fictional-code' });
	expect(view.emitted().signup).toBeUndefined();
	expect(mocks.login).not.toHaveBeenCalled();
});

test('repeated submissions while the request is pending send only one request', async () => {
	let resolve!: (response: Response) => void;
	vi.mocked(window.fetch).mockReturnValueOnce(new Promise(res => { resolve = res; }));
	const view = render(Form, { props: { initialInvitationCode: 'fictional-code' }, global });
	await fill(view);
	await submit(view); await submit(view);
	expect(window.fetch).toHaveBeenCalledOnce();
	expect((view.getByTestId('signup-submit') as HTMLButtonElement).disabled).toBe(true);
	resolve(new Response(null, { status: 204 }));
	await waitFor(() => expect(view.emitted().signupEmailPending).toHaveLength(1));
});

test('the confirmation identifies the submitted mailbox even if the input changes during the request', async () => {
	let resolve!: (response: Response) => void;
	vi.mocked(window.fetch).mockReturnValueOnce(new Promise(res => { resolve = res; }));
	const view = render(Form, { props: { initialInvitationCode: 'fictional-code' }, global });
	await fill(view); await submit(view);
	await fireEvent.update(field(view, 'email'), 'second@example.test');
	resolve(new Response(null, { status: 204 }));
	await waitFor(() => expect(mocks.alert).toHaveBeenCalledWith({
		type: 'success',
		title: i18n.ts._signup.almostThere,
		text: i18n.tsx._signup.emailSent({ email: 'student@example.test' }),
	}));
});

test('changing a confirmed password or removing the invitation prevents submission', async () => {
	const view = render(Form, { props: { initialInvitationCode: 'fictional-code' }, global });
	await fill(view);
	await fireEvent.update(field(view, 'password'), 'DifferentPassword123!');
	await submit(view);
	expect(window.fetch).not.toHaveBeenCalled();
	await fireEvent.update(field(view, 'password-retype'), 'DifferentPassword123!');
	await fireEvent.update(field(view, 'invitation-code'), '');
	await submit(view);
	expect(window.fetch).not.toHaveBeenCalled();
});

test('a network failure shows one error, preserves the fields and permits retry', async () => {
	vi.mocked(window.fetch).mockRejectedValueOnce(new TypeError('offline'));
	const view = render(Form, { props: { initialInvitationCode: 'fictional-code' }, global });
	await fill(view); await submit(view);
	await waitFor(() => expect(mocks.alert).toHaveBeenCalledOnce());
	expect(mocks.alert).toHaveBeenCalledWith({ type: 'error', text: i18n.ts.somethingHappened });
	expect(field(view, 'email').value).toBe('student@example.test');
	expect(field(view, 'password').value).toBe('FictionalPassword123!');
	expect(field(view, 'invitation-code').value).toBe('fictional-code');
	await submit(view);
	await waitFor(() => expect(view.emitted().signupEmailPending).toHaveLength(1));
	expect(window.fetch).toHaveBeenCalledTimes(2);
});

test.each([
	['INVALID_INSTITUTIONAL_INVITATION', 'invitationUnavailable'],
	['SIGNUP_EMAIL_FAILED', 'confirmationFailed'],
] as const)('a %s response provides controlled feedback without exposing server details', async (message, key) => {
	vi.mocked(window.fetch).mockResolvedValueOnce(new Response(JSON.stringify({ message, privateDetail: 'must-not-be-displayed' }), { status: 400 }));
	const view = render(Form, { props: { initialInvitationCode: 'fictional-code' }, global });
	await fill(view); await submit(view);
	await waitFor(() => expect(mocks.alert).toHaveBeenCalledOnce());
	expect(mocks.alert).toHaveBeenCalledWith({ type: 'error', text: i18n.ts._institutionalSignup[key] });
	expect(field(view, 'email').value).toBe('student@example.test');
	expect(view.emitted().signupEmailPending).toBeUndefined();
	expect(mocks.login).not.toHaveBeenCalled();
});

test.each(['username', 'email'] as const)('a late availability response cannot validate a cleared %s', async name => {
	const view = render(Form, { props: { initialInvitationCode: 'fictional-code' }, global });
	await fill(view);
	let resolve!: (result: { available: boolean }) => void;
	mocks.api.mockReturnValueOnce(new Promise(res => { resolve = res; }));
	await fireEvent.update(field(view, name), name === 'email' ? 'second@example.test' : 'second');
	const signal = mocks.api.mock.calls.at(-1)![3] as AbortSignal;
	await fireEvent.update(field(view, name), '');
	expect(signal.aborted).toBe(true);
	resolve({ available: true });
	await Promise.resolve();
	await submit(view);
	expect(window.fetch).not.toHaveBeenCalled();
});

test('typing an email invalidates the approved address before the debounced model update', async () => {
	const view = render(Form, { props: { initialInvitationCode: 'fictional-code' }, global });
	await fill(view);
	// The stub's change event represents MkInput's immediate change notification;
	// update:modelValue will follow only after its debounce in the real component.
	await fireEvent.change(field(view, 'email'), { target: { value: 'second@example.test' } });
	await submit(view);
	expect(window.fetch).not.toHaveBeenCalled();
	await fireEvent.update(field(view, 'email'), 'second@example.test');
	await waitFor(() => expect((view.getByTestId('signup-submit') as HTMLButtonElement).disabled).toBe(false));
	await submit(view);
	expect(JSON.parse(vi.mocked(window.fetch).mock.calls[0][1]!.body as string).emailAddress).toBe('second@example.test');
});

test('unmounting aborts availability requests', async () => {
	mocks.api.mockImplementation(() => new Promise(() => {}));
	const view = render(Form, { props: { initialInvitationCode: 'fictional-code' }, global });
	await fireEvent.update(field(view, 'username'), 'student');
	await fireEvent.update(field(view, 'email'), 'student@example.test');
	const signals = mocks.api.mock.calls.map(call => call[3] as AbortSignal);
	view.unmount();
	expect(signals).toHaveLength(2);
	expect(signals.every(signal => signal.aborted)).toBe(true);
});

test('ordinary signup without email or an invitation preserves the existing automatic login', async () => {
	const response = { id: 'fictional-user', token: 'fictional-session' };
	vi.mocked(window.fetch).mockResolvedValueOnce(new Response(JSON.stringify(response), { status: 200 }));
	const view = render(Form, { props: { autoSet: true }, global });
	expect(view.queryByTestId('signup-invitation-code')).toBeNull();
	expect(view.queryByTestId('signup-email')).toBeNull();
	await fill(view); await submit(view);
	await waitFor(() => expect(mocks.login).toHaveBeenCalledWith('fictional-session'));
	expect(view.emitted().signup).toEqual([[response]]);
});

test('the invitation page requires accepting rules and replaces the form with confirmation instructions', async () => {
	const view = render(InvitationPage, { props: { code: 'fictional-code' }, global });
	expect(view.queryByTestId('signup-submit')).toBeNull();
	await fireEvent.click(view.getByRole('button', { name: 'Accept rules' }));
	expect(field(view, 'invitation-code').value).toBe('fictional-code');
	await fill(view); await submit(view);
	await view.findByText(i18n.ts._institutionalSignup.confirmationSent);
	expect(view.queryByTestId('signup-submit')).toBeNull();
	expect(mocks.login).not.toHaveBeenCalled();
});

test('a signed-in visitor receives an explanation instead of another signup form', () => {
	mocks.account = { id: 'existing-account' };
	const view = render(InvitationPage, { props: { code: 'fictional-code' }, global });
	expect(view.getByText(i18n.ts._institutionalSignup.alreadySignedIn)).toBeTruthy();
	expect(view.queryByRole('button', { name: 'Accept rules' })).toBeNull();
	expect(window.fetch).not.toHaveBeenCalled();
});

test('cancelling the rules returns home without starting signup', async () => {
	const view = render(InvitationPage, { props: { code: 'fictional-code' }, global });
	await fireEvent.click(view.getByRole('button', { name: 'Cancel rules' }));
	expect(mocks.push).toHaveBeenCalledWith('/');
	expect(window.fetch).not.toHaveBeenCalled();
});
