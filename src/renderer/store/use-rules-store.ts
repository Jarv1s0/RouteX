import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { mihomoRules } from '@renderer/api/mihomo'

interface RulesState {
  rules: ControllerRules | undefined
  rulesError: unknown
  fetchRules: () => Promise<ControllerRules | undefined>
  disabledRules: Record<number, boolean>
  setRuleDisabled: (index: number, disabled: boolean) => void
  setRuleDisabledBatch: (updates: Record<number, boolean>) => void
  toggleRuleDisabled: (index: number) => void
  resetRules: () => void
}

let fetchRulesPromise: Promise<ControllerRules | undefined> | null = null

export const useRulesStore = create<RulesState>()(
  persist(
    (set) => ({
      rules: undefined,
      rulesError: undefined,
      fetchRules: async () => {
        if (fetchRulesPromise) {
          return await fetchRulesPromise
        }

        const request = mihomoRules()
          .then((rules) => {
            set({ rules, rulesError: undefined })
            return rules
          })
          .catch((error: unknown): undefined => {
            set({ rulesError: error })
            return undefined
          })
          .finally(() => {
            if (fetchRulesPromise === request) {
              fetchRulesPromise = null
            }
          })

        fetchRulesPromise = request
        return await request
      },
      disabledRules: {},
      setRuleDisabled: (index, disabled) =>
        set((state) => ({
          disabledRules: { ...state.disabledRules, [index]: disabled }
        })),
      setRuleDisabledBatch: (updates) =>
        set((state) => ({
          disabledRules: { ...state.disabledRules, ...updates }
        })),
      toggleRuleDisabled: (index) =>
        set((state) => {
          const current = state.disabledRules[index] || false
          return {
            disabledRules: { ...state.disabledRules, [index]: !current }
          }
        }),
      resetRules: () => set({ disabledRules: {} })
    }),
    {
      name: 'rules-storage',
      partialize: (state) => ({ disabledRules: state.disabledRules })
    }
  )
)
