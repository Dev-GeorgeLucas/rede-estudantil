/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/vue';
import { defineComponent, h, KeepAlive, nextTick, ref } from 'vue';
import type { entities } from 'misskey-js';
import CommunityButton from '@/components/MkChannelFollowButton.vue';
import Communities from '@/pages/channels.vue';
import Community from '@/pages/channel.vue';
import { i18n } from '@/i18n.js';
import { globalEvents } from '@/events.js';

const state = vi.hoisted(() => ({
	user: null as null | { id?: string; isAdmin?: boolean; isModerator?: boolean; policies: { canCreateChannel: boolean } },
	api: vi.fn(), login: vi.fn(), alert: vi.fn(), paginators: [] as { endpoint: string; reload: ReturnType<typeof vi.fn> }[],
}));
vi.mock('@/i.js', () => ({ get $i() { return state.user; }, get iAmModerator() { return !!(state.user?.isAdmin || state.user?.isModerator); } }));
vi.mock('@/utility/please-login.js', () => ({ pleaseLogin: state.login }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: state.api }));
vi.mock('@/os.js', () => ({ alert: state.alert }));
vi.mock('@@/js/use-interval.js', () => ({ useInterval: vi.fn() }));
vi.mock('@/preferences.js', () => ({ prefer: { r: { showFixedPostFormInChannel: { value: true } } } }));
vi.mock('@/cache.js', () => ({ favoritedChannelsCache: { delete: vi.fn() } }));
vi.mock('@/utility/check-permissions.js', () => ({ notesSearchAvailable: true }));
vi.mock('@/utility/navigator.js', () => ({ isSupportShare: () => false }));
vi.mock('@/components/MkPostForm.vue', () => ({ default: { template: '<div data-composer />' } }));
vi.mock('@/components/MkNote.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/MkNotesTimeline.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/MkStreamingNotesTimeline.vue', () => ({ default: { template: '<div><slot name="empty"/></div>' } }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/utility/paginator.js', () => ({ Paginator: class {
	reload = vi.fn();
	constructor(public endpoint: string) { state.paginators.push(this); }
} }));
vi.mock('@/components/MkPagination.vue', () => ({ default: {
	props: ['paginator'], template: '<section :data-endpoint="paginator.endpoint"><slot name="empty"/></section>',
} }));
vi.mock('@/components/MkChannelPreview.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/MkChannelList.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/MkInput.vue', () => ({ default: { template: '<label><slot name="label"/><input /></label>' } }));
vi.mock('@/components/MkRadios.vue', () => ({ default: { template: '<div />' } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { template: '<button><slot/></button>' } }));
vi.mock('@/components/MkInfo.vue', () => ({ default: { template: '<aside><slot/></aside>' } }));
vi.mock('@/components/MkFoldableSection.vue', () => ({ default: { template: '<section><slot/></section>' } }));

