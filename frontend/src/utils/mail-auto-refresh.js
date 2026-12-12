import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const COUNT_EVERY = 5
const MAX_RETRY_INTERVAL = 1800

export function useMailAutoRefresh(interval, canRefresh, refresh) {
    const seconds = ref(interval())
    let successfulPolls = 0
    let failures = 0
    let pending = false
    let resetVersion = 0
    let timer

    const reset = () => {
        resetVersion++
        successfulPolls = 0
        failures = 0
        seconds.value = interval()
    }

    watch(interval, reset)

    onMounted(() => {
        timer = setInterval(async () => {
            if (pending || document.hidden || !canRefresh() || --seconds.value > 0) return

            pending = true
            const version = resetVersion
            const includeCount = (successfulPolls + 1) % COUNT_EVERY === 0
            try {
                const success = await refresh(includeCount)
                if (version !== resetVersion) return
                if (success) {
                    successfulPolls++
                    failures = 0
                } else {
                    failures = Math.min(failures + 1, 8)
                }
                seconds.value = Math.min(MAX_RETRY_INTERVAL, interval() * 2 ** failures)
            } finally {
                pending = false
            }
        }, 1000)
    })

    onBeforeUnmount(() => clearInterval(timer))
    return { seconds, reset }
}
