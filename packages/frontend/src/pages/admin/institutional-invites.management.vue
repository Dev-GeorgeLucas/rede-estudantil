<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<div class="_gaps_m">
	<p>{{ i18n.ts._institutionalSignup.description }}</p>
	<MkLoading v-if="loading"/>
	<MkInfo v-if="error" warn role="alert">{{ error }}</MkInfo>
	<MkButton v-if="!settings" :disabled="loading" @click="load">{{ i18n.ts.retry }}</MkButton>
	<template v-else>
		<MkSwitch v-model="enabled" :disabled="saving || busy">
			<template #label>{{ i18n.ts._institutionalSignup.enable }}</template>
		</MkSwitch>
		<div class="_gaps_s">
			<label :for="`${id}-domains`">{{ i18n.ts._institutionalSignup.domains }}</label>
			<textarea :id="`${id}-domains`" v-model="domains" :disabled="saving || busy" :aria-describedby="`${id}-domains-caption`" rows="3" :class="$style.textarea"></textarea>
			<p :id="`${id}-domains-caption`">{{ i18n.ts._institutionalSignup.domainsDescription }}</p>
		</div>
		<MkInfo v-if="!settings.enableEmail" warn>{{ i18n.ts._institutionalSignup.emailRequired }} <MkA to="/admin/email-settings" class="_link">{{ i18n.ts.configure }}</MkA></MkInfo>
		<MkButton primary :disabled="saving || busy" @click="save">{{ i18n.ts.save }}</MkButton>
		<hr>
		<form class="_gaps_m" @submit.prevent="createBatch">
			<div class="_gaps_s">
				<label :for="`${id}-recipients`">{{ i18n.ts._institutionalSignup.recipients }}</label>
				<textarea :id="`${id}-recipients`" v-model="emails" :disabled="busy" :aria-describedby="`${id}-recipients-caption`" rows="6" :class="$style.textarea"></textarea>
				<p :id="`${id}-recipients-caption`">{{ i18n.ts._institutionalSignup.batchDescription }}</p>
			</div>
			<p v-if="invalidEmails.length" role="alert">{{ i18n.ts._institutionalSignup.invalidRecipients }} <span class="_selectable">{{ invalidEmails.join(', ') }}</span></p>
			<p role="status">{{ i18n.tsx._institutionalSignup.recipientCount({ count: recipientList.length }) }}</p>
			<MkButton type="submit" primary :disabled="busy || saving || !settings.institutionalSignupEnabled || !recipientList.length || recipientList.length > 100 || !!invalidEmails.length">{{ i18n.ts._institutionalSignup.createAndSend }}</MkButton>
		</form>
		<MkButton :disabled="busy || loading" @click="refresh">{{ i18n.ts.reload }}</MkButton>
		<p v-if="!loading && !error && !rows.length">{{ i18n.ts.nothing }}</p>
		<article v-for="row in rows" :key="row.id" class="_panel _gaps_s" :class="$style.card">
			<strong class="_selectable">{{ row.recipientEmail }}</strong>
			<div role="status">{{ i18n.ts._institutionalSignup.states[row.state] }} · {{ i18n.ts._institutionalSignup.delivery[row.deliveryStatus] }}</div>
			<div>{{ i18n.ts.expirationDate }}: <MkTime :time="row.expiresAt" mode="absolute"/></div>
			<div v-if="row.sentAt">{{ i18n.ts._institutionalSignup.lastSent }}: <MkTime :time="row.sentAt" mode="absolute"/></div>
			<div class="_buttons">
				<MkButton v-if="row.invitationUrl" :disabled="busy" @click="copyToClipboard(row.invitationUrl)">{{ i18n.ts.copyLink }}</MkButton>
				<MkButton v-if="row.state === 'unused' || row.state === 'confirmation'" :disabled="busy || !settings.institutionalSignupEnabled" @click="send(row.id)">{{ i18n.ts._institutionalSignup.resend }}</MkButton>
				<MkButton v-if="row.state === 'unused' || row.state === 'confirmation'" danger :disabled="busy" @click="revoke(row.id)">{{ i18n.ts._institutionalSignup.revoke }}</MkButton>
			</div>
		</article>
		<MkButton v-if="hasMore" :disabled="busy || loading" @click="loadMore()">{{ i18n.ts.loadMore }}</MkButton>
	</template>
</div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue';
import type { Endpoints } from 'misskey-js';
import MkButton from '@/components/MkButton.vue';
import MkSwitch from '@/components/MkSwitch.vue';
import MkInfo from '@/components/MkInfo.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import * as os from '@/os.js';
import { misskeyApi } from '@/utility/misskey-api.js';
import { copyToClipboard } from '@/utility/copy-to-clipboard.js';
import { fetchInstance } from '@/instance.js';

