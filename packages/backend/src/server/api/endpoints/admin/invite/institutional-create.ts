/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { Injectable } from '@nestjs/common';
import { Endpoint } from '@/server/api/endpoint-base.js';
import { ApiError } from '@/server/api/error.js';
import { InstitutionalInviteService, InstitutionalInviteError } from '@/core/InstitutionalInviteService.js';
import { institutionalInviteSchema, institutionalInviteErrors } from '@/models/json-schema/institutional-invite.js';

export const meta = {
	tags: ['admin'],
	requireCredential: true,
	requireAdmin: true,
	kind: 'write:admin:invite-codes',
	limit: { duration: 60 * 1000, max: 100 },
	errors: institutionalInviteErrors,
	res: { type: 'array', optional: false, nullable: false, items: institutionalInviteSchema },
} as const;

export const paramDef = {
	type: 'object',
	properties: { emails: { type: 'array', minItems: 1, maxItems: 100, items: { type: 'string', minLength: 1, maxLength: 128 } } },
	required: ['emails'],
} as const;

@Injectable()
export default class extends Endpoint<typeof meta, typeof paramDef> { // eslint-disable-line import/no-default-export
	constructor(private institutionalInviteService: InstitutionalInviteService) {
		super(meta, paramDef, async (ps, me) => {
			try {
				return await this.institutionalInviteService.createBatch(ps.emails, me);
			} catch (error) {
				if (error instanceof InstitutionalInviteError) throw new ApiError(meta.errors[error.code]);
				throw error;
			}
		});
	}
}
