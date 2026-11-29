/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import { DataSource, IsNull } from 'typeorm';
import { DI } from '@/di-symbols.js';
import type { Config } from '@/config.js';
import type { MiMeta } from '@/models/Meta.js';
import { MiRegistrationTicket } from '@/models/RegistrationTicket.js';
import { MiUserProfile } from '@/models/UserProfile.js';
import { IdService } from '@/core/IdService.js';
import { EmailService } from '@/core/EmailService.js';
import { ModerationLogService } from '@/core/ModerationLogService.js';
import { generateInviteCode } from '@/misc/generate-invite-code.js';
import { escapeHtml } from '@/misc/escape-html.js';
import { INVITE_BATCH_LIMIT, INVITE_LIFETIME, INVITE_SEND_COOLDOWN, INVITE_SEND_LEASE, isAllowedSignupEmail, normalizeInstitutionalEmail } from '@/misc/institutional-signup.js';

export class InstitutionalInviteError extends Error {
	constructor(public code: 'invalidRecipients' | 'unavailable' | 'emailDisabled') { super(code); }
}

@Injectable()
export class InstitutionalInviteService {
	constructor(
		@Inject(DI.db) private db: DataSource,
		@Inject(DI.meta) private meta: MiMeta,
		@Inject(DI.config) private config: Config,
		private idService: IdService,
		private emailService: EmailService,
		private moderationLogService: ModerationLogService,
	) {}

	public pack(ticket: MiRegistrationTicket) {
		return {
			id: ticket.id,
			invitationUrl: !ticket.usedById && !ticket.revokedAt && ticket.expiresAt! > new Date() ? `${this.config.url}/signup/invitation/${encodeURIComponent(ticket.code)}` : null,
			recipientEmail: ticket.recipientEmail!,
			createdAt: this.idService.parse(ticket.id).date.toISOString(),
			expiresAt: ticket.expiresAt!.toISOString(),
			sentAt: ticket.sentAt?.toISOString() ?? null,
			deliveryStatus: ticket.deliveryStatus ?? 'pending',
			state: ticket.usedById ? 'used' : ticket.revokedAt ? 'revoked' : ticket.expiresAt! <= new Date() ? 'expired' : ticket.pendingUserId ? 'confirmation' : 'unused',
		} as const;
	}

