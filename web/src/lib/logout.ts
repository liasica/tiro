import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from './api'

export function useLogout() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: api.logout,
    // 先重新拉全局状态让界面切到登录页，再丢弃上一个用户的其余缓存
    onSettled: async () => {
      await qc.invalidateQueries({ queryKey: ['state'] })
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'state' })
    },
  })
}