const page = {
	props: ['tabs', 'tab', 'actions'], emits: ['update:tab'],
	template: '<div><button v-for="item in tabs" :key="item.key" @click="$emit(\'update:tab\', item.key)">{{ item.title }}</button><button v-for="action in actions" :key="action.text">{{ action.text }}</button><slot/><slot name="footer"/></div>',
};
const globals = { directives: { tooltip: () => {} }, stubs: { PageWithHeader: page, MkLoading: true, MkError: { template: '<button @click="$emit(\'retry\')">Retry loading</button>' }, Mfm: { props: ['text'], template: '<div>{{ text }}</div>' }, MkA: { props: ['to'], template: '<a :href="to"><slot/></a>' }, MkUserName: { props: ['user'], template: '<span>{{ user.name }}</span>' }, I18n: true } };
const channel = (following = false, id = 'community'): entities.Channel => ({ id, isFollowing: following } as entities.Channel);
beforeEach(() => {
	vi.clearAllMocks();
	state.paginators.length = 0;
	state.user = null;
	state.login.mockResolvedValue(true);
	state.api.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe('community participation', () => {
	test('joins and leaves through existing endpoints, notifying the list without changing active-author counts', async () => {
		const changed = vi.fn();
		globalEvents.on('channelParticipationChanged', changed);
		const view = render(CommunityButton, { props: { channel: channel(), full: true }, global: globals });
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._community.join }));
		await waitFor(() => expect(view.getByRole('button', { name: i18n.ts._community.leave }).getAttribute('aria-pressed')).toBe('true'));
		expect(state.api).toHaveBeenCalledWith('channels/follow', { channelId: 'community' });
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._community.leave }));
		await waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
		expect(state.api).toHaveBeenLastCalledWith('channels/unfollow', { channelId: 'community' });
		expect(view.emitted().change).toEqual([[true], [false]]);
		globalEvents.off('channelParticipationChanged', changed);
	});

	test('requires login, and cancellation does not call a private endpoint', async () => {
		state.login.mockResolvedValue(false);
		const view = render(CommunityButton, { props: { channel: channel() }, global: globals });
		await fireEvent.click(view.getByRole('button'));
		await nextTick();
		expect(state.api).not.toHaveBeenCalled();
		expect(view.getByRole('button').getAttribute('aria-pressed')).toBe('false');
	});

	test('does not duplicate requests while waiting, preserves state on failure and permits retry', async () => {
		let reject!: (error: Error) => void;
		state.api.mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
		const view = render(CommunityButton, { props: { channel: channel() }, global: globals });
		await fireEvent.click(view.getByRole('button'));
		await fireEvent.click(view.getByRole('button'));
		expect(state.api).toHaveBeenCalledOnce();
		reject(new Error('test network failure'));
		await waitFor(() => expect(state.alert).toHaveBeenCalledOnce());
		expect(view.getByRole('button').getAttribute('aria-pressed')).toBe('false');
		await fireEvent.click(view.getByRole('button'));
		await waitFor(() => expect(view.getByRole('button').getAttribute('aria-pressed')).toBe('true'));
	});

	test('updates after external prop changes and ignores an old response after changing community', async () => {
		const changed = vi.fn();
		globalEvents.on('channelParticipationChanged', changed);
		let finish!: () => void;
		state.api.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }));
		const view = render(CommunityButton, { props: { channel: channel() }, global: globals });
		await fireEvent.click(view.getByRole('button'));
		await view.rerender({ channel: channel(false, 'another') });
		finish();
		await nextTick();
		expect(view.emitted().change).toBeUndefined();
		expect(changed).toHaveBeenCalledOnce();
		globalEvents.off('channelParticipationChanged', changed);
		expect(view.getByRole('button').getAttribute('aria-pressed')).toBe('false');
		await view.rerender({ channel: channel(true, 'another') });
		expect(view.getByRole('button').getAttribute('aria-pressed')).toBe('true');
	});
});

describe('community discovery', () => {
	test('visitors see public discovery and search, without mounting personal lists', async () => {
		const view = render(Communities, { props: { query: '' }, global: globals });
		expect(view.container.querySelector('[data-endpoint]')?.getAttribute('data-endpoint')).toBe('channels/featured');
		expect(view.queryByRole('button', { name: i18n.ts._community.mine })).toBeNull();
		expect(view.queryByRole('button', { name: i18n.ts._community.managed })).toBeNull();
		await fireEvent.click(view.getByRole('button', { name: i18n.ts.search }));
		await fireEvent.click(view.getAllByRole('button', { name: i18n.ts.search })[1]);
		expect(state.paginators.some(p => p.endpoint === 'channels/search')).toBe(false);
	});

	test.each([false, true])('authenticated entry shows joined communities; creation respects policy %s', async canCreateChannel => {
		state.user = { policies: { canCreateChannel } };
		const view = render(Communities, { props: { query: '' }, global: globals });
		expect(view.container.querySelector('[data-endpoint]')?.getAttribute('data-endpoint')).toBe('channels/followed');
		expect(view.getByText(i18n.ts._community.emptyFollowing)).toBeTruthy();
		await fireEvent.click(view.getByRole('button', { name: i18n.ts._community.managed }));
		expect(!!view.queryByRole('button', { name: i18n.ts.createNew })).toBe(canCreateChannel);
	});

	test('refreshes participation once on return and removes event subscriptions on unmount', async () => {
		state.user = { policies: { canCreateChannel: false } };
		const visible = ref(true);
		const view = render(defineComponent({ setup: () => () => h(KeepAlive, () => visible.value ? h(Communities, { query: '' }) : h('div')) }), { global: globals });
		const paginator = state.paginators.find(p => p.endpoint === 'channels/followed')!;
		expect(paginator.reload).not.toHaveBeenCalled();
		visible.value = false;
		await nextTick();
		globalEvents.emit('channelParticipationChanged');
		globalEvents.emit('channelParticipationChanged');
		expect(paginator.reload).not.toHaveBeenCalled();
		visible.value = true;
		await nextTick();
		expect(paginator.reload).toHaveBeenCalledOnce();
		view.unmount();
		globalEvents.emit('channelParticipationChanged');
		expect(paginator.reload).toHaveBeenCalledOnce();
	});
});

