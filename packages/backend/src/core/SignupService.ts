/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { generateKeyPair } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { DataSource, IsNull } from 'typeorm';
import { DI } from '@/di-symbols.js';
import type { MiMeta, UsedUsernamesRepository, UsersRepository } from '@/models/_.js';
import { MiUser } from '@/models/User.js';
import { MiUserProfile } from '@/models/UserProfile.js';
import { IdService } from '@/core/IdService.js';
import { MiUserKeypair } from '@/models/UserKeypair.js';
import { MiUsedUsername } from '@/models/UsedUsername.js';
import { MiRegistrationTicket } from '@/models/RegistrationTicket.js';
import { MiUserPending } from '@/models/UserPending.js';
import { isAllowedSignupEmail, isSignupConfirmationCode } from '@/misc/institutional-signup.js';
import { generateNativeUserToken } from '@/misc/token.js';
import { UserEntityService } from '@/core/entities/UserEntityService.js';
import { bindThis } from '@/decorators.js';
import UsersChart from '@/core/chart/charts/users.js';
import { UtilityService } from '@/core/UtilityService.js';
import { UserService } from '@/core/UserService.js';
import { SystemAccountService } from '@/core/SystemAccountService.js';
import { MetaService } from '@/core/MetaService.js';

@Injectable()
export class SignupService {
	constructor(
		@Inject(DI.db)
		private db: DataSource,

		@Inject(DI.meta)
		private meta: MiMeta,

		@Inject(DI.usersRepository)
		private usersRepository: UsersRepository,

		@Inject(DI.usedUsernamesRepository)
		private usedUsernamesRepository: UsedUsernamesRepository,

		private utilityService: UtilityService,
		private userService: UserService,
		private userEntityService: UserEntityService,
		private idService: IdService,
		private systemAccountService: SystemAccountService,
		private metaService: MetaService,
		private usersChart: UsersChart,
	) {
	}

	@bindThis
	public async signup(opts: {
		username: MiUser['username'];
		password?: string | null;
		passwordHash?: MiUserProfile['password'] | null;
		host?: string | null;
		ignorePreservedUsernames?: boolean;
		institutionalPending?: { id: string; code: string };
	}) {
		const { username, password, passwordHash, host } = opts;
		let hash = passwordHash;
		if (opts.institutionalPending !== undefined && (!opts.institutionalPending ||
			typeof opts.institutionalPending.id !== 'string' || !opts.institutionalPending.id ||
			!isSignupConfirmationCode(opts.institutionalPending.code))) throw new Error('INVALID_INSTITUTIONAL_INVITATION');

		// Validate username
		if (!this.userEntityService.validateLocalUsername(username)) {
			throw new Error('INVALID_USERNAME');
		}

		if (password != null && passwordHash == null) {
			// Validate password
			if (!this.userEntityService.validatePassword(password)) {
				throw new Error('INVALID_PASSWORD');
			}

			// Generate hash of password
			const salt = await bcrypt.genSalt(8);
			hash = await bcrypt.hash(password, salt);
		}

		// Generate secret
		const secret = generateNativeUserToken();

		// Check username duplication
		if (await this.usersRepository.exists({ where: { usernameLower: username.toLowerCase(), host: IsNull() } })) {
			throw new Error('DUPLICATED_USERNAME');
		}

		// Check deleted username duplication
		if (await this.usedUsernamesRepository.exists({ where: { username: username.toLowerCase() } })) {
			throw new Error('USED_USERNAME');
		}

		if (!opts.ignorePreservedUsernames && this.meta.rootUserId != null) {
			const isPreserved = this.meta.preservedUsernames.map(x => x.toLowerCase()).includes(username.toLowerCase());
			if (isPreserved) {
				throw new Error('USED_USERNAME');
			}

			const hasProhibitedWords = this.utilityService.isKeyWordIncluded(username.toLowerCase(), this.meta.prohibitedWordsForNameOfUser);
			if (hasProhibitedWords) {
				throw new Error('USED_USERNAME');
			}
		}

		const keyPair = await new Promise<string[]>((res, rej) =>
			generateKeyPair('rsa', {
				modulusLength: 2048,
				publicKeyEncoding: {
					type: 'spki',
					format: 'pem',
				},
				privateKeyEncoding: {
					type: 'pkcs8',
					format: 'pem',
					cipher: undefined,
					passphrase: undefined,
				},
			}, (err, publicKey, privateKey) =>
				err ? rej(err) : res([publicKey, privateKey]),
			));

		let account!: MiUser;

		// Start transaction
		await this.db.transaction(async transactionalEntityManager => {
			let invitation: MiRegistrationTicket | null = null;
			let pending: MiUserPending | null = null;
			if (opts.institutionalPending) {
				// Both confirmation requests and revocation lock this same ticket.
				invitation = await transactionalEntityManager.findOne(MiRegistrationTicket, { where: { pendingUserId: opts.institutionalPending.id }, lock: { mode: 'pessimistic_write' } });
				pending = await transactionalEntityManager.findOne(MiUserPending, { where: opts.institutionalPending, lock: { mode: 'pessimistic_write' } });
				if (!pending?.institutional || !invitation?.recipientEmail || invitation.usedById || invitation.revokedAt || !invitation.expiresAt || invitation.expiresAt <= new Date() ||
					invitation.recipientEmail !== pending.email || !isAllowedSignupEmail(pending.email, this.meta.signupEmailDomains) ||
					this.idService.parse(pending.id).date.getTime() + 30 * 60 * 1000 < Date.now() || pending.username !== username || pending.password !== hash) throw new Error('INVALID_INSTITUTIONAL_INVITATION');
				if (await transactionalEntityManager.getRepository(MiUserProfile).createQueryBuilder('profile').where('LOWER(profile.email) = :email', { email: pending.email }).getExists()) throw new Error('INVALID_INSTITUTIONAL_INVITATION');
			}
			const exist = await transactionalEntityManager.findOneBy(MiUser, {
				usernameLower: username.toLowerCase(),
				host: IsNull(),
			});

			if (exist) throw new Error(' the username is already used');

			account = await transactionalEntityManager.save(new MiUser({
				id: this.idService.gen(),
				username: username,
				usernameLower: username.toLowerCase(),
				host: this.utilityService.toPunyNullable(host),
				token: secret,
			}));

			await transactionalEntityManager.save(new MiUserKeypair({
				publicKey: keyPair[0],
				privateKey: keyPair[1],
				userId: account.id,
			}));

			await transactionalEntityManager.save(new MiUserProfile({
				userId: account.id,
				autoAcceptFollowed: true,
				password: hash,
				...(pending ? { email: pending.email, emailVerified: true, emailVerifyCode: null } : {}),
			}));

			await transactionalEntityManager.save(new MiUsedUsername({
				createdAt: new Date(),
				username: username.toLowerCase(),
			}));
			if (invitation && pending) {
				await transactionalEntityManager.update(MiRegistrationTicket, invitation.id, { usedById: account.id, usedAt: new Date(), pendingUserId: null });
				await transactionalEntityManager.delete(MiUserPending, pending.id);
			}
		});

		this.usersChart.update(account, true);
		this.userService.notifySystemWebhook(account, 'userCreated');

		if (this.meta.rootUserId == null) {
			await this.metaService.update({ rootUserId: account.id });
		}

		return { account, secret };
	}
}
