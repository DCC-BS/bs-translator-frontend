<script lang="ts" setup>
import { motion } from "motion-v";
import { CONVERTIBLE_FILE_ACCEPT } from "~/utils/constants";
import { parseDeepLink } from "~/utils/deepLink";

// Get translation states and functions from the translate composable
const {
    tone,
    domain,
    glossary,
    sourceLanguage,
    targetLanguage,
    sourceText,
    translatedText,
    detectedSourceLanguage,
    isDetectingLanguage,
    isTranslating,
    translate,
    abort,
    swapTexts,
} = useTranslate();

// Register handler for setting example text during onboarding
const { registerSetExampleTextHandler, unregisterSetExampleTextHandler } =
    useTourController();

onMounted(() => {
    registerSetExampleTextHandler((text: string) => {
        sourceText.value = text;
    });
});

onUnmounted(() => {
    unregisterSetExampleTextHandler();
});

// A link such as /?text=…&source=de&target=fr (from the Bebbi Bot result card) prefills
// the page and translates. The query is dropped first so a reload does not repeat it.
const route = useRoute();
const router = useRouter();
const linkTranslationPending = ref(false);
watch([isTranslating, sourceText], ([translating, text]) => {
    if (translating || text.trim() === "") {
        linkTranslationPending.value = false;
    }
});
onMounted(async () => {
    const link = parseDeepLink(route.query);
    if (!link) {
        return;
    }
    await router.replace({ query: {} });
    if (link.source) sourceLanguage.value = link.source;
    if (link.target) targetLanguage.value = link.target;
    // The text watcher in useTranslate translates it: the single trigger, no second request.
    if (link.text) {
        sourceText.value = link.text;
        // Until that watcher fires (debounce) nothing is translating yet, but leaving would lose the text.
        linkTranslationPending.value =
            link.text.trim() !== "" && Boolean(targetLanguage.value);
    }
});

/**
 * Initialize file conversion with callback for processed text
 */
const {
    dropZoneRef,
    isOverDropZone,
    isConverting,
    isUploadDisabled,
    handleFileSelect,
} = useFileConvert(
    sourceLanguage,
    (text) => {
        sourceText.value = text;
    },
    // A new file would replace the text that is being translated.
    { disabled: isTranslating },
);

// Warn before a reload or leaving the page discards a running job.
useLeavePageGuard(
    () =>
        isTranslating.value ||
        isConverting.value ||
        linkTranslationPending.value,
);

const fileInputRef = ref<HTMLInputElement | null>(null);

async function handleTranslate(): Promise<void> {
    if (sourceText.value.trim() === "" || !targetLanguage.value) return;

    abort(); // Cancel any ongoing translation

    await translate();
}

function triggerFileUpload(): void {
    if (fileInputRef.value) {
        fileInputRef.value.click();
    }
}

function onFileSelect(event: Event): void {
    handleFileSelect(event);
    // Reset the input so the same file can be selected again
    if (fileInputRef.value) {
        fileInputRef.value.value = "";
    }
}
</script>

<template>
    <div class="h-full w-full p-4 flex flex-col">
        <SplitContainer class="flex-1 min-h-0">
            <template #header>
                <motion.div :initial="{ opacity: 0, y: -10 }" :animate="{
                    opacity: 1,
                    y: 0,
                    transition: { delay: 0.1, duration: 0.3, ease: 'easeInOut' },
                }">
                    <div class="flex items-center w-full">
                        <div class="flex gap-2 flex-1">
                            <input type="file" ref="fileInputRef" class="hidden" @change="onFileSelect"
                                :accept="CONVERTIBLE_FILE_ACCEPT" :disabled="isUploadDisabled" />
                        </div>

                        <!-- Language selection area -->
                        <div class="hidden xl:inline">
                            <LanguageSelectionBar v-model:source-language="sourceLanguage"
                                v-model:target-language="targetLanguage"
                                :detected-source-language="detectedSourceLanguage"
                                :is-detecting-language="isDetectingLanguage" @swap-languages="swapTexts" />
                        </div>

                        <OptionsToolBar v-model:tone="tone" v-model:domain="domain" v-model:glossary="glossary" />
                    </div>
                    <div class="flex justify-center xl:hidden">
                        <LanguageSelectionBar v-model:source-language="sourceLanguage"
                            v-model:target-language="targetLanguage"
                            :detected-source-language="detectedSourceLanguage"
                            :is-detecting-language="isDetectingLanguage" @swap-languages="swapTexts" />
                    </div>
                </motion.div>
            </template>

            <template #left>
                <div class="h-full w-full relative">
                    <SourceTextView v-model="sourceText" :is-over-drop-zone="isOverDropZone"
                        :is-converting="isConverting" :is-upload-disabled="isUploadDisabled"
                        :language-code="sourceLanguage" :detected-source-language="detectedSourceLanguage"
                        ref="dropZoneRef" @trigger-file-upload="triggerFileUpload" />
                </div>
            </template>

            <template #right>
                <div class="h-full w-full">
                    <TargetTextView v-model="translatedText" :is-translating="isTranslating"
                        :languageCode="targetLanguage" />
                </div>
            </template>
        </SplitContainer>
    </div>
</template>

<style>
/* Animation for transition effects */
.fade-enter-active,
.fade-leave-active {
    transition: opacity 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
    opacity: 0;
}

/* Custom scrollbar for textareas */
textarea::-webkit-scrollbar {
    width: 8px;
}

textarea::-webkit-scrollbar-track {
    background-color: rgba(0, 0, 0, 0.05);
    border-radius: 4px;
}

textarea::-webkit-scrollbar-thumb {
    background-color: rgba(0, 0, 0, 0.2);
    border-radius: 4px;
}

textarea::-webkit-scrollbar-thumb:hover {
    background-color: rgba(0, 0, 0, 0.3);
}

/* Dark mode scrollbar */
.dark textarea::-webkit-scrollbar-track {
    background-color: rgba(255, 255, 255, 0.05);
}

.dark textarea::-webkit-scrollbar-thumb {
    background-color: rgba(255, 255, 255, 0.2);
}

.dark textarea::-webkit-scrollbar-thumb:hover {
    background-color: rgba(255, 255, 255, 0.3);
}
</style>
