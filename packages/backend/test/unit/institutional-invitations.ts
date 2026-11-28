/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { describe, expect, test, vi } from 'vitest';
import { normalizeInstitutionalEmail, normalizeSignupDomains, isAllowedSignupEmail } from '@/misc/institutional-signup.js';
import { InstitutionalInviteService } from '@/core/InstitutionalInviteService.js';
import { sanitizeServerSettingsLog } from '@/misc/sanitize-server-settings-log.js';
import { meta as createMeta, paramDef } from '@/server/api/endpoints/admin/invite/institutional-create.js';
import { meta as listMeta } from '@/server/api/endpoints/admin/invite/institutional-list.js';
import { meta as sendMeta } from '@/server/api/endpoints/admin/invite/institutional-send.js';
import { meta as revokeMeta } from '@/server/api/endpoints/admin/invite/institutional-revoke.js';
import { getValidator } from '../prelude/get-api-validator.js';

describe('institutional admission policy', () => {
	test('normalizes case and whitespace without merging different mailboxes', () => {
		expect(normalizeInstitutionalEmail(' Fictional.Student+piloto@ALUNO.IFSC.EDU.BR ')).toBe('fictional.student+piloto@aluno.ifsc.edu.br');
		expect(normalizeSignupDomains([' ALUNO.IFSC.EDU.BR ', '', 'aluno.ifsc.edu.br'])).toEqual(['aluno.ifsc.edu.br']);
	});
	test.each(['*.ifsc.edu.br', '@ifsc.edu.br', 'ifsc.edu.br/path', 'https://ifsc.edu.br', 'ifsc..edu.br', '-ifsc.edu.br', 'ifsc.edu.br\nother.test'])('rejects nonliteral or invalid domain %s', domain => {
		expect(() => normalizeSignupDomains([domain])).toThrow();
	});
	test.each(['student@sub.aluno.ifsc.edu.br', 'student@aluno.ifsc.edu.br.attacker.test', 'student@ifsc.edu.br', 'student@ifc.edu.br', 'student@gmail.com', 'student@@aluno.ifsc.edu.br', 'student\n@aluno.ifsc.edu.br'])('rejects domain bypass %s', email => {
		expect(isAllowedSignupEmail(email, ['aluno.ifsc.edu.br'])).toBe(false);
	});
	test('accepts only exact configured domains and rejects an empty allowlist', () => {
		expect(isAllowedSignupEmail('student@ALUNO.IFSC.EDU.BR', ['aluno.ifsc.edu.br'])).toBe(true);
		expect(isAllowedSignupEmail('student@aluno.ifsc.edu.br', [])).toBe(false);
		expect(() => normalizeSignupDomains(Array(21).fill('example.test'))).toThrow();
	});
	test.each(['.student@example.test', 'student.@example.test', 'student..name@example.test'])('rejects malformed mailbox %s before issuance', email => {
		expect(() => normalizeInstitutionalEmail(email)).toThrow('INVALID_INSTITUTIONAL_EMAIL');
	});
	test('requires administrator credentials and the existing invitation scopes for every operation', () => {
		for (const meta of [createMeta, listMeta, sendMeta, revokeMeta]) expect(meta).toMatchObject({ requireCredential: true, requireAdmin: true });
		expect(listMeta.kind).toBe('read:admin:invite-codes');
		for (const meta of [createMeta, sendMeta, revokeMeta]) expect(meta.kind).toBe('write:admin:invite-codes');
	});
	test.each([[], Array(101).fill('student@example.test'), [''], [null]])('rejects malformed batch %j', emails => {
		expect(getValidator(paramDef)({ emails })).toBe(false);
	});
	test('audits only the change of domain policy, without addresses or domains', () => {
		const log = sanitizeServerSettingsLog({ before: { signupEmailDomains: ['old.example.test'], institutionalSignupEnabled: false }, after: { signupEmailDomains: ['new.example.test'], institutionalSignupEnabled: true } });
		expect(log.changedFields).toEqual(expect.arrayContaining(['signupEmailDomains', 'institutionalSignupEnabled']));
		expect(JSON.stringify(log)).not.toContain('example.test');
		expect(log.after.institutionalSignupEnabled).toBe(true);
	});
});

function setup() {
	const ticket = { id: 'fictionalid', code: 'fictionalcode', recipientEmail: 'student@example.test', expiresAt: new Date(Date.now() + 600000), deliveryStatus: 'pending', deliveryAttemptAt: null, sentAt: null, usedById: null, revokedAt: null, pendingUserId: null };
	const repository = { findOne: vi.fn(async () => ticket), findOneBy: vi.fn(async () => ticket), findOneByOrFail: vi.fn(async () => ticket), save: vi.fn(async value => value), update: vi.fn(async (_where, values) => Object.assign(ticket, values)) };
	const manager = { getRepository: vi.fn(() => repository) };
	const db = { transaction: vi.fn(async callback => callback(manager)), getRepository: vi.fn(() => repository) };
	const meta = { institutionalSignupEnabled: true, enableEmail: true, signupEmailDomains: ['example.test'] };
	const email = { sendEmail: vi.fn().mockResolvedValue(undefined) };
	const log = { log: vi.fn() };
	const service = new InstitutionalInviteService(db as never, meta as never, { url: 'http://ifeed.test' } as never, { parse: () => ({ date: new Date(0) }) } as never, email as never, log as never);
	return { service, ticket, repository, db, manager, meta, email, log };
}

