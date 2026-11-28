/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createServer } from 'node:net';
import { afterAll, expect, test } from 'vitest';
import { api, createAppToken, initTestDb, role, signup } from '../utils.js';
import type { AddressInfo } from 'node:net';
import type { DataSource } from 'typeorm';

let db: DataSource | undefined;
afterAll(async () => { await db?.destroy(); });

const invalidConfirmationBodies = [{}, { code: null }, { code: '' }, { code: '   ' }, { code: 0 }, { code: [] }, { code: {} }, { code: 'x'.repeat(129) }];

// A local SMTP receiver, not a transport mock: Nodemailer connects through TCP.
// It never forwards mail or resolves any external recipient domain.
function smtpReceiver() {
	const messages: string[] = [];
	let reject = false;
	const server = createServer(socket => {
		socket.write('220 isolated.test ESMTP\r\n');
		let buffer = ''; let data = false;
		socket.on('data', chunk => {
			buffer += chunk.toString();
			while (true) {
				if (data) {
					const end = buffer.indexOf('\r\n.\r\n');
					if (end < 0) return;
					messages.push(buffer.slice(0, end)); buffer = buffer.slice(end + 5); data = false;
					socket.write('250 accepted locally\r\n');
					continue;
				}
				const end = buffer.indexOf('\r\n');
				if (end < 0) return;
				const command = buffer.slice(0, end); buffer = buffer.slice(end + 2);
				if (/^QUIT/i.test(command)) { socket.end('221 bye\r\n'); return; }
				if (/^RCPT/i.test(command) && reject) { socket.write('451 Fictional temporary failure\r\n'); continue; }
				if (/^DATA/i.test(command)) { data = true; socket.write('354 end with dot\r\n'); continue; }
				socket.write('250 isolated.test\r\n');
			}
		});
	});
	return { server, messages, setReject: (value: boolean) => { reject = value; } };
}

