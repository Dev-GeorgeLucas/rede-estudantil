/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { SignupApiService } from '@/server/api/SignupApiService.js';
import { SignupService } from '@/core/SignupService.js';

const invalidConfirmationCodes = [
	{ label: 'missing', code: undefined },
	{ label: 'null', code: null },
	{ label: 'empty', code: '' },
	{ label: 'whitespace', code: '   ' },
	{ label: 'number', code: 0 },
	{ label: 'array', code: [] },
	{ label: 'object', code: {} },
	{ label: 'oversized', code: 'x'.repeat(129) },
];

function setup() {
	const meta = { institutionalSignupEnabled: true, emailRequiredForSignup: false, enableEmail: true, signupEmailDomains: ['example.test'], preservedUsernames: [] };
	const ticket = { id: 'ticket', code: 'code', recipientEmail: 'student@example.test', usedById: null, usedAt: null, revokedAt: null, expiresAt: new Date(Date.now() + 600000) };
	const tickets = { findOneBy: vi.fn(async ({ code }) => code === 'code' ? ticket : null), update: vi.fn().mockResolvedValue({ affected: 1 }) };
	const pending = { insertOne: vi.fn().mockResolvedValue({ id: 'pending' }), delete: vi.fn(), findOneByOrFail: vi.fn() };
	const profiles = { update: vi.fn() };
	const email = { validateEmailForAccount: vi.fn().mockResolvedValue({ available: true }), sendEmail: vi.fn().mockResolvedValue(undefined) };
	const signup = { signup: vi.fn().mockResolvedValue({ account: { id: 'created' }, secret: 'fictional-token' }) };
	const entity = { validateLocalUsername: vi.fn().mockReturnValue(true), validatePassword: vi.fn().mockReturnValue(true), pack: vi.fn().mockResolvedValue({ id: 'created' }) };
	const signin = { signin: vi.fn().mockReturnValue({ success: true }) };
	const service = new SignupApiService({ url: 'http://ifeed.test' } as never, meta as never, { exists: vi.fn().mockResolvedValue(false) } as never, profiles as never, pending as never, { exists: vi.fn().mockResolvedValue(false) } as never, tickets as never, entity as never, { gen: () => 'pending', parse: () => ({ date: new Date() }) } as never, {} as never, signup as never, signin as never, email as never);
	const body = { username: 'fictional_student', password: 'fictional-password', invitationCode: 'code', emailAddress: 'student@example.test' };
	const reply = { code: vi.fn().mockReturnThis() };
	return { service, meta, ticket, tickets, pending, profiles, email, signup, entity, signin, body, reply, request: () => ({ body }) as never };
}

