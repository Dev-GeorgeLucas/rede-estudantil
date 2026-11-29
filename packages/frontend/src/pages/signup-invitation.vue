<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithAnimBg>
	<main class="_panel" :class="$style.content">
		<h1>{{ i18n.ts._institutionalSignup.title }}</h1>
		<p>{{ i18n.ts._institutionalSignup.signupDescription }}</p>
		<MkInfo v-if="$i">{{ i18n.ts._institutionalSignup.alreadySignedIn }}</MkInfo>
		<MkInfo v-else-if="pending">{{ i18n.ts._institutionalSignup.confirmationSent }}</MkInfo>
		<XRules v-else-if="!acceptedRules" @done="acceptedRules = true" @cancel="router.pushByPath('/')"/>
		<XForm v-else :initialInvitationCode="code" autoSet @signupEmailPending="pending = true"/>
		<MkA to="/" class="_link">{{ i18n.ts.home }}</MkA>
	</main>
</PageWithAnimBg>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import XForm from '@/components/MkSignupDialog.form.vue';
import XRules from '@/components/MkSignupDialog.rules.vue';
import MkInfo from '@/components/MkInfo.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { useRouter } from '@/router.js';

defineProps<{ code: string }>();
const router = useRouter();
const acceptedRules = ref(false);
const pending = ref(false);
</script>

<style module lang="scss">
.content {
	max-width: 540px;
	margin: 32px auto;
	padding: 20px;
	box-sizing: border-box;
	overflow-wrap: anywhere;
}
</style>