	public async createBatch(values: string[], actor: { id: string }) {
		if (!this.meta.institutionalSignupEnabled) throw new InstitutionalInviteError('unavailable');
		if (!values.length || values.length > INVITE_BATCH_LIMIT) throw new InstitutionalInviteError('invalidRecipients');
		let emails: string[];
		try { emails = [...new Set(values.map(normalizeInstitutionalEmail))].sort(); } catch { throw new InstitutionalInviteError('invalidRecipients'); }
		if (emails.some(email => !isAllowedSignupEmail(email, this.meta.signupEmailDomains))) throw new InstitutionalInviteError('invalidRecipients');
		return await this.db.transaction(async manager => {
			const tickets = manager.getRepository(MiRegistrationTicket);
			const result: ReturnType<InstitutionalInviteService['pack']>[] = [];
			for (const email of emails) {
				// Serialize issuance per mailbox across sessions and server processes.
				await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`institutional-invite:${email}`]);
				if (await manager.getRepository(MiUserProfile).createQueryBuilder('profile').where('LOWER(profile.email) = :email', { email }).getExists()) throw new InstitutionalInviteError('invalidRecipients');
				let ticket = await tickets.findOneBy({ recipientEmail: email, usedById: IsNull(), revokedAt: IsNull() });
				if (ticket && ticket.expiresAt! <= new Date()) {
					await tickets.update(ticket.id, { revokedAt: new Date(), pendingUserId: null });
					ticket = null;
				}
				if (!ticket) {
					ticket = await tickets.save(tickets.create({ id: this.idService.gen(), code: generateInviteCode(), createdById: actor.id, recipientEmail: email, expiresAt: new Date(Date.now() + INVITE_LIFETIME), deliveryStatus: 'pending' }));
					await this.moderationLogService.log(actor, 'institutionalInvitation', { invitationId: ticket.id, action: 'created' }, manager);
				}
				result.push(this.pack(ticket));
			}
			return result;
		});
	}

	public async list(untilId?: string, limit = 20) {
		const query = this.db.getRepository(MiRegistrationTicket).createQueryBuilder('ticket').where('ticket.recipientEmail IS NOT NULL').orderBy('ticket.id', 'DESC').take(limit);
		if (untilId) query.andWhere('ticket.id < :untilId', { untilId });
		return (await query.getMany()).map(ticket => this.pack(ticket));
	}

	public async revoke(id: string, actor: { id: string }) {
		return await this.db.transaction(async manager => {
			const repository = manager.getRepository(MiRegistrationTicket);
			const ticket = await repository.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
			if (!ticket?.recipientEmail || ticket.usedById) throw new InstitutionalInviteError('unavailable');
			if (!ticket.revokedAt) {
				ticket.revokedAt = new Date();
				ticket.pendingUserId = null;
				await repository.save(ticket);
				await this.moderationLogService.log(actor, 'institutionalInvitation', { invitationId: ticket.id, action: 'revoked' }, manager);
			}
			return this.pack(ticket);
		});
	}

	public async send(id: string) {
		if (!this.meta.institutionalSignupEnabled) throw new InstitutionalInviteError('unavailable');
		if (!this.meta.enableEmail) throw new InstitutionalInviteError('emailDisabled');
		const claimed = await this.db.transaction(async manager => {
			const repository = manager.getRepository(MiRegistrationTicket);
			const ticket = await repository.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
			if (!ticket?.recipientEmail || ticket.usedById || ticket.revokedAt || ticket.expiresAt! <= new Date() || !isAllowedSignupEmail(ticket.recipientEmail, this.meta.signupEmailDomains)) throw new InstitutionalInviteError('unavailable');
			const age = Date.now() - (ticket.deliveryAttemptAt?.getTime() ?? 0);
			if (age < (ticket.deliveryStatus === 'sending' ? INVITE_SEND_LEASE : INVITE_SEND_COOLDOWN)) return { ticket, send: false };
			ticket.deliveryStatus = 'sending';
			ticket.deliveryAttemptAt = new Date();
			await repository.save(ticket);
			return { ticket, send: true };
		});
		if (!claimed.send) return this.pack(claimed.ticket);
		const ticket = claimed.ticket;
		// The email contains a bearer invitation, never the mailbox in the URL.
		const link = `${this.config.url}/signup/invitation/${encodeURIComponent(ticket.code)}`;
		let status: 'sent' | 'failed' = 'sent';
		try {
			await this.emailService.sendEmail(ticket.recipientEmail!, 'IFEED — convite / invitation',
				`<p>Você recebeu um convite para a IFEED. Use o endereço que recebeu esta mensagem e confirme seu e-mail para concluir o cadastro. O convite vale por sete dias a partir da emissão.</p><p>You have been invited to IFEED. Register with this email address and verify your mailbox. The invitation expires seven days after issuance.</p><p><a href="${escapeHtml(link)}">Abrir convite / Open invitation</a></p>`,
				`Convite IFEED / IFEED invitation: ${link}\nUse este endereço de e-mail / Use this email address.`, { redactErrors: true });
		} catch { status = 'failed'; }
		await this.db.getRepository(MiRegistrationTicket).update({ id, deliveryAttemptAt: ticket.deliveryAttemptAt! }, { deliveryStatus: status, ...(status === 'sent' ? { sentAt: new Date() } : {}) });
		return this.pack(await this.db.getRepository(MiRegistrationTicket).findOneByOrFail({ id }));
	}
}