describe('community details', () => {
	const fixture = { ...channel(), userId: 'owner', name: 'Study group', description: 'Respect everyone.', pinnedNotes: [], isArchived: false };
	test('shows rules and the responsible public profile; visitors have no personal or moderation actions', async () => {
		state.api.mockImplementation(async endpoint => endpoint === 'users/show' ? { id: 'owner', username: 'owner', host: null, name: 'Group owner' } : fixture);
		const view = render(Community, { props: { channelId: 'community' }, global: globals });
		await waitFor(() => expect(view.getByText('Group owner')).toBeTruthy());
		expect(view.getByText('Respect everyone.')).toBeTruthy();
		expect(view.queryByRole('button', { name: i18n.ts.mute })).toBeNull();
		expect(view.queryByRole('button', { name: i18n.ts.edit })).toBeNull();
		expect(view.queryByRole('button', { name: i18n.ts.postToTheChannel })).toBeNull();
	});

	test.each(['member', 'owner', 'moderator', 'admin'])('preserves editing and personal actions for %s', async role => {
		state.user = { id: role === 'owner' ? 'owner' : 'viewer', isAdmin: role === 'admin', isModerator: role === 'moderator', policies: { canCreateChannel: true } };
		state.api.mockImplementation(async endpoint => endpoint === 'users/show' ? { id: 'owner', username: 'owner', host: null, name: 'Group owner' } : fixture);
		const view = render(Community, { props: { channelId: 'community' }, global: globals });
		await waitFor(() => expect(view.getByText('Group owner')).toBeTruthy());
		expect(!!view.queryByRole('button', { name: i18n.ts.edit })).toBe(role !== 'member');
		expect(view.getByRole('button', { name: i18n.ts.mute })).toBeTruthy();
	});

	test('archived communities retain their feed but do not offer a composer or publishing button', async () => {
		state.user = { policies: { canCreateChannel: true } };
		state.api.mockResolvedValue({ ...fixture, isFollowing: true, isArchived: true });
		const view = render(Community, { props: { channelId: 'community' }, global: globals });
		await waitFor(() => expect(view.getByText(i18n.ts.thisChannelArchived)).toBeTruthy());
		expect(view.container.querySelector('[data-composer]')).toBeNull();
		expect(view.queryByRole('button', { name: i18n.ts.postToTheChannel })).toBeNull();
		expect(state.api).not.toHaveBeenCalledWith('users/show', expect.anything());
	});

	test('a failed community load offers retry and recovers without blank content', async () => {
		state.api.mockRejectedValueOnce(new Error('temporary test failure')).mockResolvedValue(fixture);
		const view = render(Community, { props: { channelId: 'community' }, global: globals });
		await waitFor(() => expect(view.getByRole('button', { name: 'Retry loading' })).toBeTruthy());
		await fireEvent.click(view.getByRole('button', { name: 'Retry loading' }));
		await waitFor(() => expect(view.getByText('Respect everyone.')).toBeTruthy());
	});
});