describe('institutional invitation delivery and revocation', () => {
	test('delivers only after committing the claim, with a mailbox-free link and redacted errors', async () => {
		const ctx = setup();
		const result = await ctx.service.send(ctx.ticket.id);
		expect(result.deliveryStatus).toBe('sent');
		expect(ctx.email.sendEmail).toHaveBeenCalledOnce();
		expect(ctx.email.sendEmail.mock.calls[0]).toMatchObject({ 0: ctx.ticket.recipientEmail, 4: { redactErrors: true } });
		expect(ctx.email.sendEmail.mock.calls[0][3]).toContain('/signup/invitation/fictionalcode');
		expect(ctx.email.sendEmail.mock.calls[0][3]).not.toContain(ctx.ticket.recipientEmail);
		expect(ctx.repository.update).toHaveBeenCalledWith({ id: ctx.ticket.id, deliveryAttemptAt: expect.any(Date) }, { deliveryStatus: 'sent', sentAt: expect.any(Date) });
	});
	test('retains the invitation and records a retryable failure instead of reporting delivery success', async () => {
		const ctx = setup(); ctx.email.sendEmail.mockRejectedValue(new Error('Fictional SMTP failure'));
		await ctx.service.send(ctx.ticket.id);
		expect(ctx.repository.update).toHaveBeenCalledWith(expect.anything(), { deliveryStatus: 'failed' });
		expect(ctx.ticket.code).toBe('fictionalcode');
	});
	test('does not treat disabled email as successful delivery', async () => {
		const ctx = setup(); ctx.meta.enableEmail = false;
		await expect(ctx.service.send(ctx.ticket.id)).rejects.toMatchObject({ code: 'emailDisabled' });
		expect(ctx.email.sendEmail).not.toHaveBeenCalled();
	});
	test.each(['sending', 'sent', 'failed'])('groups repeat sends during the %s cooldown', async status => {
		const ctx = setup(); ctx.ticket.deliveryStatus = status; ctx.ticket.deliveryAttemptAt = new Date() as never;
		await ctx.service.send(ctx.ticket.id);
		expect(ctx.email.sendEmail).not.toHaveBeenCalled();
	});
	test('allows recovery from a stale sending lease', async () => {
		const ctx = setup(); ctx.ticket.deliveryStatus = 'sending'; ctx.ticket.deliveryAttemptAt = new Date(Date.now() - 6 * 60000) as never;
		await ctx.service.send(ctx.ticket.id);
		expect(ctx.email.sendEmail).toHaveBeenCalledOnce();
	});
	test.each(['used', 'revoked', 'expired', 'disallowed'])('never delivers a %s invitation', async state => {
		const ctx = setup();
		if (state === 'used') ctx.ticket.usedById = 'fictionaluser' as never;
		if (state === 'revoked') ctx.ticket.revokedAt = new Date() as never;
		if (state === 'expired') ctx.ticket.expiresAt = new Date(0);
		if (state === 'disallowed') ctx.meta.signupEmailDomains = [];
		await expect(ctx.service.send(ctx.ticket.id)).rejects.toMatchObject({ code: 'unavailable' });
		expect(ctx.email.sendEmail).not.toHaveBeenCalled();
	});
	test('revokes atomically, invalidates the pending signup, and logs only the ID and action', async () => {
		const ctx = setup();
		expect(await ctx.service.revoke(ctx.ticket.id, { id: 'admin' })).toMatchObject({ state: 'revoked', invitationUrl: null });
		expect(ctx.log.log).toHaveBeenCalledWith({ id: 'admin' }, 'institutionalInvitation', { invitationId: ctx.ticket.id, action: 'revoked' }, ctx.manager);
		expect(JSON.stringify(ctx.log.log.mock.calls)).not.toMatch(/student|example.test|fictionalcode/);
		await ctx.service.revoke(ctx.ticket.id, { id: 'admin' });
		expect(ctx.log.log).toHaveBeenCalledOnce();
	});
	test('rolls back issuance/revocation when the audit cannot be stored', async () => {
		const ctx = setup(); ctx.log.log.mockRejectedValue(new Error('audit failed'));
		await expect(ctx.service.revoke(ctx.ticket.id, { id: 'admin' })).rejects.toThrow('audit failed');
	});
});