type Invitation = Endpoints['admin/invite/institutional-list']['res'][number];
const session = { id: $i!.id, token: $i!.token };
const id = useId();
const abort = new AbortController();
let active = true;
const authorized = () => active && $i?.id === session.id && $i.token === session.token && $i.isAdmin;
onBeforeUnmount(() => { active = false; abort.abort(); emails.value = ''; domains.value = ''; rows.value = []; });
const settings = ref<Endpoints['admin/meta']['res'] | null>(null);
const enabled = ref(false);
const domains = ref('');
const emails = ref('');
const rows = ref<Invitation[]>([]);
const loading = ref(false);
const saving = ref(false);
const busy = ref(false);
const error = ref('');
const hasMore = ref(false);
const recipientList = computed(() => [...new Set(emails.value.split(/\r?\n/).map(value => value.trim().toLowerCase()).filter(Boolean))]);
const invalidEmails = computed(() => recipientList.value.filter(email => !/^[^\s@]+@[^\s@]+$/.test(email) || !settings.value?.signupEmailDomains.includes(email.split('@')[1])));

function replace(row: Invitation) {
	if (authorized()) rows.value = [row, ...rows.value.filter(item => item.id !== row.id)].sort((a, b) => b.id.localeCompare(a.id));
}

async function load() {
	if (loading.value || !authorized()) return;
	loading.value = true;
	try {
		const result = await misskeyApi('admin/meta', {}, session.token, abort.signal);
		if (!authorized()) return;
		settings.value = result; enabled.value = result.institutionalSignupEnabled; domains.value = result.signupEmailDomains.join('\n');
		error.value = '';
	} catch { if (authorized()) error.value = i18n.ts.somethingHappened; } finally { if (authorized()) loading.value = false; }
	if (settings.value) await refresh();
}

async function loadMore(reset = false) {
	if (loading.value || !authorized()) return;
	loading.value = true;
	try {
		const page = await misskeyApi('admin/invite/institutional-list', { limit: 20, untilId: reset ? undefined : rows.value.at(-1)?.id }, session.token, abort.signal);
		if (!authorized()) return;
		rows.value = reset ? page : [...rows.value, ...page.filter(row => !rows.value.some(item => item.id === row.id))];
		hasMore.value = page.length === 20; error.value = '';
	} catch { if (authorized()) error.value = i18n.ts.somethingHappened; } finally { if (authorized()) loading.value = false; }
}

async function refresh() { await loadMore(true); }

async function save() {
	if (saving.value || busy.value || !authorized()) return;
	if ((await os.confirm({ type: 'warning', text: i18n.ts._institutionalSignup.saveConfirm })).canceled || !authorized()) return;
	const signupEmailDomains = domains.value.split(/\r?\n/);
	saving.value = true;
	try {
		await misskeyApi('admin/update-meta', { institutionalSignupEnabled: enabled.value, signupEmailDomains }, session.token);
		if (!authorized()) return;
		settings.value = { ...settings.value!, institutionalSignupEnabled: enabled.value, signupEmailDomains: signupEmailDomains.map(value => value.trim().toLowerCase()).filter(Boolean) };
		error.value = ''; await fetchInstance(true); os.success();
	} catch { if (authorized()) error.value = i18n.ts._institutionalSignup.configurationFailed; } finally { if (authorized()) saving.value = false; }
}

async function sendRequest(id: string) {
	const row = await misskeyApi('admin/invite/institutional-send', { inviteId: id }, session.token);
	replace(row);
}

async function send(id: string) {
	if (busy.value || !authorized()) return;
	busy.value = true;
	try { await sendRequest(id); error.value = ''; } catch { if (authorized()) error.value = i18n.ts._institutionalSignup.sendFailed; } finally { if (authorized()) busy.value = false; }
}

async function createBatch() {
	if (busy.value || saving.value || !authorized() || !recipientList.value.length || recipientList.value.length > 100 || invalidEmails.value.length) return;
	if ((await os.confirm({ type: 'warning', text: i18n.tsx._institutionalSignup.sendConfirm({ count: recipientList.value.length }) })).canceled || !authorized()) return;
	busy.value = true; error.value = '';
	try {
		const created = await misskeyApi('admin/invite/institutional-create', { emails: recipientList.value }, session.token);
		if (!authorized()) return;
		created.forEach(replace); emails.value = '';
		for (const row of created) {
			if (!authorized()) return;
			if (row.deliveryStatus === 'pending' || row.deliveryStatus === 'failed') {
				try { await sendRequest(row.id); } catch { if (authorized()) error.value = i18n.ts._institutionalSignup.sendFailed; }
			}
		}
	} catch { if (authorized()) error.value = i18n.ts._institutionalSignup.invalidRecipients; } finally { if (authorized()) busy.value = false; }
}

async function revoke(id: string) {
	if (busy.value || !authorized()) return;
	if ((await os.confirm({ type: 'warning', text: i18n.ts._institutionalSignup.revokeConfirm })).canceled || !authorized()) return;
	busy.value = true;
	try { replace(await misskeyApi('admin/invite/institutional-revoke', { inviteId: id }, session.token)); } catch { if (authorized()) error.value = i18n.ts.somethingHappened; } finally { if (authorized()) busy.value = false; }
}

onMounted(load);
</script>

<style module lang="scss">
.card {
	padding: 16px;
	overflow-wrap: anywhere;
}

.textarea {
	width: 100%;
	box-sizing: border-box;
	resize: vertical;
	padding: 12px;
	font: inherit;
	color: var(--MI_THEME-fg);
	background: var(--MI_THEME-panel);
	border: 1px solid var(--MI_THEME-divider);
	border-radius: var(--MI-radius);
	&:focus-visible { outline: 2px solid var(--MI_THEME-focus); outline-offset: 2px; }
}
</style>
