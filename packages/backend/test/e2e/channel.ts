/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

process.env.NODE_ENV = 'test';

import * as assert from 'assert';
import { describe, beforeAll, afterAll, expect, test } from 'vitest';
import { api, castAsError, connectStream, initTestDb, role, signup } from '../utils.js';
import type * as misskey from 'misskey-js';
import type { DataSource } from 'typeorm';

describe('Channel', () => {
	let alice: misskey.entities.SignupResponse;
	let database: DataSource | undefined;
	afterAll(async () => { await database?.destroy(); });
	beforeAll(async () => {
		alice = await signup({ username: 'alice' });
	});

	describe('Follow', () => {
		let channel: misskey.entities.ChannelsCreateResponse;

		beforeAll(async () => {
			const res = await api('channels/create', { name: 'follow-test-channel' }, alice);
			channel = res.body;
		});

		test('フォローしているチャンネルを再度フォローするとALREADY_FOLLOWINGエラーになる', async () => {
			const res1 = await api('channels/follow', { channelId: channel.id }, alice);
			assert.strictEqual(res1.status, 204);

			const res2 = await api('channels/follow', { channelId: channel.id }, alice);
			assert.strictEqual(res2.status, 400);
			assert.strictEqual(castAsError(res2.body as any).error.code, 'ALREADY_FOLLOWING');
		});
	});

	test('community pilot: participation, public posts, WebSocket, human report and moderation remain independent', async () => {
		database = await initTestDb(true);
		const student = await signup({ username: 'community_student' });
		const reporter = await signup({ username: 'community_reporter' });
		const moderator = await signup({ username: 'community_moderator' });
		const moderatorRole = await role(alice, { isModerator: true });
		expect((await api('admin/roles/assign', { roleId: moderatorRole.id, userId: moderator.id }, alice)).status).toBe(204);
		await expect.poll(async () => (await api('i', {}, moderator)).body.isModerator).toBe(true);

		// No external delivery destinations exist in the disposable database.
		expect((await database.query('SELECT count(*)::int AS count FROM abuse_report_notification_recipient'))[0].count).toBe(0);
		expect((await database.query('SELECT "enableEmail", email FROM meta'))[0]).toMatchObject({ enableEmail: false, email: null });
		expect((await database.query('SELECT count(*)::int AS count FROM system_webhook'))[0].count).toBe(0);
		const created = await api('channels/create', {
			name: 'Fictional study community', description: 'Neutral rules: respect other people.',
		}, alice);
		expect(created.status).toBe(200);
		const community = created.body;
		expect((await api('channels/show', { channelId: community.id })).status).toBe(200);
		expect((await api('channels/follow', { channelId: community.id })).status).toBe(401);
		expect((await api('channels/followed', {})).status).toBe(401);
		expect((await api('channels/follow', { channelId: community.id }, student)).status).toBe(204);
		expect((await api('channels/followed', {}, student)).body.map(item => item.id)).toContain(community.id);
		expect((await api('channels/show', { channelId: community.id }, student)).body.isFollowing).toBe(true);
		expect((await api('channels/update', { channelId: community.id, description: 'Unauthorized change' }, student)).status).toBe(400);
		expect((await api('channels/show', { channelId: community.id })).body.description).toBe('Neutral rules: respect other people.');

		const received: string[] = [];
		const stream = await connectStream(student, 'channel', event => {
			if (event.type === 'note') received.push(event.body.id);
		}, { channelId: community.id });
		try {
			const publication = await api('notes/create', { channelId: community.id, text: 'Fictional project discussion.' }, student);
			expect(publication.status).toBe(200);
			const note = publication.body.createdNote;
			expect(note.channelId).toBe(community.id);
			expect(note.visibility).toBe('public');
			await expect.poll(() => received).toContain(note.id);
			expect((await api('channels/timeline', { channelId: community.id })).body.map(item => item.id)).toContain(note.id);
			expect((await api('notes/show', { noteId: note.id })).status).toBe(200);
			expect((await api('users/show', { userId: student.id })).body.isSuspended).toBe(false);

			const reply = await api('notes/create', { text: 'Fictional reply.', replyId: note.id, channelId: community.id }, reporter);
			expect(reply.status).toBe(200);
			expect((await api('notes/replies', { noteId: note.id })).body.map(item => item.id)).toContain(reply.body.createdNote.id);
			expect((await api('users/report-abuse', {
				userId: student.id, comment: `Fictional review request: http://misskey.local/notes/${note.id}`,
			}, reporter)).status).toBe(204);
			for (const actor of [undefined, student]) {
				expect((await api('admin/abuse-user-reports', { state: 'unresolved' }, actor)).status).toBe(actor ? 403 : 401);
			}
			const reports = await api('admin/abuse-user-reports', { state: 'unresolved' }, moderator);
			expect(reports.status).toBe(200);
			expect(reports.body).toHaveLength(1);
			expect(reports.body[0].targetUserId).toBe(student.id);
			expect(reports.body[0].reporterId).toBe(reporter.id);
			// Reporting does not remove the post or apply a sanction.
			expect((await api('notes/show', { noteId: note.id })).status).toBe(200);
			expect((await api('notes/delete', { noteId: note.id }, reporter)).status).toBe(400);
			expect((await api('notes/delete', { noteId: note.id }, moderator)).status).toBe(204);
			const removed = await api('notes/show', { noteId: note.id });
			expect(removed.status).toBe(400);
			expect(castAsError(removed.body as any).error.code).toBe('NO_SUCH_NOTE');
			expect((await api('admin/resolve-abuse-user-report', { reportId: reports.body[0].id, resolvedAs: 'accept' }, moderator)).status).toBe(204);
			expect((await api('admin/abuse-user-reports', { state: 'unresolved' }, moderator)).body).toEqual([]);
			expect((await api('admin/abuse-user-reports', { state: 'resolved' }, moderator)).body).toHaveLength(1);
			expect((await database.query('SELECT count(*)::int AS count FROM note WHERE id=$1', [note.id]))[0].count).toBe(0);
			// Leaving only changes following, not the community's public history.
			expect((await api('channels/unfollow', { channelId: community.id }, student)).status).toBe(204);
			expect((await api('channels/followed', {}, student)).body.map(item => item.id)).not.toContain(community.id);
			expect((await api('channels/timeline', { channelId: community.id })).status).toBe(200);
			expect((await api('channels/update', { channelId: community.id, isArchived: true }, moderator)).status).toBe(200);
			expect((await api('notes/create', { channelId: community.id, text: 'Blocked in archived community.' }, student)).status).toBe(400);
		} finally {
			stream.close();
		}
	});
});