describe('institutional signup enforcement', () => {
	for (const institutional of [true, false]) {
		test.each(invalidConfirmationCodes)(`rejects $label confirmation code before querying a pending signup (institutional=${institutional})`, async ({ code }) => {
			const ctx = setup(); ctx.meta.institutionalSignupEnabled = institutional;
			// TypeORM ignores null/undefined filters; model the existing pending it could select.
			ctx.pending.findOneByOrFail.mockResolvedValue({ id: 'pending', code: 'confirmationcode', username: 'fictional_student', password: 'fictional-hash', institutional });
			await expect(ctx.service.signupPending({ body: { code } } as never, ctx.reply as never)).rejects.toMatchObject({ statusCode: 400, message: 'INVALID_CONFIRMATION_CODE' });
			expect(ctx.pending.findOneByOrFail).not.toHaveBeenCalled();
			expect(ctx.signup.signup).not.toHaveBeenCalled();
			expect(ctx.signin.signin).not.toHaveBeenCalled();
			expect(ctx.tickets.update).not.toHaveBeenCalled();
		});
	}
	test('rejects a missing request body without querying pending accounts', async () => {
		const ctx = setup();
		await expect(ctx.service.signupPending({} as never, ctx.reply as never)).rejects.toMatchObject({ statusCode: 400, message: 'INVALID_CONFIRMATION_CODE' });
		expect(ctx.pending.findOneByOrFail).not.toHaveBeenCalled();
	});
	test.each(['missing', 'wrong-mailbox', 'wrong-domain', 'revoked', 'expired', 'legacy-code', 'used'])('rejects %s before creating an account or sending confirmation', async state => {
		const ctx = setup();
		if (state === 'missing') ctx.body.invitationCode = '';
		if (state === 'wrong-mailbox') ctx.body.emailAddress = 'another@example.test';
		if (state === 'wrong-domain') ctx.body.emailAddress = 'student@example.test.attacker.test';
		if (state === 'revoked') ctx.ticket.revokedAt = new Date() as never;
		if (state === 'expired') ctx.ticket.expiresAt = new Date(0);
		if (state === 'legacy-code') ctx.ticket.recipientEmail = null as never;
		if (state === 'used') ctx.ticket.usedById = 'alreadyregistered' as never;
		await expect(ctx.service.signup(ctx.request(), ctx.reply as never)).rejects.toThrow('INVALID_INSTITUTIONAL_INVITATION');
		expect(ctx.signup.signup).not.toHaveBeenCalled();
		expect(ctx.email.sendEmail).not.toHaveBeenCalled();
	});
	test('does not let NODE_ENV=test bypass the institutional policy', async () => {
		const ctx = setup(); ctx.body.invitationCode = '';
		expect(process.env.NODE_ENV).toBe('test');
		await expect(ctx.service.signup(ctx.request(), ctx.reply as never)).rejects.toThrow();
	});
	test('creates only a pending signup, binds it to the invitation, and normalizes the mailbox', async () => {
		const ctx = setup(); ctx.body.emailAddress = ' STUDENT@EXAMPLE.TEST ';
		await ctx.service.signup(ctx.request(), ctx.reply as never);
		expect(ctx.pending.insertOne).toHaveBeenCalledWith(expect.objectContaining({ email: 'student@example.test', institutional: true, username: 'fictional_student' }));
		expect(ctx.tickets.update).toHaveBeenCalledWith('ticket', { pendingUserId: 'pending' });
		const confirmationLink = `http://ifeed.test/signup-complete/${ctx.pending.insertOne.mock.calls[0][0].code}`;
		expect(ctx.email.sendEmail).toHaveBeenCalledWith('student@example.test', 'IFEED — confirme seu cadastro',
			expect.stringContaining(`href="${confirmationLink}"`), expect.stringContaining(`30 minutos. ${confirmationLink}`), { redactErrors: true });
		expect(ctx.reply.code).toHaveBeenCalledWith(204);
		expect(ctx.signup.signup).not.toHaveBeenCalled();
	});
	test('never exposes SMTP errors and releases a failed signup for retry', async () => {
		const ctx = setup(); ctx.email.sendEmail.mockRejectedValue(new Error('fictional-sensitive-smtp-error'));
		await expect(ctx.service.signup(ctx.request(), ctx.reply as never)).rejects.toThrow('SIGNUP_EMAIL_FAILED');
		expect(ctx.pending.delete).toHaveBeenCalledWith('pending');
		expect(ctx.tickets.update).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'ticket' }), { usedAt: null, pendingUserId: null });
	});
	test('does not complete a legacy pending signup after institutional admission is enabled', async () => {
		const ctx = setup(); ctx.pending.findOneByOrFail.mockResolvedValue({ id: 'old', institutional: false });
		await expect(ctx.service.signupPending({ body: { code: 'old' } } as never, ctx.reply as never)).rejects.toThrow('INVALID_INSTITUTIONAL_INVITATION');
		expect(ctx.signup.signup).not.toHaveBeenCalled();
	});
	test('delegates institutional completion to the account transaction before signing in', async () => {
		const ctx = setup(); ctx.pending.findOneByOrFail.mockResolvedValue({ id: 'pending', username: 'fictional_student', password: 'fictional-hash', institutional: true });
		await ctx.service.signupPending({ body: { code: 'confirmation' } } as never, ctx.reply as never);
		expect(ctx.signup.signup).toHaveBeenCalledWith({ username: 'fictional_student', passwordHash: 'fictional-hash', institutionalPending: { id: 'pending', code: 'confirmation' } });
		expect(ctx.profiles.update).not.toHaveBeenCalled();
		expect(ctx.pending.delete).not.toHaveBeenCalled();
		expect(ctx.signin.signin).toHaveBeenCalledOnce();
	});
	test('preserves ordinary signup when institutional admission and email verification are disabled', async () => {
		const ctx = setup(); ctx.meta.institutionalSignupEnabled = false; ctx.body.invitationCode = '';
		expect(await ctx.service.signup(ctx.request(), ctx.reply as never)).toMatchObject({ id: 'created', token: 'fictional-token' });
		expect(ctx.signup.signup).toHaveBeenCalledOnce();
		expect(ctx.email.sendEmail).not.toHaveBeenCalled();
	});
});

describe('institutional account transaction input guard', () => {
	test.each(invalidConfirmationCodes)('rejects $label code even when the service is called directly', async ({ code }) => {
		const db = { transaction: vi.fn() };
		const users = { exists: vi.fn() };
		const entity = { validateLocalUsername: vi.fn() };
		const service = new SignupService(db as never, {} as never, users as never, {} as never, {} as never, {} as never, entity as never, {} as never, {} as never, {} as never, {} as never);
		await expect(service.signup({ username: 'fictional_student', passwordHash: 'fictional-hash', institutionalPending: { id: 'pending', code: code as never } })).rejects.toThrow('INVALID_INSTITUTIONAL_INVITATION');
		expect(db.transaction).not.toHaveBeenCalled();
		expect(users.exists).not.toHaveBeenCalled();
		expect(entity.validateLocalUsername).not.toHaveBeenCalled();
	});
});
