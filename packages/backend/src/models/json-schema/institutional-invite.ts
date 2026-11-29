/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export const institutionalInviteSchema = {
	type: 'object', optional: false, nullable: false,
	properties: {
		id: { type: 'string', optional: false, nullable: false },
		invitationUrl: { type: 'string', optional: false, nullable: true },
		recipientEmail: { type: 'string', optional: false, nullable: false },
		createdAt: { type: 'string', optional: false, nullable: false, format: 'date-time' },
		expiresAt: { type: 'string', optional: false, nullable: false, format: 'date-time' },
		sentAt: { type: 'string', optional: false, nullable: true, format: 'date-time' },
		deliveryStatus: { type: 'string', optional: false, nullable: false, enum: ['pending', 'sending', 'sent', 'failed'] },
		state: { type: 'string', optional: false, nullable: false, enum: ['unused', 'confirmation', 'used', 'revoked', 'expired'] },
	},
} as const;

export const institutionalInviteErrors = {
	invalidRecipients: { message: 'Invalid, disallowed or already registered recipient.', code: 'INVALID_INVITE_RECIPIENTS', id: '391fe3a4-874d-4d03-bd5b-2644a21373fe' },
	unavailable: { message: 'Invitation is unavailable.', code: 'INVITATION_UNAVAILABLE', id: 'a682372e-9043-4778-968c-9aec0b45bfe3' },
	emailDisabled: { message: 'Email delivery is disabled.', code: 'EMAIL_DELIVERY_DISABLED', id: '429ad3ce-15fb-48b6-962a-479c92868c74' },
} as const;
