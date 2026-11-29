/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import Landing from '@/pages/ifeed/landing.vue';
import Privacy from '@/pages/ifeed/privacy.vue';
import Terms from '@/pages/ifeed/terms.vue';

const state = vi.hoisted(() => ({ account: null as { id: string } | null, meta: { institutionalSignupEnabled: true, clientOptions: {}, privacyPolicyUrl: '', tosUrl: '' }, popup: vi.fn() }));
vi.mock('@/instance.js', () => ({ instance: state.meta }));
vi.mock('@/i.js', () => ({ get $i() { return state.account; } }));
vi.mock('@/components/MkSigninDialog.vue', () => ({ default: { name: 'SigninDialog' } }));
vi.mock('@/components/MkSignupDialog.vue', () => ({ default: { name: 'SignupDialog' } }));
vi.mock('@/os.js', () => ({ popup: state.popup }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));

beforeEach(() => {
	state.account = null;
	Object.assign(state.meta, { institutionalSignupEnabled: true, tosUrl: '', privacyPolicyUrl: '' });
	state.popup.mockReset().mockReturnValue({ dispose: vi.fn() });
});
afterEach(cleanup);

test('a visitor can find mobile instructions, read both documents and sign in', async () => {
	const view = render(Landing);
	expect(view.getByRole('link', { name: 'No celular' }).getAttribute('href')).toBe('#celular');
	expect(view.getByText('iPhone', { selector: 'summary' })).toBeTruthy();
	expect(view.getByRole('link', { name: 'Privacidade' }).getAttribute('href')).toBe('/privacidade');
	expect(view.getAllByRole('link', { name: 'Termos de uso' }).at(-1)!.getAttribute('href')).toBe('/termos-de-uso');
	expect(view.queryByTestId('signup')).toBeNull();
	await fireEvent.click(view.getByTestId('signin'));
	expect(state.popup.mock.calls[0][0].name).toBe('SigninDialog');
});

test('the normal signup and configured document destinations remain available', async () => {
	Object.assign(state.meta, { institutionalSignupEnabled: false, tosUrl: '/existing-terms', privacyPolicyUrl: '/existing-policy' });
	const view = render(Landing);
	expect(view.getAllByRole('link', { name: 'Termos de uso' }).at(-1)!.getAttribute('href')).toBe('/existing-terms');
	expect(view.getByRole('link', { name: 'Privacidade' }).getAttribute('href')).toBe('/existing-policy');
	await fireEvent.click(view.getByTestId('signup'));
	expect(state.popup.mock.calls[0][0].name).toBe('SignupDialog');
});

test('a signed-in visitor can return to their feed', () => {
	state.account = { id: 'example' };
	const view = render(Landing);
	expect(view.getAllByRole('link', { name: /Abrir Feed/ })[0].getAttribute('href')).toBe('/feed');
	expect(view.queryByTestId('signin')).toBeNull();
});

test.each([Terms, Privacy])('readers can contact the project without an account', component => {
	const view = render(component);
	expect(view.getByRole('link', { name: /@aluno\.ifsc\.edu\.br/ }).getAttribute('href')).toMatch(/^mailto:/);
	expect(view.getByText(/Minuta do piloto/)).toBeTruthy();
});