test('HTTP/SQL/SMTP: institutional invitations, confirmation, permissions, concurrency and rollback', async () => {
	db = await initTestDb(true);
	const database = db;
	// Never run destructive integration operations against an arbitrary database.
	expect(database.options.type).toBe('postgres');
	expect((database.options as { port: number }).port).toBe(54312);
	expect(String(database.options.database)).toMatch(/^(test-misskey|ifeed_invites_validation_)/);
	const smtp = smtpReceiver();
	await new Promise<void>(resolve => smtp.server.listen(0, '127.0.0.1', resolve));
	try {
		const admin = await signup({ username: 'invite_admin' });
		const student = await signup({ username: 'invite_existing' });
		const moderator = await signup({ username: 'invite_moderator' });
		const moderatorRole = await role(admin, { isModerator: true });
		expect((await api('admin/roles/assign', { roleId: moderatorRole.id, userId: moderator.id }, admin)).status).toBe(204);
		await expect.poll(async () => (await api('i', {}, moderator)).body.isModerator).toBe(true);
		const legacy = (await api('admin/invite/create', {}, admin)).body[0];
		const routes = ['admin/invite/institutional-create', 'admin/invite/institutional-list', 'admin/invite/institutional-send', 'admin/invite/institutional-revoke'] as const;
		for (const user of [undefined, student, moderator]) {
			for (const route of routes) {
				const res = await api(route, { emails: ['fictional@example.test'], inviteId: admin.id }, user);
				expect(res.status).toBe(user ? 403 : 401);
			}
		}
		for (const user of [student, moderator]) expect((await api('admin/update-meta', { institutionalSignupEnabled: true, signupEmailDomains: ['example.test'] }, user)).status).toBe(403);
		expect((await api('admin/update-meta', { institutionalSignupEnabled: true }, admin)).status).toBe(400);
		const smtpPort = (smtp.server.address() as AddressInfo).port;
		expect((await api('admin/update-meta', { enableEmail: true, smtpHost: '127.0.0.1', smtpPort, smtpSecure: false, smtpUser: '', smtpPass: '', email: 'noreply@example.test', enableActiveEmailValidation: false, signupEmailDomains: ['example.test'], institutionalSignupEnabled: true }, admin)).status).toBe(204);
		await expect.poll(async () => (await api('admin/meta', {}, admin)).body.institutionalSignupEnabled).toBe(true);
		const publicMeta = (await api('meta', { detail: true })).body;
		expect(publicMeta).toMatchObject({ institutionalSignupEnabled: true, disableRegistration: true, emailRequiredForSignup: true });
		expect(publicMeta).not.toHaveProperty('signupEmailDomains');
		expect((await api('i', {}, admin)).status).toBe(200);
		expect((await api('invite/create', {}, admin)).status).toBe(400);
		expect((await api('admin/invite/create', {}, admin)).status).toBe(400);
		const wrongScope = { token: await createAppToken(admin, ['read:account']) };
		expect((await api('admin/invite/institutional-list', {}, wrongScope)).status).toBe(403);
		const issue = async (emails: string[]) => {
			const res = await api('admin/invite/institutional-create', { emails }, admin);
			expect(res.status).toBe(200); return res.body;
		};
		const issued = await issue([' STUDENT@EXAMPLE.TEST ', 'student@example.test', 'second@example.test']);
		expect(issued).toHaveLength(2);
		expect(smtp.messages).toHaveLength(0); // Issuance does not imply delivery.
		const invitation = issued.find(row => row.recipientEmail === 'student@example.test')!;
		expect(invitation.invitationUrl).toMatch(/\/signup\/invitation\/[A-Za-z0-9]+$/);
		expect(invitation.invitationUrl).not.toContain('@');
		const code = invitation.invitationUrl!.split('/').at(-1)!;
		const concurrent = await Promise.all([issue(['student@example.test']), issue(['student@example.test'])]);
		expect(concurrent.flat().map(row => row.id)).toEqual([invitation.id, invitation.id]);
		expect(Number((await database.query('SELECT count(*) FROM registration_ticket WHERE "recipientEmail"=$1', ['student@example.test']))[0].count)).toBe(1);
		expect((await api('admin/invite/institutional-create', { emails: ['good@example.test', 'bad@example.test.attacker.test'] }, admin)).status).toBe(400);
		expect((await database.query('SELECT id FROM registration_ticket WHERE "recipientEmail"=$1', ['good@example.test']))).toHaveLength(0);
		const beforeSend = smtp.messages.length;
		await Promise.all([api('admin/invite/institutional-send', { inviteId: invitation.id }, admin), api('admin/invite/institutional-send', { inviteId: invitation.id }, admin)]);
		expect(smtp.messages).toHaveLength(beforeSend + 1);
		expect((await database.query('SELECT "deliveryStatus", "sentAt" FROM registration_ticket WHERE id=$1', [invitation.id]))[0]).toMatchObject({ deliveryStatus: 'sent', sentAt: expect.any(Date) });
		expect((await api('admin/invite/list', {}, moderator)).body.map(row => row.id)).not.toContain(invitation.id);
		expect((await api('invite/delete', { inviteId: invitation.id }, admin)).status).toBe(400);

		const register = (username: string, emailAddress: string, invitationCode: string) => api('signup', { username, password: 'fictional-password-123', emailAddress, invitationCode });
		for (const [mail, token] of [['student@example.test', legacy.code], ['other@example.test', code], ['student@sub.example.test', code], ['student@example.test', 'missing']]) expect((await register('denied_student', mail, token)).status).toBe(400);
		expect((await register('new_student', 'STUDENT@EXAMPLE.TEST', code)).status).toBe(204);
		expect((await database.query('SELECT id FROM "user" WHERE username=$1', ['new_student']))).toHaveLength(0);
		const pending = (await database.query('SELECT * FROM user_pending WHERE username=$1', ['new_student']))[0];
		expect(pending).toMatchObject({ institutional: true, email: 'student@example.test' });
		const ticketBeforeInvalidConfirmations = (await database.query('SELECT "usedAt", "pendingUserId", "usedById" FROM registration_ticket WHERE id=$1', [invitation.id]))[0];
		const mailCountBeforeInvalidConfirmations = smtp.messages.length;
		for (const invalid of [...invalidConfirmationBodies, { code: `${pending.code}wrong` }]) {
			const response = await api('signup-pending', invalid as never);
			expect(response.status).toBe(400);
			expect(response.body).not.toHaveProperty('i');
			expect(response.body).not.toHaveProperty('token');
			expect(await database.query('SELECT id FROM "user" WHERE username=$1', ['new_student'])).toHaveLength(0);
			expect(await database.query('SELECT * FROM user_pending WHERE id=$1', [pending.id])).toEqual([pending]);
			expect((await database.query('SELECT "usedAt", "pendingUserId", "usedById" FROM registration_ticket WHERE id=$1', [invitation.id]))[0]).toEqual(ticketBeforeInvalidConfirmations);
		}
		expect(smtp.messages).toHaveLength(mailCountBeforeInvalidConfirmations);
		const confirmations = await Promise.all([api('signup-pending', { code: pending.code }), api('signup-pending', { code: pending.code })]);
		expect(confirmations.map(res => res.status).sort()).toEqual([200, 400]);
		const newUser = (await database.query('SELECT id FROM "user" WHERE username=$1', ['new_student']))[0];
		expect((await database.query('SELECT email, "emailVerified" FROM user_profile WHERE "userId"=$1', [newUser.id]))[0]).toEqual({ email: 'student@example.test', emailVerified: true });
		expect((await database.query('SELECT "usedById", "pendingUserId" FROM registration_ticket WHERE id=$1', [invitation.id]))[0]).toEqual({ usedById: newUser.id, pendingUserId: null });
		expect((await register('reuse_student', 'student@example.test', code)).status).toBe(400);
		expect((await api('admin/invite/institutional-create', { emails: ['student@example.test'] }, admin)).status).toBe(400);

		const second = issued.find(row => row.recipientEmail === 'second@example.test')!;
		smtp.setReject(true);
		expect((await api('admin/invite/institutional-send', { inviteId: second.id }, admin)).body.deliveryStatus).toBe('failed');
		smtp.setReject(false);
		await database.query('UPDATE registration_ticket SET "deliveryAttemptAt"=now()-interval \'2 minutes\' WHERE id=$1', [second.id]);
		expect((await api('admin/invite/institutional-send', { inviteId: second.id }, admin)).body.deliveryStatus).toBe('sent');
		const secondCode = second.invitationUrl!.split('/').at(-1)!;
		expect((await register('revoked_student', 'second@example.test', secondCode)).status).toBe(204);
		const revokedPending = (await database.query('SELECT code FROM user_pending WHERE username=$1', ['revoked_student']))[0];
		expect((await api('admin/invite/institutional-revoke', { inviteId: second.id }, admin)).body.state).toBe('revoked');
		expect((await api('signup-pending', { code: revokedPending.code })).status).toBe(400);
		expect((await database.query('SELECT id FROM "user" WHERE username=$1', ['revoked_student']))).toHaveLength(0);
		await api('admin/invite/institutional-revoke', { inviteId: second.id }, admin);
		expect((await database.query('SELECT id FROM moderation_log WHERE type=$1 AND info->>\'invitationId\'=$2 AND info->>\'action\'=\'revoked\'', ['institutionalInvitation', second.id]))).toHaveLength(1);

		const rollbackInvite = (await issue(['rollback@example.test']))[0];
		expect((await register('rollback_student', 'rollback@example.test', rollbackInvite.invitationUrl!.split('/').at(-1)!)).status).toBe(204);
		const rollbackPending = (await database.query('SELECT code FROM user_pending WHERE username=$1', ['rollback_student']))[0];
		await database.query(`CREATE FUNCTION fail_test_invite_completion() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."usedById" IS NOT NULL AND OLD."recipientEmail" = 'rollback@example.test' THEN RAISE EXCEPTION 'fictional rollback'; END IF; RETURN NEW; END $$`);
		await database.query('CREATE TRIGGER fail_test_invite_completion BEFORE UPDATE ON registration_ticket FOR EACH ROW EXECUTE FUNCTION fail_test_invite_completion()');
		try {
			expect((await api('signup-pending', { code: rollbackPending.code })).status).toBe(400);
			expect((await database.query('SELECT id FROM "user" WHERE username=$1', ['rollback_student']))).toHaveLength(0);
			expect((await database.query('SELECT username FROM used_username WHERE username=$1', ['rollback_student']))).toHaveLength(0);
			expect((await database.query('SELECT code FROM user_pending WHERE username=$1', ['rollback_student']))).toHaveLength(1);
		} finally {
			await database.query('DROP TRIGGER fail_test_invite_completion ON registration_ticket');
			await database.query('DROP FUNCTION fail_test_invite_completion()');
		}
		expect((await api('signup-pending', { code: rollbackPending.code })).status).toBe(200);
		// Expiration is checked again at confirmation, not just at initial signup.
		const expiring = (await issue(['expiry@example.test']))[0];
		expect((await register('expired_student', 'expiry@example.test', expiring.invitationUrl!.split('/').at(-1)!)).status).toBe(204);
		const expiredPending = (await database.query('SELECT code FROM user_pending WHERE username=$1', ['expired_student']))[0];
		await database.query('UPDATE registration_ticket SET "expiresAt"=now()-interval \'1 second\' WHERE id=$1', [expiring.id]);
		expect((await api('signup-pending', { code: expiredPending.code })).status).toBe(400);
		expect((await database.query('SELECT id FROM "user" WHERE username=$1', ['expired_student']))).toHaveLength(0);
		const reissued = (await issue(['expiry@example.test']))[0];
		expect(reissued.id).not.toBe(expiring.id);
		expect((await database.query('SELECT "revokedAt" FROM registration_ticket WHERE id=$1', [expiring.id]))[0].revokedAt).toBeInstanceOf(Date);
		expect((await api('signup-pending', { code: expiredPending.code })).status).toBe(400);
		// Revoke and confirm race for the same row: whichever commits first wins.
		const racing = (await issue(['race@example.test']))[0];
		expect((await register('racing_student', 'race@example.test', racing.invitationUrl!.split('/').at(-1)!)).status).toBe(204);
		const racePending = (await database.query('SELECT code FROM user_pending WHERE username=$1', ['racing_student']))[0];
		const raced = await Promise.all([api('signup-pending', { code: racePending.code }), api('admin/invite/institutional-revoke', { inviteId: racing.id }, admin)]);
		expect(raced.map(response => response.status).sort()).toEqual([200, 400]);
		const raceState = (await database.query('SELECT "usedById", "revokedAt" FROM registration_ticket WHERE id=$1', [racing.id]))[0];
		expect(Boolean(raceState.usedById)).not.toBe(Boolean(raceState.revokedAt));
		const raceUsers = await database.query('SELECT id FROM "user" WHERE username=$1', ['racing_student']);
		expect(raceUsers).toHaveLength(raceState.usedById ? 1 : 0);
		const audit = await api('admin/show-moderation-logs', { type: 'institutionalInvitation' }, admin);
		expect(audit.status).toBe(200);
		expect(JSON.stringify(audit.body)).not.toMatch(/@example\.test|invitationUrl|fictional-password|\/signup\/invitation\//u);
		for (const row of await database.query('SELECT info FROM moderation_log WHERE type=$1', ['institutionalInvitation'])) expect(Object.keys(row.info).sort()).toEqual(['action', 'invitationId']);
		const configLogs = await api('admin/show-moderation-logs', { type: 'updateServerSettings' }, admin);
		expect(JSON.stringify(configLogs.body)).not.toContain('example.test');
		expect((await api('admin/invite/institutional-list', { limit: 1 }, admin)).body).toHaveLength(1);
		const first = (await api('admin/invite/institutional-list', { limit: 1 }, admin)).body[0];
		expect((await api('admin/invite/institutional-list', { limit: 1, untilId: first.id }, admin)).body[0].id < first.id).toBe(true);

		// The same pre-query guard must protect ordinary email signup as well.
		expect((await api('admin/update-meta', { institutionalSignupEnabled: false, emailRequiredForSignup: true, disableRegistration: false }, admin)).status).toBe(204);
		await expect.poll(async () => (await api('admin/meta', {}, admin)).body.institutionalSignupEnabled).toBe(false);
		expect((await api('signup', { username: 'legacy_pending', password: 'fictional-password-123', emailAddress: 'legacy@example.test' })).status).toBe(204);
		const legacyPending = (await database.query('SELECT * FROM user_pending WHERE username=$1', ['legacy_pending']))[0];
		expect(legacyPending.institutional).toBe(false);
		for (const invalid of [...invalidConfirmationBodies, { code: `${legacyPending.code}wrong` }]) {
			const response = await api('signup-pending', invalid as never);
			expect(response.status).toBe(400);
			expect(response.body).not.toHaveProperty('i');
			expect(await database.query('SELECT id FROM "user" WHERE username=$1', ['legacy_pending'])).toHaveLength(0);
			expect(await database.query('SELECT * FROM user_pending WHERE id=$1', [legacyPending.id])).toEqual([legacyPending]);
		}
		const beforeLegacyLogin = smtp.messages.length;
		expect((await api('signup-pending', { code: legacyPending.code })).status).toBe(200);
		expect((await database.query('SELECT p."emailVerified" FROM user_profile p JOIN "user" u ON u.id=p."userId" WHERE u.username=$1', ['legacy_pending']))[0].emailVerified).toBe(true);
		await expect.poll(() => smtp.messages.length).toBe(beforeLegacyLogin + 1);
	} finally {
		await new Promise<void>((resolve, reject) => smtp.server.close(error => error ? reject(error) : resolve()));
	}
});
