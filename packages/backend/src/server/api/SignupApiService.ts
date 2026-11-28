/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Inject, Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { IsNull, LessThanOrEqual } from 'typeorm';
import { DI } from '@/di-symbols.js';
import type { RegistrationTicketsRepository, UsedUsernamesRepository, UserPendingsRepository, UserProfilesRepository, UsersRepository, MiRegistrationTicket, MiMeta } from '@/models/_.js';
import type { Config } from '@/config.js';
import { CaptchaService } from '@/core/CaptchaService.js';
import { IdService } from '@/core/IdService.js';
import { SignupService } from '@/core/SignupService.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { EmailService } from '@/core/EmailService.js';
import { MiLocalUser } from '@/models/User.js';
import { FastifyReplyError } from '@/misc/fastify-reply-error.js';
import { escapeHtml } from '@/misc/escape-html.js';
import { bindThis } from '@/decorators.js';
import { L_CHARS, secureRndstr } from '@/misc/secure-rndstr.js';
import { isAllowedSignupEmail, isSignupConfirmationCode, normalizeInstitutionalEmail } from '@/misc/institutional-signup.js';
import { SigninService } from './SigninService.js';
import type { FindOptionsWhere } from 'typeorm';
import type { FastifyRequest, FastifyReply } from 'fastify';

@Injectable()
export class SignupApiService {
	constructor(
		@Inject(DI.config)
		private config: Config,

		@Inject(DI.meta)
		private meta: MiMeta,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.userProfilesRepository)
		private userProfilesRepository: UserProfilesRepository,

		@Inject(DI.userPendingsRepository)
		private userPendingsRepository: UserPendingsRepository,

		@Inject(DI.usedUsernamesRepository)
		private usedUsernamesRepository: UsedUsernamesRepository,

		@Inject(DI.registrationTicketsRepository)
		private registrationTicketsRepository: RegistrationTicketsRepository,

