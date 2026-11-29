<!--
SPDX-FileCopyrightText: syuilo and misskey-project
SPDX-License-Identifier: AGPL-3.0-only
-->

<template>
<PageWithHeader>
	<div class="_spacer" style="--MI_SPACER-w: 800px;">
		<XManagement v-if="$i?.isAdmin" :key="sessionVersion"/>
		<MkInfo v-else warn>{{ i18n.ts.permissionDeniedErrorDescription }}</MkInfo>
	</div>
</PageWithHeader>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import XManagement from './institutional-invites.management.vue';
import MkInfo from '@/components/MkInfo.vue';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { definePage } from '@/page.js';

const sessionVersion = ref(0);
watch(() => [$i?.id, $i?.token, $i?.isAdmin], () => { sessionVersion.value++; }, { flush: 'sync' });
definePage(() => ({ title: i18n.ts._institutionalSignup.title, icon: 'ti ti-mail' }));
</script>