		private userEntityService: UserEntityService,
		private idService: IdService,
		private captchaService: CaptchaService,
		private signupService: SignupService,
		private signinService: SigninService,
		private emailService: EmailService,
	) {
	}

	@bindThis
	public async signup(
		request: FastifyRequest<{
			Body: {
				username: string;
				password: string;
				host?: string;
				invitationCode?: string;
				emailAddress?: string;
				'hcaptcha-response'?: string;
				'g-recaptcha-response'?: string;
				'turnstile-response'?: string;
				'm-captcha-response'?: string;
				'testcaptcha-response'?: string;
			}
		}>,
		reply: FastifyReply,
	) {
		const body = request.body;

		// Verify *Captcha
		// ただしテスト時はこの機構は障害となるため無効にする
		if (process.env.NODE_ENV !== 'test') {
			if (this.meta.enableHcaptcha && this.meta.hcaptchaSecretKey) {
				await this.captchaService.verifyHcaptcha(this.meta.hcaptchaSecretKey, body['hcaptcha-response']).catch(err => {
					throw new FastifyReplyError(400, err);
				});
			}

			if (this.meta.enableMcaptcha && this.meta.mcaptchaSecretKey && this.meta.mcaptchaSitekey && this.meta.mcaptchaInstanceUrl) {
				await this.captchaService.verifyMcaptcha(this.meta.mcaptchaSecretKey, this.meta.mcaptchaSitekey, this.meta.mcaptchaInstanceUrl, body['m-captcha-response']).catch(err => {
					throw new FastifyReplyError(400, err);
				});
			}

			if (this.meta.enableRecaptcha && this.meta.recaptchaSecretKey) {
				await this.captchaService.verifyRecaptcha(this.meta.recaptchaSecretKey, body['g-recaptcha-response']).catch(err => {
					throw new FastifyReplyError(400, err);
				});
			}

			if (this.meta.enableTurnstile && this.meta.turnstileSecretKey) {
				await this.captchaService.verifyTurnstile(this.meta.turnstileSecretKey, body['turnstile-response']).catch(err => {
					throw new FastifyReplyError(400, err);
				});
			}

			if (this.meta.enableTestcaptcha) {
				await this.captchaService.verifyTestcaptcha(body['testcaptcha-response']).catch(err => {
					throw new FastifyReplyError(400, err);
				});
			}
		}

		const username = body['username'];
		const password = body['password'];
		const host: string | null = process.env.NODE_ENV === 'test' ? (body['host'] ?? null) : null;
		const invitationCode = body['invitationCode'];
		let emailAddress = body['emailAddress'];
		let ticket: MiRegistrationTicket | null = null;
		if (invitationCode && typeof invitationCode === 'string') ticket = await this.registrationTicketsRepository.findOneBy({ code: invitationCode });
		const institutional = this.meta.institutionalSignupEnabled || ticket?.recipientEmail != null;
		const emailRequired = this.meta.emailRequiredForSignup || institutional;
		if (institutional) {
			if (!emailAddress || !ticket?.recipientEmail || !isAllowedSignupEmail(emailAddress, this.meta.signupEmailDomains) || !this.meta.enableEmail) throw new FastifyReplyError(400, 'INVALID_INSTITUTIONAL_INVITATION');
			emailAddress = normalizeInstitutionalEmail(emailAddress);
			if (ticket.recipientEmail !== emailAddress || ticket.usedById || ticket.revokedAt || !ticket.expiresAt || ticket.expiresAt <= new Date()) throw new FastifyReplyError(400, 'INVALID_INSTITUTIONAL_INVITATION');
		}

		if (emailRequired) {
			if (emailAddress == null || typeof emailAddress !== 'string') {
				reply.code(400);
				return;
			}

			const res = await this.emailService.validateEmailForAccount(emailAddress);
			if (!res.available) {
				reply.code(400);
				return;
			}
		}

		// テスト時はこの機構は障害となるため無効にする
		if (institutional || (process.env.NODE_ENV !== 'test' && this.meta.disableRegistration)) {
			if (invitationCode == null || typeof invitationCode !== 'string') {
				reply.code(400);
				return;
			}

			// ここでの検証はあくまで早期リジェクトのための事前チェックで、
			// 実際の使用可否は消費直前の claimRegistrationTicket() が担保する
			ticket = await this.registrationTicketsRepository.findOneBy({
				code: invitationCode,
			});

			if (ticket == null || ticket.usedById != null) {
				reply.code(400);
				return;
			}

			if (ticket.expiresAt && ticket.expiresAt < new Date()) {
				reply.code(400);
				return;
			}

			// メアド認証が有効の場合
			if (emailRequired) {
				// メアド認証済みならエラー
				if (ticket.usedBy) {
					reply.code(400);
					return;
				}

				// 認証しておらず、メール送信から30分以内ならエラー
				if (ticket.usedAt && ticket.usedAt.getTime() + (1000 * 60 * 30) > Date.now()) {
					reply.code(400);
					return;
				}
			} else if (ticket.usedAt) {
				reply.code(400);
				return;
			}
		}

		if (emailRequired) {
			if (!this.userEntityService.validateLocalUsername(username) || !this.userEntityService.validatePassword(password)) throw new FastifyReplyError(400, 'INVALID_CREDENTIALS');
			if (await this.usersRepository.exists({ where: { usernameLower: username.toLowerCase(), host: IsNull() } })) {
				throw new FastifyReplyError(400, 'DUPLICATED_USERNAME');
			}

			// Check deleted username duplication
			if (await this.usedUsernamesRepository.exists({ where: { username: username.toLowerCase() } })) {
				throw new FastifyReplyError(400, 'USED_USERNAME');
			}

			const isPreserved = this.meta.preservedUsernames.map(x => x.toLowerCase()).includes(username.toLowerCase());
			if (isPreserved) {
				throw new FastifyReplyError(400, 'DENIED_USERNAME');
			}

			const code = secureRndstr(16, { chars: L_CHARS });

			// Generate hash of password
			const salt = await bcrypt.genSalt(8);
			const hash = await bcrypt.hash(password, salt);

			if (ticket && !await this.claimRegistrationTicket(ticket)) {
				reply.code(400);
				return;
			}

			try {
				const pendingUser = await this.userPendingsRepository.insertOne({
					id: this.idService.gen(),
					code,
					email: emailAddress!,
					username: username,
					password: hash,
					institutional,
				});

				const link = `${this.config.url}/signup-complete/${code}`;

				if (ticket) {
					await this.registrationTicketsRepository.update(ticket.id, {
						pendingUserId: pendingUser.id,
					});
				}

				try {
					const subject = institutional ? 'IFEED — confirme seu cadastro' : 'Signup';
					const instruction = institutional
						? 'Para concluir seu cadastro na IFEED, abra o link em até 30 minutos.'
						: 'To complete signup, please click this link:';
					const safeLink = escapeHtml(link);
					await this.emailService.sendEmail(emailAddress!, subject,
						`${instruction}<br><a href="${safeLink}">${safeLink}</a>`,
						`${instruction} ${link}`, { redactErrors: institutional });
				} catch (error) {
					await this.userPendingsRepository.delete(pendingUser.id);
					throw error;
				}
			} catch (err) {
				// 確保したコードが無駄に消費されたままになるのを防ぐ
				if (ticket) await this.releaseRegistrationTicket(ticket);
				if (institutional) throw new FastifyReplyError(503, 'SIGNUP_EMAIL_FAILED');
				throw err;
			}

			reply.code(204);
			return;
		} else {
			if (ticket && !await this.claimRegistrationTicket(ticket)) {
				reply.code(400);
				return;
			}

			try {
				const { account, secret } = await this.signupService.signup({
					username, password, host,
				});

				if (ticket) {
					await this.registrationTicketsRepository.update(ticket.id, {
						usedBy: account,
						usedById: account.id,
					});
				}

				const res = await this.userEntityService.pack(account, account, {
					schema: 'MeDetailed',
					includeSecrets: true,
				});

				return {
					...res,
					token: secret,
				};
			} catch (err) {
				// 確保したコードが無駄に消費されたままになるのを防ぐ
				// (アカウントと紐付け済みの場合は release 側の条件により戻らない)
				if (ticket) await this.releaseRegistrationTicket(ticket);
				throw new FastifyReplyError(400, typeof err === 'string' ? err : (err as Error).toString());
			}
		}
	}

	/**
	 * 招待コードを使用中として確保する
	 *
	 * @returns 確保できた場合は true、既に他のリクエストが消費していた場合は false
	 */
	@bindThis
	private async claimRegistrationTicket(ticket: MiRegistrationTicket): Promise<boolean> {
		const where: FindOptionsWhere<MiRegistrationTicket>[] = [
			{ id: ticket.id, usedById: IsNull(), usedAt: IsNull() },
		];

		// メアド認証が有効の場合、認証されないままメール送信から30分経過したコードは再び使用できる
		if (this.meta.emailRequiredForSignup || ticket.recipientEmail != null) {
			where.push({
				id: ticket.id,
				usedById: IsNull(),
				usedAt: LessThanOrEqual(new Date(Date.now() - (1000 * 60 * 30))),
			});
		}

		const result = await this.registrationTicketsRepository.update(where, {
			usedAt: new Date(),
		});

		return (result.affected ?? 0) > 0;
	}

	/**
	 * {@link claimRegistrationTicket} で確保した招待コードを未使用に戻す
	 *
	 * 既にアカウントと紐付いた (= 消費が確定した) コードは戻さない
	 */
	@bindThis
	private async releaseRegistrationTicket(ticket: MiRegistrationTicket): Promise<void> {
		await this.registrationTicketsRepository.update({
			id: ticket.id,
			usedById: IsNull(),
		}, {
			usedAt: null,
			pendingUserId: null,
		});
	}

	@bindThis
	public async signupPending(request: FastifyRequest<{ Body: { code: string; } }>, reply: FastifyReply) {
		const code = request.body?.code;
		if (!isSignupConfirmationCode(code)) throw new FastifyReplyError(400, 'INVALID_CONFIRMATION_CODE');

		try {
			const pendingUser = await this.userPendingsRepository.findOneByOrFail({ code });
			if (this.meta.institutionalSignupEnabled && !pendingUser.institutional) throw new FastifyReplyError(400, 'INVALID_INSTITUTIONAL_INVITATION');
			if (pendingUser.institutional) {
				const { account } = await this.signupService.signup({
					username: pendingUser.username,
					passwordHash: pendingUser.password,
					institutionalPending: { id: pendingUser.id, code },
				});
				return this.signinService.signin(request, reply, account as MiLocalUser);
			}

			if (this.idService.parse(pendingUser.id).date.getTime() + (1000 * 60 * 30) < Date.now()) {
				throw new FastifyReplyError(400, 'EXPIRED');
			}

			const { account } = await this.signupService.signup({
				username: pendingUser.username,
				passwordHash: pendingUser.password,
			});

			this.userPendingsRepository.delete({
				id: pendingUser.id,
			});

			const profile = await this.userProfilesRepository.findOneByOrFail({ userId: account.id });

			await this.userProfilesRepository.update({ userId: profile.userId }, {
				email: pendingUser.email,
				emailVerified: true,
				emailVerifyCode: null,
			});

			const ticket = await this.registrationTicketsRepository.findOneBy({ pendingUserId: pendingUser.id });
			if (ticket) {
				await this.registrationTicketsRepository.update(ticket.id, {
					usedBy: account,
					usedById: account.id,
					pendingUserId: null,
				});
			}

			return this.signinService.signin(request, reply, account as MiLocalUser);
		} catch (err) {
			throw new FastifyReplyError(400, typeof err === 'string' ? err : (err as Error).toString());
		}
	}
}
